import type { BujoDayViewData } from "./types";

export interface CachedBujoDayEntry {
  data: BujoDayViewData;
  stale: boolean;
  cachedAt: number;
}

/**
 * Pure cache helpers guaranteeing cross-day integrity:
 * - Mutating day D can affect rolledOverTasks / yesterdayNote / annualCommitments
 *   on other days, so all other cached entries MUST be marked stale before
 *   switching away.
 */
export function setFreshDayCacheEntry(
  cache: Map<string, CachedBujoDayEntry>,
  data: BujoDayViewData,
  nowMs = Date.now()
): void {
  cache.set(data.date, {
    data,
    stale: false,
    cachedAt: nowMs,
  });
}

export function markOtherCachedDaysStale(
  cache: Map<string, CachedBujoDayEntry>,
  activeDate: string
): void {
  for (const [dateKey, entry] of cache.entries()) {
    if (dateKey !== activeDate && !entry.stale) {
      cache.set(dateKey, { ...entry, stale: true });
    }
  }
}

export function invalidateAllOtherAndRemoveDate(
  cache: Map<string, CachedBujoDayEntry>,
  targetDate: string
): void {
  cache.delete(targetDate);
  markOtherCachedDaysStale(cache, targetDate);
}

export function getReusableCachedDay(
  cache: Map<string, CachedBujoDayEntry>,
  targetDate: string,
  maxAgeMs = 180_000,
  nowMs = Date.now()
): BujoDayViewData | null {
  const entry = cache.get(targetDate);
  if (!entry || entry.stale) return null;
  if (nowMs - entry.cachedAt > maxAgeMs) return null;
  return entry.data;
}
