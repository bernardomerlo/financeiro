import { describe, expect, it } from "vitest";
import type { DayLineItem } from "../../../lib/cashflow-engine";
import {
  dayHasHoverPreview,
  extractDayPreviewAnchorRect,
  resolveHoveredDayState,
  sortDayItemsForPreview,
} from "./day-preview-utils";

describe("dayHasHoverPreview", () => {
  it("returns false for default empty days with no transactions or override", () => {
    expect(
      dayHasHoverPreview({
        items: [],
        incomeTotal: 0,
        fixedExpenseTotal: 0,
        isDailyOverridden: false,
        dailyAmount: 50,
        dailyNote: null,
      })
    ).toBe(false);

    expect(
      dayHasHoverPreview({
        items: [],
        incomeTotal: 0,
        fixedExpenseTotal: 0,
        isDailyOverridden: true,
        dailyAmount: 0,
        dailyNote: "",
      })
    ).toBe(false);
  });

  it("returns true when the day has transactions, overrides > 0, or a note", () => {
    expect(
      dayHasHoverPreview({
        items: [
          {
            id: "tx-1",
            title: "Supermercado",
            amount: 120,
            type: "expense_fixed",
            source: "transaction",
            isReconciled: true,
          },
        ],
        incomeTotal: 0,
        fixedExpenseTotal: 120,
        isDailyOverridden: false,
        dailyAmount: 50,
      })
    ).toBe(true);

    expect(
      dayHasHoverPreview({
        items: [],
        incomeTotal: 0,
        fixedExpenseTotal: 0,
        isDailyOverridden: true,
        dailyAmount: 85,
      })
    ).toBe(true);

    expect(
      dayHasHoverPreview({
        items: [],
        incomeTotal: 0,
        fixedExpenseTotal: 0,
        isDailyOverridden: true,
        dailyAmount: 0,
        dailyNote: "Almoço com cliente",
      })
    ).toBe(true);
  });
});

describe("sortDayItemsForPreview", () => {
  it("groups incomes first, then fixed expenses, then daily expenses without mutating source", () => {
    const input: DayLineItem[] = [
      {
        id: "1",
        title: "Padaria",
        amount: 25,
        type: "expense_daily",
        source: "transaction",
        isReconciled: true,
      },
      {
        id: "2",
        title: "Aluguel",
        amount: 1500,
        type: "expense_fixed",
        source: "recurring",
        isReconciled: true,
      },
      {
        id: "3",
        title: "Salário",
        amount: 5000,
        type: "income",
        source: "recurring",
        isReconciled: true,
      },
      {
        id: "4",
        title: "Internet",
        amount: 120,
        type: "expense_fixed",
        source: "recurring",
        isReconciled: true,
      },
    ];

    const sorted = sortDayItemsForPreview(input);
    expect(sorted.map((i) => i.id)).toEqual(["3", "2", "4", "1"]);
    expect(input.map((i) => i.id)).toEqual(["1", "2", "3", "4"]);
  });
});

describe("extractDayPreviewAnchorRect", () => {
  it("extracts plain anchor bounds from any hovered column element", () => {
    const rect = extractDayPreviewAnchorRect({
      getBoundingClientRect: () => ({
        left: 240,
        right: 320,
        top: 180,
        bottom: 204,
      }),
    });

    expect(rect).toEqual({
      left: 240,
      right: 320,
      top: 180,
      bottom: 204,
    });
  });
});

describe("resolveHoveredDayState", () => {
  const columnElement = {
    getBoundingClientRect: () => ({
      left: 510,
      right: 600,
      top: 300,
      bottom: 324,
    }),
  };

  it("returns date and column rect when hovering any column of a day with preview data", () => {
    const state = resolveHoveredDayState(
      {
        date: "2026-11-28",
        items: [],
        incomeTotal: 0,
        fixedExpenseTotal: 150,
        isDailyOverridden: false,
        dailyAmount: 50,
        dailyNote: "",
      },
      columnElement
    );

    expect(state).toEqual({
      date: "2026-11-28",
      rect: { left: 510, right: 600, top: 300, bottom: 324 },
    });
  });

  it("returns null when hover is disabled during drag-and-drop", () => {
    const state = resolveHoveredDayState(
      {
        date: "2026-11-28",
        items: [],
        incomeTotal: 500,
        fixedExpenseTotal: 0,
        isDailyOverridden: false,
        dailyAmount: 0,
        dailyNote: "",
      },
      columnElement,
      true
    );

    expect(state).toBeNull();
  });

  it("returns null when the day has no previewable activity", () => {
    const state = resolveHoveredDayState(
      {
        date: "2026-11-29",
        items: [],
        incomeTotal: 0,
        fixedExpenseTotal: 0,
        isDailyOverridden: false,
        dailyAmount: 60,
        dailyNote: "",
      },
      columnElement
    );

    expect(state).toBeNull();
  });
});
