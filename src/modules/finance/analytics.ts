/**
 * Financial BI Analytics Engine — Phase 1 (Block 1.3, RN-09, RN-23, RN-24, RN-31).
 * 100% pure TypeScript functions: deterministic, side-effect free, safe on server & client.
 */

import { BI_THRESHOLDS } from "@/core/bi/config";
import {
  addDays,
  addMonths,
  diffCalendarDays,
  endOfMonth,
  weekdayIndex,
} from "@/core/bi/period";
import { mean, pct, round } from "@/core/bi/statistics";
import {
  calculateCreditCardInstallmentDates,
  DEFAULT_TIMEZONE,
  formatIsoDate,
  formatMonthTitle,
  getDaysInMonth,
  type RecurringOccurrenceRecord,
  type RecurringRuleRecord,
  type TransactionRecord,
} from "@/lib/cashflow-engine";

export type FinanceBasis = "cash" | "competence";

export interface FinanceNotificationRecord {
  id: string;
  appName: string | null;
  appPackage: string | null;
  originalTimestamp: string;
  eventDate: string; // 'YYYY-MM-DD'
  detectedType: string; // 'outgoing' | 'incoming' | 'ignored'
  parsedAmount: number | null;
  parsedMerchant: string | null;
  parsedPaymentMethod: string | null; // 'debit' | 'pix' | 'credit_card' | 'transfer' | 'bill' | 'unknown'
  status: string; // 'pending' | 'processed' | 'ignored'
  transactionId: string | null;
}

// ============================================================================
// Shared Helpers
// ============================================================================

const SHORT_MONTHS_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

export function formatShortYearMonth(yearMonth: string): string {
  const [y, m] = yearMonth.split("-");
  const idx = Number(m) - 1;
  return `${SHORT_MONTHS_PT[idx] ?? m}/${y.slice(2)}`;
}

/**
 * Normalizes a merchant / transaction description for display (RN-24):
 * strips installment suffixes like "(2/6)" or "2/6" at the end and collapses spaces.
 */
