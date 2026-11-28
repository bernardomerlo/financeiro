import { describe, expect, it } from "vitest";
import {
  appendHistoryTransitionToMarkdown,
  applyTicketStatusTransition,
  buildTicketTimeline,
  computeTicketAnalytics,
  normalizeTicketStage,
  parseTicketHistory,
} from "./ticket-lifecycle";
import type { NoteSummaryDTO } from "./types";

function makeTicket(overrides: Partial<NoteSummaryDTO> = {}): NoteSummaryDTO {
  return {
    id: "t1",
    slug: "empresas/sefaz/alpha/agencia-virtual/bg-8564",
    title: "BG-8564",
    category: "Empresas",
    folderPath: "Empresas/SEFAZ/Alpha/Agência Virtual",
    noteType: "ticket",
    tags: [],
    properties: { status: "todo", start: "2026-08-10" },
    isPinned: false,
    isArchived: false,
    excerpt: "",
    updatedAt: "2026-08-10T12:00:00.000Z",
    ...overrides,
  };
}

describe("ticket-lifecycle (Life Manager engine)", () => {
  it("normalizes varied ticket statuses into canonical stages", () => {
    expect(normalizeTicketStage("todo")).toBe("todo");
    expect(normalizeTicketStage("in-progress")).toBe("dev");
    expect(normalizeTicketStage("Desenvolvimento")).toBe("dev");
    expect(normalizeTicketStage("homolog")).toBe("hom");
    expect(normalizeTicketStage("Hom")).toBe("hom");
    expect(normalizeTicketStage("Prod")).toBe("done");
    expect(normalizeTicketStage("Concluído")).toBe("done");
  });

  it("parses # History lines with web BuJo links, wikilinks, or raw dates", () => {
    const md = `Descrição do chamado.

# History

- [2026-08-10](/bujo/2026-08-10) - todo
- [[ 2026-08-11]] - dev
- 2026-08-14 - hom`;

    const history = parseTicketHistory(md);
    expect(history).toEqual([
      { date: "2026-08-10", rawStatus: "todo", stage: "todo" },
      { date: "2026-08-11", rawStatus: "dev", stage: "dev" },
      { date: "2026-08-14", rawStatus: "hom", stage: "hom" },
    ]);
  });

  it("auto-updates status, start/end dates, and # History on transition", () => {
    const step1 = applyTicketStatusTransition({
      properties: { status: "todo", start: null, end: null },
      contentMarkdown: "Corrigir redirecionamento HTTPS.",
      nextStatus: "dev",
      dateIso: "2026-11-28",
    });

    expect(step1.properties.status).toBe("dev");
    expect(step1.properties.start).toBe("2026-11-28");
    expect(step1.properties.end).toBeNull();
    expect(step1.contentMarkdown).toContain("# History");
    expect(step1.contentMarkdown).toContain("- [2026-11-28](/bujo/2026-11-28) - dev");

    const step2 = applyTicketStatusTransition({
      properties: step1.properties,
      contentMarkdown: step1.contentMarkdown,
      nextStatus: "done",
      dateIso: "2026-11-29",
    });

    expect(step2.properties.status).toBe("done");
    expect(step2.properties.start).toBe("2026-11-28");
    expect(step2.properties.end).toBe("2026-11-29");
    expect(step2.contentMarkdown).toContain("- [2026-11-29](/bujo/2026-11-29) - done");

    // Reopening clears end date cleanly
    const step3 = applyTicketStatusTransition({
      properties: step2.properties,
      contentMarkdown: step2.contentMarkdown,
      nextStatus: "hom",
      dateIso: "2026-11-30",
    });
    expect(step3.properties.end).toBeNull();
    expect(step3.properties.status).toBe("hom");
  });

  it("inserts new history entry before subsequent headings and avoids consecutive dupes", () => {
    const initial = `Intro\n\n# History\n\n- [2026-11-28](/bujo/2026-11-28) - dev\n\n# Notas Extras\nAlgo`;
    const dup = appendHistoryTransitionToMarkdown(initial, "dev", "2026-11-28");
    expect(dup).toBe(initial);

    const next = appendHistoryTransitionToMarkdown(initial, "hom", "2026-11-29");
    expect(next).toContain(
      "- [2026-11-28](/bujo/2026-11-28) - dev\n- [2026-11-29](/bujo/2026-11-29) - hom\n\n# Notas Extras"
    );
  });

  it("computes multi-segment timeline, rework count, and analytics accurately", () => {
    const md = `# History\n\n- [2026-08-10](/bujo/2026-08-10) - todo\n- [2026-08-12](/bujo/2026-08-12) - dev\n- [2026-08-14](/bujo/2026-08-14) - hom\n- [2026-08-15](/bujo/2026-08-15) - dev\n- [2026-08-18](/bujo/2026-08-18) - done`;
    const timeline = buildTicketTimeline(
      makeTicket({
        properties: { status: "done", start: "2026-08-10", end: "2026-08-18" },
      }),
      md,
      "2026-11-28"
    );

    expect(timeline.reworkCount).toBe(1);
    expect(timeline.segments).toHaveLength(5);
    expect(timeline.totalLeadTimeDays).toBe(9);

    const analytics = computeTicketAnalytics([timeline]);
    expect(analytics.totalTickets).toBe(1);
    expect(analytics.completedTickets).toBe(1);
    expect(analytics.totalReworks).toBe(1);
    expect(analytics.reworkRatePercent).toBe(100);
  });
});
