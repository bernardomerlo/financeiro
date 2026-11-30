import { describe, expect, it } from "vitest";
import type { DayLineItem } from "../../../lib/cashflow-engine";
import {
  dayHasHoverPreview,
  extractDayPreviewAnchorRect,
  filterDayItemsByScope,
  resolveHoveredDayState,
  sortDayItemsForPreview,
} from "./day-preview-utils";

const sampleMixedItems: DayLineItem[] = [
  {
    id: "daily-1",
    title: "Padaria",
    amount: 25,
    type: "expense_daily",
    source: "transaction",
    isReconciled: true,
  },
  {
    id: "fixed-1",
    title: "Aluguel",
    amount: 1500,
    type: "expense_fixed",
    source: "recurring",
    isReconciled: true,
  },
  {
    id: "income-1",
    title: "Salário",
    amount: 5000,
    type: "income",
    source: "recurring",
    isReconciled: true,
  },
  {
    id: "fixed-2",
    title: "Internet",
    amount: 120,
    type: "expense_fixed",
    source: "recurring",
    isReconciled: true,
  },
  {
    id: "income-2",
    title: "Freela",
    amount: 800,
    type: "income",
    source: "simulation",
    isReconciled: false,
  },
  {
    id: "daily-2",
    title: "Café",
    amount: 14,
    type: "expense_daily",
    source: "transaction",
    isReconciled: true,
  },
];

