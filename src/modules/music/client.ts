import { shiftIsoDate } from "@/modules/bujo/bujo-utils";
import type { musicDailyAlbums } from "./schema";
import type {
  AlbumExternalLinks,
  AlbumRatingSource,
  DailyAlbumDTO,
  MusicRatingSyncAdapter,
  Raw1001Album,
  Raw1001AlbumImage,
  Raw1001ProjectPayload,
} from "./types";

export const DEFAULT_MUSIC_PROJECT_SLUG = "bernamusic";
export const TOTAL_1001_ALBUMS = 1089;
export const ALBUMS_GENERATOR_API_BASE = "https://1001albumsgenerator.com/api/v1";
export const ALBUMS_GENERATOR_WEB_BASE = "https://1001albumsgenerator.com";

export const MUSIC_SETTING_KEYS = {
  projectSlug: "music_project_slug",
  shareableUrl: "music_shareable_url",
  groupSlug: "music_group_slug",
  lastSyncAt: "music_last_sync_at",
} as const;

export const readOnly1001RatingAdapter: MusicRatingSyncAdapter = {
  supportsRemoteWrite: false,
};

export function defaultMusicTimeZone(): string {
  return (
    (typeof process !== "undefined" && process.env?.APP_TIMEZONE) ||
    "America/Sao_Paulo"
  );
}

/**
 * Accepts either a raw slug ("bernamusic") or full URL ("https://1001albumsgenerator.com/bernamusic")
 * and normalizes it to a safe slug.
 */
export function normalizeProjectSlug(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return DEFAULT_MUSIC_PROJECT_SLUG;

  let candidate = trimmed;
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const parsed = new URL(trimmed);
      const segments = parsed.pathname.split("/").filter(Boolean);
      if (segments.length > 0) {
        // Handle /projects/<slug> or /<slug>
        candidate =
          segments[0] === "projects" && segments[1]
            ? segments[1]
            : segments[segments.length - 1];
      }
    }
  } catch {
    // Fallback to raw sanitization
  }

  const cleaned = candidate
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-zA-Z0-9_-]/g, "");

  return cleaned || DEFAULT_MUSIC_PROJECT_SLUG;
}

export function buildProjectPageUrl(projectSlug: string): string {
  return `${ALBUMS_GENERATOR_WEB_BASE}/${encodeURIComponent(
    normalizeProjectSlug(projectSlug)
  )}`;
}

export function buildSpotifyAlbumUrl(
  spotifyId: string | null | undefined,
  artist: string,
  albumName: string
): string {
  const cleanId = (spotifyId ?? "").trim();
  if (cleanId) {
    return `https://open.spotify.com/album/${encodeURIComponent(cleanId)}`;
  }
  const q = `${artist} ${albumName}`.trim();
  return `https://open.spotify.com/search/${encodeURIComponent(q)}`;
}

export function buildSpotifyEmbedUrl(
  spotifyId: string | null | undefined
): string | null {
  const cleanId = (spotifyId ?? "").trim();
  if (!cleanId) return null;
  return `https://open.spotify.com/embed/album/${encodeURIComponent(
    cleanId
  )}?utm_source=generator`;
}

export function buildStableAlbumRowId(
  projectSlug: string,
  albumUuid: string
): string {
  const safeSlug = normalizeProjectSlug(projectSlug).toLowerCase();
  return safeSlug === DEFAULT_MUSIC_PROJECT_SLUG
    ? `malb_${albumUuid}`
    : `malb_${safeSlug}_${albumUuid}`;
}

export function formatIsoTimestampToLocalDate(
  iso: string | null | undefined,
  timeZone: string = defaultMusicTimeZone()
): string | null {
  if (!iso) return null;
  const dateObj = new Date(iso);
  if (Number.isNaN(dateObj.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dateObj);
  } catch {
    return dateObj.toISOString().slice(0, 10);
  }
}

export function getLocalHourMinute(
  date: Date,
  timeZone: string = defaultMusicTimeZone()
): { hour: number; minute: number } {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
    return { hour, minute };
  } catch {
    return { hour: date.getUTCHours(), minute: date.getUTCMinutes() };
  }
}

