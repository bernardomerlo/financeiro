import { describe, expect, it } from "vitest";
import {
  parseAnnualTaskLines,
  parseMonthTaskLines,
  selectMonthDatesByPreset,
} from "./task-batch-parser";

describe("task-batch-parser", () => {
  it("parses month task lines with day numbers, DD/MM, ISO dates, and fallback whole-month entries", () => {
    const raw = `
      - [ ] 5 Pagar condomínio
      12: Consulta médica
      20/12 - Comprar presentes
      2026-12-24 Ceia de Natal
      Revisar metas de dezembro
    `;

    const parsed = parseMonthTaskLines(raw, "2026-12", {
      defaultDay: null,
      defaultSource: "daily",
    });

    expect(parsed).toEqual([
      {
        date: "2026-12-05",
        year: 2026,
        month: 12,
        title: "Pagar condomínio",
        source: "daily",
      },
      {
        date: "2026-12-12",
        year: 2026,
        month: 12,
        title: "Consulta médica",
        source: "daily",
      },
      {
        date: "2026-12-20",
        year: 2026,
        month: 12,
        title: "Comprar presentes",
        source: "daily",
      },
      {
        date: "2026-12-24",
        year: 2026,
        month: 12,
        title: "Ceia de Natal",
        source: "daily",
      },
      {
        date: null,
        year: 2026,
        month: 12,
        title: "Revisar metas de dezembro",
        source: "annual_log",
      },
    ]);
  });

  it("parses annual task lines with PT month names, optional day, DD/MM and fallback month", () => {
    const raw = `
      Janeiro: Pagar IPVA
      mar 15: Entrega trabalho
      20/05 - Prova final
      Outubro: Renovar CNH
      Revisar carteira
    `;

    const parsed = parseAnnualTaskLines(raw, 2026, {
      defaultMonth: 7,
      defaultDay: null,
      defaultSource: "annual_log",
    });

    expect(parsed).toEqual([
      {
        date: null,
        year: 2026,
        month: 1,
        title: "Pagar IPVA",
        source: "annual_log",
      },
      {
        date: "2026-03-15",
        year: 2026,
        month: 3,
        title: "Entrega trabalho",
        source: "annual_log",
      },
      {
        date: "2026-05-20",
        year: 2026,
        month: 5,
        title: "Prova final",
        source: "annual_log",
      },
      {
        date: null,
        year: 2026,
        month: 10,
        title: "Renovar CNH",
        source: "annual_log",
      },
      {
        date: null,
        year: 2026,
        month: 7,
        title: "Revisar carteira",
        source: "annual_log",
      },
    ]);
  });

  it("selects weekdays vs weekends accurately for a given month", () => {
    const all = selectMonthDatesByPreset("2026-12", "all");
    const weekdays = selectMonthDatesByPreset("2026-12", "weekdays");
    const weekends = selectMonthDatesByPreset("2026-12", "weekends");

    expect(all).toHaveLength(31);
    expect(weekdays.length + weekends.length).toBe(31);
    // 2026-12-05 is Saturday, 2026-12-06 is Sunday
    expect(weekends).toContain("2026-12-05");
    expect(weekends).toContain("2026-12-06");
    expect(weekdays).not.toContain("2026-12-05");
  });
});
