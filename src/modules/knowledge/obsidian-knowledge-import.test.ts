import { describe, expect, it } from "vitest";
import { importKnowledgeFilesBatch } from "./obsidian-knowledge-import";
import { parseKanbanColumns, serializeKanbanColumns } from "./knowledge-utils";

describe("Obsidian Knowledge importer & parser", () => {
  it("resolves cross-note wikilinks, image embeds, contacts, systems, and tickets without [[ ]] brackets", () => {
    const parsed = importKnowledgeFilesBatch([
      {
        relativePath: "Contatos/Katiucia Aparecida Campos Von Muhlen.md",
        rawContent: `---
name: Katiucia Aparecida Campos Von Muhlen
email:
  - katiucia@sefaz.es.gov.br
phone: []
role:
  - Analista
tags:
  - sefaz
type: contact
---
Responsável pela área tributária.`,
      },
      {
        relativePath: "Tecnologias/CSharp.md",
        rawContent: `---
aliases:
  - C#
tags:
  - "#tecnologia"
---
Linguagem .NET.`,
      },
      {
        relativePath: "Empresas/SEFAZ/Alpha/Auto de Infração/Auto de Infração.md",
        rawContent: `---
stack:
  - "[[CSharp|C#]]"
stakeholders:
  - "[[Katiucia Aparecida Campos Von Muhlen]]"
hom: https://hom.example.com
---
Sistema de auto de infração em [[CSharp|C#]].`,
      },
      {
        relativePath: "Empresas/SEFAZ/Alpha/Auto de Infração/TK-8492.md",
        rawContent: `---
start: 2026-08-13
end:
status: hom
link:
  - "[[Auto de Infração]]"
tarefa: https://azure.example.com/8492
---
Corrigido desconto no [[2026-08-13]].

![[Pasted image 20260814145958.png|689]]`,
      },
    ]);

    const contact = parsed.find((n) => n.noteType === "contact")!;
    const tech = parsed.find((n) => n.noteType === "tech")!;
    const system = parsed.find((n) => n.noteType === "system")!;
    const ticket = parsed.find((n) => n.noteType === "ticket")!;

    expect(contact.properties.email).toEqual(["katiucia@sefaz.es.gov.br"]);
    expect(tech.tags).toEqual(["tecnologia"]);
    expect(system.properties.stack?.[0]).toEqual({
      label: "C#",
      slug: tech.slug,
    });
    expect(system.properties.stakeholders?.[0]).toEqual({
      label: "Katiucia Aparecida Campos Von Muhlen",
      slug: contact.slug,
    });
    expect(system.contentMarkdown).toContain(`[C#](/notas/${tech.slug})`);
    expect(system.contentMarkdown).not.toContain("[[");

    expect(ticket.properties.status).toBe("hom");
    expect(ticket.properties.systemRef?.[0]?.slug).toBe(system.slug);
    expect(ticket.referencedImages).toEqual(["Pasted image 20260814145958.png"]);
    expect(ticket.contentMarkdown).toContain(
      "![Pasted image 20260814145958.png|689](/uploads/knowledge/Pasted%20image%2020260814145958.png)"
    );
    expect(ticket.contentMarkdown).toContain("[2026-08-13](/bujo/2026-08-13)");
  });

  it("parses and round-trips Kanban columns cleanly", () => {
    const md = `## Backlog

- [ ] Nova feature

## Concluído

- [x] Tarefa antiga ^abc123

%% kanban:settings
{"kanban-plugin":"board"}
%%`;

    const { columns, footer } = parseKanbanColumns(md);
    expect(columns).toHaveLength(2);
    expect(columns[1].cards[0].title).toBe("Tarefa antiga");
    expect(columns[1].cards[0].done).toBe(true);

    const serialized = serializeKanbanColumns(columns, footer);
    expect(serialized).toContain("## Backlog");
    expect(serialized).toContain("- [x] Tarefa antiga");
  });
});
