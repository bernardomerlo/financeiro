import { describe, expect, it } from "vitest";
import {
  buildReconciledAlbumRows,
  buildSpotifyAlbumUrl,
  formatIsoTimestampToLocalDate,
  mapDbRowToDailyAlbumDTO,
  normalizeProjectSlug,
  parseRemoteRating,
  pickAlbumCovers,
  type MusicAlbumSelectRow,
} from "./client";
import type { Raw1001ProjectPayload } from "./types";

function makeExistingRow(
  overrides: Partial<MusicAlbumSelectRow>
): MusicAlbumSelectRow {
  return {
    id: "malb_uuid-1",
    projectSlug: "bernamusic",
    date: "2026-12-01",
    generatedAlbumId: null,
    generatedAt: null,
    isCurrent: 1,
    albumUuid: "uuid-1",
    albumName: "Broken English",
    artist: "Marianne Faithfull",
    artistOrigin: "uk",
    releaseDate: "1979",
    slug: "broken-english",
    coverUrl: "https://i.scdn.co/image/640",
    coverThumbUrl: "https://i.scdn.co/image/300",
    genresJson: '["rock"]',
    stylesJson: '["new-wave"]',
    subGenresJson: "[]",
    spotifyId: "abc123",
    spotifyUrl: "https://open.spotify.com/album/abc123",
    wikipediaUrl: null,
    globalReviewsUrl: null,
    otherLinksJson: "{}",
    globalRating: null,
    remoteRating: null,
    remoteDidNotListen: 0,
    remoteReview: "",
    revealedAlbum: 1,
    localRating: 4,
    localDidNotListen: 0,
    localReview: "Excelente produção pós-punk",
    listened: 1,
    localUpdatedAt: "2026-12-01T21:00:00.000Z",
    syncedAt: "2026-12-01T12:00:00.000Z",
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-01T21:00:00.000Z",
    ...overrides,
  };
}

