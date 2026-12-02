import { and, eq, inArray, ne } from "drizzle-orm";
import { client, db, ensureSchema } from "@/db";
import { settings } from "@/db/schema";
import {
  buildProjectPageUrl,
  buildReconciledAlbumRows,
  DEFAULT_MUSIC_PROJECT_SLUG,
  defaultMusicTimeZone,
  fetch1001ProjectPayload,
  formatIsoTimestampToLocalDate,
  getLocalHourMinute,
  MUSIC_SETTING_KEYS,
  normalizeProjectSlug,
} from "./client";
import { musicDailyAlbums, musicSyncLogs } from "./schema";
import type { MusicProjectConfig, MusicSyncResult } from "./types";

const AUTO_SYNC_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MANUAL_SYNC_COOLDOWN_MS = 30 * 1000; // 30s guard for 3 req/min rate limit
const FAILURE_RETRY_BACKOFF_MS = 5 * 60 * 1000; // 5 min backoff after failed auto-sync

const globalForMusicSync = globalThis as unknown as {
  __musicSyncInFlight?: Promise<MusicSyncResult> | null;
  __musicLastAttemptMs?: number;
  __musicLastFailedMs?: number;
};

async function upsertSetting(key: string, value: string): Promise<void> {
  await client.execute({
    sql: `INSERT INTO settings (key, value) VALUES (?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    args: [key, value],
  });
}

export async function getMusicProjectConfig(): Promise<MusicProjectConfig> {
  await ensureSchema();
  const keys = [
    MUSIC_SETTING_KEYS.projectSlug,
    MUSIC_SETTING_KEYS.shareableUrl,
    MUSIC_SETTING_KEYS.groupSlug,
    MUSIC_SETTING_KEYS.lastSyncAt,
  ];
  const rows = await db
    .select()
    .from(settings)
    .where(inArray(settings.key, keys));

  const map = new Map(rows.map((r) => [r.key, r.value]));
  const projectSlug = normalizeProjectSlug(
    map.get(MUSIC_SETTING_KEYS.projectSlug) ?? DEFAULT_MUSIC_PROJECT_SLUG
  );

  return {
    projectSlug,
    projectPageUrl: buildProjectPageUrl(projectSlug),
    shareableUrl: map.get(MUSIC_SETTING_KEYS.shareableUrl) || null,
    groupSlug: map.get(MUSIC_SETTING_KEYS.groupSlug) || null,
    lastSyncAt: map.get(MUSIC_SETTING_KEYS.lastSyncAt) || null,
  };
}

async function runSyncInternal(options: {
  projectSlug: string;
  timeoutMs: number;
}): Promise<MusicSyncResult> {
  const { projectSlug, timeoutMs } = options;
  const now = new Date();
  const nowIso = now.toISOString();
  const tz = defaultMusicTimeZone();

  globalForMusicSync.__musicLastAttemptMs = now.getTime();

  try {
    const payload = await fetch1001ProjectPayload(projectSlug, { timeoutMs });
    const existingRows = await db
      .select()
      .from(musicDailyAlbums)
      .where(eq(musicDailyAlbums.projectSlug, projectSlug));

    const { rowsToUpsert, currentAlbumUuid, albumsReceived } =
      buildReconciledAlbumRows({
        projectSlug,
        payload,
        existingRows,
        now,
        timeZone: tz,
      });

    // Clear stale is_current flags for previous current albums before upserting
    if (currentAlbumUuid) {
      await db
        .update(musicDailyAlbums)
        .set({ isCurrent: 0, updatedAt: nowIso })
        .where(
          and(
            eq(musicDailyAlbums.projectSlug, projectSlug),
            eq(musicDailyAlbums.isCurrent, 1),
            ne(musicDailyAlbums.albumUuid, currentAlbumUuid)
          )
        );
    }

    // Batch upserts in chunks for fast Turso round-trips while preserving local user edits
    const CHUNK_SIZE = 40;
    for (let i = 0; i < rowsToUpsert.length; i += CHUNK_SIZE) {
      const chunk = rowsToUpsert.slice(i, i + CHUNK_SIZE);
      await client.batch(
        chunk.map((row) => ({
          sql: `INSERT INTO music_daily_albums (
            id, project_slug, date, generated_album_id, generated_at, is_current,
            album_uuid, album_name, artist, artist_origin, release_date, slug,
            cover_url, cover_thumb_url, genres_json, styles_json, sub_genres_json,
            spotify_id, spotify_url, wikipedia_url, global_reviews_url, other_links_json,
            global_rating, remote_rating, remote_did_not_listen, remote_review, revealed_album,
            local_rating, local_did_not_listen, local_review, listened, local_updated_at,
            synced_at, created_at, updated_at
          ) VALUES (
            ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?
          )
          ON CONFLICT(project_slug, album_uuid) DO UPDATE SET
            date = excluded.date,
            generated_album_id = COALESCE(excluded.generated_album_id, music_daily_albums.generated_album_id),
            generated_at = COALESCE(excluded.generated_at, music_daily_albums.generated_at),
            is_current = excluded.is_current,
            album_name = excluded.album_name,
            artist = excluded.artist,
            artist_origin = excluded.artist_origin,
            release_date = excluded.release_date,
            slug = excluded.slug,
            cover_url = excluded.cover_url,
            cover_thumb_url = excluded.cover_thumb_url,
            genres_json = excluded.genres_json,
            styles_json = excluded.styles_json,
            sub_genres_json = excluded.sub_genres_json,
            spotify_id = excluded.spotify_id,
            spotify_url = excluded.spotify_url,
            wikipedia_url = excluded.wikipedia_url,
            global_reviews_url = excluded.global_reviews_url,
            other_links_json = excluded.other_links_json,
            global_rating = COALESCE(excluded.global_rating, music_daily_albums.global_rating),
            remote_rating = excluded.remote_rating,
            remote_did_not_listen = excluded.remote_did_not_listen,
            remote_review = excluded.remote_review,
            revealed_album = excluded.revealed_album,
            listened = CASE
              WHEN music_daily_albums.listened = 1
                OR excluded.remote_rating IS NOT NULL
                OR music_daily_albums.local_rating IS NOT NULL
              THEN 1 ELSE 0
            END,
            synced_at = excluded.synced_at,
            updated_at = excluded.updated_at`,
          args: [
            row.id,
            row.projectSlug,
            row.date,
            row.generatedAlbumId ?? null,
            row.generatedAt ?? null,
            row.isCurrent ?? 0,
            row.albumUuid,
            row.albumName,
            row.artist,
            row.artistOrigin ?? null,
            row.releaseDate ?? null,
            row.slug ?? null,
            row.coverUrl ?? null,
            row.coverThumbUrl ?? null,
            row.genresJson ?? "[]",
            row.stylesJson ?? "[]",
            row.subGenresJson ?? "[]",
            row.spotifyId ?? null,
            row.spotifyUrl ?? null,
            row.wikipediaUrl ?? null,
            row.globalReviewsUrl ?? null,
            row.otherLinksJson ?? "{}",
            row.globalRating ?? null,
            row.remoteRating ?? null,
            row.remoteDidNotListen ?? 0,
            row.remoteReview ?? "",
            row.revealedAlbum ?? 1,
            row.localRating ?? null,
            row.localDidNotListen ?? 0,
            row.localReview ?? "",
            row.listened ?? 0,
            row.localUpdatedAt ?? null,
            row.syncedAt,
            row.createdAt,
            row.updatedAt,
          ],
        })),
        "write"
      );
    }

    // Persist metadata & last sync timestamp
    await Promise.all([
      upsertSetting(MUSIC_SETTING_KEYS.projectSlug, projectSlug),
      upsertSetting(MUSIC_SETTING_KEYS.lastSyncAt, nowIso),
      payload.shareableUrl
        ? upsertSetting(MUSIC_SETTING_KEYS.shareableUrl, payload.shareableUrl)
        : Promise.resolve(),
      payload.group?.slug
        ? upsertSetting(MUSIC_SETTING_KEYS.groupSlug, payload.group.slug)
        : Promise.resolve(),
      db.insert(musicSyncLogs).values({
        id: `msync_${crypto.randomUUID()}`,
        projectSlug,
        syncedAt: nowIso,
        status: "ok",
        albumsReceived,
        albumsUpserted: rowsToUpsert.length,
        currentAlbumUuid,
        errorMessage: null,
        createdAt: nowIso,
      }),
    ]);

    globalForMusicSync.__musicLastFailedMs = undefined;

    return {
      ok: true,
      projectSlug,
      syncedAt: nowIso,
      albumsReceived,
      albumsUpserted: rowsToUpsert.length,
      currentAlbumUuid,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Erro desconhecido ao sincronizar 1001 Albums Generator.";
    globalForMusicSync.__musicLastFailedMs = Date.now();

    try {
      await db.insert(musicSyncLogs).values({
        id: `msync_${crypto.randomUUID()}`,
        projectSlug,
        syncedAt: nowIso,
        status: "error",
        albumsReceived: 0,
        albumsUpserted: 0,
        currentAlbumUuid: null,
        errorMessage: message.slice(0, 500),
        createdAt: nowIso,
      });
    } catch {
      // Non-blocking error logging
    }

    return {
      ok: false,
      projectSlug,
      syncedAt: nowIso,
      albumsReceived: 0,
      albumsUpserted: 0,
      currentAlbumUuid: null,
      error: message,
    };
  }
}

export async function sync1001AlbumsProject(options?: {
  force?: boolean;
  projectSlug?: string;
  timeoutMs?: number;
  ignoreCooldown?: boolean;
}): Promise<MusicSyncResult> {
  await ensureSchema();
  const config = await getMusicProjectConfig();
  const projectSlug = normalizeProjectSlug(
    options?.projectSlug ?? config.projectSlug
  );
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Deduplicate concurrent sync calls
  if (globalForMusicSync.__musicSyncInFlight) {
    return globalForMusicSync.__musicSyncInFlight;
  }

  // Respect cooldown on forced manual clicks to stay well within 3 req/min rate limit
  const slugChanged = projectSlug !== config.projectSlug;
  if (
    options?.force &&
    !options?.ignoreCooldown &&
    !slugChanged &&
    config.lastSyncAt
  ) {
    const lastSyncMs = Date.parse(config.lastSyncAt);
    if (
      Number.isFinite(lastSyncMs) &&
      nowMs - lastSyncMs < MANUAL_SYNC_COOLDOWN_MS
    ) {
      const waitSec = Math.ceil(
        (MANUAL_SYNC_COOLDOWN_MS - (nowMs - lastSyncMs)) / 1000
      );
      return {
        ok: true,
        skipped: true,
        reason: `Sincronizado recentemente. Aguarde ${waitSec}s para respeitar o limite da API.`,
        projectSlug,
        syncedAt: config.lastSyncAt,
        albumsReceived: 0,
        albumsUpserted: 0,
        currentAlbumUuid: null,
      };
    }
  }

  const promise = runSyncInternal({
    projectSlug,
    timeoutMs: options?.timeoutMs ?? 8000,
  }).finally(() => {
    globalForMusicSync.__musicSyncInFlight = null;
  });

  globalForMusicSync.__musicSyncInFlight = promise;
  return promise;
}

/**
 * Lazy server-side auto-sync with TTL + failure backoff + short timeout.
 * Guarantees pages always load cleanly from Turso cache even if 1001 API is offline/429.
 */
export async function ensureFreshMusicSync(options?: {
  todayIso?: string;
  maxAgeMs?: number;
}): Promise<void> {
  try {
    await ensureSchema();
    const now = new Date();
    const nowMs = now.getTime();
    const tz = defaultMusicTimeZone();
    const todayIso =
      options?.todayIso ??
      formatIsoTimestampToLocalDate(now.toISOString(), tz) ??
      now.toISOString().slice(0, 10);

    if (globalForMusicSync.__musicSyncInFlight) {
      await globalForMusicSync.__musicSyncInFlight;
      return;
    }

    // Respect backoff after a recent failure
    if (
      globalForMusicSync.__musicLastFailedMs &&
      nowMs - globalForMusicSync.__musicLastFailedMs < FAILURE_RETRY_BACKOFF_MS
    ) {
      return;
    }

    const config = await getMusicProjectConfig();
    const maxAgeMs = options?.maxAgeMs ?? AUTO_SYNC_TTL_MS;
    const lastSyncMs = config.lastSyncAt ? Date.parse(config.lastSyncAt) : NaN;
    const isStaleByAge =
      !Number.isFinite(lastSyncMs) || nowMs - lastSyncMs > maxAgeMs;

    let missingTodayAfterRollover = false;
    if (!isStaleByAge) {
      const { hour, minute } = getLocalHourMinute(now, tz);
      const afterRollover = hour > 1 || (hour === 1 && minute >= 15);
      if (afterRollover) {
        const todayRows = await db
          .select({ id: musicDailyAlbums.id })
          .from(musicDailyAlbums)
          .where(
            and(
              eq(musicDailyAlbums.projectSlug, config.projectSlug),
              eq(musicDailyAlbums.date, todayIso)
            )
          )
          .limit(1);
        missingTodayAfterRollover = todayRows.length === 0;
      }
    }

    if (!isStaleByAge && !missingTodayAfterRollover) {
      return;
    }

    // Guard against tight retries when missingTodayAfterRollover stays true (e.g. paused project)
    if (
      missingTodayAfterRollover &&
      Number.isFinite(lastSyncMs) &&
      nowMs - lastSyncMs < FAILURE_RETRY_BACKOFF_MS
    ) {
      return;
    }

    await sync1001AlbumsProject({
      projectSlug: config.projectSlug,
      timeoutMs: 4500,
    });
  } catch (err) {
    console.warn("ensureFreshMusicSync fallback to cached Turso data:", err);
  }
}
