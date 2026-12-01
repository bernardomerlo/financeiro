import { describe, expect, it } from "vitest";
import {
  DEFAULT_HEALTH_GOALS,
  DEFAULT_LIBRARY_GOALS,
  DEFAULT_VITALITY_WEIGHTS,
} from "./config";
import { computeProactiveAlerts } from "./alerts-engine";
import { computeCorrelations } from "./correlations";
import { computeDataHealth } from "./data-health";
import {
  buildUnifiedDataset,
  consolidateDaySleep,
  type RawSleep,
} from "./unified-dataset";
import { computeVitalityScore } from "./vitality-score";

const classify = (type: string): "gym" | "cardio" | "other" => {
  const t = type.toLowerCase();
  if (t.includes("muscul") || t.includes("gym")) return "gym";
  if (t.includes("corr") || t.includes("cardio")) return "cardio";
  return "other";
};

describe("consolidateDaySleep (RN-25)", () => {
  it("merges fragmented nocturnal blocks separated by <= 90 minutes and isolates daytime naps", () => {
    const rows: RawSleep[] = [
      {
        uid: "s1",
        date: "2026-11-20",
        startTime: "2026-11-20T02:00:00Z", // 23:00 Sao Paulo
        endTime: "2026-11-20T05:30:00Z", // 02:30 SP (210m)
        durationMinutes: 210,
        sleepScore: 72,
        isManualOverride: 0,
      },
      {
        uid: "s2",
        date: "2026-11-20",
        startTime: "2026-11-20T06:30:00Z", // 60 min gap <= 90 -> merges
        endTime: "2026-11-20T10:00:00Z", // 07:00 SP (210m)
        durationMinutes: 210,
        sleepScore: 84,
        isManualOverride: 0,
      },
      {
        uid: "nap1",
        date: "2026-11-20",
        startTime: "2026-11-20T17:00:00Z", // 14:00 SP (daytime nap)
        endTime: "2026-11-20T17:30:00Z",
        durationMinutes: 30,
        sleepScore: null,
        isManualOverride: 0,
      },
    ];
    const c = consolidateDaySleep(rows, "America/Sao_Paulo");
    expect(c).not.toBeNull();
    expect(c!.mainMinutes).toBe(420);
    expect(c!.mainScore).toBe(84);
    expect(c!.napMinutes).toBe(30);
    expect(c!.start).toBe("2026-11-20T02:00:00Z");
    expect(c!.end).toBe("2026-11-20T10:00:00Z");
  });
});

describe("buildUnifiedDataset (RN-23 & RN-26)", () => {
  it("aligns workout(D) with sleep(D+1) and books installments on purchaseDate in competence mode", () => {
    const days = buildUnifiedDataset({
      from: "2026-11-10",
      to: "2026-11-11",
      basis: "competence",
      includeSimulations: false,
      transactions: [
        {
          id: "t1",
          date: "2026-11-27",
          purchaseDate: "2026-11-10",
          type: "expense_fixed",
          amount: 200,
          category: "Tech",
          paymentMethod: "credit_card",
          isSimulation: 0,
          isReconciled: 1,
          installmentGroupId: "grp1",
        },
        {
          id: "t2",
          date: "2026-12-27",
          purchaseDate: "2026-11-10",
          type: "expense_fixed",
          amount: 200,
          category: "Tech",
          paymentMethod: "credit_card",
          isSimulation: 0,
          isReconciled: 1,
          installmentGroupId: "grp1",
        },
      ],
      sleeps: [
        {
          uid: "s11",
          date: "2026-11-11", // wake-up on Nov 11 = night after Nov 10
          startTime: "2026-11-11T02:00:00Z",
          endTime: "2026-11-11T10:00:00Z",
          durationMinutes: 460,
          sleepScore: 88,
          isManualOverride: 0,
        },
      ],
      exercises: [
        {
          uid: "e10",
          date: "2026-11-10",
          exerciseType: "Musculação",
          startTime: "2026-11-10T21:00:00Z", // 18:00 SP
          durationMinutes: 60,
          caloriesKcal: 400,
          isManualOverride: 0,
        },
      ],
      bujoDays: [],
      bujoTasks: [],
      notifications: [],
      readingLogs: [{ bookId: "b1", date: "2026-11-10", pagesReadDelta: 25 }],
      ticketNotes: [],
      classifyExercise: classify,
      timeZone: "America/Sao_Paulo",
    });

    const d10 = days.find((d) => d.date === "2026-11-10")!;
    // Whole 2x200 installment group booked on purchaseDate Nov 10
    expect(d10.fixedOut).toBe(400);
    // Workout on Nov 10 sees Nov 11's sleep as sleepNextScore
    expect(d10.didGym).toBe(true);
    expect(d10.sleepNextScore).toBe(88);
    expect(d10.sleepNextMinutes).toBe(460);
    expect(d10.pagesRead).toBe(25);
  });
});

