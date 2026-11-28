import type { ComputedDayRow, DayLineItem } from "@/lib/cashflow-engine";

export interface DayPreviewAnchorRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Returns true when a day in the cashflow sheet has transactions,
 * recurring items, simulations, manual daily overrides, or a note
 * worth showing in the hover preview.
 */
export function dayHasHoverPreview(
  day: Pick<
    ComputedDayRow,
    | "items"
    | "incomeTotal"
    | "fixedExpenseTotal"
    | "isDailyOverridden"
    | "dailyAmount"
    | "dailyNote"
  >
): boolean {
  if (day.items.length > 0) return true;
  if (day.incomeTotal > 0 || day.fixedExpenseTotal > 0) return true;
  if (day.isDailyOverridden && day.dailyAmount > 0) return true;
  if (Boolean(day.dailyNote?.trim())) return true;
  return false;
}

const ITEM_TYPE_ORDER: Record<DayLineItem["type"], number> = {
  income: 0,
  expense_fixed: 1,
  expense_daily: 2,
};

/**
 * Sorts a day's items deterministically (Entradas -> Saidas -> Diarios)
 * while preserving original relative order within each bucket.
 */
export function sortDayItemsForPreview(items: DayLineItem[]): DayLineItem[] {
  return [...items].sort(
    (a, b) => ITEM_TYPE_ORDER[a.type] - ITEM_TYPE_ORDER[b.type]
  );
}
