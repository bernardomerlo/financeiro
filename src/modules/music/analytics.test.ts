import { describe, expect, it } from "vitest";
import { computeMusicAnalytics } from "./analytics";
import type { DailyAlbumDTO } from "./types";

function makeAlbumDto(overrides: Partial<DailyAlbumDTO>): DailyAlbumDTO {
  return {
    id: "malb_1",
    projectSlug: "bernamusic",
    projectPageUrl: "https://1001albumsgenerator.com/bernamusic",
    date: "2026-11-01",
    dayNumber: 1,
    generatedAlbumId: "gen_1",
    generatedAt: "2026-11-01T04:00:00.000Z",
    isCurrent: false,
    albumUuid: "uuid_1",
    albumName: "Album Test",
    artist: "Artist Test",
    artistOrigin: "uk",
    releaseDate: "1979",
    slug: "album-test",
    coverUrl: null,
    coverThumbUrl: null,
    genres: ["rock", "punk"],
    styles: ["post-punk"],
    subGenres: [],
    spotifyId: "sp1",
    spotifyUrl: "https://open.spotify.com/album/sp1",
    spotifyEmbedUrl: "https://open.spotify.com/embed/album/sp1?utm_source=generator",
    wikipediaUrl: null,
    globalReviewsUrl: null,
    otherLinks: {},
    globalRating: 3.5,
    remoteRating: 4,
    remoteDidNotListen: false,
    remoteReview: "Ótimo",
    revealedAlbum: true,
    localRating: null,
    localDidNotListen: false,
    localReview: "",
    listened: true,
    localUpdatedAt: null,
    syncedAt: "2026-12-02T10:00:00.000Z",
    effectiveRating: 4,
    effectiveReview: "Ótimo",
    effectiveDidNotListen: false,
    ratingSource: "remote",
    needsRemoteSubmit: false,
    isPendingRating: false,
    ...overrides,
  };
}

describe("music/analytics", () => {
  it("computes distributions, global disagreements, decades, genres, and pace ETA", () => {
    const albums: DailyAlbumDTO[] = [
      makeAlbumDto({
        id: "malb_1",
        date: "2026-11-29",
        albumName: "Loved Gem",
        releaseDate: "1979",
        genres: ["rock"],
        artistOrigin: "uk",
        globalRating: 2.8,
        remoteRating: 5,
        effectiveRating: 5,
      }),
      makeAlbumDto({
        id: "malb_2",
        date: "2026-11-30",
        albumName: "Not For Me",
        releaseDate: "1971",
        genres: ["folk", "rock"],
        artistOrigin: "us",
        globalRating: 4.1,
        remoteRating: 1,
        effectiveRating: 1,
      }),
      makeAlbumDto({
        id: "malb_3",
        date: "2026-12-01",
        albumName: "Local Draft",
        releaseDate: "1981",
        genres: ["punk"],
        artistOrigin: "uk",
        globalRating: 3.3,
        remoteRating: null,
        localRating: 4,
        effectiveRating: 4,
        ratingSource: "local",
        needsRemoteSubmit: true,
      }),
      makeAlbumDto({
        id: "malb_4",
        date: "2026-12-02",
        albumName: "Unrated Today",
        releaseDate: "1994",
        genres: ["rock"],
        artistOrigin: "us",
        isCurrent: true,
        globalRating: null,
        remoteRating: null,
        effectiveRating: null,
        effectiveReview: "",
        ratingSource: "none",
        listened: false,
        isPendingRating: true,
      }),
    ];

    const stats = computeMusicAnalytics(albums, "2026-12-02");

    expect(stats.totalAlbums).toBe(4);
    expect(stats.ratedCount).toBe(3);
    expect(stats.remoteRatedCount).toBe(2);
    expect(stats.localDraftCount).toBe(1);
    expect(stats.pendingCount).toBe(1);
    expect(stats.avgPersonalRating).toBe(3.33);
    expect(stats.avgGlobalRating).toBe(3.4);
    expect(stats.lovedMoreThanWorld[0]?.albumName).toBe("Loved Gem");
    expect(stats.lovedMoreThanWorld[0]?.diff).toBe(2.2);
    expect(stats.likedLessThanWorld[0]?.albumName).toBe("Not For Me");
    expect(stats.likedLessThanWorld[0]?.diff).toBe(-3.1);
    expect(stats.topGenres[0]?.key).toBe("rock");
    expect(stats.topGenres[0]?.count).toBe(3);
    expect(stats.byDecade.map((d) => d.key)).toEqual(["1970s", "1980s", "1990s"]);
    expect(stats.estimatedCompletionDate).toBeTruthy();
  });
});
