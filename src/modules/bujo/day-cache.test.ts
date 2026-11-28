import { describe, expect, it } from "vitest";
import {
  getReusableCachedDay,
  invalidateAllOtherAndRemoveDate,
  markOtherCachedDaysStale,
  setFreshDayCacheEntry,
  type CachedBujoDayEntry,
} from "./day-cache";
import type { BujoDayViewData } from "./types";

function makeDay(date: string, todayNote = ""): BujoDayViewData {
  return {
    date,
    prevDate: date,
    nextDate: date,
    yearMonth: date.slice(0, 7),
    year: Number(date.slice(0, 4)),
    todayNote,
    yesterdayNote: "",
    yesterdayNoteFromPreviousDay: false,
    gym: { value: false, source: "auto", autoValue: false },
    cardio: { value: false, source: "auto", autoValue: false },
    vitamin: false,
    reading: { value: false, source: "auto", autoValue: false },
    sleep: { minutes: null, score: null, source: "none" },
    sleepRecords: [],
    exerciseRecords: [],
    readingRecords: [],
    dayTasks: [],
    rolledOverTasks: [],
    annualCommitments: [],
    financeSummary: {
      date,
      dailySpent: 0,
      fixedOut: 0,
      income: 0,
      dailyTarget: 50,
      transactionCount: 0,
    },
    outgoingLinks: [],
    backlinks: [],
  };
}

describe("BuJo client day cache integrity", () => {
  it("returns fresh cached entries and marks other days stale on mutation", () => {
    const cache = new Map<string, CachedBujoDayEntry>();
    setFreshDayCacheEntry(cache, makeDay("2026-11-27", "Nota 27"), 1000);
    setFreshDayCacheEntry(cache, makeDay("2026-11-28", "Nota 28"), 1000);

    expect(getReusableCachedDay(cache, "2026-11-28", 60_000, 2000)?.todayNote).toBe(
      "Nota 28"
    );

    // Mutating day 27 must invalidate cross-day dependents like day 28
    markOtherCachedDaysStale(cache, "2026-11-27");

    expect(getReusableCachedDay(cache, "2026-11-27", 60_000, 2000)?.todayNote).toBe(
      "Nota 27"
    );
    expect(getReusableCachedDay(cache, "2026-11-28", 60_000, 2000)).toBeNull();
  });

  it("drops target date completely on mutation rollback and respects TTL", () => {
    const cache = new Map<string, CachedBujoDayEntry>();
    setFreshDayCacheEntry(cache, makeDay("2026-11-26"), 1000);
    setFreshDayCacheEntry(cache, makeDay("2026-11-27"), 1000);

    invalidateAllOtherAndRemoveDate(cache, "2026-11-27");
    expect(cache.has("2026-11-27")).toBe(false);
    expect(getReusableCachedDay(cache, "2026-11-26", 60_000, 2000)).toBeNull();

    setFreshDayCacheEntry(cache, makeDay("2026-11-27"), 1000);
    expect(getReusableCachedDay(cache, "2026-11-27", 5000, 7000)).toBeNull();
  });
});
