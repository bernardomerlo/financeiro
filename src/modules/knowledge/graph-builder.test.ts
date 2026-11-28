import { describe, expect, it } from "vitest";
import { buildHubGraphPayload } from "./graph-builder";

describe("buildHubGraphPayload", () => {
  it("connects notes, tickets, systems, BuJo days, library books, and tags", () => {
    const graph = buildHubGraphPayload({
      notes: [
        {
          id: "n_sys",
          slug: "empresas/sefaz/alpha/agencia-virtual/agencia-virtual",
          title: "Agência Virtual",
          category: "Empresas",
          folderPath: "Empresas/SEFAZ/Alpha/Agência Virtual",
          noteType: "system",
          tags: JSON.stringify(["sefaz", "alpha"]),
          propertiesJson: JSON.stringify({
            stack: [{ label: "C#", slug: "tecnologias/csharp" }],
          }),
        },
        {
          id: "n_tech",
          slug: "tecnologias/csharp",
          title: "CSharp",
          category: "Tecnologias",
          folderPath: "Tecnologias",
          noteType: "tech",
          tags: JSON.stringify(["backend"]),
          propertiesJson: "{}",
        },
        {
          id: "n_tk",
          slug: "empresas/sefaz/alpha/agencia-virtual/bg-8564",
          title: "BG-8564",
          category: "Empresas",
          folderPath: "Empresas/SEFAZ/Alpha/Agência Virtual",
          noteType: "ticket",
          tags: "[]",
          propertiesJson: JSON.stringify({
            status: "hom",
            systemRef: [
              {
                label: "Agência Virtual",
                slug: "empresas/sefaz/alpha/agencia-virtual/agencia-virtual",
              },
            ],
          }),
        },
      ],
      entityLinks: [
        {
          sourceType: "note",
          sourceId: "n_tk",
          targetSlug: "2026-08-14",
        },
      ],
      bujoDays: [{ date: "2026-08-14", todayNote: "Deploy em homologação" }],
      books: [
        {
          id: "b1",
          title: "Duna",
          author: "Frank Herbert",
          status: "reading",
          tags: JSON.stringify(["scifi"]),
        },
      ],
      readingLogs: [{ bookId: "b1", date: "2026-08-14" }],
    });

    expect(graph.nodes.some((n) => n.id === "note:n_sys" && n.group === "system")).toBe(true);
    expect(graph.nodes.some((n) => n.id === "note:n_tk" && n.group === "ticket_open")).toBe(true);
    expect(graph.nodes.some((n) => n.id === "bujo:2026-08-14" && n.group === "bujo_day")).toBe(true);
    expect(graph.nodes.some((n) => n.id === "book:b1" && n.group === "book")).toBe(true);
    expect(graph.nodes.some((n) => n.id === "tag:sefaz" && n.group === "tag")).toBe(true);

    // Check ticket -> system, system -> tech, ticket -> bujo, book -> bujo edges
    expect(
      graph.edges.some(
        (e) => e.source === "note:n_tk" && e.target === "note:n_sys" && e.kind === "property"
      )
    ).toBe(true);
    expect(
      graph.edges.some(
        (e) => e.source === "note:n_sys" && e.target === "note:n_tech" && e.kind === "property"
      )
    ).toBe(true);
    expect(
      graph.edges.some(
        (e) => e.source === "note:n_tk" && e.target === "bujo:2026-08-14" && e.kind === "link"
      )
    ).toBe(true);
    expect(
      graph.edges.some(
        (e) => e.source === "book:b1" && e.target === "bujo:2026-08-14" && e.kind === "reading"
      )
    ).toBe(true);
  });
});
