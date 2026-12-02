import { addDays, diffCalendarDays } from "@/core/bi/period";
import { TOTAL_1001_ALBUMS } from "./client";
import type {
  DailyAlbumDTO,
  MusicAnalytics,
  MusicDisagreementItem,
  MusicFacetStat,
  MusicRatingDistributionItem,
} from "./types";

const ORIGIN_LABELS: Record<string, string> = {
  us: "EUA",
  uk: "Reino Unido",
  ca: "Canadá",
  au: "Austrália",
  de: "Alemanha",
  fr: "França",
  se: "Suécia",
  ie: "Irlanda",
  jm: "Jamaica",
  br: "Brasil",
  jp: "Japão",
  is: "Islândia",
  nl: "Holanda",
  no: "Noruega",
  other: "Outros",
};

function roundNum(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

export function formatOriginLabel(origin: string | null | undefined): string {
  if (!origin) return "Outros";
  const key = origin.trim().toLowerCase();
  return ORIGIN_LABELS[key] ?? origin.toUpperCase();
}

export function formatGenreLabel(genre: string): string {
  return genre
    .trim()
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function computeMusicAnalytics(
  albums: DailyAlbumDTO[],
  todayIso: string
): MusicAnalytics {
  const totalAlbums = albums.length;
  const totalCatalogSize = TOTAL_1001_ALBUMS;
  const progressPct =
    totalCatalogSize > 0
      ? roundNum((totalAlbums / totalCatalogSize) * 100, 1)
      : 0;

  let ratedCount = 0;
  let remoteRatedCount = 0;
  let localDraftCount = 0;
  let pendingCount = 0;
  let listenedCount = 0;
  let didNotListenCount = 0;
  let withReviewCount = 0;

  let personalSum = 0;
  let globalSum = 0;
  let globalSamples = 0;
  let diffSum = 0;
  let diffSamples = 0;

  const starCounts: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  const decadeMap = new Map<
    string,
    { label: string; count: number; ratedCount: number; sum: number }
  >();
  const genreMap = new Map<
    string,
    { label: string; count: number; ratedCount: number; sum: number }
  >();
  const originMap = new Map<
    string,
    { label: string; count: number; ratedCount: number; sum: number }
  >();

  const disagreements: MusicDisagreementItem[] = [];

  for (const album of albums) {
    if (album.listened) listenedCount++;
    if (album.effectiveDidNotListen) didNotListenCount++;
    if (album.effectiveReview.trim().length > 0) withReviewCount++;
    if (album.needsRemoteSubmit) localDraftCount++;
    if (album.isPendingRating) pendingCount++;
    if (album.remoteRating != null) remoteRatedCount++;

    const rating = album.effectiveRating;
    if (rating != null && rating >= 1 && rating <= 5) {
      ratedCount++;
      personalSum += rating;
      starCounts[rating as 1 | 2 | 3 | 4 | 5] += 1;
    }

    if (album.globalRating != null && Number.isFinite(album.globalRating)) {
      globalSum += album.globalRating;
      globalSamples++;

      if (rating != null) {
        const diff = roundNum(rating - album.globalRating, 2);
        diffSum += diff;
        diffSamples++;
        disagreements.push({
          id: album.id,
          date: album.date,
          albumName: album.albumName,
          artist: album.artist,
          coverThumbUrl: album.coverThumbUrl,
          spotifyUrl: album.spotifyUrl,
          personalRating: rating,
          globalRating: album.globalRating,
          diff,
        });
      }
    }

    // Decade aggregation
    const yearMatch = album.releaseDate?.match(/(\d{4})/);
    if (yearMatch) {
      const yearNum = Number(yearMatch[1]);
      if (yearNum >= 1950 && yearNum <= 2039) {
        const decade = Math.floor(yearNum / 10) * 10;
        const key = `${decade}s`;
        const entry = decadeMap.get(key) ?? {
          label: `${decade}s`,
          count: 0,
          ratedCount: 0,
          sum: 0,
        };
        entry.count++;
        if (rating != null) {
          entry.ratedCount++;
          entry.sum += rating;
        }
        decadeMap.set(key, entry);
      }
    }

    // Genres aggregation
    for (const rawGenre of album.genres) {
      const key = rawGenre.trim().toLowerCase();
      if (!key) continue;
      const entry = genreMap.get(key) ?? {
        label: formatGenreLabel(key),
        count: 0,
        ratedCount: 0,
        sum: 0,
      };
      entry.count++;
      if (rating != null) {
        entry.ratedCount++;
        entry.sum += rating;
      }
      genreMap.set(key, entry);
    }

    // Origin aggregation
    const originKey = (album.artistOrigin || "other").trim().toLowerCase();
    const originEntry = originMap.get(originKey) ?? {
      label: formatOriginLabel(originKey),
      count: 0,
      ratedCount: 0,
      sum: 0,
    };
    originEntry.count++;
    if (rating != null) {
      originEntry.ratedCount++;
      originEntry.sum += rating;
    }
    originMap.set(originKey, originEntry);
  }

  const ratingDistribution: MusicRatingDistributionItem[] = (
    [5, 4, 3, 2, 1] as const
  ).map((stars) => ({
    stars,
    count: starCounts[stars],
    pct: ratedCount > 0 ? roundNum((starCounts[stars] / ratedCount) * 100, 1) : 0,
  }));

  const mapToFacetStats = (
    entries: Array<
      [string, { label: string; count: number; ratedCount: number; sum: number }]
    >
  ): MusicFacetStat[] =>
    entries.map(([key, e]) => ({
      key,
      label: e.label,
      count: e.count,
      ratedCount: e.ratedCount,
      avgRating: e.ratedCount > 0 ? roundNum(e.sum / e.ratedCount, 2) : null,
    }));

  const byDecade = mapToFacetStats(
    Array.from(decadeMap.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  );

  const topGenres = mapToFacetStats(
    Array.from(genreMap.entries())
      .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
      .slice(0, 10)
  );

  const topOrigins = mapToFacetStats(
    Array.from(originMap.entries())
      .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
      .slice(0, 8)
  );

  const lovedMoreThanWorld = [...disagreements]
    .filter((d) => d.diff > 0)
    .sort((a, b) => b.diff - a.diff || b.personalRating - a.personalRating)
    .slice(0, 5);

  const likedLessThanWorld = [...disagreements]
    .filter((d) => d.diff < 0)
    .sort((a, b) => a.diff - b.diff || a.personalRating - b.personalRating)
    .slice(0, 5);

  // Estimate completion date based on observed pace (fallback 1 album/day)
  let estimatedCompletionDate: string | null = null;
  const remaining = Math.max(0, totalCatalogSize - totalAlbums);
  if (remaining === 0 && totalAlbums > 0) {
    estimatedCompletionDate = todayIso;
  } else if (totalAlbums >= 2) {
    const sortedDates = albums.map((a) => a.date).sort();
    const spanDays = Math.max(
      1,
      diffCalendarDays(sortedDates[0], sortedDates[sortedDates.length - 1]) + 1
    );
    const albumsPerDay = Math.min(1, Math.max(0.25, totalAlbums / spanDays));
    const daysNeeded = Math.ceil(remaining / albumsPerDay);
    estimatedCompletionDate = addDays(todayIso, daysNeeded);
  } else if (totalAlbums === 1) {
    estimatedCompletionDate = addDays(todayIso, remaining);
  }

  return {
    totalAlbums,
    totalCatalogSize,
    progressPct,
    ratedCount,
    remoteRatedCount,
    localDraftCount,
    pendingCount,
    listenedCount,
    didNotListenCount,
    withReviewCount,
    avgPersonalRating:
      ratedCount > 0 ? roundNum(personalSum / ratedCount, 2) : null,
    avgGlobalRating:
      globalSamples > 0 ? roundNum(globalSum / globalSamples, 2) : null,
    avgDiffVsGlobal:
      diffSamples > 0 ? roundNum(diffSum / diffSamples, 2) : null,
    estimatedCompletionDate,
    ratingDistribution,
    byDecade,
    topGenres,
    topOrigins,
    lovedMoreThanWorld,
    likedLessThanWorld,
  };
}
