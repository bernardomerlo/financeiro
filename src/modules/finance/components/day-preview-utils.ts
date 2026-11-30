import type { ComputedDayRow, DayLineItem } from "@/lib/cashflow-engine";

export type DayPreviewScope =
  | "all"
  | "income"
  | "expense_fixed"
  | "expense_daily"
  | "balance";

export interface DayPreviewAnchorRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface DayPreviewHoverState {
  date: string;
  rect: DayPreviewAnchorRect;
  scope: DayPreviewScope;
}

export type DayPreviewDayLike = Pick<
  ComputedDayRow,
  | "items"
  | "incomeTotal"
  | "fixedExpenseTotal"
  | "isDailyOverridden"
  | "dailyAmount"
  | "dailyNote"
>;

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
 * Computes the hover preview state for a cell in a day row under the given column scope,
 * suppressing it when disabled (e.g., active drag-and-drop) or when the scoped column has no preview data.
 */
export function resolveHoveredDayState(
  day: Pick<ComputedDayRow, "date"> & DayPreviewDayLike,
  element: AnchorRectElementLike,
  scope: DayPreviewScope = "all",
  isDisabled = false
): DayPreviewHoverState | null {
  if (isDisabled || !dayHasHoverPreview(day, scope)) {
    return null;
  }
  return {
    date: day.date,
    rect: extractDayPreviewAnchorRect(element),
    scope,
  };
}

/**
 * Returns true when a day in the cashflow sheet has previewable activity for the given column scope.
 */
export function dayHasHoverPreview(
  day: DayPreviewDayLike,
  scope: DayPreviewScope = "all"
): boolean {
  switch (scope) {
    case "income":
      return (
        day.incomeTotal > 0 ||
        day.items.some((item) => item.type === "income")
      );
    case "expense_fixed":
      return (
        day.fixedExpenseTotal > 0 ||
        day.items.some((item) => item.type === "expense_fixed")
      );
    case "expense_daily":
      return (
        day.items.some((item) => item.type === "expense_daily") ||
        (day.isDailyOverridden && day.dailyAmount > 0) ||
        Boolean(day.dailyNote?.trim())
      );
    case "balance":
    case "all":
    default:
      if (day.items.length > 0) return true;
      if (day.incomeTotal > 0 || day.fixedExpenseTotal > 0) return true;
      if (day.isDailyOverridden && day.dailyAmount > 0) return true;
      if (Boolean(day.dailyNote?.trim())) return true;
      return false;
  }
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

/**
 * Filters and sorts a day's line items according to the hovered column scope.
 */
export function filterDayItemsByScope(
  items: DayLineItem[],
  scope: DayPreviewScope = "all"
): DayLineItem[] {
  if (scope === "balance") {
    return [];
  }
  const scopedItems =
    scope === "all" ? items : items.filter((item) => item.type === scope);
  return sortDayItemsForPreview(scopedItems);
}