export function pickAlbumCovers(images?: Raw1001AlbumImage[] | null): {
  coverUrl: string | null;
  coverThumbUrl: string | null;
} {
  if (!Array.isArray(images) || images.length === 0) {
    return { coverUrl: null, coverThumbUrl: null };
  }

  const valid = images.filter(
    (img) => typeof img?.url === "string" && img.url.trim().length > 0
  );
  if (valid.length === 0) {
    return { coverUrl: null, coverThumbUrl: null };
  }

  // Sort largest -> smallest by width
  const sorted = [...valid].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  const coverUrl = sorted[0]?.url ?? null;
  const thumbCandidate =
    sorted.find((img) => (img.width ?? 0) > 100 && (img.width ?? 0) <= 360) ??
    sorted[1] ??
    sorted[0];

  return {
    coverUrl,
    coverThumbUrl: thumbCandidate?.url ?? coverUrl,
  };
}

export function parseRemoteRating(raw: unknown): {
  rating: number | null;
  didNotListen: boolean;
} {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const rounded = Math.round(raw);
    if (rounded >= 1 && rounded <= 5) {
      return { rating: rounded, didNotListen: false };
    }
  }
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    if (
      normalized === "did-not-listen" ||
      normalized === "did_not_listen" ||
      normalized === "didnotlisten"
    ) {
      return { rating: null, didNotListen: true };
    }
    const parsedNum = Number(normalized);
    if (Number.isFinite(parsedNum) && parsedNum >= 1 && parsedNum <= 5) {
      return { rating: Math.round(parsedNum), didNotListen: false };
    }
  }
  return { rating: null, didNotListen: false };
}

export function extractOtherLinks(album: Raw1001Album): AlbumExternalLinks {
  const out: AlbumExternalLinks = {};
  if (album.appleMusicId != null && String(album.appleMusicId).trim()) {
    out.appleMusicId = String(album.appleMusicId).trim();
  }
  if (album.youtubeMusicId != null && String(album.youtubeMusicId).trim()) {
    out.youtubeMusicId = String(album.youtubeMusicId).trim();
  }
  if (album.deezerId != null && String(album.deezerId).trim()) {
    out.deezerId = String(album.deezerId).trim();
  }
  if (album.tidalId != null && String(album.tidalId).trim()) {
    out.tidalId = String(album.tidalId).trim();
  }
  if (album.amazonMusicId != null && String(album.amazonMusicId).trim()) {
    out.amazonMusicId = String(album.amazonMusicId).trim();
  }
  if (album.qobuzId != null && String(album.qobuzId).trim()) {
    out.qobuzId = String(album.qobuzId).trim();
  }
  return out;
}

export function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => String(item ?? "").trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function parseOtherLinksJson(
  raw: string | null | undefined
): AlbumExternalLinks {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as AlbumExternalLinks;
  } catch {
    return {};
  }
}

function cleanStringArray(arr?: string[] | null): string[] {
  if (!Array.isArray(arr)) return [];
  return Array.from(
    new Set(arr.map((s) => String(s ?? "").trim()).filter(Boolean))
  );
}

export type MusicAlbumInsertRow = typeof musicDailyAlbums.$inferInsert;
export type MusicAlbumSelectRow = typeof musicDailyAlbums.$inferSelect;

/**
 * Deterministically assigns the calendar date (`YYYY-MM-DD`) to `currentAlbum`
 * (which does not carry `generatedAt` in the public API):
 *  1. If an existing row with the same `albumUuid` is already active (`isCurrent === 1`),
 *     preserve its originally assigned date (prevents drifting on paused projects or early morning).
 *  2. If the project is newly synced between 00:00 and 01:59 local time (before the
 *     04:00Z = 01:00 BRT generator rollover) and the latest history date is older than yesterday,
 *     assign yesterday (`todayIso - 1`).
 *  3. Otherwise assign `todayIso`.
 */
