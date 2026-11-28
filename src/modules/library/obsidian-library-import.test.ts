import { describe, expect, it } from "vitest";
import { parseObsidianBookMarkdown } from "./obsidian-library-import";

describe("Obsidian Library importer parser", () => {
  it("extracts metadata,Reading Journey deltas, Finished state, and dated Resumos cleanly without [[links]] or HTML marks", () => {
    const sample = `---
tags:
  - sci-fi
  - livro
author: "[[Frank Herbert]]"
pages: 668
published: 2015-09-16
cover: http://books.google.com/books/content?id=abc&img=1
Canvas: "[[Filhos de Duna.canvas]]"
---

![cover|150](http://books.google.com/books/content?id=abc&img=1)

# Resumos

## [[2026-02-09]]

- 0-34
  Comecei a ler Filhos de Duna.

## [[2026-02-10]]

- 34-56
  Percebeu que <mark style="background: #FF5582A6;">Leto II e Paul não são tão diferentes</mark>.

## Reading Journey

- 2026-02-09: Started
- 2026-02-09: 34
- 2026-02-10: 56
- 2026-03-08: Finished
`;

    const parsed = parseObsidianBookMarkdown("Filhos de Duna", sample);
    expect(parsed.title).toBe("Filhos de Duna");
    expect(parsed.author).toBe("Frank Herbert");
    expect(parsed.tags).toEqual(["sci-fi"]);
    expect(parsed.totalPages).toBe(668);
    expect(parsed.currentPage).toBe(668);
    expect(parsed.status).toBe("finished");
    expect(parsed.startedAt).toBe("2026-02-09");
    expect(parsed.finishedAt).toBe("2026-03-08");
    expect(parsed.coverUrl).toBe("https://books.google.com/books/content?id=abc&img=1");

    expect(parsed.logs).toHaveLength(4);
    expect(parsed.logs[0].eventType).toBe("started");
    expect(parsed.logs[0].notes).toBe(""); // Note attaches cleanly to the progress log on 2026-02-09!
    expect(parsed.logs[1].eventType).toBe("progress");
    expect(parsed.logs[1].pageNumber).toBe(34);
    expect(parsed.logs[1].pagesReadDelta).toBe(34);
    expect(parsed.logs[1].notes).toContain("Comecei a ler Filhos de Duna.");
    expect(parsed.logs[2].pagesReadDelta).toBe(22);
    expect(parsed.logs[2].notes).toContain("**Leto II e Paul não são tão diferentes**");
    expect(parsed.logs[3].eventType).toBe("finished");
    expect(parsed.logs[3].pagesReadDelta).toBe(612);
  });

  it("handles books currently being read or abandoned without finishedAt", () => {
    const sample = `---
tags:
  - tecnologia
  - livro
author: Neal Ford
pages: 553
cover:
---

## Resumos
- [[2026-08-11]]

## Reading Journey

- 2026-08-11: Started
- 2026-08-11: 7
- 2026-08-17: 30
`;

    const parsed = parseObsidianBookMarkdown(
      "Arquitetura de software as partes difíceis",
      sample
    );
    expect(parsed.status).toBe("reading");
    expect(parsed.currentPage).toBe(30);
    expect(parsed.startedAt).toBe("2026-08-11");
    expect(parsed.finishedAt).toBeNull();
    expect(parsed.logs.map((l) => l.pagesReadDelta)).toEqual([0, 7, 23]);
  });
});
