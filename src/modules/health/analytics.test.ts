import { describe, expect, it } from "vitest";
import {
  computeAcwr,
  computeHealthAnalytics,
  consolidateDaySleeps,
  getExerciseIntensityWeight,
  type HealthAnalyticsExerciseRow,
  type HealthAnalyticsSleepRow,
} from "./analytics";

describe("health analytics (RN-25, RN-31)", () => {
  it("merges fragmented night blocks (<=90m gap) and separates daytime naps (<180m)", () => {
    const rows: HealthAnalyticsSleepRow[] = [
      {
        uid: "s1",
        date: "2026-11-25",
        startTime: "2026-11-25T02:00:00Z", // 23:00 SP
        endTime: "2026-11-25T05:30:00Z",
        durationMinutes: 210,
        sleepScore: 76,
        isManualOverride: false,
      },
      {
        uid: "s2",
        date: "2026-11-25",
        startTime: "2026-11-25T06:15:00Z", // 45m gap <= 90m
        endTime: "2026-11-25T10:15:00Z",
        durationMinutes: 240,
        sleepScore: 84,
        isManualOverride: false,
      },
      {
        uid: "nap",
        date: "2026-11-25",
        startTime: "2026-11-25T17:00:00Z", // 14:00 SP
        endTime: "2026-11-25T17:40:00Z",
        durationMinutes: 40,
        sleepScore: null,
        isManualOverride: false,
      },
    ];

    const c = consolidateDaySleeps(rows, "America/Sao_Paulo");
    expect(c?.mainSleep?.durationMinutes).toBe(450);
    expect(c?.mainSleep?.fragmentsCount).toBe(2);
    expect(c?.mainSleep?.sleepScore).toBe(84);
    expect(c?.napMinutes).toBe(40);
    expect(c?.total24hMinutes).toBe(490);
  });

  it("enforces >= 21d history guardrail and RN-31 intensity weights for ACWR", () => {
    expect(getExerciseIntensityWeight("RUNNING")).toBe(1.4);
    expect(getExerciseIntensityWeight("Stationary Biking")).toBe(1.4);
    expect(getExerciseIntensityWeight("WEIGHT_TRAINING")).toBe(1.0);
    expect(getExerciseIntensityWeight("WALKING")).toBe(0.5);

    const shortHistory: HealthAnalyticsExerciseRow[] = [
      {
        uid: "e1",
        date: "2026-11-25",
        exerciseType: "RUNNING",
        startTime: "2026-11-25T10:00:00Z",
        endTime: "2026-11-25T11:00:00Z",
        durationMinutes: 60,
        caloriesKcal: 500,
        distanceMeters: 10000,
        isManualOverride: false,
      },
    ];
    const insuff = computeAcwr(shortHistory, "2026-12-01");
    expect(insuff.available).toBe(false);
    expect(insuff.status).toBe("insufficient");

    // 28 days of history: light baseline early, heavy spike in last 7 days -> risk (>1.5)
    const exercises: HealthAnalyticsExerciseRow[] = [
      { uid: "c1", date: "2026-11-05", exerciseType: "WALKING", startTime: "2026-11-05T10:00:00Z", endTime: "2026-11-05T10:40:00Z", durationMinutes: 40, caloriesKcal: 150, distanceMeters: 3000, isManualOverride: false },
      { uid: "c2", date: "2026-11-12", exerciseType: "WALKING", startTime: "2026-11-12T10:00:00Z", endTime: "2026-11-12T10:40:00Z", durationMinutes: 40, caloriesKcal: 150, distanceMeters: 3000, isManualOverride: false },
      { uid: "c3", date: "2026-11-19", exerciseType: "WALKING", startTime: "2026-11-19T10:00:00Z", endTime: "2026-11-19T10:40:00Z", durationMinutes: 40, caloriesKcal: 150, distanceMeters: 3000, isManualOverride: false },
      { uid: "a1", date: "2026-11-28", exerciseType: "RUNNING", startTime: "2026-11-28T10:00:00Z", endTime: "2026-11-28T11:00:00Z", durationMinutes: 60, caloriesKcal: 600, distanceMeters: 10000, isManualOverride: false },
      { uid: "a2", date: "2026-11-30", exerciseType: "RUNNING", startTime: "2026-11-30T10:00:00Z", endTime: "2026-11-30T11:00:00Z", durationMinutes: 60, caloriesKcal: 600, distanceMeters: 10000, isManualOverride: false },
    ];
    const risk = computeAcwr(exercises, "2026-12-01");
    expect(risk.available).toBe(true);
    expect(risk.status).toBe("risk");
    expect(risk.ratio!).toBeGreaterThan(1.5);
  });

  it("computes social jetlag alert and sync stale alert in full health report", () => {
    const sleeps: HealthAnalyticsSleepRow[] = [
      // Weekday: 23:00 - 06:30 SP (midpoint ~02:45)
      { uid: "w1", date: "2026-11-25", startTime: "2026-11-25T02:00:00Z", endTime: "2026-11-25T09:30:00Z", durationMinutes: 450, sleepScore: 82, isManualOverride: false },
      { uid: "w2", date: "2026-11-26", startTime: "2026-11-26T02:00:00Z", endTime: "2026-11-26T09:30:00Z", durationMinutes: 450, sleepScore: 80, isManualOverride: false },
      // Weekend: 01:30 - 09:00 SP (midpoint ~05:15 -> +150 min jetlag > 90m critical)
      { uid: "we1", date: "2026-11-28", startTime: "2026-11-28T04:30:00Z", endTime: "2026-11-28T12:00:00Z", durationMinutes: 450, sleepScore: 78, isManualOverride: false },
      { uid: "we2", date: "2026-11-29", startTime: "2026-11-29T04:30:00Z", endTime: "2026-11-29T12:00:00Z", durationMinutes: 450, sleepScore: 76, isManualOverride: false },
    ];

    const report = computeHealthAnalytics({
      preset: "7D",
      todayIso: "2026-12-01",
      nowIso: "2026-12-01T20:00:00Z",
      sleeps,
      exercises: [],
      bujoDays: [],
      syncLogs: [],
      timeZone: "America/Sao_Paulo",
    });

    expect(report.circadian.socialJetlag.severity).toBe("critical");
    expect(report.alerts.some((a) => a.id === "social-jetlag")).toBe(true);
    expect(report.alerts.some((a) => a.id === "sync-missing")).toBe(true);
  });
});
