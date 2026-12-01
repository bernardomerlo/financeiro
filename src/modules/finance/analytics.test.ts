import { describe, expect, it } from "vitest";
import type {
  RecurringRuleRecord,
  TransactionRecord,
} from "@/lib/cashflow-engine";
import {
  computeCreditCardAndInstallmentsReport,
  computeHistoricalSeriesReport,
  computeMacroDroidBehaviorReport,
  normalizeMerchantDisplay,
  resolveTransactionsByBasis,
  type FinanceNotificationRecord,
} from "./analytics";

describe("finance analytics (RN-23, RN-24, RN-31)", () => {
  it("consolidates installment groups on purchaseDate in competence mode vs cash dates in cash mode", () => {
    const txs: TransactionRecord[] = [
      {
        id: "t1",
        date: "2026-11-27",
        purchaseDate: "2026-10-15",
        type: "expense_fixed",
        amount: 300,
        description: "Notebook (1/3)",
        category: "Tech",
        paymentMethod: "credit_card",
        isSimulation: false,
        isReconciled: true,
        installmentCurrent: 1,
        installmentTotal: 3,
        installmentGroupId: "grp_nb",
      },
      {
        id: "t2",
        date: "2026-12-27",
        purchaseDate: "2026-10-15",
        type: "expense_fixed",
        amount: 300,
        description: "Notebook (2/3)",
        category: "Tech",
        paymentMethod: "credit_card",
        isSimulation: false,
        isReconciled: true,
        installmentCurrent: 2,
        installmentTotal: 3,
        installmentGroupId: "grp_nb",
      },
      {
        id: "t3",
        date: "2027-01-27",
        purchaseDate: "2026-10-15",
        type: "expense_fixed",
        amount: 300,
        description: "Notebook (3/3)",
        category: "Tech",
        paymentMethod: "credit_card",
        isSimulation: false,
        isReconciled: true,
        installmentCurrent: 3,
        installmentTotal: 3,
        installmentGroupId: "grp_nb",
      },
    ];

    const cash = resolveTransactionsByBasis(txs, "cash");
    expect(cash).toHaveLength(3);
    expect(cash[0].amount).toBe(300);

    const comp = resolveTransactionsByBasis(txs, "competence");
    expect(comp).toHaveLength(1);
    expect(comp[0].effectiveDate).toBe("2026-10-15");
    expect(comp[0].amount).toBe(900);
    expect(comp[0].description).toBe("Notebook");
  });

  it("computes credit card cascade, relief month and financial rigidity thresholds (RN-31)", () => {
    const rules: RecurringRuleRecord[] = [
      {
        id: "r_inc",
        title: "Salário",
        amount: 5000,
        type: "income",
        category: "Salário",
        dayOfMonth: 5,
        paymentMethod: "cash",
        isActive: true,
      },
      {
        id: "r_rent",
        title: "Aluguel",
        amount: 2500,
        type: "expense_fixed",
        category: "Moradia",
        dayOfMonth: 10,
        paymentMethod: "cash",
        isActive: true,
      },
    ];

    const txs: TransactionRecord[] = [
      {
        id: "inst1",
        date: "2026-12-27",
        purchaseDate: "2026-10-05",
        type: "expense_fixed",
        amount: 800,
        description: "Sofá (2/2)",
        category: "Casa",
        paymentMethod: "credit_card",
        isSimulation: false,
        isReconciled: true,
        installmentCurrent: 2,
        installmentTotal: 2,
        installmentGroupId: "grp_sofa",
      },
      {
        id: "inst2",
        date: "2026-12-27",
        purchaseDate: "2026-11-10",
        type: "expense_fixed",
        amount: 400,
        description: "Monitor (1/2)",
        category: "Tech",
        paymentMethod: "credit_card",
        isSimulation: false,
        isReconciled: true,
        installmentCurrent: 1,
        installmentTotal: 2,
        installmentGroupId: "grp_mon",
      },
      {
        id: "inst3",
        date: "2027-01-27",
        purchaseDate: "2026-11-10",
        type: "expense_fixed",
        amount: 400,
        description: "Monitor (2/2)",
        category: "Tech",
        paymentMethod: "credit_card",
        isSimulation: false,
        isReconciled: true,
        installmentCurrent: 2,
        installmentTotal: 2,
        installmentGroupId: "grp_mon",
      },
    ];

    const report = computeCreditCardAndInstallmentsReport({
      referenceToday: "2026-12-01",
      creditCardClosingDay: 20,
      creditCardDueDay: 27,
      transactions: txs,
      recurringRules: rules,
      recurringOccurrences: [],
      horizonMonths: 6,
    });

    // Rigidity = (2500 fixed + 1200 installments) / 5000 = 74% -> red (> 70%)
    expect(report.rigidity.rigidityPct).toBe(74);
    expect(report.rigidity.status).toBe("red");
    // Relief month: 2027-01 drops from 1200 to 400 (drop 800)
    expect(report.reliefMonth?.yearMonth).toBe("2027-01");
    expect(report.reliefMonth?.dropAmount).toBe(800);
    expect(report.totalRemainingDebt).toBe(1600);
  });

  it("handles hybrid MacroDroid + manual merchants, microspends <= R$40 and exclusive original_timestamp heatmap (RN-24)", () => {
    expect(normalizeMerchantDisplay("iFood (2/3)")).toBe("iFood");

    const txs: TransactionRecord[] = [
      {
        id: "tx_md",
        date: "2026-11-25",
        purchaseDate: "2026-11-25",
        type: "expense_daily",
        amount: 35,
        description: "Compra cartão",
        category: "Alimentação",
        paymentMethod: "cash",
        isSimulation: false,
        isReconciled: true,
      },
      {
        id: "tx_manual",
        date: "2026-11-26",
        purchaseDate: "2026-11-26",
        type: "expense_daily",
        amount: 120,
        description: "Padaria Central",
        category: "",
        paymentMethod: "cash",
        isSimulation: false,
        isReconciled: false,
      },
    ];

    const notifs: FinanceNotificationRecord[] = [
      {
        id: "n1",
        appName: "Nubank",
        appPackage: "com.nu.production",
        originalTimestamp: "2026-11-25T23:30:00Z", // 20:30 SP -> slot 18_22
        eventDate: "2026-11-25",
        detectedType: "outgoing",
        parsedAmount: 35,
        parsedMerchant: "Cafe Express",
        parsedPaymentMethod: "pix",
        status: "processed",
        transactionId: "tx_md",
      },
    ];

    const report = computeMacroDroidBehaviorReport({
      transactions: txs,
      notifications: notifs,
      from: "2026-11-01",
      to: "2026-11-30",
      basis: "competence",
      timeZone: "America/Sao_Paulo",
    });

    expect(report.microSpends.count).toBe(1);
    expect(report.microSpends.totalAmount).toBe(35);
    expect(report.topMerchants.some((m) => m.name === "Cafe Express")).toBe(true);
    expect(report.paymentMethodMix.find((p) => p.key === "pix")?.totalAmount).toBe(35);
    expect(report.paymentMethodMix.find((p) => p.key === "cash_manual")?.totalAmount).toBe(120);
    // Only 1 of 2 expenses has a MacroDroid timestamp -> 50% coverage
    expect(report.hourlyHeatmap.coveredCount).toBe(1);
    expect(report.hourlyHeatmap.coveragePct).toBe(50);
    // 1 of 2 expenses untagged -> 50% > 15% alert
    expect(report.reliabilityRadar.isUntaggedAlert).toBe(true);
  });

  it("flags category drift anomalies (> +20% vs 3M moving avg) in historical series", () => {
    const txs: TransactionRecord[] = [
      { id: "m1", date: "2026-09-10", purchaseDate: "2026-09-10", type: "expense_daily", amount: 100, category: "Delivery", paymentMethod: "cash", isSimulation: false, isReconciled: true },
      { id: "m2", date: "2026-10-10", purchaseDate: "2026-10-10", type: "expense_daily", amount: 100, category: "Delivery", paymentMethod: "cash", isSimulation: false, isReconciled: true },
      { id: "m3", date: "2026-11-10", purchaseDate: "2026-11-10", type: "expense_daily", amount: 100, category: "Delivery", paymentMethod: "cash", isSimulation: false, isReconciled: true },
      { id: "m4", date: "2026-12-01", purchaseDate: "2026-12-01", type: "expense_daily", amount: 150, category: "Delivery", paymentMethod: "cash", isSimulation: false, isReconciled: true },
    ];

    const hist = computeHistoricalSeriesReport({
      referenceToday: "2026-12-01",
      monthsCount: 6,
      basis: "competence",
      transactions: txs,
      recurringRules: [],
      recurringOccurrences: [],
    });

    const delivery = hist.categoryTrends.find((c) => c.category === "Delivery");
    expect(delivery?.movingAvg3m).toBe(100);
    expect(delivery?.deltaVsAvg3mPct).toBe(50);
    expect(delivery?.isAnomaly).toBe(true);
  });
});