describe("dayHasHoverPreview", () => {
  it("returns false for default empty days with no transactions or override across all scopes", () => {
    const plainFutureDay = {
      items: [],
      incomeTotal: 0,
      fixedExpenseTotal: 0,
      isDailyOverridden: false,
      dailyAmount: 50,
      dailyNote: null,
    };

    expect(dayHasHoverPreview(plainFutureDay)).toBe(false);
    expect(dayHasHoverPreview(plainFutureDay, "all")).toBe(false);
    expect(dayHasHoverPreview(plainFutureDay, "balance")).toBe(false);
    expect(dayHasHoverPreview(plainFutureDay, "income")).toBe(false);
    expect(dayHasHoverPreview(plainFutureDay, "expense_fixed")).toBe(false);
    expect(dayHasHoverPreview(plainFutureDay, "expense_daily")).toBe(false);

    const zeroOverrideDay = {
      items: [],
      incomeTotal: 0,
      fixedExpenseTotal: 0,
      isDailyOverridden: true,
      dailyAmount: 0,
      dailyNote: "   ",
    };

    expect(dayHasHoverPreview(zeroOverrideDay, "all")).toBe(false);
    expect(dayHasHoverPreview(zeroOverrideDay, "expense_daily")).toBe(false);
  });

  it("returns true for all and balance scopes when the day has transactions, overrides > 0, or a note", () => {
    const dayWithFixed = {
      items: [
        {
          id: "tx-1",
          title: "Supermercado",
          amount: 120,
          type: "expense_fixed" as const,
          source: "transaction" as const,
          isReconciled: true,
        },
      ],
      incomeTotal: 0,
      fixedExpenseTotal: 120,
      isDailyOverridden: false,
      dailyAmount: 50,
    };

    expect(dayHasHoverPreview(dayWithFixed, "all")).toBe(true);
    expect(dayHasHoverPreview(dayWithFixed, "balance")).toBe(true);

    const dayWithOverride = {
      items: [],
      incomeTotal: 0,
      fixedExpenseTotal: 0,
      isDailyOverridden: true,
      dailyAmount: 85,
    };
    expect(dayHasHoverPreview(dayWithOverride, "all")).toBe(true);
    expect(dayHasHoverPreview(dayWithOverride, "balance")).toBe(true);

    const dayWithNote = {
      items: [],
      incomeTotal: 0,
      fixedExpenseTotal: 0,
      isDailyOverridden: true,
      dailyAmount: 0,
      dailyNote: "Almoço com cliente",
    };
    expect(dayHasHoverPreview(dayWithNote, "all")).toBe(true);
    expect(dayHasHoverPreview(dayWithNote, "balance")).toBe(true);
  });

  it("scopes income preview strictly to income activity", () => {
    const dayWithoutIncome = {
      items: sampleMixedItems.filter((item) => item.type !== "income"),
      incomeTotal: 0,
      fixedExpenseTotal: 1620,
      isDailyOverridden: true,
      dailyAmount: 39,
      dailyNote: "Dia sem entrada",
    };
    expect(dayHasHoverPreview(dayWithoutIncome, "income")).toBe(false);

    expect(
      dayHasHoverPreview(
        {
          items: [],
          incomeTotal: 2500,
          fixedExpenseTotal: 0,
          isDailyOverridden: false,
          dailyAmount: 50,
        },
        "income"
      )
    ).toBe(true);

    expect(
      dayHasHoverPreview(
        {
          items: [sampleMixedItems[2]],
          incomeTotal: 0,
          fixedExpenseTotal: 0,
          isDailyOverridden: false,
          dailyAmount: 0,
        },
        "income"
      )
    ).toBe(true);
  });

  it("scopes expense_fixed preview strictly to fixed expense activity", () => {
    const dayWithoutFixed = {
      items: sampleMixedItems.filter((item) => item.type !== "expense_fixed"),
      incomeTotal: 5800,
      fixedExpenseTotal: 0,
      isDailyOverridden: true,
      dailyAmount: 39,
      dailyNote: "Dia sem saída fixa",
    };
    expect(dayHasHoverPreview(dayWithoutFixed, "expense_fixed")).toBe(false);

    expect(
      dayHasHoverPreview(
        {
          items: [],
          incomeTotal: 0,
          fixedExpenseTotal: 450,
          isDailyOverridden: false,
          dailyAmount: 50,
        },
        "expense_fixed"
      )
    ).toBe(true);

    expect(
      dayHasHoverPreview(
        {
          items: [sampleMixedItems[1]],
          incomeTotal: 0,
          fixedExpenseTotal: 0,
          isDailyOverridden: false,
          dailyAmount: 0,
        },
        "expense_fixed"
      )
    ).toBe(true);
  });

  it("scopes expense_daily preview to daily items, manual daily override > 0, or dailyNote", () => {
    const plainFutureWithIncomeAndFixed = {
      items: sampleMixedItems.filter((item) => item.type !== "expense_daily"),
      incomeTotal: 5800,
      fixedExpenseTotal: 1620,
      isDailyOverridden: false,
      dailyAmount: 60,
      dailyNote: null,
    };
    expect(
      dayHasHoverPreview(plainFutureWithIncomeAndFixed, "expense_daily")
    ).toBe(false);

    expect(
      dayHasHoverPreview(
        {
          items: [sampleMixedItems[0]],
          incomeTotal: 0,
          fixedExpenseTotal: 0,
          isDailyOverridden: true,
          dailyAmount: 25,
          dailyNote: null,
        },
        "expense_daily"
      )
    ).toBe(true);

    expect(
      dayHasHoverPreview(
        {
          items: [],
          incomeTotal: 0,
          fixedExpenseTotal: 0,
          isDailyOverridden: true,
          dailyAmount: 90,
          dailyNote: null,
        },
        "expense_daily"
      )
    ).toBe(true);

    expect(
      dayHasHoverPreview(
        {
          items: [],
          incomeTotal: 0,
          fixedExpenseTotal: 0,
          isDailyOverridden: false,
          dailyAmount: 60,
          dailyNote: "Reserva para viagem",
        },
        "expense_daily"
      )
    ).toBe(true);
  });
});

describe("sortDayItemsForPreview", () => {
  it("groups incomes first, then fixed expenses, then daily expenses without mutating source", () => {
    const input = sampleMixedItems.slice(0, 4);
    const sorted = sortDayItemsForPreview(input);
    expect(sorted.map((i) => i.id)).toEqual([
      "income-1",
      "fixed-1",
      "fixed-2",
      "daily-1",
    ]);
    expect(input.map((i) => i.id)).toEqual([
      "daily-1",
      "fixed-1",
      "income-1",
      "fixed-2",
    ]);
  });
});