describe("computeVitalityScore (RN-27)", () => {
  it("redistributes absent pillar weight and reduces confidence instead of zeroing absent data", () => {
    const days = buildUnifiedDataset({
      from: "2026-11-25",
      to: "2026-12-01",
      basis: "competence",
      includeSimulations: false,
      transactions: [
        {
          id: "t1",
          date: "2026-11-28",
          purchaseDate: "2026-11-28",
          type: "expense_daily",
          amount: 30,
          category: "Alimentação",
          paymentMethod: "cash",
          isSimulation: 0,
          isReconciled: 1,
          installmentGroupId: null,
        },
      ],
      sleeps: [], // Absent health sync!
      exercises: [],
      bujoDays: [],
      bujoTasks: [],
      notifications: [],
      readingLogs: [],
      ticketNotes: [],
      classifyExercise: classify,
    });

    const res = computeVitalityScore({
      days,
      today: "2026-12-01",
      dailyTarget: 50,
      weights: DEFAULT_VITALITY_WEIGHTS,
      health: DEFAULT_HEALTH_GOALS,
      library: DEFAULT_LIBRARY_GOALS,
      knowledge: { openTickets: 0, forgottenTickets: 0, totalTickets: 0 },
      librarySnapshot: { booksTotal: 0, booksReading: 0 },
      pendingNotifications: 0,
    });

    // Only finance has data → score should be 100 (not dragged down to 25 by absent pillars)
    expect(res.score).toBe(100);
    // Confidence is low because 4 pillars are absent
    expect(res.confidencePct).toBeLessThan(30);
    const healthPillar = res.pillars.find((p) => p.key === "health")!;
    expect(healthPillar.score).toBeNull();
    expect(healthPillar.effectiveWeight).toBe(0);
    const financePillar = res.pillars.find((p) => p.key === "finance")!;
    expect(financePillar.effectiveWeight).toBe(100);
  });
});

describe("correlations, dataHealth & proactiveAlerts", () => {
  it("guards small samples and triggers compound alert on poor sleep + high WIP", () => {
    const days = buildUnifiedDataset({
      from: "2026-11-25",
      to: "2026-12-01",
      basis: "competence",
      includeSimulations: false,
      transactions: [],
      sleeps: ["2026-11-29", "2026-11-30", "2026-12-01"].map((date, idx) => ({
        uid: `s${idx}`,
        date,
        startTime: `${date}T04:00:00Z`,
        endTime: `${date}T09:00:00Z`,
        durationMinutes: 300,
        sleepScore: 60,
        isManualOverride: 0,
      })),
      exercises: [],
      bujoDays: [],
      bujoTasks: [],
      notifications: [],
      readingLogs: [],
      ticketNotes: [],
      classifyExercise: classify,
    });

    const corrs = computeCorrelations(days, DEFAULT_HEALTH_GOALS, "2026-12-01");
    expect(corrs.every((c) => c.reliability === "insufficient")).toBe(true);

    const health = computeDataHealth({
      nowIso: "2026-12-01T16:00:00Z",
      todayIso: "2026-12-01",
      days30: days,
      latestHealthSyncAt: "2026-11-29T10:00:00Z", // > 36h ago -> critical
      emptyHealthSyncsCount: 0,
      latestNotifAt: "2026-12-01T12:00:00Z",
      pendingNotifs: [{ amount: 85.5, createdAt: "2026-11-30T10:00:00Z" }],
      processedWithoutTxCount: 0,
      unreconciledTxCount: 0,
      totalExpenseCount: 10,
      untaggedExpenseCount: 3, // 30% > 15%
      legacyDailyOverridesCount: 0,
      sleepsTotal: 3,
      sleepsManual: 0,
      exercisesTotal: 0,
      exercisesManual: 0,
      bujoDaysTotal: 0,
      bujoManualOverrides: 0,
      brokenEntityLinksCount: 1,
      orphanNotesCount: 2,
      orphanAssetsCount: 1,
      orphanAssetsBytes: 2_097_152,
      stagnantBooksCount: 1,
      ftsNotesDiffCount: 0,
    });

    expect(health.overallSeverity).toBe("critical");
    expect(health.reconciliation.pendingNotificationsAmount).toBe(85.5);
    expect(health.reconciliation.untaggedExpensePct).toBe(30);

    const alerts = computeProactiveAlerts({
      days30: days,
      today: "2026-12-01",
      dailyTarget: 50,
      healthGoals: DEFAULT_HEALTH_GOALS,
      dataHealth: health,
      zombieTasksCount: 2,
      openTicketsCount: 5,
      forgottenTicketsCount: 1,
      stagnantBooksCount: 1,
    });

    expect(alerts[0].id).toBe("compound-sleep-wip");
    expect(alerts.some((a) => a.id === "health-sync-stale")).toBe(true);
    expect(alerts.some((a) => a.id === "macrodroid-pending")).toBe(true);
    expect(alerts.some((a) => a.id === "bujo-zombie-tasks")).toBe(true);
  });
});