export function normalizeMerchantDisplay(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/\(\s*\d+\s*\/\s*\d+\s*\)/g, "")
    .replace(/\s*[-–—]?\s*\b\d+\s*\/\s*\d+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Canonical grouping key for merchant deduplication (case & accent insensitive).
 */
export function normalizeMerchantKey(raw: string | null | undefined): string {
  return normalizeMerchantDisplay(raw)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function isInstallmentTransaction(tx: TransactionRecord): boolean {
  return Boolean(tx.installmentTotal && tx.installmentTotal > 1);
}

function getEffectiveRecurringItemsForMonth(
  yearMonth: string,
  recurringRules: RecurringRuleRecord[],
  recurringOccurrences: RecurringOccurrenceRecord[],
  existingTxsInMonth: TransactionRecord[],
  initialBalanceDate?: string
): Array<{
  rule: RecurringRuleRecord;
  date: string;
  amount: number;
}> {
  const [y, m] = yearMonth.split("-").map(Number);
  const daysInMonth = getDaysInMonth(y, m);
  const occByKey = new Map<string, RecurringOccurrenceRecord>();
  for (const occ of recurringOccurrences) {
    occByKey.set(`${occ.ruleId}_${occ.yearMonth}`, occ);
  }

  // Avoid double-counting if a real transaction already materialized this recurringRuleId in this month
  const materializedRuleIds = new Set<string>();
  for (const tx of existingTxsInMonth) {
    if (tx.recurringRuleId) {
      materializedRuleIds.add(tx.recurringRuleId);
    }
  }

  const out: Array<{ rule: RecurringRuleRecord; date: string; amount: number }> = [];
  for (const rule of recurringRules) {
    if (!rule.isActive) continue;
    if (materializedRuleIds.has(rule.id)) continue;
    const occ = occByKey.get(`${rule.id}_${yearMonth}`);
    if (occ?.status === "skipped") continue;

    const effectiveDay = Math.min(rule.dayOfMonth, daysInMonth);
    const dateIso = formatIsoDate(y, m, effectiveDay);
    if (initialBalanceDate && dateIso <= initialBalanceDate) continue;

    const amount =
      occ?.status === "modified" && occ.modifiedAmount != null
        ? occ.modifiedAmount
        : rule.amount;
    if (amount <= 0) continue;

    out.push({ rule, date: dateIso, amount });
  }
  return out;
}

/**
 * Resolves a transaction list into effective expense/income events under Cash or Competence basis (RN-23).
 * In Competence mode, installment groups are consolidated into a single event on their earliest purchaseDate (or date).
 */
export interface ResolvedFinancialEvent {
  id: string;
  effectiveDate: string; // YYYY-MM-DD
  effectiveYearMonth: string; // YYYY-MM
  cashDate: string;
  purchaseDate: string | null;
  usedPurchaseDateFallback: boolean;
  type: "income" | "expense_fixed" | "expense_daily";
  amount: number;
  description: string | null;
  category: string | null;
  paymentMethod: "cash" | "credit_card";
  isReconciled: boolean;
  isInstallment: boolean;
  installmentGroupId: string | null;
  installmentTotal: number | null;
  recurringRuleId: string | null;
  sourceTxIds: string[];
}

export function resolveTransactionsByBasis(
  transactions: TransactionRecord[],
  basis: FinanceBasis,
  includeSimulations = false
): ResolvedFinancialEvent[] {
  const filtered = transactions.filter((t) => includeSimulations || !t.isSimulation);

  if (basis === "cash") {
    return filtered.map((t) => ({
      id: t.id,
      effectiveDate: t.date,
      effectiveYearMonth: t.date.slice(0, 7),
      cashDate: t.date,
      purchaseDate: t.purchaseDate ?? null,
      usedPurchaseDateFallback: false,
      type: t.type,
      amount: t.amount,
      description: t.description ?? null,
      category: t.category ?? null,
      paymentMethod: t.paymentMethod,
      isReconciled: t.isReconciled,
      isInstallment: isInstallmentTransaction(t),
      installmentGroupId: t.installmentGroupId ?? null,
      installmentTotal: t.installmentTotal ?? null,
      recurringRuleId: t.recurringRuleId ?? null,
      sourceTxIds: [t.id],
    }));
  }

  // Competence basis (RN-23): consolidate installment groups on purchaseDate ?? earliest date
  const grouped = new Map<string, TransactionRecord[]>();
  const standalone: TransactionRecord[] = [];

  for (const t of filtered) {
    if (t.installmentGroupId) {
      const list = grouped.get(t.installmentGroupId) ?? [];
      list.push(t);
      grouped.set(t.installmentGroupId, list);
    } else {
      standalone.push(t);
    }
  }

  const events: ResolvedFinancialEvent[] = [];

  for (const t of standalone) {
    const effectiveDate = t.purchaseDate || t.date;
    events.push({
      id: t.id,
      effectiveDate,
      effectiveYearMonth: effectiveDate.slice(0, 7),
      cashDate: t.date,
      purchaseDate: t.purchaseDate ?? null,
      usedPurchaseDateFallback: !t.purchaseDate,
      type: t.type,
      amount: t.amount,
      description: t.description ?? null,
      category: t.category ?? null,
      paymentMethod: t.paymentMethod,
      isReconciled: t.isReconciled,
      isInstallment: isInstallmentTransaction(t),
      installmentGroupId: null,
      installmentTotal: t.installmentTotal ?? null,
      recurringRuleId: t.recurringRuleId ?? null,
      sourceTxIds: [t.id],
    });
  }

  for (const [groupId, items] of grouped) {
    const sorted = [...items].sort((a, b) => {
      const ca = a.installmentCurrent ?? 999;
      const cb = b.installmentCurrent ?? 999;
      if (ca !== cb) return ca - cb;
      return a.date.localeCompare(b.date);
    });
    const first = sorted[0];
    const purchaseDates = sorted
      .map((x) => x.purchaseDate)
      .filter((d): d is string => Boolean(d))
      .sort();
    const effectivePurchaseDate = purchaseDates[0] ?? null;
    const effectiveDate = effectivePurchaseDate ?? first.date;
    const totalAmount = round(
      sorted.reduce((acc, x) => acc + x.amount, 0),
      2
    );

    events.push({
      id: `grp_${groupId}`,
      effectiveDate,
      effectiveYearMonth: effectiveDate.slice(0, 7),
      cashDate: first.date,
      purchaseDate: effectivePurchaseDate,
      usedPurchaseDateFallback: !effectivePurchaseDate,
      type: first.type,
      amount: totalAmount,
      description: normalizeMerchantDisplay(first.description) || first.description || null,
      category: first.category ?? null,
      paymentMethod: first.paymentMethod,
      isReconciled: sorted.every((x) => x.isReconciled),
      isInstallment: true,
      installmentGroupId: groupId,
      installmentTotal: first.installmentTotal ?? sorted.length,
      recurringRuleId: first.recurringRuleId ?? null,
      sourceTxIds: sorted.map((x) => x.id),
    });
  }

  return events;
}

// ============================================================================
// 1. Credit Card & Installments Cascade Report (6–12 months) + Rigidity Index
// ============================================================================

export type RigidityStatus = "green" | "yellow" | "red" | "unknown";

export interface CreditCardCycleInfo {
  closingDay: number;
  dueDay: number;
  cycleStartDate: string;
  closingDate: string;
  dueDate: string;
  dueYearMonth: string;
  daysUntilClosing: number;
  daysUntilDue: number;
}

export interface InvoiceCompositionBreakdown {
  total: number;
  fixedAndSubscriptions: number;
  oldInstallments: number;
  newCyclePurchases: number;
  fixedPct: number;
  oldInstallmentsPct: number;
  newCyclePct: number;
  historicalAvgInvoice: number | null;
  vsHistoricalAvgPct: number | null;
  itemsCount: number;
}

export interface CascadeInstallmentItem {
  id: string;
  groupId: string;
  merchant: string;
  category: string | null;
  amount: number;
  installmentCurrent: number;
  installmentTotal: number;
  date: string;
  isFinalInstallment: boolean;
}

export interface InstallmentCascadeMonth {
  yearMonth: string;
  shortLabel: string;
  title: string;
  totalAmount: number;
  activeGroupsCount: number;
  endingGroupsCount: number;
  endingGroupsAmount: number;
  endingGroupNames: string[];
  items: CascadeInstallmentItem[];
}

export interface ActiveInstallmentGroup {
  groupId: string;
  merchant: string;
  category: string | null;
  installmentAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  remainingInstallments: number;
  remainingBalance: number;
  totalPurchaseValue: number;
  nextDueDate: string;
  lastDueDate: string;
  lastDueYearMonth: string;
}

export interface ReliefMonthInfo {
  yearMonth: string;
  shortLabel: string;
  title: string;
  previousAmount: number;
  newAmount: number;
  dropAmount: number;
  dropPct: number;
  freedGroups: string[];
}

export interface FinancialRigidityReport {
  referenceYearMonth: string;
  monthlyIncome: number;
  incomeSource: "current_month" | "avg_3m" | "none";
  fixedCommitments: number;
  activeInstallments: number;
  totalRigidCommitments: number;
  rigidityPct: number | null;
  status: RigidityStatus;
  statusLabel: string;
  thresholds: {
    greenMax: number;
    yellowMax: number;
  };
}

export interface CreditCardInstallmentsInput {
  referenceToday: string;
  creditCardClosingDay: number;
  creditCardDueDay: number;
  transactions: TransactionRecord[];
  recurringRules: RecurringRuleRecord[];
  recurringOccurrences: RecurringOccurrenceRecord[];
  horizonMonths?: number; // default 12
  includeSimulations?: boolean;
  initialBalanceDate?: string;
}

export interface CreditCardInstallmentsReport {
  cycle: CreditCardCycleInfo;
  currentInvoice: InvoiceCompositionBreakdown;
  cascade: InstallmentCascadeMonth[];
  activeGroups: ActiveInstallmentGroup[];
  totalRemainingDebt: number;
  reliefMonth: ReliefMonthInfo | null;
  rigidity: FinancialRigidityReport;
}

/**
 * Resolves the open credit card billing cycle using RN-09 rules from cashflow-engine.
 */
export function resolveCurrentCreditCardCycle(
  referenceToday: string,
  closingDay: number,
  dueDay: number
): CreditCardCycleInfo {
  const [yStr, mStr, dStr] = referenceToday.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const todayYM = `${yStr}-${mStr}`;

  // Closing month: current month if today <= closingDay, else next month
  const closingYM = d <= closingDay ? todayYM : addMonths(todayYM, 1);
  const [cy, cm] = closingYM.split("-").map(Number);
  const clampedClosing = Math.min(closingDay, getDaysInMonth(cy, cm));
  const closingDate = formatIsoDate(cy, cm, clampedClosing);

  // Previous closing date + 1 day = cycle start date
  const prevClosingYM = addMonths(closingYM, -1);
  const [py, pm] = prevClosingYM.split("-").map(Number);
  const prevClosingDate = formatIsoDate(
    py,
    pm,
    Math.min(closingDay, getDaysInMonth(py, pm))
  );
  const cycleStartDate = addDays(prevClosingDate, 1);

  // Due date uses cashflow-engine RN-09 directly
  const dueDate = calculateCreditCardInstallmentDates(
    referenceToday,
    1,
    closingDay,
    dueDay
  )[0];
  const dueYearMonth = dueDate.slice(0, 7);

  return {
    closingDay,
    dueDay,
    cycleStartDate,
    closingDate,
    dueDate,
    dueYearMonth,
    daysUntilClosing: Math.max(0, diffCalendarDays(referenceToday, closingDate)),
    daysUntilDue: Math.max(0, diffCalendarDays(referenceToday, dueDate)),
  };
}

export function computeCreditCardAndInstallmentsReport(
  input: CreditCardInstallmentsInput
): CreditCardInstallmentsReport {
  const {
    referenceToday,
    creditCardClosingDay,
    creditCardDueDay,
    transactions,
    recurringRules,
    recurringOccurrences,
    horizonMonths = 12,
    includeSimulations = false,
    initialBalanceDate,
  } = input;

  const txs = transactions.filter((t) => includeSimulations || !t.isSimulation);
  const cycle = resolveCurrentCreditCardCycle(
    referenceToday,
    creditCardClosingDay,
    creditCardDueDay
  );
  const todayYM = referenceToday.slice(0, 7);

  // ---- Current Invoice Composition ----
  const currentInvoiceTxs = txs.filter(
    (t) =>
      t.paymentMethod === "credit_card" &&
      t.type !== "income" &&
      t.date.slice(0, 7) === cycle.dueYearMonth &&
      t.amount > 0
  );

  const currentInvoiceRecurring = getEffectiveRecurringItemsForMonth(
    cycle.dueYearMonth,
    recurringRules.filter((r) => r.paymentMethod === "credit_card" && r.type === "expense_fixed"),
    recurringOccurrences,
    currentInvoiceTxs,
    initialBalanceDate
  );

  let fixedAndSubscriptions = 0;
  let oldInstallments = 0;
  let newCyclePurchases = 0;
  let itemsCount = 0;

  for (const rec of currentInvoiceRecurring) {
    fixedAndSubscriptions += rec.amount;
    itemsCount += 1;
  }

  for (const tx of currentInvoiceTxs) {
    itemsCount += 1;
    const isInst = isInstallmentTransaction(tx);
    if (tx.recurringRuleId && !isInst) {
      fixedAndSubscriptions += tx.amount;
    } else if (isInst) {
      const currentNum = tx.installmentCurrent ?? 1;
      const purchaseInCycle = tx.purchaseDate
        ? tx.purchaseDate >= cycle.cycleStartDate
        : currentNum === 1;
      if (currentNum > 1 || !purchaseInCycle) {
        oldInstallments += tx.amount;
      } else {
        newCyclePurchases += tx.amount;
      }
    } else {
      newCyclePurchases += tx.amount;
    }
  }

  fixedAndSubscriptions = round(fixedAndSubscriptions, 2);
  oldInstallments = round(oldInstallments, 2);
  newCyclePurchases = round(newCyclePurchases, 2);
  const currentInvoiceTotal = round(
    fixedAndSubscriptions + oldInstallments + newCyclePurchases,
    2
  );

  // Historical average invoice (previous 6 months before dueYearMonth with non-zero credit spend)
  const pastInvoiceTotals: number[] = [];
  for (let i = 1; i <= 6; i++) {
    const ym = addMonths(cycle.dueYearMonth, -i);
    const monthCardTxs = txs.filter(
      (t) =>
        t.paymentMethod === "credit_card" &&
        t.type !== "income" &&
        t.date.slice(0, 7) === ym &&
        t.amount > 0
    );
    const monthCardRec = getEffectiveRecurringItemsForMonth(
      ym,
      recurringRules.filter((r) => r.paymentMethod === "credit_card" && r.type === "expense_fixed"),
      recurringOccurrences,
      monthCardTxs,
      initialBalanceDate
    );
    const total =
      monthCardTxs.reduce((acc, x) => acc + x.amount, 0) +
      monthCardRec.reduce((acc, x) => acc + x.amount, 0);
    if (total > 0) {
      pastInvoiceTotals.push(round(total, 2));
    }
  }
  const historicalAvgInvoice =
    pastInvoiceTotals.length > 0 ? round(mean(pastInvoiceTotals)!, 2) : null;
  const vsHistoricalAvgPct =
    historicalAvgInvoice && historicalAvgInvoice > 0
      ? round(((currentInvoiceTotal - historicalAvgInvoice) / historicalAvgInvoice) * 100, 1)
      : null;

  const currentInvoice: InvoiceCompositionBreakdown = {
    total: currentInvoiceTotal,
    fixedAndSubscriptions,
    oldInstallments,
    newCyclePurchases,
    fixedPct: pct(fixedAndSubscriptions, currentInvoiceTotal) ?? 0,
    oldInstallmentsPct: pct(oldInstallments, currentInvoiceTotal) ?? 0,
    newCyclePct: pct(newCyclePurchases, currentInvoiceTotal) ?? 0,
    historicalAvgInvoice,
    vsHistoricalAvgPct,
    itemsCount,
  };

  // ---- Installments Cascade (6–12 months) ----
  const installmentTxs = txs.filter(
    (t) => t.type !== "income" && isInstallmentTransaction(t) && t.amount > 0
  );

  const hasOpenInstallmentsInTodayYM = installmentTxs.some(
    (t) => t.date.slice(0, 7) === todayYM && t.date >= referenceToday
  );
  const cascadeStartYM = hasOpenInstallmentsInTodayYM ? todayYM : cycle.dueYearMonth;

  const resolveGroupId = (t: TransactionRecord): string =>
    t.installmentGroupId ||
    `legacy_${normalizeMerchantKey(t.description || t.category || t.id)}_${t.installmentTotal}_${t.amount}`;

  const cascade: InstallmentCascadeMonth[] = [];
  for (let i = 0; i < Math.max(1, horizonMonths); i++) {
    const ym = addMonths(cascadeStartYM, i);
    const monthItems: CascadeInstallmentItem[] = [];
    const activeGroupSet = new Set<string>();
    const endingGroupsMap = new Map<string, { name: string; amount: number }>();

    for (const t of installmentTxs) {
      if (t.date.slice(0, 7) !== ym) continue;
      const gId = resolveGroupId(t);
      const merchant =
        normalizeMerchantDisplay(t.description) || t.category || "Parcelamento";
      const cur = t.installmentCurrent ?? 1;
      const tot = t.installmentTotal ?? 1;
      const isFinal = cur >= tot;

      activeGroupSet.add(gId);
      if (isFinal) {
        const prev = endingGroupsMap.get(gId);
        endingGroupsMap.set(gId, {
          name: merchant,
          amount: round((prev?.amount ?? 0) + t.amount, 2),
        });
      }

      monthItems.push({
        id: t.id,
        groupId: gId,
        merchant,
        category: t.category ?? null,
        amount: round(t.amount, 2),
        installmentCurrent: cur,
        installmentTotal: tot,
        date: t.date,
        isFinalInstallment: isFinal,
      });
    }

    monthItems.sort((a, b) => b.amount - a.amount);
    const totalAmount = round(
      monthItems.reduce((acc, item) => acc + item.amount, 0),
      2
    );
    const endingList = Array.from(endingGroupsMap.values());
    const endingGroupsAmount = round(
      endingList.reduce((acc, g) => acc + g.amount, 0),
      2
    );

    cascade.push({
      yearMonth: ym,
      shortLabel: formatShortYearMonth(ym),
      title: formatMonthTitle(ym),
      totalAmount,
      activeGroupsCount: activeGroupSet.size,
      endingGroupsCount: endingList.length,
      endingGroupsAmount,
      endingGroupNames: endingList.map((g) => g.name),
      items: monthItems,
    });
  }

  // ---- Active Installment Groups & Remaining Debt ----
  const groupsMap = new Map<string, TransactionRecord[]>();
  for (const t of installmentTxs) {
    const gId = resolveGroupId(t);
    const arr = groupsMap.get(gId) ?? [];
    arr.push(t);
    groupsMap.set(gId, arr);
  }

  const activeGroups: ActiveInstallmentGroup[] = [];
  let totalRemainingDebt = 0;

  for (const [groupId, items] of groupsMap) {
    const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
    const remaining = sorted.filter((x) => x.date >= referenceToday);
    if (remaining.length === 0) continue;

    const remainingBalance = round(
      remaining.reduce((acc, x) => acc + x.amount, 0),
      2
    );
    totalRemainingDebt = round(totalRemainingDebt + remainingBalance, 2);

    const sample = remaining[0];
    const totalInstallments = sample.installmentTotal ?? sorted.length;
    const paidInstallments = Math.max(
      0,
      totalInstallments - remaining.length
    );
    const totalPurchaseValue = round(
      sorted.reduce((acc, x) => acc + x.amount, 0),
      2
    );
    const last = remaining[remaining.length - 1];

    activeGroups.push({
      groupId,
      merchant:
        normalizeMerchantDisplay(sample.description) ||
        sample.category ||
        "Parcelamento",
      category: sample.category ?? null,
      installmentAmount: round(sample.amount, 2),
      totalInstallments,
      paidInstallments,
      remainingInstallments: remaining.length,
      remainingBalance,
      totalPurchaseValue,
      nextDueDate: sample.date,
      lastDueDate: last.date,
      lastDueYearMonth: last.date.slice(0, 7),
    });
  }

  activeGroups.sort((a, b) => b.remainingBalance - a.remainingBalance);

  // ---- Relief Month (Mês de Alívio): biggest month-over-month drop in cascade ----
  let reliefMonth: ReliefMonthInfo | null = null;
  for (let i = 1; i < cascade.length; i++) {
    const prev = cascade[i - 1];
    const curr = cascade[i];
    const dropAmount = round(prev.totalAmount - curr.totalAmount, 2);
    if (dropAmount <= 0) continue;
    if (!reliefMonth || dropAmount > reliefMonth.dropAmount) {
      reliefMonth = {
        yearMonth: curr.yearMonth,
        shortLabel: curr.shortLabel,
        title: curr.title,
        previousAmount: prev.totalAmount,
        newAmount: curr.totalAmount,
        dropAmount,
        dropPct:
          prev.totalAmount > 0
            ? round((dropAmount / prev.totalAmount) * 100, 1)
            : 0,
        freedGroups: prev.endingGroupNames,
      };
    }
  }

  // ---- Financial Rigidity Index (RN-31): (Fixos + Parcelas ativas) / Renda ----
  const computeMonthIncome = (ym: string): number => {
    const monthTxs = txs.filter((t) => t.date.slice(0, 7) === ym);
    const txIncome = monthTxs
      .filter((t) => t.type === "income")
      .reduce((acc, t) => acc + t.amount, 0);
    const recIncome = getEffectiveRecurringItemsForMonth(
      ym,
      recurringRules.filter((r) => r.type === "income"),
      recurringOccurrences,
      monthTxs,
      initialBalanceDate
    ).reduce((acc, r) => acc + r.amount, 0);
    return round(txIncome + recIncome, 2);
  };

  let monthlyIncome = computeMonthIncome(todayYM);
  let incomeSource: FinancialRigidityReport["incomeSource"] =
    monthlyIncome > 0 ? "current_month" : "none";

  if (monthlyIncome <= 0) {
    const prevIncomes = [1, 2, 3]
      .map((offset) => computeMonthIncome(addMonths(todayYM, -offset)))
      .filter((v) => v > 0);
    if (prevIncomes.length > 0) {
      monthlyIncome = round(mean(prevIncomes)!, 2);
      incomeSource = "avg_3m";
    }
  }

  const todayMonthTxs = txs.filter((t) => t.date.slice(0, 7) === todayYM);
  const activeInstallmentsInMonth = round(
    todayMonthTxs
      .filter((t) => t.type !== "income" && isInstallmentTransaction(t))
      .reduce((acc, t) => acc + t.amount, 0),
    2
  );
  const nonInstallmentFixedTxs = todayMonthTxs
    .filter((t) => t.type === "expense_fixed" && !isInstallmentTransaction(t))
    .reduce((acc, t) => acc + t.amount, 0);
  const recurringFixedInMonth = getEffectiveRecurringItemsForMonth(
    todayYM,
    recurringRules.filter((r) => r.type === "expense_fixed"),
    recurringOccurrences,
    todayMonthTxs,
    initialBalanceDate
  ).reduce((acc, r) => acc + r.amount, 0);

  const fixedCommitments = round(nonInstallmentFixedTxs + recurringFixedInMonth, 2);
  const totalRigidCommitments = round(
    fixedCommitments + activeInstallmentsInMonth,
    2
  );

  const rigidityPct =
    monthlyIncome > 0
      ? round((totalRigidCommitments / monthlyIncome) * 100, 1)
      : null;

  let status: RigidityStatus = "unknown";
  let statusLabel = "Sem renda base";
  if (rigidityPct !== null) {
    if (rigidityPct <= BI_THRESHOLDS.rigidityYellowPct) {
      status = "green";
      statusLabel = "Saudável (≤ 55%)";
    } else if (rigidityPct <= BI_THRESHOLDS.rigidityRedPct) {
      status = "yellow";
      statusLabel = "Atenção (55–70%)";
    } else {
      status = "red";
      statusLabel = "Crítico (> 70%)";
    }
  }

  return {
    cycle,
    currentInvoice,
    cascade,
    activeGroups,
    totalRemainingDebt,
    reliefMonth,
    rigidity: {
      referenceYearMonth: todayYM,
      monthlyIncome,
      incomeSource,
      fixedCommitments,
      activeInstallments: activeInstallmentsInMonth,
      totalRigidCommitments,
      rigidityPct,
      status,
      statusLabel,
      thresholds: {
        greenMax: BI_THRESHOLDS.rigidityYellowPct,
        yellowMax: BI_THRESHOLDS.rigidityRedPct,
      },
    },
  };
}

// ============================================================================
// 2. Behavioral Intelligence & MacroDroid Report (RN-24, RN-31)
// ============================================================================

export type RealPaymentMethodKey =
  | "pix"
  | "credit_card"
  | "debit"
  | "bill"
  | "transfer"
  | "cash_manual";

export const PAYMENT_METHOD_LABELS: Record<RealPaymentMethodKey, string> = {
  pix: "Pix",
  credit_card: "Crédito",
  debit: "Débito",
  bill: "Boleto",
  transfer: "Transferência",
  cash_manual: "À Vista (Manual)",
};

export interface TimeSlotDefinition {
  id: string;
  label: string;
  shortLabel: string;
  startHour: number; // inclusive
  endHour: number; // exclusive
}

export const HOURLY_TIME_SLOTS: TimeSlotDefinition[] = [
  { id: "00_06", label: "Madrugada (00h–06h)", shortLabel: "00–06h", startHour: 0, endHour: 6 },
  { id: "06_10", label: "Manhã cedo (06h–10h)", shortLabel: "06–10h", startHour: 6, endHour: 10 },
  { id: "10_14", label: "Almoço (10h–14h)", shortLabel: "10–14h", startHour: 10, endHour: 14 },
  { id: "14_18", label: "Tarde (14h–18h)", shortLabel: "14–18h", startHour: 14, endHour: 18 },
  { id: "18_22", label: "Noite (18h–22h)", shortLabel: "18–22h", startHour: 18, endHour: 22 },
  { id: "22_24", label: "Noite tardia (22h–00h)", shortLabel: "22–00h", startHour: 22, endHour: 24 },
];

export interface MerchantPurchaseItem {
  id: string;
  date: string;
  purchaseDate: string | null;
  amount: number;
  category: string | null;
  description: string | null;
  paymentMethodLabel: string;
}

export interface TopMerchantEntry {
  key: string;
  name: string;
  totalAmount: number;
  count: number;
  avgTicket: number;
  sharePct: number;
  source: "macrodroid" | "manual" | "mixed";
  items: MerchantPurchaseItem[];
}

export interface MicroSpendMerchantEntry {
  key: string;
  name: string;
  count: number;
  totalAmount: number;
  avgTicket: number;
}

export interface MicroSpendReport {
  threshold: number;
  totalAmount: number;
  count: number;
  avgTicket: number;
  shareOfAmountPct: number;
  shareOfCountPct: number;
  topMerchants: MicroSpendMerchantEntry[];
}

export interface HourlyHeatmapCell {
  weekday: number; // 0 = Dom .. 6 = Sáb
  slotId: string;
  count: number;
  totalAmount: number;
}

export interface HourlySlotSummary {
  slotId: string;
  label: string;
  shortLabel: string;
  count: number;
  totalAmount: number;
  shareCountPct: number;
}

export interface HourlyHeatmapReport {
  dataSource: "mobile_notifications.original_timestamp";
  timeZone: string;
  coveredCount: number;
  totalExpensesCount: number;
  coveragePct: number;
  cells: HourlyHeatmapCell[];
  maxCellCount: number;
  maxCellAmount: number;
  slotsSummary: HourlySlotSummary[];
  peakCell: HourlyHeatmapCell | null;
}

export interface PaymentMethodMixEntry {
  key: RealPaymentMethodKey;
  label: string;
  totalAmount: number;
  count: number;
  shareAmountPct: number;
  shareCountPct: number;
}

export interface AppBreakdownEntry {
  appName: string;
  count: number;
  totalAmount: number;
  avgTicket: number;
  shareAmountPct: number;
}

export interface ReliabilityRadarReport {
  pendingNotificationsCount: number;
  pendingNotificationsAmount: number;
  oldestPendingDate: string | null;
  unreconciledCount: number;
  unreconciledAmount: number;
  untaggedCount: number;
  untaggedAmount: number;
  totalExpensesCount: number;
  untaggedPct: number;
  untaggedAlertThresholdPct: number;
  isUntaggedAlert: boolean;
  overallStatus: "ok" | "warning" | "critical";
}

export interface MacroDroidBehaviorInput {
  transactions: TransactionRecord[];
  notifications: FinanceNotificationRecord[];
  from: string; // 'YYYY-MM-DD'
  to: string; // 'YYYY-MM-DD'
  basis?: FinanceBasis;
  includeSimulations?: boolean;
  timeZone?: string;
}

export interface MacroDroidBehaviorReport {
  from: string;
  to: string;
  basis: FinanceBasis;
  totalExpensesAmount: number;
  totalExpensesCount: number;
  topMerchants: TopMerchantEntry[];
  microSpends: MicroSpendReport;
  hourlyHeatmap: HourlyHeatmapReport;
  paymentMethodMix: PaymentMethodMixEntry[];
  appBreakdown: {
    dataSource: "mobile_notifications.app_name";
    coveredCount: number;
    totalExpensesCount: number;
    coveragePct: number;
    entries: AppBreakdownEntry[];
  };
  reliabilityRadar: ReliabilityRadarReport;
}

const WEEKDAY_SHORT_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/**
 * Extracts local hour (0–23), weekday (0=Sun..6=Sat), and local YYYY-MM-DD date from
 * `mobile_notifications.original_timestamp` in the configured timezone (default America/Sao_Paulo).
 * Returns null if timestamp is invalid or lacks parseable date/time.
 */
export function extractLocalTimestampParts(
  originalTimestamp: string | null | undefined,
  timeZone: string = DEFAULT_TIMEZONE
): { date: string; hour: number; weekday: number } | null {
  if (!originalTimestamp || !originalTimestamp.trim()) return null;
  const d = new Date(originalTimestamp);
  if (Number.isNaN(d.getTime())) return null;

  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      hour12: false,
    }).formatToParts(d);

    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    const weekdayStr = parts.find((p) => p.type === "weekday")?.value ?? "";
    const hourRaw = Number(parts.find((p) => p.type === "hour")?.value ?? "NaN");

    if (!year || !month || !day || Number.isNaN(hourRaw)) return null;
    const date = `${year}-${month}-${day}`;
    const hour = hourRaw % 24;
    const weekday =
      WEEKDAY_SHORT_MAP[weekdayStr] ?? weekdayIndex(date);
    return { date, hour, weekday };
  } catch {
    // Fallback to UTC-3 if Intl timezone fails
    const br = new Date(d.getTime() - 3 * 60 * 60 * 1000);
    const date = br.toISOString().slice(0, 10);
    return {
      date,
      hour: br.getUTCHours(),
      weekday: br.getUTCDay(),
    };
  }
}

