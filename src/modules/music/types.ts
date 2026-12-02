export interface Raw1001AlbumImage {
  url: string;
  width?: number;
  height?: number;
}

export interface Raw1001Album {
  uuid: string;
  name: string;
  artist: string;
  artistOrigin?: string | null;
  releaseDate?: string | number | null;
  slug?: string | null;
  images?: Raw1001AlbumImage[];
  genres?: string[];
  styles?: string[];
  subGenres?: string[];
  spotifyId?: string | null;
  appleMusicId?: string | number | null;
  tidalId?: string | number | null;
  amazonMusicId?: string | null;
  youtubeMusicId?: string | null;
  qobuzId?: string | null;
  deezerId?: string | number | null;
  globalReviewsUrl?: string | null;
  wikipediaUrl?: string | null;
}

export interface Raw1001HistoryItem {
  generatedAlbumId?: string | null;
  album: Raw1001Album;
  rating?: number | string | null;
  review?: string | null;
  reviewIsPrivate?: boolean;
  revealedAlbum?: boolean;
  generatedAt?: string | null;
  globalRating?: number | null;
}

export interface Raw1001ProjectPayload {
  name?: string;
  shareableUrl?: string | null;
  currentAlbum?: Raw1001Album | null;
  currentAlbumNotes?: string | null;
  updateFrequency?: string | null;
  paused?: boolean;
  group?: {
    slug?: string;
    updateFrequency?: string;
  } | null;
  history?: Raw1001HistoryItem[];
}

export interface AlbumExternalLinks {
  appleMusicId?: string;
  youtubeMusicId?: string;
  deezerId?: string;
  tidalId?: string;
  amazonMusicId?: string;
  qobuzId?: string;
}

export type AlbumRatingSource = "remote" | "local" | "none";

export interface DailyAlbumDTO {
  id: string;
  projectSlug: string;
  projectPageUrl: string;
  date: string; // 'YYYY-MM-DD'
  dayNumber: number; // 1-based chronological order in project
  generatedAlbumId: string | null;
  generatedAt: string | null;
  isCurrent: boolean;
  albumUuid: string;
  albumName: string;
  artist: string;
  artistOrigin: string | null;
  releaseDate: string | null;
  slug: string | null;
  coverUrl: string | null;
  coverThumbUrl: string | null;
  genres: string[];
  styles: string[];
  subGenres: string[];
  spotifyId: string | null;
  spotifyUrl: string;
  spotifyEmbedUrl: string | null;
  wikipediaUrl: string | null;
  globalReviewsUrl: string | null;
  otherLinks: AlbumExternalLinks;
  globalRating: number | null;
  remoteRating: number | null;
  remoteDidNotListen: boolean;
  remoteReview: string;
  revealedAlbum: boolean;
  localRating: number | null;
  localDidNotListen: boolean;
  localReview: string;
  listened: boolean;
  localUpdatedAt: string | null;
  syncedAt: string;
  // Derived / reconciled fields
  effectiveRating: number | null;
  effectiveReview: string;
  effectiveDidNotListen: boolean;
  ratingSource: AlbumRatingSource;
  needsRemoteSubmit: boolean;
  isPendingRating: boolean;
}

export interface MusicSyncLogDTO {
  id: string;
  projectSlug: string;
  syncedAt: string;
  status: "ok" | "error";
  albumsReceived: number;
  albumsUpserted: number;
  currentAlbumUuid: string | null;
  errorMessage: string | null;
}

export interface MusicProjectConfig {
  projectSlug: string;
  projectPageUrl: string;
  shareableUrl: string | null;
  groupSlug: string | null;
  lastSyncAt: string | null;
}

export interface MusicSyncResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  projectSlug: string;
  syncedAt: string;
  albumsReceived: number;
  albumsUpserted: number;
  currentAlbumUuid: string | null;
  error?: string;
}

export interface MusicRatingDistributionItem {
  stars: 1 | 2 | 3 | 4 | 5;
  count: number;
  pct: number;
}

export interface MusicFacetStat {
  key: string;
  label: string;
  count: number;
  ratedCount: number;
  avgRating: number | null;
}

export interface MusicDisagreementItem {
  id: string;
  date: string;
  albumName: string;
  artist: string;
  coverThumbUrl: string | null;
  spotifyUrl: string;
  personalRating: number;
  globalRating: number;
  diff: number; // personal - global
}

export interface MusicAnalytics {
  totalAlbums: number;
  totalCatalogSize: number;
  progressPct: number;
  ratedCount: number;
  remoteRatedCount: number;
  localDraftCount: number;
  pendingCount: number;
  listenedCount: number;
  didNotListenCount: number;
  withReviewCount: number;
  avgPersonalRating: number | null;
  avgGlobalRating: number | null;
  avgDiffVsGlobal: number | null;
  estimatedCompletionDate: string | null;
  ratingDistribution: MusicRatingDistributionItem[];
  byDecade: MusicFacetStat[];
  topGenres: MusicFacetStat[];
  topOrigins: MusicFacetStat[];
  lovedMoreThanWorld: MusicDisagreementItem[];
  likedLessThanWorld: MusicDisagreementItem[];
}

export interface HubMusicSnapshot {
  config: MusicProjectConfig;
  todayAlbum: DailyAlbumDTO | null;
  totalAlbums: number;
  totalCatalogSize: number;
  pendingCount: number;
  localDraftCount: number;
  avgPersonalRating: number | null;
}

export interface MusicDashboardData {
  todayIso: string;
  config: MusicProjectConfig;
  todayAlbum: DailyAlbumDTO | null;
  pendingAlbums: DailyAlbumDTO[];
  localDraftAlbums: DailyAlbumDTO[];
  albums: DailyAlbumDTO[];
  analytics: MusicAnalytics;
  syncLogs: MusicSyncLogDTO[];
}

/**
 * Future-proof adapter interface if 1001albumsgenerator ever introduces an official
 * authenticated POST endpoint for ratings/reviews.
 */
export interface MusicRatingSyncAdapter {
  readonly supportsRemoteWrite: boolean;
  submitRating?: (input: {
    projectSlug: string;
    generatedAlbumId: string;
    rating: number | "did-not-listen";
    review?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}
