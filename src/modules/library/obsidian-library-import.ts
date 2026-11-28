import { createHash } from "node:crypto";
import { cleanBookNotesFormatting, normalizeBookCoverUrl } from "./library-utils";
import type { BookStatus, ReadingEventType } from "./types";

export interface ParsedObsidianReadingLog {
  id: string;
  bookId: string;
  date: string;
  eventType: ReadingEventType;
  pageNumber: number | null;
  pagesReadDelta: number;
  notes: string;
}

export interface ParsedObsidianBook {
  id: string;
  title: string;
  author: string;
  tags: string[];
  totalPages: number | null;
  currentPage: number;
  status: BookStatus;
  publishedDate: string | null;
  coverUrl: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  logs: ParsedObsidianReadingLog[];
}

function hashId(prefix: string, seed: string): string {
  return `${prefix}_${createHash("sha1").update(seed).digest("hex").slice(0, 16)}`;
}

function stripQuotesAndLinks(raw: string): string {
  return cleanBookNotesFormatting(raw.replace(/^["']|["']$/g, "").trim());
}

/**
 * Parses a single book `.md` file from `Tudo/2 - Biblioteca/Livros/`.
 * Extracts YAML metadata, dated summaries under `# Resumos`, and progress
 * under `## Reading Journey`, merging notes + page deltas per day.
 */
export function parseObsidianBookMarkdown(
  fileNameWithoutExt: string,
  rawContent: string
): ParsedObsidianBook {
  const lines = rawContent.replace(/\r\n/g, "\n").split("\n");
  const bookId = hashId("imp_book", fileNameWithoutExt.toLowerCase().trim());

  let author = "";
  let totalPages: number | null = null;
  let publishedDate: string | null = null;
  let coverUrl: string | null = null;
  const tags: string[] = [];

  let bodyStart = 0;
  if (lines[0]?.trim() === "---") {
    let readingTagsList = false;
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim() === "---") {
        bodyStart = i + 1;
        break;
      }

      if (readingTagsList) {
        const listMatch = line.match(/^\s*-\s+(.*)$/);
        if (listMatch) {
          const cleanTag = listMatch[1].trim();
          if (cleanTag && cleanTag.toLowerCase() !== "livro") {
            tags.push(cleanTag);
          }
          continue;
        }
        readingTagsList = false;
      }

      const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
      if (!kv) continue;
      const key = kv[1].trim().toLowerCase();
      const val = kv[2].trim();

      if (key === "tags") {
        if (!val) {
          readingTagsList = true;
        } else {
          for (const t of val.replace(/^\[|\]$/g, "").split(",")) {
            const cleanTag = t.trim();
            if (cleanTag && cleanTag.toLowerCase() !== "livro") {
              tags.push(cleanTag);
            }
          }
        }
      } else if (key === "author") {
        author = stripQuotesAndLinks(val);
      } else if (key === "pages") {
        const num = Number(val);
        if (Number.isFinite(num) && num > 0) totalPages = Math.round(num);
      } else if (key === "published") {
        if (/^\d{4}-\d{2}-\d{2}/.test(val)) {
          publishedDate = val.slice(0, 10);
        } else if (/^\d{4}$/.test(val)) {
          publishedDate = val;
        }
      } else if (key === "cover") {
        coverUrl = normalizeBookCoverUrl(val);
      }
    }
  }

  // Extract `# Resumos` date notes and `## Reading Journey` log events
  let section: "none" | "resumos" | "journey" = "none";
  let activeResumoDate: string | null = null;
  const notesByDate = new Map<string, string[]>();
  const journeyEvents: Array<{
    date: string;
    eventType: ReadingEventType;
    pageNumber: number | null;
  }> = [];

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (/^#{1,2}\s+Resumos\s*$/i.test(trimmed)) {
      section = "resumos";
      activeResumoDate = null;
      continue;
    }
    if (/^#{1,2}\s+Reading Journey\s*$/i.test(trimmed)) {
      section = "journey";
      activeResumoDate = null;
      continue;
    }

    if (section === "resumos") {
      // Heading like `## [[2026-02-09]]`
      const dateHeadingMatch = trimmed.match(
        /^#{2,3}\s+(?:\[\[)?(\d{4}-\d{2}-\d{2})(?:\]\])?\s*$/
      );
      if (dateHeadingMatch) {
        activeResumoDate = dateHeadingMatch[1];
        if (!notesByDate.has(activeResumoDate)) {
          notesByDate.set(activeResumoDate, []);
        }
        continue;
      }
      if (activeResumoDate) {
        notesByDate.get(activeResumoDate)!.push(line);
      }
      continue;
    }

    if (section === "journey") {
      const evMatch = trimmed.match(/^-\s+(\d{4}-\d{2}-\d{2}):\s*(.+)$/);
      if (!evMatch) continue;
      const date = evMatch[1];
      const value = evMatch[2].trim();
      const lower = value.toLowerCase();

      if (lower === "started") {
        journeyEvents.push({ date, eventType: "started", pageNumber: null });
      } else if (lower === "finished") {
        journeyEvents.push({
          date,
          eventType: "finished",
          pageNumber: totalPages,
        });
      } else if (lower === "abandoned") {
        journeyEvents.push({ date, eventType: "abandoned", pageNumber: null });
      } else {
        const pageNum = Number(value);
        if (Number.isFinite(pageNum) && pageNum >= 0) {
          journeyEvents.push({
            date,
            eventType: "progress",
            pageNumber: Math.round(pageNum),
          });
        }
      }
    }
  }

  // Fallback cover inside body markdown ![cover|150](https://...) if missing in frontmatter
  if (!coverUrl) {
    const imgMatch = rawContent.match(/!\[[^\]]*\]\((https?:\/\/[^)]+)\)/);
    if (imgMatch) {
      coverUrl = normalizeBookCoverUrl(imgMatch[1]);
    }
  }

  // Merge Resumos notes into Reading Journey sessions
  // Rule: if a date has both `Started` and a page number (e.g. `2026-02-09: Started` + `2026-02-09: 34`),
  // attach the summary text ONLY to the primary progress/last session of that date to avoid duplicate note copies.
  const logs: ParsedObsidianReadingLog[] = [];
  let prevPageReached = 0;
  let startedAt: string | null = null;
  let finishedAt: string | null = null;
  let status: BookStatus = "to_read";
  let currentPage = 0;

  const attachedResumoDates = new Set<string>();

  for (let idx = 0; idx < journeyEvents.length; idx++) {
    const ev = journeyEvents[idx];
    let delta = 0;

    if (ev.eventType === "started") {
      if (!startedAt) startedAt = ev.date;
      if (status === "to_read") status = "reading";
    } else if (ev.eventType === "progress" && ev.pageNumber != null) {
      if (status === "to_read") status = "reading";
      if (!startedAt) startedAt = ev.date;
      delta = Math.max(0, ev.pageNumber - prevPageReached);
      prevPageReached = Math.max(prevPageReached, ev.pageNumber);
      currentPage = Math.max(currentPage, ev.pageNumber);
    } else if (ev.eventType === "finished") {
      status = "finished";
      finishedAt = ev.date;
      if (!startedAt) startedAt = ev.date;
      if (totalPages != null && totalPages > prevPageReached) {
        delta = totalPages - prevPageReached;
        prevPageReached = totalPages;
        currentPage = totalPages;
      }
    } else if (ev.eventType === "abandoned") {
      status = "abandoned";
    }

    const hasLaterEventSameDate = journeyEvents
      .slice(idx + 1)
      .some((later) => later.date === ev.date && later.eventType === "progress");

    let sessionNotes = "";
    if (!hasLaterEventSameDate && !attachedResumoDates.has(ev.date)) {
      const rawNoteLines = notesByDate.get(ev.date);
      if (rawNoteLines) {
        const cleaned = cleanBookNotesFormatting(rawNoteLines.join("\n"));
        if (cleaned) {
          sessionNotes = cleaned;
          attachedResumoDates.add(ev.date);
        }
      }
    }

    logs.push({
      id: hashId(
        "imp_rlog",
        `${bookId}|${ev.date}|${ev.eventType}|${ev.pageNumber ?? "null"}|${idx}`
      ),
      bookId,
      date: ev.date,
      eventType: ev.eventType,
      pageNumber: ev.pageNumber,
      pagesReadDelta: delta,
      notes: sessionNotes,
    });
  }

  // Any leftover dated resumo that wasn't matched in Reading Journey gets a 'note' reading log
  for (const [date, noteLines] of notesByDate.entries()) {
    if (attachedResumoDates.has(date)) continue;
    const cleaned = cleanBookNotesFormatting(noteLines.join("\n"));
    if (!cleaned) continue;
    logs.push({
      id: hashId("imp_rlog", `${bookId}|${date}|note`),
      bookId,
      date,
      eventType: "note",
      pageNumber: null,
      pagesReadDelta: 0,
      notes: cleaned,
    });
  }

  return {
    id: bookId,
    title: fileNameWithoutExt.trim(),
    author,
    tags: Array.from(new Set(tags)),
    totalPages,
    currentPage,
    status,
    publishedDate,
    coverUrl,
    startedAt,
    finishedAt,
    logs,
  };
}
