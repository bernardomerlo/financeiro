import { describe, expect, it } from "vitest";
import {
  classifyReliability,
  compareGroups,
  guardedSpearman,
  iqr,
  median,
  percentile,
  spearman,
  trimmedMean,
  zScore,
} from "./statistics";
import {
  addDays,
  businessDaysBetween,
  isoWeekKey,
  previousPeriod,
  resolvePeriod,
  startOfIsoWeek,
} from "./period";
import {
  DEFAULT_HEALTH_GOALS,
  normalizeVitalityWeights,
  parseHealthGoals,
  parseTagBudgets,
  parseVitalityWeights,
} from "./config";

describe("statistics", () => {
  it("computes median, percentile and IQR", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(percentile([1, 2, 3, 4, 5], 85)).toBeCloseTo(4.4);
    expect(iqr([1, 2, 3, 4, 5])).toEqual({ q1: 2, q3: 4, iqr: 2 });
    expect(median([])).toBeNull();
  });

  it("trimmed mean protects against outliers", () => {
    const vals = [10, 11, 12, 10, 11, 12, 10, 11, 12, 1000];
    expect(trimmedMean(vals, 0.1)).toBeLessThan(20);
  });

  it("spearman handles monotonic relation and ties", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 1000])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1);
    expect(spearman([1, 1, 1], [1, 2, 3])).toBeNull();
  });

  it("applies the 3-tier reliability ruler (n<7 / 7-13 / >=14)", () => {
    expect(classifyReliability(6)).toBe("insufficient");
    expect(classifyReliability(7)).toBe("initial");
    expect(classifyReliability(13)).toBe("initial");
    expect(classifyReliability(14)).toBe("full");

    const few = guardedSpearman([1, 2, 3], [3, 2, 1]);
    expect(few.rho).toBeNull();
    expect(few.missingForSignal).toBe(4);

    const xs = Array.from({ length: 14 }, (_, i) => i);
    const full = guardedSpearman(xs, xs);
    expect(full.reliability).toBe("full");
    expect(full.rho).toBeCloseTo(1);
  });

  it("requires minimum bucket size when comparing groups", () => {
    const weak = compareGroups([10, 12, 11, 13, 9, 10, 11, 12, 10, 11, 12, 13, 10], [30]);
    expect(weak.reliability).toBe("insufficient");
    expect(weak.deltaMedian).toBeNull();

    const initial = compareGroups([10, 12, 11], [20, 22, 21]);
    expect(initial.reliability).toBe("initial");

    const full = compareGroups([10, 10, 10, 10, 10], [20, 20, 20, 20, 20]);
    expect(full.reliability).toBe("full");
    expect(full.deltaMedian).toBe(10);
    expect(full.deltaPct).toBe(100);
  });

  it("z-score returns null for flat baseline", () => {
    expect(zScore(5, [1, 1, 1, 1])).toBeNull();
    expect(zScore(10, [1, 2, 3, 4, 5])).toBeGreaterThan(2);
  });
});

describe("period", () => {
  it("resolves presets and previous period with same length", () => {
    const p = resolvePeriod("7D", "2026-12-01");
    expect(p.from).toBe("2026-11-25");
    expect(p.to).toBe("2026-12-01");
    const prev = previousPeriod(p);
    expect(prev.to).toBe("2026-11-24");
    expect(prev.from).toBe("2026-11-18");
  });

  it("computes ISO weeks (Monday based)", () => {
    expect(startOfIsoWeek("2026-12-01")).toBe("2026-11-30"); // Tuesday → Monday
    expect(startOfIsoWeek("2026-11-29")).toBe("2026-11-23"); // Sunday
    expect(isoWeekKey("2026-12-01")).toBe("2026-W49");
    expect(isoWeekKey("2027-01-01")).toBe("2026-W53");
  });

  it("counts business days excluding weekends", () => {
    // Fri 2026-11-27 → Tue 2026-12-01 : Mon(30) + Tue(1) = 2
    expect(businessDaysBetween("2026-11-27", "2026-12-01")).toBe(2);
    expect(businessDaysBetween("2026-12-01", "2026-12-01")).toBe(0);
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
});

describe("config", () => {
  it("falls back to defaults on invalid JSON and merges partials", () => {
    expect(parseHealthGoals("nope")).toEqual(DEFAULT_HEALTH_GOALS);
    expect(parseHealthGoals('{"gymPerWeek":5,"cardioPerWeek":-1}').gymPerWeek).toBe(5);
    expect(parseHealthGoals('{"gymPerWeek":5,"cardioPerWeek":-1}').cardioPerWeek).toBe(3);
  });

  it("normalizes vitality weights to 100", () => {
    const w = normalizeVitalityWeights({
      finance: 50,
      health: 50,
      bujo: 0,
      library: 0,
      knowledge: 0,
    });
    expect(w.finance + w.health + w.bujo + w.library + w.knowledge).toBeCloseTo(100);
    const parsed = parseVitalityWeights(undefined);
    expect(parsed.finance).toBe(25);
  });

  it("sanitizes tag budgets", () => {
    const b = parseTagBudgets(
      '{"Mercado":{"monthlyLimit":800,"essentiality":"essential"},"X":{"monthlyLimit":-5,"essentiality":"bad"}}'
    );
    expect(b.Mercado).toEqual({ monthlyLimit: 800, essentiality: "essential" });
    expect(b.X).toEqual({});
  });
});
