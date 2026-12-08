import { describe, expect, it } from "vitest";
import type {
  RecurringOccurrenceRecord,
  RecurringRuleRecord,
  TransactionRecord,
} from "@/lib/cashflow-engine";
import {
  getActiveRecurringRulesForDate,
  resolveRecurringDeleteTarget,
} from "./recurring-delete-utils";

const baseTx = (
  overrides: Partial<TransactionRecord>
): TransactionRecord => ({
  id: "tx_1",
  date: "2026-12-10",
  type: "expense_fixed",
  amount: 250,
  description: "Dívida Banco",
  category: "Outros",
  paymentMethod: "cash",
  purchaseDate: "2026-12-10",
  isSimulation: false,
  isReconciled: true,
  ...overrides,
});

describe("resolveRecurringDeleteTarget", () => {
  it("detects multi-installment groups by installmentGroupId", () => {
    const txs = [
      baseTx({
        id: "tx_a",
        date: "2026-12-27",
        paymentMethod: "credit_card",
        installmentCurrent: 1,
        installmentTotal: 3,
        installmentGroupId: "grp_123",
      }),
      baseTx({
        id: "tx_b",
        date: "2027-01-27",
        paymentMethod: "credit_card",
        installmentCurrent: 2,
        installmentTotal: 3,
        installmentGroupId: "grp_123",
      }),
      baseTx({
        id: "tx_c",
        date: "2027-02-27",
        paymentMethod: "credit_card",
        installmentCurrent: 3,
        installmentTotal: 3,
        installmentGroupId: "grp_123",
      }),
    ];

    const target = resolveRecurringDeleteTarget(txs[0], txs);
    expect(target).toEqual({
      kind: "installment_group",
      groupId: "grp_123",
      ids: ["tx_a", "tx_b", "tx_c"],
      count: 3,
      totalAmount: 750,
      isInMemory: false,
      summaryLabel: "3 parcelas",
    });
  });

  it("detects recurring rule references", () => {
    const txs = [
      baseTx({ id: "tx_m1", recurringRuleId: "rec_debt" }),
    ];
    const target = resolveRecurringDeleteTarget(
      {
        id: "rec_rec_debt_2026-12-10",
        type: "expense_fixed",
        amount: 250,
        title: "Empréstimo",
        source: "recurring",
        recurringRuleId: "rec_debt",
      },
      txs
    );
    expect(target).toEqual({
      kind: "recurring_rule",
      ruleId: "rec_debt",
      materializedIds: ["tx_m1"],
      summaryLabel: "recorrência fixa",
    });
  });

  it("detects manually repeated debt entries across different dates with matching description, type and amount", () => {
    const txs = [
      baseTx({ id: "tx_1", date: "2026-10-10", description: "Empréstimo Pai", amount: 400 }),
      baseTx({ id: "tx_2", date: "2026-11-10", description: "Empréstimo Pai", amount: 400 }),
      baseTx({ id: "tx_3", date: "2026-12-10", description: "emprestimo pai", amount: 400 }),
    ];

    const target = resolveRecurringDeleteTarget(txs[1], txs);
    expect(target).toEqual({
      kind: "matched_series",
      ids: ["tx_1", "tx_2", "tx_3"],
      count: 3,
      totalAmount: 1200,
      isInMemory: false,
      summaryLabel: "3 lançamentos iguais",
    });
  });

  it("does NOT group multiple identical purchases on the same single date or generic descriptions", () => {
    const sameDay = [
      baseTx({ id: "tx_1", date: "2026-12-10", description: "Café", amount: 12 }),
      baseTx({ id: "tx_2", date: "2026-12-10", description: "Café", amount: 12 }),
    ];
    expect(resolveRecurringDeleteTarget(sameDay[0], sameDay)).toBeNull();

    const generic = [
      baseTx({ id: "tx_g1", date: "2026-11-10", description: "Meta Diária", amount: 50 }),
      baseTx({ id: "tx_g2", date: "2026-12-10", description: "Meta Diária", amount: 50 }),
    ];
    expect(resolveRecurringDeleteTarget(generic[0], generic)).toBeNull();
  });
});

describe("getActiveRecurringRulesForDate", () => {
  it("returns active rules clamping dayOfMonth to short months and excluding skipped occurrences", () => {
    const rules: RecurringRuleRecord[] = [
      {
        id: "r1",
        title: "Parcela Dívida",
        amount: 300,
        type: "expense_fixed",
        dayOfMonth: 31,
        paymentMethod: "cash",
        isActive: true,
      },
      {
        id: "r2",
        title: "Assinatura",
        amount: 50,
        type: "expense_fixed",
        dayOfMonth: 28,
        paymentMethod: "cash",
        isActive: true,
      },
    ];
    const occs: RecurringOccurrenceRecord[] = [
      { id: "r2_2026-02", ruleId: "r2", yearMonth: "2026-02", status: "skipped" },
      {
        id: "r1_2026-02",
        ruleId: "r1",
        yearMonth: "2026-02",
        status: "modified",
        modifiedAmount: 350,
      },
    ];

    const res = getActiveRecurringRulesForDate("2026-02-28", rules, occs);
    expect(res).toHaveLength(1);
    expect(res[0].rule.id).toBe("r1");
    expect(res[0].amount).toBe(350);
    expect(res[0].status).toBe("modified");
  });
});
