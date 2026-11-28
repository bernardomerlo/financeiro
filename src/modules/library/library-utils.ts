import type { BookStatus, ReadingEventType } from "./types";

export const BOOK_STATUS_META: Record<
  BookStatus,
  { label: string; badgeClass: string }
> = {
  reading: {
    label: "Lendo",
    badgeClass: "bg-[#e8f5e9] text-[#1b5e20] border-[#a5d6a7]",
  },
  finished: {
    label: "Concluído",
    badgeClass: "bg-[#e0f2fe] text-[#0369a1] border-[#bae6fd]",
  },
  to_read: {
    label: "Quero Ler",
    badgeClass: "bg-[#eff3f0] text-[#37473b] border-[#d5ded8]",
  },
  abandoned: {
    label: "Abandonado",
    badgeClass: "bg-[#fff3cd] text-[#7c5800] border-[#ffe69c]",
  },
};

export const READING_EVENT_META: Record<
  ReadingEventType,
  { label: string; badgeClass: string }
> = {
  started: {
    label: "Iniciou",
    badgeClass: "bg-[#e8f5e9] text-[#1b5e20] border-[#a5d6a7]",
  },
  progress: {
    label: "Leitura",
    badgeClass: "bg-[#f3e8ff] text-[#6b21a8] border-[#d8b4fe]",
  },
  finished: {
    label: "Concluiu",
    badgeClass: "bg-[#e0f2fe] text-[#0369a1] border-[#bae6fd]",
  },
  abandoned: {
    label: "Abandonou",
    badgeClass: "bg-[#fff3cd] text-[#7c5800] border-[#ffe69c]",
  },
  note: {
    label: "Resumo",
    badgeClass: "bg-[#eff3f0] text-[#37473b] border-[#d5ded8]",
  },
};

export function normalizeBookCoverUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("http://books.google.com/")) {
    return trimmed.replace("http://", "https://");
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

export function computeBookProgressPct(
  currentPage: number,
  totalPages: number | null,
  status: BookStatus
): number {
  if (status === "finished") return 100;
  if (!totalPages || totalPages <= 0) return currentPage > 0 ? 10 : 0;
  return Math.max(0, Math.min(100, Math.round((currentPage / totalPages) * 100)));
}

export function parseTagsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .map((x) => (typeof x === "string" ? x.trim() : ""))
        .filter(Boolean);
    }
  } catch {
    // ignore malformed json
  }
  return [];
}

/**
 * Strips inline Obsidian HTML <mark ...>...</mark> highlight tags to clean markdown text.
 */
export function cleanBookNotesFormatting(markdown: string): string {
  return markdown
    .replace(/<mark[^>]*>/gi, "**")
    .replace(/<\/mark>/gi, "**")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\r\n/g, "\n")
    .trim();
}