describe("filterDayItemsByScope", () => {
  it("returns sorted items for all and empty list for balance", () => {
    expect(filterDayItemsByScope(sampleMixedItems, "all").map((i) => i.id)).toEqual([
      "income-1",
      "income-2",
      "fixed-1",
      "fixed-2",
      "daily-1",
      "daily-2",
    ]);
    expect(filterDayItemsByScope(sampleMixedItems, "balance")).toEqual([]);
  });

  it("filters items strictly by column scope without mutating source", () => {
    const snapshotIds = sampleMixedItems.map((i) => i.id);

    expect(
      filterDayItemsByScope(sampleMixedItems, "income").map((i) => i.id)
    ).toEqual(["income-1", "income-2"]);
    expect(
      filterDayItemsByScope(sampleMixedItems, "expense_fixed").map((i) => i.id)
    ).toEqual(["fixed-1", "fixed-2"]);
    expect(
      filterDayItemsByScope(sampleMixedItems, "expense_daily").map((i) => i.id)
    ).toEqual(["daily-1", "daily-2"]);
    expect(sampleMixedItems.map((i) => i.id)).toEqual(snapshotIds);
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

  it("returns date, rect, and default scope 'all' when scope is omitted", () => {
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
      scope: "all",
    });
  });

  it("enforces column-scoped hover suppression on a day with Saída and Diário but no Entrada", () => {
    const dayWithFixedAndDailyOnly = {
      date: "2026-11-28",
      items: [sampleMixedItems[1], sampleMixedItems[0]],
      incomeTotal: 0,
      fixedExpenseTotal: 1500,
      isDailyOverridden: true,
      dailyAmount: 25,
      dailyNote: null,
    };

    expect(
      resolveHoveredDayState(dayWithFixedAndDailyOnly, columnElement, "income")
    ).toBeNull();
    expect(
      resolveHoveredDayState(
        dayWithFixedAndDailyOnly,
        columnElement,
        "expense_fixed"
      )
    ).toEqual({
      date: "2026-11-28",
      rect: { left: 510, right: 600, top: 300, bottom: 324 },
      scope: "expense_fixed",
    });
    expect(
      resolveHoveredDayState(
        dayWithFixedAndDailyOnly,
        columnElement,
        "expense_daily"
      )
    ).toEqual({
      date: "2026-11-28",
      rect: { left: 510, right: 600, top: 300, bottom: 324 },
      scope: "expense_daily",
    });
    expect(
      resolveHoveredDayState(dayWithFixedAndDailyOnly, columnElement, "balance")
    ).toEqual({
      date: "2026-11-28",
      rect: { left: 510, right: 600, top: 300, bottom: 324 },
      scope: "balance",
    });
    expect(
      resolveHoveredDayState(dayWithFixedAndDailyOnly, columnElement, "all")
    ).toEqual({
      date: "2026-11-28",
      rect: { left: 510, right: 600, top: 300, bottom: 324 },
      scope: "all",
    });
  });

  it("suppresses Diário and Saída on a plain future day that only has Entrada", () => {
    const futureIncomeOnlyDay = {
      date: "2026-12-05",
      items: [sampleMixedItems[2]],
      incomeTotal: 5000,
      fixedExpenseTotal: 0,
      isDailyOverridden: false,
      dailyAmount: 60,
      dailyNote: null,
    };

    expect(
      resolveHoveredDayState(futureIncomeOnlyDay, columnElement, "income")
    ).toEqual({
      date: "2026-12-05",
      rect: { left: 510, right: 600, top: 300, bottom: 324 },
      scope: "income",
    });
    expect(
      resolveHoveredDayState(futureIncomeOnlyDay, columnElement, "expense_fixed")
    ).toBeNull();
    expect(
      resolveHoveredDayState(futureIncomeOnlyDay, columnElement, "expense_daily")
    ).toBeNull();
    expect(
      resolveHoveredDayState(futureIncomeOnlyDay, columnElement, "balance")
    ).toEqual({
      date: "2026-12-05",
      rect: { left: 510, right: 600, top: 300, bottom: 324 },
      scope: "balance",
    });
    expect(
      resolveHoveredDayState(futureIncomeOnlyDay, columnElement, "all")
    ).toEqual({
      date: "2026-12-05",
      rect: { left: 510, right: 600, top: 300, bottom: 324 },
      scope: "all",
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
      "income",
      true
    );

    expect(state).toBeNull();
  });

  it("returns null when the day has no previewable activity", () => {
    const plainDay = {
      date: "2026-11-29",
      items: [],
      incomeTotal: 0,
      fixedExpenseTotal: 0,
      isDailyOverridden: false,
      dailyAmount: 60,
      dailyNote: "",
    };

    expect(resolveHoveredDayState(plainDay, columnElement, "all")).toBeNull();
    expect(resolveHoveredDayState(plainDay, columnElement, "balance")).toBeNull();
  });
});
