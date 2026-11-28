import { describe, expect, it } from "vitest";
import {
  formatAndSplitSearchSnippet,
  getNoteContextLabel,
  isTicketOpenStatus,
  resolveNoteSpace,
  SEARCH_HL_END,
  SEARCH_HL_START,
} from "./knowledge-spaces";

describe("knowledge-spaces taxonomy and search helpers", () => {
  it("maps legacy Obsidian categories into dynamic human spaces", () => {
    expect(resolveNoteSpace("Empresas", "system")).toBe("work");
    expect(resolveNoteSpace("Faculdade", "course")).toBe("study");
    expect(resolveNoteSpace("Tecnologias", "tech")).toBe("tech");
    expect(resolveNoteSpace("Contatos", "contact")).toBe("people");
    expect(resolveNoteSpace("Projetos", "kanban")).toBe("projects");
    expect(resolveNoteSpace("Extra", "general")).toBe("personal");
    expect(resolveNoteSpace("Xadrez", "general")).toBe("personal");
    expect(resolveNoteSpace("Música", "general")).toBe("personal");
  });

  it("extracts concise Obsidian-free context labels", () => {
    expect(
      getNoteContextLabel({
        category: "Empresas",
        folderPath: "Empresas/SEFAZ/Alpha/Agência Virtual",
        noteType: "system",
      })
    ).toBe("SEFAZ • Alpha");

    expect(
      getNoteContextLabel({
        category: "Faculdade",
        folderPath: "Faculdade/2026-01",
        noteType: "course",
        properties: { semester: "2026/1" },
      })
    ).toBe("Semestre 2026/1");

    expect(
      getNoteContextLabel({
        category: "Extra",
        folderPath: "Extra",
        noteType: "general",
      })
    ).toBe("Pessoal");

    expect(
      getNoteContextLabel({
        category: "Xadrez",
        folderPath: "Xadrez",
        noteType: "general",
      })
    ).toBe("Xadrez");
  });

  it("evaluates ticket completion status correctly", () => {
    expect(isTicketOpenStatus("Desenvolvimento")).toBe(true);
    expect(isTicketOpenStatus("Hom")).toBe(true);
    expect(isTicketOpenStatus(null)).toBe(true);
    expect(isTicketOpenStatus("Prod")).toBe(false);
    expect(isTicketOpenStatus("Concluído")).toBe(false);
  });

  it("cleans markdown links and splits FTS5 snippet highlight markers safely", () => {
    const raw = `...verifique [${SEARCH_HL_START}Documentação${SEARCH_HL_END}](/notas/empresas/sefaz) no ${SEARCH_HL_START}Kepler${SEARCH_HL_END}...`;
    const segments = formatAndSplitSearchSnippet(raw);
    expect(segments).toEqual([
      { text: "...verifique ", highlighted: false },
      { text: "Documentação", highlighted: true },
      { text: " no ", highlighted: false },
      { text: "Kepler", highlighted: true },
      { text: "...", highlighted: false },
    ]);
  });
});
