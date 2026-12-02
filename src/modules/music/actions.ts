"use server";

import { revalidatePath } from "next/cache";
import { asc, eq } from "drizzle-orm";
import { client, db, ensureSchema } from "@/db";
import {
  mapDbRowToDailyAlbumDTO,
  MUSIC_SETTING_KEYS,
  normalizeProjectSlug,
} from "./client";
import { musicDailyAlbums } from "./schema";
import { sync1001AlbumsProject } from "./sync";
import type { DailyAlbumDTO, MusicSyncResult } from "./types";

function revalidateMusicPaths(date?: string) {
  revalidatePath("/");
  revalidatePath("/musica");
  revalidatePath("/bujo");
  if (date) {
    revalidatePath(`/bujo/${date}`);
    revalidatePath(`/bujo/mes/${date.slice(0, 7)}`);
    revalidatePath(`/bujo/anual/${date.slice(0, 4)}`);
  }
}

async function computeAlbumDtoById(id: string): Promise<DailyAlbumDTO | null> {
  const rows = await db
    .select()
    .from(musicDailyAlbums)
    .where(eq(musicDailyAlbums.id, id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;

  const ordered = await db
    .select({ id: musicDailyAlbums.id })
    .from(musicDailyAlbums)
    .where(eq(musicDailyAlbums.projectSlug, row.projectSlug))
    .orderBy(asc(musicDailyAlbums.date), asc(musicDailyAlbums.createdAt));

  const idx = ordered.findIndex((r) => r.id === row.id);
  return mapDbRowToDailyAlbumDTO(row, idx >= 0 ? idx + 1 : 1);
}

export async function syncMusicAlbumsAction(options?: {
  force?: boolean;
  projectSlug?: string;
}): Promise<MusicSyncResult> {
  const result = await sync1001AlbumsProject({
    force: options?.force ?? true,
    projectSlug: options?.projectSlug,
  });
  if (result.ok && !result.skipped) {
    revalidateMusicPaths();
  }
  return result;
}

export async function saveLocalAlbumRatingAction(input: {
  albumId: string;
  rating: number | null;
  review?: string;
  didNotListen?: boolean;
  listened?: boolean;
}): Promise<{ ok: boolean; album: DailyAlbumDTO }> {
  await ensureSchema();

  const existingRows = await db
    .select()
    .from(musicDailyAlbums)
    .where(eq(musicDailyAlbums.id, input.albumId))
    .limit(1);
  const existing = existingRows[0];
  if (!existing) {
    throw new Error("Álbum não encontrado.");
  }

  let normalizedRating: number | null = null;
  if (input.rating != null) {
    const rounded = Math.round(input.rating);
    if (rounded < 1 || rounded > 5) {
      throw new Error("A nota deve estar entre 1 e 5 estrelas.");
    }
    normalizedRating = rounded;
  }

  const didNotListen = normalizedRating != null ? false : Boolean(input.didNotListen);
  const nextReview =
    input.review !== undefined ? input.review.trim() : existing.localReview;
  const nextListened =
    input.listened !== undefined
      ? Boolean(input.listened)
      : normalizedRating != null
        ? true
        : didNotListen
          ? false
          : Boolean(existing.listened);

  const nowIso = new Date().toISOString();

  await db
    .update(musicDailyAlbums)
    .set({
      localRating: normalizedRating,
      localDidNotListen: didNotListen ? 1 : 0,
      localReview: nextReview,
      listened: nextListened || existing.remoteRating != null ? 1 : 0,
      localUpdatedAt: nowIso,
      updatedAt: nowIso,
    })
    .where(eq(musicDailyAlbums.id, input.albumId));

  revalidateMusicPaths(existing.date);

  const updated = await computeAlbumDtoById(input.albumId);
  if (!updated) {
    throw new Error("Erro ao recarregar álbum atualizado.");
  }
  return { ok: true, album: updated };
}

export async function toggleAlbumListenedAction(input: {
  albumId: string;
  listened: boolean;
}): Promise<{ ok: boolean; album: DailyAlbumDTO }> {
  await ensureSchema();

  const existingRows = await db
    .select()
    .from(musicDailyAlbums)
    .where(eq(musicDailyAlbums.id, input.albumId))
    .limit(1);
  const existing = existingRows[0];
  if (!existing) {
    throw new Error("Álbum não encontrado.");
  }

  const nowIso = new Date().toISOString();
  await db
    .update(musicDailyAlbums)
    .set({
      listened: input.listened ? 1 : 0,
      localUpdatedAt: nowIso,
      updatedAt: nowIso,
    })
    .where(eq(musicDailyAlbums.id, input.albumId));

  revalidateMusicPaths(existing.date);

  const updated = await computeAlbumDtoById(input.albumId);
  if (!updated) {
    throw new Error("Erro ao recarregar álbum atualizado.");
  }
  return { ok: true, album: updated };
}

export async function saveMusicProjectConfigAction(input: {
  projectSlug: string;
}): Promise<{ ok: boolean; projectSlug: string; syncResult: MusicSyncResult }> {
  await ensureSchema();
  const cleanSlug = normalizeProjectSlug(input.projectSlug);

  await client.execute({
    sql: `INSERT INTO settings (key, value) VALUES (?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    args: [MUSIC_SETTING_KEYS.projectSlug, cleanSlug],
  });

  const syncResult = await sync1001AlbumsProject({
    force: true,
    ignoreCooldown: true,
    projectSlug: cleanSlug,
  });

  revalidateMusicPaths();
  return {
    ok: syncResult.ok,
    projectSlug: cleanSlug,
    syncResult,
  };
}
