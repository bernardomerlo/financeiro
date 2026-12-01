import { describe, expect, it } from "vitest";
import { buildTicketTimeline, linkTicketHierarchy } from "./ticket-lifecycle";
import { computeTicketFlowV2 } from "./flow-analytics";
import type { NoteSummaryDTO } from "./types";

function makeTicketNote(overrides: Partial<NoteSummaryDTO>): NoteSummaryDTO {
  return {
    id: overrides.id ?? "n1",
    slug: overrides.slug ?? "tk-1",
    title: overrides.title ?? "TK 100",
    category: "Chamados",
    folderPath: "01 - Trabalho/Chamados",
    noteType: "ticket",
    tags: [],
    properties: overrides.properties ?? { status: "done", start: "2026-11-02", end: "2026-11-09" },
    isPinned: false,
    isArchived: false,
    excerpt: "",
    updatedAt: overrides.updatedAt ?? "2026-11-09T12:00:00Z",
  };
}

describe("knowledge flow-analytics v2 (RN-29)", () => {
  it("computes business days vs calendar days, separates hom->dev vs post-prod regression, and ignores same-day click corrections", () => {
    const t1 = buildTicketTimeline(
      makeTicketNote({
        id: "t1",
        slug: "tk-101",
        title: "TK 101",
        properties: { status: "done", start: "2026-11-02", end: "2026-11-12" },
        updatedAt: "2026-11-12T10:00:00Z",
      }),
      `# History
- [2026-11-02](/bujo/2026-11-02) - todo
- [2026-11-03](/bujo/2026-11-03) - dev
- [2026-11-05](/bujo/2026-11-05) - hom
- [2026-11-06](/bujo/2026-11-06) - dev
- [2026-11-09](/bujo/2026-11-09) - done
- [2026-11-09](/bujo/2026-11-09) - hom
- [2026-11-09](/bujo/2026-11-09) - done
- [2026-11-11](/bujo/2026-11-11) - dev
- [2026-11-12](/bujo/2026-11-12) - done`,
      "2026-12-01"
    );

    // Legacy ticket without # History, forgotten (>7d)
    const tLegacy = buildTicketTimeline(
      makeTicketNote({
        id: "t2",
        slug: "tk-legacy",
        title: "TK Legacy",
        properties: { status: "dev", start: "2026-11-10", end: null },
        updatedAt: "2026-11-15T10:00:00Z",
      }),
      "Sem seção de histórico",
      "2026-12-01"
    );

    const enriched = linkTicketHierarchy([t1, tLegacy]);

    const biz = computeTicketFlowV2(enriched, {
      todayIso: "2026-12-01",
      dayMode: "business",
      period: "ALL",
    });
    const cal = computeTicketFlowV2(enriched, {
      todayIso: "2026-12-01",
      dayMode: "calendar",
      period: "ALL",
    });

    // Business days between 2026-11-02 and 2026-11-12 = 8 (vs 10 calendar days)
    expect(biz.leadTime.medianP50).toBe(8);
    expect(cal.leadTime.medianP50).toBe(10);

    // Rework anatomy: 1 common hom->dev, 1 post-prod regression (11/11 > 11/09), 1 same-day click ignored (11/09 -> 11/09)
    expect(biz.reworkAnatomy.commonReworkCount).toBe(1);
    expect(biz.reworkAnatomy.postProdRegressionCount).toBe(1);
    expect(biz.reworkAnatomy.sameDayCorrectionsIgnored).toBe(1);

    // Legacy ticket excluded from flow efficiency / cycle time and flagged as forgotten (>7d)
    expect(biz.flowEfficiency.coveredAllCount).toBe(1);
    expect(biz.flowEfficiency.totalAllCount).toBe(2);
    expect(biz.flowEfficiency.hasLegacyWithoutHistory).toBe(true);
    expect(biz.forgottenTickets.map((f) => f.ticketId)).toEqual(["t2"]);
  });
});