export function resolveCurrentAlbumDate(input: {
  albumUuid: string;
  existingByUuid: Map<string, MusicAlbumSelectRow>;
  maxHistoryDate: string | null;
  todayIso: string;
  now: Date;
  timeZone?: string;
}): string {
  const tz = input.timeZone ?? defaultMusicTimeZone();
  const existing = input.existingByUuid.get(input.albumUuid);
  if (existing && existing.isCurrent === 1 && existing.date) {
    return existing.date;
  }

  const yesterdayIso = shiftIsoDate(input.todayIso, -1);
  const { hour } = getLocalHourMinute(input.now, tz);
  if (hour < 2 && input.maxHistoryDate && input.maxHistoryDate < yesterdayIso) {
    return yesterdayIso;
  }

  return input.todayIso;
}

/**
 * Pure reconciliation between the 1001 Albums Generator API payload and existing DB rows.
 * - Preserves all user-authored local fields (`localRating`, `localReview`, `localDidNotListen`,
 *   `listened`, `localUpdatedAt`) across syncs and across `currentAlbum -> history` promotion.
 * - Guarantees 1:1 deterministic date mapping per album.
 */
export function buildReconciledAlbumRows(input: {
  projectSlug: string;
  payload: Raw1001ProjectPayload;
  existingRows: MusicAlbumSelectRow[];
  now: Date;
  timeZone?: string;
}): {
  rowsToUpsert: MusicAlbumInsertRow[];
  currentAlbumUuid: string | null;
  albumsReceived: number;
} {
  const tz = input.timeZone ?? defaultMusicTimeZone();
  const nowIso = input.now.toISOString();
  const todayIso =
    formatIsoTimestampToLocalDate(nowIso, tz) ?? nowIso.slice(0, 10);

  const existingByUuid = new Map<string, MusicAlbumSelectRow>();
  for (const row of input.existingRows) {
    existingByUuid.set(row.albumUuid, row);
  }

  const upsertMap = new Map<string, MusicAlbumInsertRow>();
  const historyItems = Array.isArray(input.payload.history)
    ? input.payload.history
    : [];

  let maxHistoryDate: string | null = null;
  let albumsReceived = 0;

  for (const item of historyItems) {
    const album = item?.album;
    if (!album?.uuid || !album?.name) continue;
    albumsReceived++;

    const existing = existingByUuid.get(album.uuid);
    const derivedDate =
      formatIsoTimestampToLocalDate(item.generatedAt, tz) ??
      existing?.date ??
      todayIso;

    if (!maxHistoryDate || derivedDate > maxHistoryDate) {
      maxHistoryDate = derivedDate;
    }

    const { coverUrl, coverThumbUrl } = pickAlbumCovers(album.images);
    const { rating: remoteRating, didNotListen: remoteDidNotListen } =
      parseRemoteRating(item.rating);
    const spotifyId = album.spotifyId?.trim() || null;
    const spotifyUrl = buildSpotifyAlbumUrl(spotifyId, album.artist, album.name);
    const remoteReview = typeof item.review === "string" ? item.review : "";
    const globalRating =
      typeof item.globalRating === "number" && Number.isFinite(item.globalRating)
        ? Number(item.globalRating.toFixed(2))
        : existing?.globalRating ?? null;

    const preservedListened =
      existing?.listened === 1 ||
      remoteRating != null ||
      (existing?.localRating != null)
        ? 1
        : 0;

    upsertMap.set(album.uuid, {
      id: existing?.id ?? buildStableAlbumRowId(input.projectSlug, album.uuid),
      projectSlug: input.projectSlug,
      date: derivedDate,
      generatedAlbumId: item.generatedAlbumId ?? existing?.generatedAlbumId ?? null,
      generatedAt: item.generatedAt ?? existing?.generatedAt ?? null,
      isCurrent: 0,
      albumUuid: album.uuid,
      albumName: album.name,
      artist: album.artist || "Artista desconhecido",
      artistOrigin: album.artistOrigin?.trim() || null,
      releaseDate:
        album.releaseDate != null ? String(album.releaseDate).trim() : null,
      slug: album.slug?.trim() || null,
      coverUrl,
      coverThumbUrl,
      genresJson: JSON.stringify(cleanStringArray(album.genres)),
      stylesJson: JSON.stringify(cleanStringArray(album.styles)),
      subGenresJson: JSON.stringify(cleanStringArray(album.subGenres)),
      spotifyId,
      spotifyUrl,
      wikipediaUrl: album.wikipediaUrl?.trim() || null,
      globalReviewsUrl: album.globalReviewsUrl?.trim() || null,
      otherLinksJson: JSON.stringify(extractOtherLinks(album)),
      globalRating,
      remoteRating,
      remoteDidNotListen: remoteDidNotListen ? 1 : 0,
      remoteReview,
      revealedAlbum: item.revealedAlbum === false ? 0 : 1,
      // Always preserve user's local rating/review/listened state
      localRating: existing?.localRating ?? null,
      localDidNotListen: existing?.localDidNotListen ?? 0,
      localReview: existing?.localReview ?? "",
      listened: preservedListened,
      localUpdatedAt: existing?.localUpdatedAt ?? null,
      syncedAt: nowIso,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    });
  }

  let currentAlbumUuid: string | null = null;
  const current = input.payload.currentAlbum;
  if (current?.uuid && current?.name) {
    currentAlbumUuid = current.uuid;
    // Only add/override if not already promoted in history[]
    if (!upsertMap.has(current.uuid)) {
      albumsReceived++;
      const existing = existingByUuid.get(current.uuid);
      const assignedDate = resolveCurrentAlbumDate({
        albumUuid: current.uuid,
        existingByUuid,
        maxHistoryDate,
        todayIso,
        now: input.now,
        timeZone: tz,
      });

      const { coverUrl, coverThumbUrl } = pickAlbumCovers(current.images);
      const spotifyId = current.spotifyId?.trim() || null;
      const spotifyUrl = buildSpotifyAlbumUrl(
        spotifyId,
        current.artist,
        current.name
      );

      upsertMap.set(current.uuid, {
        id:
          existing?.id ?? buildStableAlbumRowId(input.projectSlug, current.uuid),
        projectSlug: input.projectSlug,
        date: assignedDate,
        generatedAlbumId: existing?.generatedAlbumId ?? null,
        generatedAt: existing?.generatedAt ?? null,
        isCurrent: 1,
        albumUuid: current.uuid,
        albumName: current.name,
        artist: current.artist || "Artista desconhecido",
        artistOrigin: current.artistOrigin?.trim() || null,
        releaseDate:
          current.releaseDate != null
            ? String(current.releaseDate).trim()
            : null,
        slug: current.slug?.trim() || null,
        coverUrl,
        coverThumbUrl,
        genresJson: JSON.stringify(cleanStringArray(current.genres)),
        stylesJson: JSON.stringify(cleanStringArray(current.styles)),
        subGenresJson: JSON.stringify(cleanStringArray(current.subGenres)),
        spotifyId,
        spotifyUrl,
        wikipediaUrl: current.wikipediaUrl?.trim() || null,
        globalReviewsUrl: current.globalReviewsUrl?.trim() || null,
        otherLinksJson: JSON.stringify(extractOtherLinks(current)),
        globalRating: existing?.globalRating ?? null,
        remoteRating: existing?.remoteRating ?? null,
        remoteDidNotListen: existing?.remoteDidNotListen ?? 0,
        remoteReview: existing?.remoteReview ?? "",
        revealedAlbum: 1,
        // Preserve local edits made during the day
        localRating: existing?.localRating ?? null,
        localDidNotListen: existing?.localDidNotListen ?? 0,
        localReview: existing?.localReview ?? "",
        listened:
          existing?.listened === 1 || existing?.localRating != null ? 1 : 0,
        localUpdatedAt: existing?.localUpdatedAt ?? null,
        syncedAt: nowIso,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      });
    } else {
      // Edge case: API returns currentAlbum also inside history
      const existingInUpsert = upsertMap.get(current.uuid)!;
      existingInUpsert.isCurrent = 1;
    }
  }

  return {
    rowsToUpsert: Array.from(upsertMap.values()),
    currentAlbumUuid,
    albumsReceived,
  };
}

