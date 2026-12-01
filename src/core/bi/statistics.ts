/**
 * Statistical helpers with sample-size guardrails (RN-26).
 * Personal data is small and outlier-prone → median / trimmed mean / Spearman first.
 */

import { BI_THRESHOLDS } from "./config";

export type Reliability = "insufficient" | "initial" | "full";

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function median(values: number[]): number | null {
  return percentile(values, 50);
}

/** Linear-interpolated percentile (p in 0..100). */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

export function stdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const m = mean(values) as number;
  const variance =
    values.reduce((acc, v) => acc + (v - m) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

/** Mean after dropping `trim` fraction from each tail (default 10%). */
export function trimmedMean(values: number[], trim = 0.1): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const cut = Math.floor(sorted.length * trim);
  const slice = sorted.slice(cut, sorted.length - cut);
  return mean(slice.length > 0 ? slice : sorted);
}

export function iqr(values: number[]): { q1: number; q3: number; iqr: number } | null {
  const q1 = percentile(values, 25);
  const q3 = percentile(values, 75);
  if (q1 == null || q3 == null) return null;
  return { q1, q3, iqr: q3 - q1 };
}

/** Z-score of `value` against a baseline sample. null if baseline too small/flat. */
export function zScore(value: number, baseline: number[]): number | null {
  const sd = stdDev(baseline);
  const m = mean(baseline);
  if (sd == null || m == null || sd === 0) return null;
  return (value - m) / sd;
}

function rank(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avg;
    i = j + 1;
  }
  return ranks;
}

export function pearson(xs: number[], ys: number[]): number | null {
  if (xs.length !== ys.length || xs.length < 2) return null;
  const mx = mean(xs) as number;
  const my = mean(ys) as number;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  if (dx === 0 || dy === 0) return null;
  return num / Math.sqrt(dx * dy);
}

/** Spearman rank correlation (robust to outliers). */
export function spearman(xs: number[], ys: number[]): number | null {
  if (xs.length !== ys.length || xs.length < 2) return null;
  return pearson(rank(xs), rank(ys));
}

export function classifyReliability(n: number): Reliability {
  if (n < BI_THRESHOLDS.minSampleSignal) return "insufficient";
  if (n < BI_THRESHOLDS.minSampleFull) return "initial";
  return "full";
}

export interface CorrelationResult {
  n: number;
  reliability: Reliability;
  rho: number | null;
  /** days still needed before the first signal is shown */
  missingForSignal: number;
}

/** Spearman with the 3-tier reliability ruler. rho is hidden when insufficient. */
export function guardedSpearman(xs: number[], ys: number[]): CorrelationResult {
  const n = Math.min(xs.length, ys.length);
  const reliability = classifyReliability(n);
  return {
    n,
    reliability,
    rho:
      reliability === "insufficient"
        ? null
        : spearman(xs.slice(0, n), ys.slice(0, n)),
    missingForSignal: Math.max(0, BI_THRESHOLDS.minSampleSignal - n),
  };
}

export interface GroupComparison {
  reliability: Reliability;
  nA: number;
  nB: number;
  medianA: number | null;
  medianB: number | null;
  /** medianB - medianA */
  deltaMedian: number | null;
  /** deltaMedian / medianA * 100 */
  deltaPct: number | null;
}

/**
 * Compares two buckets (e.g. good vs poor sleep) requiring a minimum per bucket:
 * >=5 each → full, >=3 each → initial signal, else insufficient.
 */
export function compareGroups(a: number[], b: number[]): GroupComparison {
  const minBucket = Math.min(a.length, b.length);
  let reliability: Reliability = "insufficient";
  if (minBucket >= BI_THRESHOLDS.minBucketFull) reliability = "full";
  else if (minBucket >= BI_THRESHOLDS.minBucketSignal) reliability = "initial";

  const medianA = median(a);
  const medianB = median(b);
  const hasDelta = reliability !== "insufficient" && medianA != null && medianB != null;
  const deltaMedian = hasDelta ? (medianB as number) - (medianA as number) : null;
  return {
    reliability,
    nA: a.length,
    nB: b.length,
    medianA,
    medianB,
    deltaMedian,
    deltaPct:
      deltaMedian != null && medianA ? (deltaMedian / Math.abs(medianA)) * 100 : null,
  };
}

export function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function pct(num: number, den: number): number | null {
  return den > 0 ? Math.round((num / den) * 100) : null;
}
