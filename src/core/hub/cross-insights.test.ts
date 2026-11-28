import { describe, expect, it } from "vitest";
import { computeCrossInsightsReport } from "./cross-insights";
import type { TransactionRecord } from "@/lib/cashflow-engine";

function makeTx(
  partial: Partial<TransactionRecord> & Pick<TransactionRecord, "id" | "date" | "type" | "amount">
): TransactionRecord {
  return {
    description: null,
    category: "Alimentação",
    paymentMethod: "cash",
    purchaseDate: null,
    isSimulation: false,
    isReconciled: true,
    installmentCurrent: null,
    installmentTotal: null,
    installmentGroupId: null,
    recurringRuleId: null,
    ...partial,
  };
}

describe("computeCrossInsightsReport", () => {
  it("correlates sleep quality, workouts, BuJo habits, notifications, and real finance spends while excluding simulations", () => {
    const report = computeCrossInsightsReport({
      referenceToday: "2026-11-28",
      dailySpendingTarget: 50,
      transactions: [
        makeTx({
          id: "tx1",
          date: "2026-11-26",
          type: "expense_daily",
          amount: 30,
          category: "Alimentação",
        }),
        makeTx({
          id: "tx2",
          date: "2026-11-27",
          type: "expense_daily",
          amount: 80,
          category: "Lazer",
        }),
        makeTx({
          id: "tx3",
          date: "2026-11-28",
          type: "expense_fixed",
          amount: 200,
          category: "Moradia",
        }),
        makeTx({
          id: "tx-sim",
          date: "2026-11-26",
          type: "expense_daily",
          amount: 999,
          isSimulation: true,
        }),
      ],
      recurringRules: [],
      payload: {
        sleeps: [
          { date: "2026-11-26", durationMinutes: 480, sleepScore: 88 },
          { date: "2026-11-27", durationMinutes: 340, sleepScore: 62 },
        ],
        exercises: [
          {
            date: "2026-11-26",
            exerciseType: "WEIGHT_MACHINE",
            durationMinutes: 60,
            caloriesKcal: 420,
            distanceMeters: null,
          },
        ],
        bujoDays: [
          {
            date: "2026-11-26",
            gymOverride: null,
            cardioOverride: 1,
            vitamin: 1,
            readingOverride: 1,
            todayNote: "Treino ótimo e foco alto",
          },
          {
            date: "2026-11-27",
            gymOverride: null,
            cardioOverride: null,
            vitamin: 0,
            readingOverride: 0,
            todayNote: "",
          },
        ],
        bujoTasks: [
          {
            id: "t1",
            date: "2026-11-26",
            status: "done",
            source: "daily",
            title: "Revisar PR",
            parentId: null,
          },
          {
            id: "g1",
            date: null,
            status: "done",
            source: "goal",
            title: "Ler 10 livros",
            parentId: null,
          },
        ],
        notifications: [
          {
            id: "n1",
            status: "pending",
            detectedType: "outgoing",
            parsedAmount: 42.5,
            parsedMerchant: "Padaria",
            appName: "Nubank",
            eventDate: "2026-11-28",
          },
        ],
        books: [
          {
            id: "b1",
            title: "Duna",
            status: "finished",
            currentPage: 673,
            totalPages: 673,
          },
        ],
        readingLogs: [
          {
            bookId: "b1",
            date: "2026-11-27",
            eventType: "progress",
            pagesReadDelta: 45,
          },
        ],
        notesSummary: {
          totalNotes: 160,
          contactsCount: 32,
          systemsCount: 27,
          openTicketsCount: 5,
          totalTicketsCount: 23,
          coursesCount: 30,
          techCount: 29,
          projectsCount: 11,
        },
      },
    });

    expect(report.coverage.realFinanceTransactionsCount).toBe(3);
    expect(report.coverage.sleepsCount).toBe(2);
    expect(report.coverage.exercisesCount).toBe(1);
    expect(report.coverage.bujoDaysCount).toBe(2);
    expect(report.coverage.notificationsPending).toBe(1);

    // Good sleep (2026-11-26 = R$ 30) vs Poor sleep (2026-11-27 = R$ 80) => delta +50
    expect(report.correlations.goodSleepAvgDailySpent).toBe(30);
    expect(report.correlations.poorSleepAvgDailySpent).toBe(80);
    expect(report.correlations.spendingDeltaPoorMinusGood).toBe(50);

    // Active day (2026-11-26 auto gym from WEIGHT_TRAINING) vs rest day (2026-11-27)
    expect(report.correlations.activeDaysCount).toBe(1);
    expect(report.correlations.activeDaysAvgDailySpent).toBe(30);
    expect(report.correlations.restDaysAvgDailySpent).toBe(80);
    expect(report.correlations.activeDaysAvgSleepScore).toBe(88);

    // Habit & goal rates
    expect(report.correlations.gymRatePct).toBe(50);
    expect(report.correlations.cardioRatePct).toBe(50);
    expect(report.correlations.vitaminRatePct).toBe(50);
    expect(report.correlations.goalsCompletionPct).toBe(100);

    // Must surface actionable cross-domain insights
    expect(report.coverage.booksFinished).toBe(1);
    expect(report.coverage.readingPagesTotal).toBe(45);
    expect(report.coverage.notesTotal).toBe(160);
    expect(report.coverage.notesOpenTicketsCount).toBe(5);
    expect(report.insights.some((i) => i.id === "knowledge-vault-cross")).toBe(true);
    expect(report.insights.some((i) => i.id === "library-reading-cross")).toBe(true);
    expect(report.insights.some((i) => i.id === "notif-pending")).toBe(true);
    expect(report.insights.some((i) => i.id === "sleep-vs-spend-compare")).toBe(true);
    expect(report.insights.some((i) => i.id === "workout-cross")).toBe(true);
  });

  it("handles empty modules gracefully without NaN values", () => {
    const report = computeCrossInsightsReport({
      referenceToday: "2026-11-28",
      dailySpendingTarget: 50,
      transactions: [],
      recurringRules: [],
      payload: {
        sleeps: [],
        exercises: [],
        bujoDays: [],
        bujoTasks: [],
        notifications: [],
      },
    });

    expect(report.coverage.realFinanceTransactionsCount).toBe(0);
    expect(report.coverage.avgSleepMinutes).toBeNull();
    expect(report.correlations.spendingDeltaPoorMinusGood).toBeNull();
    expect(report.weekdayProfile).toHaveLength(7);
    expect(report.timeline).toHaveLength(0);
    expect(report.insights.length).toBeGreaterThanOrEqual(2);
  });
});