export function mapDbRowToDailyAlbumDTO(
  row: MusicAlbumSelectRow,
  dayNumber: number
): DailyAlbumDTO {
  const remoteRating = row.remoteRating ?? null;
  const remoteDidNotListen = Boolean(row.remoteDidNotListen);
  const remoteReview = row.remoteReview ?? "";

  const localRating = row.localRating ?? null;
  const localDidNotListen = Boolean(row.localDidNotListen);
  const localReview = row.localReview ?? "";

  const effectiveRating = remoteRating ?? localRating;
  const effectiveDidNotListen = remoteDidNotListen || localDidNotListen;
  const effectiveReview = remoteReview.trim() ? remoteReview : localReview;

  let ratingSource: AlbumRatingSource = "none";
  if (remoteRating != null || remoteDidNotListen) {
    ratingSource = "remote";
  } else if (localRating != null || localDidNotListen) {
    ratingSource = "local";
  }

  const needsRemoteSubmit =
    remoteRating == null &&
    !remoteDidNotListen &&
    (localRating != null ||
      localDidNotListen ||
      localReview.trim().length > 0);

  const isPendingRating = effectiveRating == null && !effectiveDidNotListen;
  const listened = Boolean(row.listened) || effectiveRating != null;

  const spotifyUrl =
    row.spotifyUrl?.trim() ||
    buildSpotifyAlbumUrl(row.spotifyId, row.artist, row.albumName);

  return {
    id: row.id,
    projectSlug: row.projectSlug,
    projectPageUrl: buildProjectPageUrl(row.projectSlug),
    date: row.date,
    dayNumber,
    generatedAlbumId: row.generatedAlbumId ?? null,
    generatedAt: row.generatedAt ?? null,
    isCurrent: Boolean(row.isCurrent),
    albumUuid: row.albumUuid,
    albumName: row.albumName,
    artist: row.artist,
    artistOrigin: row.artistOrigin ?? null,
    releaseDate: row.releaseDate ?? null,
    slug: row.slug ?? null,
    coverUrl: row.coverUrl ?? null,
    coverThumbUrl: row.coverThumbUrl ?? row.coverUrl ?? null,
    genres: parseJsonStringArray(row.genresJson),
    styles: parseJsonStringArray(row.stylesJson),
    subGenres: parseJsonStringArray(row.subGenresJson),
    spotifyId: row.spotifyId ?? null,
    spotifyUrl,
    spotifyEmbedUrl: buildSpotifyEmbedUrl(row.spotifyId),
    wikipediaUrl: row.wikipediaUrl ?? null,
    globalReviewsUrl: row.globalReviewsUrl ?? null,
    otherLinks: parseOtherLinksJson(row.otherLinksJson),
    globalRating: row.globalRating ?? null,
    remoteRating,
    remoteDidNotListen,
    remoteReview,
    revealedAlbum: Boolean(row.revealedAlbum),
    localRating,
    localDidNotListen,
    localReview,
    listened,
    localUpdatedAt: row.localUpdatedAt ?? null,
    syncedAt: row.syncedAt,
    effectiveRating,
    effectiveReview,
    effectiveDidNotListen,
    ratingSource,
    needsRemoteSubmit,
    isPendingRating,
  };
}