describe("music/client", () => {
  it("normalizes project slugs and full 1001albumsgenerator URLs", () => {
    expect(normalizeProjectSlug("bernamusic")).toBe("bernamusic");
    expect(
      normalizeProjectSlug("https://1001albumsgenerator.com/bernamusic")
    ).toBe("bernamusic");
    expect(
      normalizeProjectSlug(
        "https://1001albumsgenerator.com/api/v1/projects/bernamusic/"
      )
    ).toBe("bernamusic");
    expect(normalizeProjectSlug("")).toBe("bernamusic");
  });

  it("builds direct Spotify album links and search fallbacks", () => {
    expect(
      buildSpotifyAlbumUrl("5ShmAjEGEkWROooVfA0Amb", "Siouxsie", "Juju")
    ).toBe("https://open.spotify.com/album/5ShmAjEGEkWROooVfA0Amb");
    expect(buildSpotifyAlbumUrl(null, "Miles Davis", "Kind of Blue")).toBe(
      "https://open.spotify.com/search/Miles%20Davis%20Kind%20of%20Blue"
    );
  });

  it("converts 03:00Z and 04:00Z generation timestamps accurately to BRT dates", () => {
    expect(
      formatIsoTimestampToLocalDate(
        "2026-08-19T03:00:11.410Z",
        "America/Sao_Paulo"
      )
    ).toBe("2026-08-19");
    expect(
      formatIsoTimestampToLocalDate(
        "2026-12-01T04:00:11.470Z",
        "America/Sao_Paulo"
      )
    ).toBe("2026-12-01");
  });

  it("picks highest resolution cover and medium thumbnail", () => {
    const covers = pickAlbumCovers([
      { url: "https://i.scdn.co/64", width: 64, height: 64 },
      { url: "https://i.scdn.co/640", width: 640, height: 640 },
      { url: "https://i.scdn.co/300", width: 300, height: 300 },
    ]);
    expect(covers.coverUrl).toBe("https://i.scdn.co/640");
    expect(covers.coverThumbUrl).toBe("https://i.scdn.co/300");
  });

  it("parses numeric ratings, did-not-listen and unrated values safely", () => {
    expect(parseRemoteRating(5)).toEqual({ rating: 5, didNotListen: false });
    expect(parseRemoteRating("3")).toEqual({ rating: 3, didNotListen: false });
    expect(parseRemoteRating("did-not-listen")).toEqual({
      rating: null,
      didNotListen: true,
    });
    expect(parseRemoteRating(undefined)).toEqual({
      rating: null,
      didNotListen: false,
    });
  });

  it("reconciles history + currentAlbum and preserves local rating/review on promotion", () => {
    const existingYesterday = makeExistingRow({
      id: "malb_uuid-yesterday",
      albumUuid: "uuid-yesterday",
      date: "2026-12-01",
      isCurrent: 1,
      localRating: 4,
      localReview: "Muito bom no fone",
      listened: 1,
    });

    const payload: Raw1001ProjectPayload = {
      name: "bernamusic",
      currentAlbum: {
        uuid: "uuid-today",
        name: "Juju",
        artist: "Siouxsie And The Banshees",
        artistOrigin: "uk",
        releaseDate: "1981",
        genres: ["rock", "punk"],
        styles: ["post-punk"],
        images: [{ url: "https://i.scdn.co/juju-640", width: 640 }],
        spotifyId: "5ShmAjEGEkWROooVfA0Amb",
      },
      history: [
        {
          generatedAlbumId: "gen-yesterday",
          generatedAt: "2026-12-01T04:00:11.470Z",
          globalRating: 2.9,
          review: "",
          album: {
            uuid: "uuid-yesterday",
            name: "Broken English",
            artist: "Marianne Faithfull",
            releaseDate: "1979",
            spotifyId: "spotify-broken",
            images: [{ url: "https://i.scdn.co/be-640", width: 640 }],
          },
        },
      ],
    };

    const result = buildReconciledAlbumRows({
      projectSlug: "bernamusic",
      payload,
      existingRows: [existingYesterday],
      now: new Date("2026-12-02T14:00:00.000Z"), // 11:00 BRT
      timeZone: "America/Sao_Paulo",
    });

    expect(result.albumsReceived).toBe(2);
    expect(result.currentAlbumUuid).toBe("uuid-today");

    const promoted = result.rowsToUpsert.find(
      (r) => r.albumUuid === "uuid-yesterday"
    );
    expect(promoted).toBeDefined();
    expect(promoted?.isCurrent).toBe(0);
    expect(promoted?.generatedAlbumId).toBe("gen-yesterday");
    expect(promoted?.date).toBe("2026-12-01");
    expect(promoted?.localRating).toBe(4);
    expect(promoted?.localReview).toBe("Muito bom no fone");
    expect(promoted?.listened).toBe(1);

    const todayRow = result.rowsToUpsert.find(
      (r) => r.albumUuid === "uuid-today"
    );
    expect(todayRow?.isCurrent).toBe(1);
    expect(todayRow?.date).toBe("2026-12-02");
    expect(todayRow?.spotifyUrl).toBe(
      "https://open.spotify.com/album/5ShmAjEGEkWROooVfA0Amb"
    );
  });

  it("keeps original date for paused currentAlbum and handles 00:30 BRT rollover window", () => {
    const pausedExisting = makeExistingRow({
      albumUuid: "uuid-paused",
      date: "2026-11-28",
      isCurrent: 1,
    });

    const payloadPaused: Raw1001ProjectPayload = {
      currentAlbum: {
        uuid: "uuid-paused",
        name: "Same Album",
        artist: "Same Artist",
      },
      history: [],
    };

    const resPaused = buildReconciledAlbumRows({
      projectSlug: "bernamusic",
      payload: payloadPaused,
      existingRows: [pausedExisting],
      now: new Date("2026-12-02T15:00:00.000Z"),
      timeZone: "America/Sao_Paulo",
    });
    expect(resPaused.rowsToUpsert[0]?.date).toBe("2026-11-28");

    // Early morning 00:30 BRT (= 03:30Z) before 04:00Z generator rollover:
    // latest history is 2026-11-30, so brand-new currentAlbum belongs to 2026-12-01
    const payloadEarlyMorning: Raw1001ProjectPayload = {
      currentAlbum: {
        uuid: "uuid-new",
        name: "Yesterday Unrolled",
        artist: "Artist",
      },
      history: [
        {
          generatedAlbumId: "gen-nov30",
          generatedAt: "2026-11-30T04:00:10.000Z",
          album: {
            uuid: "uuid-nov30",
            name: "Nov 30 Album",
            artist: "Artist",
          },
        },
      ],
    };

    const resEarly = buildReconciledAlbumRows({
      projectSlug: "bernamusic",
      payload: payloadEarlyMorning,
      existingRows: [],
      now: new Date("2026-12-02T03:30:00.000Z"), // 00:30 BRT on Dec 2
      timeZone: "America/Sao_Paulo",
    });
    const newCurrent = resEarly.rowsToUpsert.find(
      (r) => r.albumUuid === "uuid-new"
    );
    expect(newCurrent?.date).toBe("2026-12-01");
  });

  it("maps DTO effective rating source and needsRemoteSubmit accurately", () => {
    const localOnly = mapDbRowToDailyAlbumDTO(
      makeExistingRow({
        remoteRating: null,
        remoteReview: "",
        localRating: 4,
        localReview: "Rascunho meu",
      }),
      76
    );
    expect(localOnly.effectiveRating).toBe(4);
    expect(localOnly.ratingSource).toBe("local");
    expect(localOnly.needsRemoteSubmit).toBe(true);
    expect(localOnly.isPendingRating).toBe(false);

    const syncedRemote = mapDbRowToDailyAlbumDTO(
      makeExistingRow({
        remoteRating: 5,
        remoteReview: "Nota oficial 1001",
        localRating: 4,
        localReview: "Rascunho antigo",
      }),
      75
    );
    expect(syncedRemote.effectiveRating).toBe(5);
    expect(syncedRemote.effectiveReview).toBe("Nota oficial 1001");
    expect(syncedRemote.ratingSource).toBe("remote");
    expect(syncedRemote.needsRemoteSubmit).toBe(false);
  });
});
