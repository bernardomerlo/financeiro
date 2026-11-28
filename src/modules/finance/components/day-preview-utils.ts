import type { ComputedDayRow, DayLineItem } from "@/lib/cashflow-engine";

export interface DayPreviewAnchorRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface DayPreviewHoverState {
  date: string;
  rect: DayPreviewAnchorRect;
}

export interface AnchorRectElementLike {
  getBoundingClientRect: () => Pick<
    DayPreviewAnchorRect,
    "left" | "right" | "top" | "bottom"
  >;
}

/**
 * Normalizes a hovered cell's DOMRect into a plain serializable anchor rect.
 */
export function extractDayPreviewAnchorRect(
  element: AnchorRectElementLike
): DayPreviewAnchorRect {
  const r = element.getBoundingClientRect();
  return {
    left: r.left,
    right: r.right,
    top: r.top,
    bottom: r.bottom,
  };
}

/**
 * Computes the hover preview state for any cell in a day row, suppressing it
 * when disabled (e.g., active drag-and-drop) or when the day has no preview data.
 */
export function resolveHoveredDayState(
  day: Pick<
    ComputedDayRow,
    | "date"
    | "items"
    | "incomeTotal"
    | "fixedExpenseTotal"
    | "isDailyOverridden"
    | "dailyAmount"
    | "dailyNote"
  >,
  element: AnchorRectElementLike,
  isDisabled = false
): DayPreviewHoverState | null {
  if (isDisabled || !dayHasHoverPreview(day)) {
    return null;
  }
  return {
    date: day.date,
    rect: extractDayPreviewAnchorRect(element),
  };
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