export async function fetch1001ProjectPayload(
  projectSlug: string,
  options?: { timeoutMs?: number }
): Promise<Raw1001ProjectPayload> {
  const cleanSlug = normalizeProjectSlug(projectSlug);
  const url = `${ALBUMS_GENERATOR_API_BASE}/projects/${encodeURIComponent(
    cleanSlug
  )}`;

  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 8000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "PersonalHub-1001AlbumsSync/1.0",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    if (res.status === 404) {
      throw new Error(
        `Projeto "${cleanSlug}" não encontrado no 1001 Albums Generator.`
      );
    }
    if (res.status === 429) {
      throw new Error(
        "Limite de requisições da API do 1001 Albums atingido (3 req/min). Tente novamente em 1 minuto."
      );
    }
    if (!res.ok) {
      throw new Error(
        `Falha ao consultar API 1001 Albums (HTTP ${res.status}).`
      );
    }

    const data = (await res.json()) as Raw1001ProjectPayload;
    if (!data || typeof data !== "object") {
      throw new Error("Resposta inválida recebida da API 1001 Albums.");
    }
    return data;
  } catch (err) {
    if ((err as Error)?.name === "AbortError") {
      throw new Error(
        `Tempo limite (${Math.round(timeoutMs / 1000)}s) excedido ao consultar o 1001 Albums Generator.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