function findTimeSlot(hour: number): TimeSlotDefinition {
  return (
    HOURLY_TIME_SLOTS.find((s) => hour >= s.startHour && hour < s.endHour) ??
    HOURLY_TIME_SLOTS[0]
  );
}

function mapNotificationPaymentMethod(
  parsed: string | null | undefined,
  fallbackTxMethod: "cash" | "credit_card"
): RealPaymentMethodKey {
  const norm = (parsed ?? "").trim().toLowerCase();
  if (norm === "pix") return "pix";
  if (norm === "credit_card") return "credit_card";
  if (norm === "debit") return "debit";
  if (norm === "bill") return "bill";
  if (norm === "transfer") return "transfer";
  return fallbackTxMethod === "credit_card" ? "credit_card" : "cash_manual";
}

export function computeMacroDroidBehaviorReport(
  input: MacroDroidBehaviorInput
): MacroDroidBehaviorReport {
  const {
    transactions,
    notifications,
    from,
    to,
    basis = "competence",
    includeSimulations = false,
    timeZone = DEFAULT_TIMEZONE,
  } = input;

  // Map transactionId -> linked notification (prefer processed ones with parsedMerchant/method)
  const notifByTxId = new Map<string, FinanceNotificationRecord>();
  for (const n of notifications) {
    if (!n.transactionId) continue;
    const existing = notifByTxId.get(n.transactionId);
    if (
      !existing ||
      (n.parsedMerchant && !existing.parsedMerchant) ||
      (n.status === "processed" && existing.status !== "processed")
    ) {
      notifByTxId.set(n.transactionId, n);
    }
  }

  // Resolve expense events in [from, to]
  const allEvents = resolveTransactionsByBasis(transactions, basis, includeSimulations);
  const expenseEvents = allEvents.filter(
    (e) =>
      e.type !== "income" &&
      e.amount > 0 &&
      e.effectiveDate >= from &&
      e.effectiveDate <= to
  );

  const totalExpensesAmount = round(
    expenseEvents.reduce((acc, e) => acc + e.amount, 0),
    2
  );
  const totalExpensesCount = expenseEvents.length;

  // ---- Top 10 Merchants + Microspends + Payment Method Mix ----
  const merchantAcc = new Map<
    string,
    {
      key: string;
      nameCounts: Map<string, number>;
      totalAmount: number;
      count: number;
      hasMacroDroid: boolean;
      hasManual: boolean;
      items: MerchantPurchaseItem[];
    }
  >();

  const microMerchantAcc = new Map<
    string,
    { key: string; name: string; count: number; totalAmount: number }
  >();
  let microTotalAmount = 0;
  let microCount = 0;

  const paymentAcc = new Map<
    RealPaymentMethodKey,
    { totalAmount: number; count: number }
  >();
  for (const key of Object.keys(PAYMENT_METHOD_LABELS) as RealPaymentMethodKey[]) {
    paymentAcc.set(key, { totalAmount: 0, count: 0 });
  }

  for (const ev of expenseEvents) {
    const linkedNotif =
      ev.sourceTxIds
        .map((id) => notifByTxId.get(id))
        .find((n): n is FinanceNotificationRecord => Boolean(n)) ?? null;

    const notifMerchant = linkedNotif?.parsedMerchant
      ? normalizeMerchantDisplay(linkedNotif.parsedMerchant)
      : "";
    const txMerchant = normalizeMerchantDisplay(ev.description);
    const displayName =
      notifMerchant || txMerchant || ev.category || "Sem estabelecimento";
    const key = normalizeMerchantKey(displayName) || "sem_estabelecimento";

    const methodKey = mapNotificationPaymentMethod(
      linkedNotif?.parsedPaymentMethod,
      ev.paymentMethod
    );
    const methodBucket = paymentAcc.get(methodKey)!;
    methodBucket.totalAmount = round(methodBucket.totalAmount + ev.amount, 2);
    methodBucket.count += 1;

    let entry = merchantAcc.get(key);
    if (!entry) {
      entry = {
        key,
        nameCounts: new Map<string, number>(),
        totalAmount: 0,
        count: 0,
        hasMacroDroid: false,
        hasManual: false,
        items: [],
      };
      merchantAcc.set(key, entry);
    }
    entry.nameCounts.set(displayName, (entry.nameCounts.get(displayName) ?? 0) + 1);
    entry.totalAmount = round(entry.totalAmount + ev.amount, 2);
    entry.count += 1;
    if (notifMerchant) entry.hasMacroDroid = true;
    else entry.hasManual = true;

    entry.items.push({
      id: ev.id,
      date: ev.effectiveDate,
      purchaseDate: ev.purchaseDate,
      amount: round(ev.amount, 2),
      category: ev.category,
      description: ev.description,
      paymentMethodLabel: PAYMENT_METHOD_LABELS[methodKey],
    });

    // Microspend / Efeito Goteira (<= R$ 40,00)
    if (ev.amount <= BI_THRESHOLDS.microSpendMax) {
      microTotalAmount = round(microTotalAmount + ev.amount, 2);
      microCount += 1;
      const mEntry = microMerchantAcc.get(key) ?? {
        key,
        name: displayName,
        count: 0,
        totalAmount: 0,
      };
      mEntry.count += 1;
      mEntry.totalAmount = round(mEntry.totalAmount + ev.amount, 2);
      microMerchantAcc.set(key, mEntry);
    }
  }

  const pickBestName = (counts: Map<string, number>): string => {
    let best = "";
    let bestCount = -1;
    for (const [name, c] of counts) {
      if (c > bestCount) {
        best = name;
        bestCount = c;
      }
    }
    return best;
  };

  const topMerchants: TopMerchantEntry[] = Array.from(merchantAcc.values())
    .map((m) => ({
      key: m.key,
      name: pickBestName(m.nameCounts),
      totalAmount: m.totalAmount,
      count: m.count,
      avgTicket: m.count > 0 ? round(m.totalAmount / m.count, 2) : 0,
      sharePct:
        totalExpensesAmount > 0
          ? round((m.totalAmount / totalExpensesAmount) * 100, 1)
          : 0,
      source: (
        m.hasMacroDroid && m.hasManual
          ? "mixed"
          : m.hasMacroDroid
          ? "macrodroid"
          : "manual"
      ) as TopMerchantEntry["source"],
      items: m.items.sort((a, b) => b.date.localeCompare(a.date)),
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount)
    .slice(0, 10);

  const microSpends: MicroSpendReport = {
    threshold: BI_THRESHOLDS.microSpendMax,
    totalAmount: microTotalAmount,
    count: microCount,
    avgTicket: microCount > 0 ? round(microTotalAmount / microCount, 2) : 0,
    shareOfAmountPct:
      totalExpensesAmount > 0
        ? round((microTotalAmount / totalExpensesAmount) * 100, 1)
        : 0,
    shareOfCountPct:
      totalExpensesCount > 0
        ? round((microCount / totalExpensesCount) * 100, 1)
        : 0,
    topMerchants: Array.from(microMerchantAcc.values())
      .map((m) => ({
        ...m,
        avgTicket: m.count > 0 ? round(m.totalAmount / m.count, 2) : 0,
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 5),
  };

  const paymentMethodMix: PaymentMethodMixEntry[] = (
    Object.keys(PAYMENT_METHOD_LABELS) as RealPaymentMethodKey[]
  )
    .map((key) => {
      const bucket = paymentAcc.get(key)!;
      return {
        key,
        label: PAYMENT_METHOD_LABELS[key],
        totalAmount: bucket.totalAmount,
        count: bucket.count,
        shareAmountPct:
          totalExpensesAmount > 0
            ? round((bucket.totalAmount / totalExpensesAmount) * 100, 1)
            : 0,
        shareCountPct:
          totalExpensesCount > 0
            ? round((bucket.count / totalExpensesCount) * 100, 1)
            : 0,
      };
    })
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.totalAmount - a.totalAmount);

  // ---- Hourly Heatmap (EXCLUSIVELY mobile_notifications.original_timestamp in America/Sao_Paulo) ----
  const validOutgoingNotifs = notifications.filter(
    (n) => n.detectedType === "outgoing" && n.status !== "ignored"
  );

  const cellMap = new Map<string, HourlyHeatmapCell>();
  for (let weekday = 0; weekday < 7; weekday++) {
    for (const slot of HOURLY_TIME_SLOTS) {
      cellMap.set(`${weekday}_${slot.id}`, {
        weekday,
        slotId: slot.id,
        count: 0,
        totalAmount: 0,
      });
    }
  }

  let hourlyCoveredCount = 0;
  let appCoveredCount = 0;
  const appAcc = new Map<string, { count: number; totalAmount: number }>();

  for (const n of validOutgoingNotifs) {
    const parts = extractLocalTimestampParts(n.originalTimestamp, timeZone);
    const localDate = parts?.date ?? n.eventDate;
    if (localDate < from || localDate > to) continue;

    const amount = Math.max(0, n.parsedAmount ?? 0);

    // Exclusively uses original_timestamp for hourly heatmap
    if (parts) {
      hourlyCoveredCount += 1;
      const slot = findTimeSlot(parts.hour);
      const cell = cellMap.get(`${parts.weekday}_${slot.id}`)!;
      cell.count += 1;
      cell.totalAmount = round(cell.totalAmount + amount, 2);
    }

    // Exclusively uses mobile_notifications.app_name (fallback appPackage)
    const resolvedApp =
      (n.appName && n.appName.trim()) ||
      (n.appPackage && n.appPackage.trim()) ||
      null;
    if (resolvedApp) {
      appCoveredCount += 1;
      const appBucket = appAcc.get(resolvedApp) ?? { count: 0, totalAmount: 0 };
      appBucket.count += 1;
      appBucket.totalAmount = round(appBucket.totalAmount + amount, 2);
      appAcc.set(resolvedApp, appBucket);
    }
  }

  const cells = Array.from(cellMap.values());
  let maxCellCount = 0;
  let maxCellAmount = 0;
  let peakCell: HourlyHeatmapCell | null = null;
  for (const c of cells) {
    if (c.count > maxCellCount) maxCellCount = c.count;
    if (c.totalAmount > maxCellAmount) maxCellAmount = c.totalAmount;
    if (
      c.count > 0 &&
      (!peakCell ||
        c.totalAmount > peakCell.totalAmount ||
        (c.totalAmount === peakCell.totalAmount && c.count > peakCell.count))
    ) {
      peakCell = c;
    }
  }

  const slotsSummary: HourlySlotSummary[] = HOURLY_TIME_SLOTS.map((slot) => {
    const slotCells = cells.filter((c) => c.slotId === slot.id);
    const count = slotCells.reduce((acc, c) => acc + c.count, 0);
    const totalAmount = round(
      slotCells.reduce((acc, c) => acc + c.totalAmount, 0),
      2
    );
    return {
      slotId: slot.id,
      label: slot.label,
      shortLabel: slot.shortLabel,
      count,
      totalAmount,
      shareCountPct:
        hourlyCoveredCount > 0 ? round((count / hourlyCoveredCount) * 100, 1) : 0,
    };
  });

  const hourlyCoverageDenom = Math.max(totalExpensesCount, hourlyCoveredCount);
  const hourlyCoveragePct =
    hourlyCoverageDenom > 0
      ? Math.min(100, round((hourlyCoveredCount / hourlyCoverageDenom) * 100, 1))
      : 0;

  const appTotalAmount = round(
    Array.from(appAcc.values()).reduce((acc, v) => acc + v.totalAmount, 0),
    2
  );
  const appEntries: AppBreakdownEntry[] = Array.from(appAcc.entries())
    .map(([appName, stats]) => ({
      appName,
      count: stats.count,
      totalAmount: stats.totalAmount,
      avgTicket: stats.count > 0 ? round(stats.totalAmount / stats.count, 2) : 0,
      shareAmountPct:
        appTotalAmount > 0
          ? round((stats.totalAmount / appTotalAmount) * 100, 1)
          : 0,
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount);

  const appCoverageDenom = Math.max(totalExpensesCount, appCoveredCount);
  const appCoveragePct =
    appCoverageDenom > 0
      ? Math.min(100, round((appCoveredCount / appCoverageDenom) * 100, 1))
      : 0;

  // ---- Reliability Radar (RN-24 & RN-31) ----
  const pendingNotifs = notifications.filter((n) => n.status === "pending");
  const pendingNotificationsAmount = round(
    pendingNotifs.reduce((acc, n) => acc + Math.max(0, n.parsedAmount ?? 0), 0),
    2
  );
  const pendingDates = pendingNotifs
    .map((n) => n.eventDate)
    .filter(Boolean)
    .sort();
  const oldestPendingDate = pendingDates[0] ?? null;

  const rawTxsInWindow = transactions.filter(
    (t) =>
      (includeSimulations || !t.isSimulation) &&
      t.amount > 0 &&
      t.date >= from &&
      t.date <= to
  );
  const unreconciledTxs = rawTxsInWindow.filter((t) => !t.isReconciled);
  const unreconciledAmount = round(
    unreconciledTxs.reduce((acc, t) => acc + t.amount, 0),
    2
  );

  const untaggedExpenses = expenseEvents.filter(
    (e) => !e.category || e.category.trim().length === 0
  );
  const untaggedAmount = round(
    untaggedExpenses.reduce((acc, e) => acc + e.amount, 0),
    2
  );
  const untaggedPct =
    totalExpensesCount > 0
      ? round((untaggedExpenses.length / totalExpensesCount) * 100, 1)
      : 0;
  const isUntaggedAlert = untaggedPct > BI_THRESHOLDS.untaggedWarnPct;

  let overallStatus: ReliabilityRadarReport["overallStatus"] = "ok";
  if (
    pendingNotifs.length >= 5 ||
    untaggedPct > 30 ||
    unreconciledTxs.length >= 10
  ) {
    overallStatus = "critical";
  } else if (
    pendingNotifs.length > 0 ||
    isUntaggedAlert ||
    unreconciledTxs.length > 0
  ) {
    overallStatus = "warning";
  }

  return {
    from,
    to,
    basis,
    totalExpensesAmount,
    totalExpensesCount,
    topMerchants,
    microSpends,
    hourlyHeatmap: {
      dataSource: "mobile_notifications.original_timestamp",
      timeZone,
      coveredCount: hourlyCoveredCount,
      totalExpensesCount,
      coveragePct: hourlyCoveragePct,
      cells,
      maxCellCount,
      maxCellAmount,
      slotsSummary,
      peakCell,
    },
    paymentMethodMix,
    appBreakdown: {
      dataSource: "mobile_notifications.app_name",
      coveredCount: appCoveredCount,
      totalExpensesCount,
      coveragePct: appCoveragePct,
      entries: appEntries,
    },
    reliabilityRadar: {
      pendingNotificationsCount: pendingNotifs.length,
      pendingNotificationsAmount,
      oldestPendingDate,
      unreconciledCount: unreconciledTxs.length,
      unreconciledAmount,
      untaggedCount: untaggedExpenses.length,
      untaggedAmount,
      totalExpensesCount,
      untaggedPct,
      untaggedAlertThresholdPct: BI_THRESHOLDS.untaggedWarnPct,
      isUntaggedAlert,
      overallStatus,
    },
  };
}

// ============================================================================
// 3. Historical 6–12 Months Series + Cash vs Competence Toggle (RN-23, RN-31)
// ============================================================================

export interface HistoricalMonthPoint {
  yearMonth: string;
  shortLabel: string;
  title: string;
  isCurrentMonth: boolean;
  income: number;
  fixedExpenses: number;
  variableExpenses: number;
  totalExpenses: number;
  netFlow: number;
  savingsRatePct: number | null;
  expensesMovingAvg3m: number | null;
  categoryTotals: Record<string, number>;
}

export interface CategoryTrendAnomaly {
  category: string;
  totalWindow: number;
  currentMonthAmount: number;
  movingAvg3m: number | null;
  deltaVsAvg3mPct: number | null;
  isAnomaly: boolean;
  monthlyValues: Array<{ yearMonth: string; shortLabel: string; amount: number }>;
}

export interface HistoricalSeriesInput {
  referenceToday: string;
  monthsCount?: number; // 6 or 12 (default 12)
  basis: FinanceBasis;
  transactions: TransactionRecord[];
  recurringRules: RecurringRuleRecord[];
  recurringOccurrences: RecurringOccurrenceRecord[];
  includeSimulations?: boolean;
  initialBalanceDate?: string;
}

export interface HistoricalSeriesReport {
  basis: FinanceBasis;
  monthsCount: number;
  from: string;
  to: string;
  months: HistoricalMonthPoint[];
  categoryTrends: CategoryTrendAnomaly[];
  missingPurchaseDateCount: number;
  totalExpensesInWindowCount: number;
  purchaseDateCoveragePct: number;
  summary: {
    avgMonthlyIncome: number;
    avgMonthlyExpenses: number;
    avgSavingsRatePct: number | null;
    totalIncome: number;
    totalExpenses: number;
    totalNetFlow: number;
    anomalyCategoriesCount: number;
    highestSpendMonth: HistoricalMonthPoint | null;
    bestSavingsMonth: HistoricalMonthPoint | null;
  };
}

export function computeHistoricalSeriesReport(
  input: HistoricalSeriesInput
): HistoricalSeriesReport {
  const {
    referenceToday,
    monthsCount = 12,
    basis,
    transactions,
    recurringRules,
    recurringOccurrences,
    includeSimulations = false,
    initialBalanceDate,
  } = input;

  const todayYM = referenceToday.slice(0, 7);
  const clampedMonths = Math.max(1, Math.min(24, monthsCount));
  const yearMonths: string[] = [];
  for (let i = clampedMonths - 1; i >= 0; i--) {
    yearMonths.push(addMonths(todayYM, -i));
  }

  const from = `${yearMonths[0]}-01`;
  const to = endOfMonth(`${todayYM}-01`);
  const ymSet = new Set(yearMonths);

  const resolvedEvents = resolveTransactionsByBasis(
    transactions,
    basis,
    includeSimulations
  );

  // Build month accumulators
  const accMap = new Map<
    string,
    {
      income: number;
      fixedExpenses: number;
      variableExpenses: number;
      categoryTotals: Record<string, number>;
      rawTxsInMonth: TransactionRecord[];
    }
  >();

  for (const ym of yearMonths) {
    accMap.set(ym, {
      income: 0,
      fixedExpenses: 0,
      variableExpenses: 0,
      categoryTotals: {},
      rawTxsInMonth: [],
    });
  }

  // Track raw transactions per month for recurring de-duplication
  const nonSimTxs = transactions.filter((t) => includeSimulations || !t.isSimulation);
  for (const tx of nonSimTxs) {
    const ym = tx.date.slice(0, 7);
    const bucket = accMap.get(ym);
    if (bucket) bucket.rawTxsInMonth.push(tx);
  }

  let missingPurchaseDateCount = 0;
  let totalExpensesInWindowCount = 0;

  for (const ev of resolvedEvents) {
    if (!ymSet.has(ev.effectiveYearMonth)) continue;
    const bucket = accMap.get(ev.effectiveYearMonth)!;
    if (ev.amount <= 0) continue;

    if (ev.type === "income") {
      bucket.income = round(bucket.income + ev.amount, 2);
    } else {
      totalExpensesInWindowCount += 1;
      if (ev.usedPurchaseDateFallback) {
        missingPurchaseDateCount += 1;
      }
      if (ev.type === "expense_fixed") {
        bucket.fixedExpenses = round(bucket.fixedExpenses + ev.amount, 2);
      } else {
        bucket.variableExpenses = round(bucket.variableExpenses + ev.amount, 2);
      }
      const cat =
        ev.category && ev.category.trim().length > 0
          ? ev.category.trim()
          : "Sem Tag";
      bucket.categoryTotals[cat] = round(
        (bucket.categoryTotals[cat] ?? 0) + ev.amount,
        2
      );
    }
  }

  // Include active recurring rules per month (only after initialBalanceDate if provided)
  for (const ym of yearMonths) {
    const bucket = accMap.get(ym)!;
    const recItems = getEffectiveRecurringItemsForMonth(
      ym,
      recurringRules,
      recurringOccurrences,
      bucket.rawTxsInMonth,
      initialBalanceDate
    );
    for (const rec of recItems) {
      if (rec.rule.type === "income") {
        bucket.income = round(bucket.income + rec.amount, 2);
      } else {
        bucket.fixedExpenses = round(bucket.fixedExpenses + rec.amount, 2);
        const cat =
          rec.rule.category && rec.rule.category.trim().length > 0
            ? rec.rule.category.trim()
            : "Fixos Recorrentes";
        bucket.categoryTotals[cat] = round(
          (bucket.categoryTotals[cat] ?? 0) + rec.amount,
          2
        );
      }
    }
  }

  const months: HistoricalMonthPoint[] = yearMonths.map((ym) => {
    const bucket = accMap.get(ym)!;
    const totalExpenses = round(
      bucket.fixedExpenses + bucket.variableExpenses,
      2
    );
    const netFlow = round(bucket.income - totalExpenses, 2);
    const savingsRatePct =
      bucket.income > 0 ? round((netFlow / bucket.income) * 100, 1) : null;

    return {
      yearMonth: ym,
      shortLabel: formatShortYearMonth(ym),
      title: formatMonthTitle(ym),
      isCurrentMonth: ym === todayYM,
      income: bucket.income,
      fixedExpenses: bucket.fixedExpenses,
      variableExpenses: bucket.variableExpenses,
      totalExpenses,
      netFlow,
      savingsRatePct,
      expensesMovingAvg3m: null,
      categoryTotals: bucket.categoryTotals,
    };
  });

  // Compute 3M moving average of totalExpenses (trailing window of up to 3 months)
  for (let i = 0; i < months.length; i++) {
    const start = Math.max(0, i - 2);
    const slice = months
      .slice(start, i + 1)
      .map((m) => m.totalExpenses);
    const nonZeroOrCurrent = slice.filter((v, idx) => v > 0 || idx === slice.length - 1);
    months[i].expensesMovingAvg3m =
      nonZeroOrCurrent.length > 0 ? round(mean(nonZeroOrCurrent)!, 2) : null;
  }

  // ---- Top Categories with 3M Moving Average Baseline & Anomaly Alert (> +20%, RN-31) ----
  const allCategories = new Set<string>();
  for (const m of months) {
    for (const cat of Object.keys(m.categoryTotals)) {
      allCategories.add(cat);
    }
  }

  const currentMonthIdx = months.length - 1;
  const baselineMonths = months.slice(
    Math.max(0, currentMonthIdx - 3),
    currentMonthIdx
  );

  const categoryTrends: CategoryTrendAnomaly[] = Array.from(allCategories)
    .map((category) => {
      const monthlyValues = months.map((m) => ({
        yearMonth: m.yearMonth,
        shortLabel: m.shortLabel,
        amount: m.categoryTotals[category] ?? 0,
      }));
      const totalWindow = round(
        monthlyValues.reduce((acc, v) => acc + v.amount, 0),
        2
      );
      const currentMonthAmount =
        monthlyValues[currentMonthIdx]?.amount ?? 0;

      // Baseline 3M: average of the 3 previous months (months that actually had activity in the system)
      const activeBaselineValues = baselineMonths
        .filter((m) => m.totalExpenses > 0 || (m.categoryTotals[category] ?? 0) > 0)
        .map((m) => m.categoryTotals[category] ?? 0);

      const movingAvg3m =
        activeBaselineValues.length > 0
          ? round(mean(activeBaselineValues)!, 2)
          : null;

      const deltaVsAvg3mPct =
        movingAvg3m !== null && movingAvg3m > 0
          ? round(((currentMonthAmount - movingAvg3m) / movingAvg3m) * 100, 1)
          : null;

      const isAnomaly =
        deltaVsAvg3mPct !== null &&
        deltaVsAvg3mPct > BI_THRESHOLDS.anomalyDriftPct;

      return {
        category,
        totalWindow,
        currentMonthAmount,
        movingAvg3m,
        deltaVsAvg3mPct,
        isAnomaly,
        monthlyValues,
      };
    })
    .sort((a, b) => b.totalWindow - a.totalWindow)
    .slice(0, 8);

  // ---- Summary ----
  const activeMonths = months.filter(
    (m) => m.income > 0 || m.totalExpenses > 0
  );
  const totalIncome = round(
    months.reduce((acc, m) => acc + m.income, 0),
    2
  );
  const totalExpenses = round(
    months.reduce((acc, m) => acc + m.totalExpenses, 0),
    2
  );
  const totalNetFlow = round(totalIncome - totalExpenses, 2);

  const avgMonthlyIncome =
    activeMonths.length > 0
      ? round(mean(activeMonths.map((m) => m.income))!, 2)
      : 0;
  const avgMonthlyExpenses =
    activeMonths.length > 0
      ? round(mean(activeMonths.map((m) => m.totalExpenses))!, 2)
      : 0;
  const savingsRates = activeMonths
    .map((m) => m.savingsRatePct)
    .filter((v): v is number => v !== null);
  const avgSavingsRatePct =
    savingsRates.length > 0 ? round(mean(savingsRates)!, 1) : null;

  const highestSpendMonth =
    activeMonths.length > 0
      ? activeMonths.reduce((best, cur) =>
          cur.totalExpenses > best.totalExpenses ? cur : best
        )
      : null;

  const monthsWithSavings = activeMonths.filter((m) => m.savingsRatePct !== null);
  const bestSavingsMonth =
    monthsWithSavings.length > 0
      ? monthsWithSavings.reduce((best, cur) =>
          (cur.savingsRatePct ?? -Infinity) > (best.savingsRatePct ?? -Infinity)
            ? cur
            : best
        )
      : null;

  const purchaseDateCoveragePct =
    totalExpensesInWindowCount > 0
      ? round(
          ((totalExpensesInWindowCount - missingPurchaseDateCount) /
            totalExpensesInWindowCount) *
            100,
          1
        )
      : 100;

  return {
    basis,
    monthsCount: clampedMonths,
    from,
    to,
    months,
    categoryTrends,
    missingPurchaseDateCount,
    totalExpensesInWindowCount,
    purchaseDateCoveragePct,
    summary: {
      avgMonthlyIncome,
      avgMonthlyExpenses,
      avgSavingsRatePct,
      totalIncome,
      totalExpenses,
      totalNetFlow,
      anomalyCategoriesCount: categoryTrends.filter((c) => c.isAnomaly).length,
      highestSpendMonth,
      bestSavingsMonth,
    },
  };
}
