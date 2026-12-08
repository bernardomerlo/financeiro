import type {
  DayLineItem,
  RecurringOccurrenceRecord,
  RecurringRuleRecord,
  TransactionRecord,
} from "@/lib/cashflow-engine";
import { getDaysInMonth } from "@/lib/cashflow-engine";

export type RecurringDeleteTarget =
  | {
      kind: "installment_group";
      groupId: string;
      ids: string[];
      count: number;
      totalAmount: number;
      isInMemory: boolean;
      summaryLabel: string;
    }
  | {
      kind: "recurring_rule";
      ruleId: string;
      materializedIds: string[];
      summaryLabel: string;
    }
  | {
      kind: "matched_series";
      ids: string[];
      count: number;
      totalAmount: number;
      isInMemory: boolean;
      summaryLabel: string;
    };

const IGNORED_GENERIC_DESCRIPTIONS = new Set([
  "meta diaria",
  "diario",
  "diario (planilha)",
  "diario movido",
  "saida",
  "entrada",
  "simulacao",
]);

export function normalizeRecurringDescription(
  description: string | null | undefined
): string {
  if (!description) return "";
  return description
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s*\(\d+\s*\/\s*\d+\)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveRecurringDeleteTarget(
  item: {
    id: string;
    type: "income" | "expense_fixed" | "expense_daily";
    amount: number;
    description?: string | null;
    title?: string;
    installmentGroupId?: string | null;
    recurringRuleId?: string | null;
    isSimulation?: boolean;
    isInMemory?: boolean;
    source?: "transaction" | "recurring" | "simulation";
  },
  allTransactions: TransactionRecord[]
): RecurringDeleteTarget | null {
  const isInMemory = Boolean(item.isInMemory || item.id.startsWith("sim_"));

  // 1. Explicit installment group (e.g. 12x credit card purchase / debt)
  if (item.installmentGroupId) {
    const groupMatches = allTransactions.filter(
      (t) => t.installmentGroupId === item.installmentGroupId && t.amount > 0
    );
    if (groupMatches.length > 1) {
      const totalAmount = Number(
        groupMatches.reduce((acc, t) => acc + t.amount, 0).toFixed(2)
      );
      return {
        kind: "installment_group",
        groupId: item.installmentGroupId,
        ids: groupMatches.map((t) => t.id),
        count: groupMatches.length,
        totalAmount,
        isInMemory,
        summaryLabel: `${groupMatches.length} parcelas`,
      };
    }
  }

  // 2. Explicit recurring rule (virtual rule or materialized transaction)
  if (item.recurringRuleId) {
    const materialized = allTransactions.filter(
      (t) => t.recurringRuleId === item.recurringRuleId
    );
    return {
      kind: "recurring_rule",
      ruleId: item.recurringRuleId,
      materializedIds: materialized.map((t) => t.id),
      summaryLabel: "recorrência fixa",
    };
  }

  // 3. Repeated manual/imported transactions across multiple dates with same type, description & amount
  const rawDesc =
    item.description !== undefined
      ? item.description
      : item.source !== "recurring"
      ? item.title
      : null;
  const normDesc = normalizeRecurringDescription(rawDesc);
  if (!normDesc || IGNORED_GENERIC_DESCRIPTIONS.has(normDesc)) {
    return null;
  }

  const targetIsSim =
    item.isSimulation ?? item.source === "simulation";

  const siblings = allTransactions.filter((t) => {
    if (t.amount <= 0) return false;
    if (t.type !== item.type) return false;
    if (Boolean(t.isSimulation) !== Boolean(targetIsSim)) return false;
    if (t.installmentGroupId || t.recurringRuleId) return false;
    if (Math.abs(t.amount - item.amount) >= 0.01) return false;
    return normalizeRecurringDescription(t.description) === normDesc;
  });

  if (siblings.length < 2) return null;
  const distinctDates = new Set(siblings.map((s) => s.date));
  if (distinctDates.size < 2) return null;

  const totalAmount = Number(
    siblings.reduce((acc, t) => acc + t.amount, 0).toFixed(2)
  );
  return {
    kind: "matched_series",
    ids: siblings.map((t) => t.id),
    count: siblings.length,
    totalAmount,
    isInMemory: siblings.every((s) => Boolean(s.isInMemory || s.id.startsWith("sim_"))),
    summaryLabel: `${siblings.length} lançamentos iguais`,
  };
}

export interface DayRecurringRuleItem {
  rule: RecurringRuleRecord;
  yearMonth: string;
  amount: number;
  status: "default" | "confirmed" | "modified";
}

export function getActiveRecurringRulesForDate(
  date: string,
  recurringRules: RecurringRuleRecord[],
  recurringOccurrences: RecurringOccurrenceRecord[]
): DayRecurringRuleItem[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
  const [y, m, d] = date.split("-").map(Number);
  const yearMonth = date.slice(0, 7);
  const daysInMonth = getDaysInMonth(y, m);
  const occMap = new Map(
    recurringOccurrences.map((o) => [`${o.ruleId}_${o.yearMonth}`, o])
  );

  const items: DayRecurringRuleItem[] = [];
  for (const rule of recurringRules) {
    if (!rule.isActive) continue;
    const effectiveDay = Math.min(rule.dayOfMonth, daysInMonth);
    if (effectiveDay !== d) continue;
    const occ = occMap.get(`${rule.id}_${yearMonth}`);
    if (occ?.status === "skipped") continue;
    const amount =
      occ?.status === "modified" && occ.modifiedAmount != null
        ? occ.modifiedAmount
        : rule.amount;
    items.push({
      rule,
      yearMonth,
      amount,
      status:
        occ?.status === "confirmed"
          ? "confirmed"
          : occ?.status === "modified"
          ? "modified"
          : "default",
    });
  }
  return items;
}
