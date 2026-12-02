import { asc, desc, eq } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { computeMusicAnalytics } from "./analytics";
import { mapDbRowToDailyAlbumDTO, TOTAL_1001_ALBUMS } from "./client";
import { musicDailyAlbums, musicSyncLogs } from "./schema";
import { ensureFreshMusicSync, getMusicProjectConfig } from "./sync";
import type {
  DailyAlbumDTO,
  HubMusicSnapshot,
  MusicDashboardData,
  MusicSyncLogDTO,
} from "./types";

async function loadOrderedProjectAlbums(
  projectSlug: string
): Promise<DailyAlbumDTO[]> {
  const rows = await db
    .select()
    .from(musicDailyAlbums)
    .where(eq(musicDailyAlbums.projectSlug, projectSlug))
    .orderBy(asc(musicDailyAlbums.date), asc(musicDailyAlbums.createdAt));

  return rows.map((row, idx) => mapDbRowToDailyAlbumDTO(row, idx + 1));
}

function pickTodayAlbum(
  albums: DailyAlbumDTO[],
  todayIso: string
): DailyAlbumDTO | null {
  return (
    albums.find((a) => a.date === todayIso) ??
    albums.find((a) => a.isCurrent) ??
    albums[albums.length - 1] ??
    null
  );
}

export async function getHubMusicSnapshot(
  explicitTodayIso?: string
): Promise<HubMusicSnapshot> {
  await ensureSchema();
  const todayIso =
    explicitTodayIso ??
    getTodayIsoDate(new Date(), process.env.APP_TIMEZONE || undefined);

  await ensureFreshMusicSync({ todayIso });
  const config = await getMusicProjectConfig();
  const albums = await loadOrderedProjectAlbums(config.projectSlug);
  const todayAlbum = pickTodayAlbum(albums, todayIso);

  const rated = albums.filter((a) => a.effectiveRating != null);
  const avgPersonalRating =
    rated.length > 0
      ? Number(
          (
            rated.reduce((sum, a) => sum + (a.effectiveRating ?? 0), 0) /
            rated.length
          ).toFixed(2)
        )
      : null;

  return {
    config,
    todayAlbum,
    totalAlbums: albums.length,
    totalCatalogSize: TOTAL_1001_ALBUMS,
    pendingCount: albums.filter((a) => a.isPendingRating && !a.isCurrent).length,
    localDraftCount: albums.filter((a) => a.needsRemoteSubmit).length,
    avgPersonalRating,
  };
}

export async function getMusicDashboardData(
  explicitTodayIso?: string
): Promise<MusicDashboardData> {
  await ensureSchema();
  const todayIso =
    explicitTodayIso ??
    getTodayIsoDate(new Date(), process.env.APP_TIMEZONE || undefined);

  await ensureFreshMusicSync({ todayIso });
  const config = await getMusicProjectConfig();

  const [albumsAsc, syncLogRows] = await Promise.all([
    loadOrderedProjectAlbums(config.projectSlug),
    db
      .select()
      .from(musicSyncLogs)
      .where(eq(musicSyncLogs.projectSlug, config.projectSlug))
      .orderBy(desc(musicSyncLogs.syncedAt))
      .limit(12),
  ]);

  const todayAlbum = pickTodayAlbum(albumsAsc, todayIso);
  const albumsDesc = [...albumsAsc].reverse();

  const pendingAlbums = albumsDesc.filter(
    (a) => a.isPendingRating && !a.isCurrent
  );
  const localDraftAlbums = albumsDesc.filter((a) => a.needsRemoteSubmit);
  const analytics = computeMusicAnalytics(albumsAsc, todayIso);

  const syncLogs: MusicSyncLogDTO[] = syncLogRows.map((log) => ({
    id: log.id,
    projectSlug: log.projectSlug,
    syncedAt: log.syncedAt,
    status: log.status === "ok" ? "ok" : "error",
    albumsReceived: log.albumsReceived,
    albumsUpserted: log.albumsUpserted,
    currentAlbumUuid: log.currentAlbumUuid ?? null,
    errorMessage: log.errorMessage ?? null,
  }));

  return {
    todayIso,
    config,
    todayAlbum,
    pendingAlbums,
    localDraftAlbums,
    albums: albumsDesc,
    analytics,
    syncLogs,
  };
}
