import { describe, expect, it } from "vitest";
import {
  computeKnowledgeHealthReport,
  extractOpenCheckboxesFromMarkdown,
  type HealthNoteInput,
} from "./health-analytics";

describe("knowledge health analytics (RN-32)", () => {
  it("extracts open checkboxes ignoring fenced code blocks", () => {
    const md = `
# Nota
- [x] Já feito
- [ ] Tarefa real 1
\`\`\`markdown
- [ ] Não deve contar dentro de bloco de código
\`\`\`
* [ ] Tarefa real 2
`;
    expect(extractOpenCheckboxesFromMarkdown(md)).toEqual([
      "Tarefa real 1",
      "Tarefa real 2",
    ]);
  });

  it("applies critical vs general contact staleness, ignores kanban checkboxes, and flags orphan notes >7d", () => {
    const notes: HealthNoteInput[] = [
      {
        id: "sys1",
        slug: "sistema-fiscal",
        title: "Sistema Fiscal",
        category: "Sistemas",
        folderPath: "01 - Trabalho/Sistemas",
        noteType: "system",
        properties: {
          status: "ativo",
          stakeholders: [{ label: "Maria Silva", slug: "maria-silva" }],
        },
        contentMarkdown: "Ref /api/knowledge/assets/asset_used",
        isArchived: false,
        createdAt: "2026-01-01T10:00:00Z",
        updatedAt: "2026-11-30T10:00:00Z",
      },
      {
        id: "c_crit",
        slug: "maria-silva",
        title: "Maria Silva",
        category: "Contatos",
        folderPath: "01 - Trabalho/Contatos",
        noteType: "contact",
        properties: { lastContact: "2026-10-20" }, // 42d ago -> warning (>30d for critical)
        contentMarkdown: "",
        isArchived: false,
        createdAt: "2026-01-01T10:00:00Z",
        updatedAt: "2026-10-20T10:00:00Z",
      },
      {
        id: "c_gen",
        slug: "joao-souza",
        title: "João Souza",
        category: "Contatos",
        folderPath: "01 - Trabalho/Contatos",
        noteType: "contact",
        properties: { lastContact: "2026-08-01" }, // >90d -> critical
        contentMarkdown: "",
        isArchived: false,
        createdAt: "2026-01-01T10:00:00Z",
        updatedAt: "2026-08-01T10:00:00Z",
      },
      {
        id: "kanban1",
        slug: "quadro-sprint",
        title: "Quadro Sprint",
        category: "Projetos",
        folderPath: "01 - Trabalho",
        noteType: "kanban",
        properties: {},
        contentMarkdown: "- [ ] Card no kanban deve ser ignorado",
        isArchived: false,
        createdAt: "2026-11-29T10:00:00Z", // <7d -> not orphan
        updatedAt: "2026-11-30T10:00:00Z",
      },
      {
        id: "orphan1",
        slug: "nota-solta",
        title: "Nota Solta",
        category: "Geral",
        folderPath: "Geral",
        noteType: "general",
        properties: {},
        contentMarkdown: "#tagsolta\n- [ ] Revisar documentação",
        isArchived: false,
        createdAt: "2026-11-01T10:00:00Z", // 30d old, no structural link
        updatedAt: "2026-11-01T10:00:00Z",
      },
    ];

    const report = computeKnowledgeHealthReport({
      todayIso: "2026-12-01",
      notes,
      entityLinks: [
        { sourceType: "note", sourceId: "sys1", targetSlug: "slug-inexistente" },
      ],
      assets: [
        { id: "asset_used", filename: "arch.png", sizeBytes: 1000 },
        { id: "asset_orphan", filename: "old.png", sizeBytes: 2048 },
      ],
    });

    const maria = report.contacts.items.find((c) => c.id === "c_crit")!;
    const joao = report.contacts.items.find((c) => c.id === "c_gen")!;
    expect(maria.isCritical).toBe(true);
    expect(maria.status).toBe("warning");
    expect(joao.isCritical).toBe(false);
    expect(joao.status).toBe("critical");

    // Only orphan1 checkbox counted (kanban ignored)
    expect(report.checkboxes.totalOpen).toBe(1);
    expect(report.orphans.items.some((o) => o.id === "orphan1")).toBe(true);
    expect(report.orphans.items.some((o) => o.id === "kanban1")).toBe(false);
    expect(report.brokenLinks.total).toBe(1);
    expect(report.orphanAssets.total).toBe(1);
  });
});
