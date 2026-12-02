import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

export const musicDailyAlbums = sqliteTable("music_daily_albums", {
  id: text("id").primaryKey(), // stable: malb_${albumUuid} (or malb_${projectSlug}_${albumUuid})
  projectSlug: text("project_slug").notNull(), // e.g., 'bernamusic'
  date: text("date").notNull(), // 'YYYY-MM-DD' in APP_TIMEZONE (1:1 link to bujo_days.date)
  generatedAlbumId: text("generated_album_id"), // present when in API history[]
  generatedAt: text("generated_at"), // official ISO UTC timestamp from history[]
  isCurrent: integer("is_current").default(0).notNull(), // 1 = active currentAlbum
  albumUuid: text("album_uuid").notNull(),
  albumName: text("album_name").notNull(),
  artist: text("artist").notNull(),
  artistOrigin: text("artist_origin"),
  releaseDate: text("release_date"),
  slug: text("slug"),
  coverUrl: text("cover_url"),
  coverThumbUrl: text("cover_thumb_url"),
  genresJson: text("genres_json").default("[]").notNull(),
  stylesJson: text("styles_json").default("[]").notNull(),
  subGenresJson: text("sub_genres_json").default("[]").notNull(),
  spotifyId: text("spotify_id"),
  spotifyUrl: text("spotify_url"),
  wikipediaUrl: text("wikipedia_url"),
  globalReviewsUrl: text("global_reviews_url"),
  otherLinksJson: text("other_links_json").default("{}").notNull(),
  globalRating: real("global_rating"),
  remoteRating: integer("remote_rating"), // 1..5 or null
  remoteDidNotListen: integer("remote_did_not_listen").default(0).notNull(),
  remoteReview: text("remote_review").default("").notNull(),
  revealedAlbum: integer("revealed_album").default(1).notNull(),
  localRating: integer("local_rating"), // 1..5 or null
  localDidNotListen: integer("local_did_not_listen").default(0).notNull(),
  localReview: text("local_review").default("").notNull(),
  listened: integer("listened").default(0).notNull(), // 0 | 1
  localUpdatedAt: text("local_updated_at"),
  syncedAt: text("synced_at").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const musicSyncLogs = sqliteTable("music_sync_logs", {
  id: text("id").primaryKey(),
  projectSlug: text("project_slug").notNull(),
  syncedAt: text("synced_at").notNull(),
  status: text("status").notNull(), // 'ok' | 'error'
  albumsReceived: integer("albums_received").default(0).notNull(),
  albumsUpserted: integer("albums_upserted").default(0).notNull(),
  currentAlbumUuid: text("current_album_uuid"),
  errorMessage: text("error_message"),
  createdAt: text("created_at").notNull(),
});
