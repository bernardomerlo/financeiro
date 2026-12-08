import type { BookStatus, ReadingEventType } from "./types";

export const BOOK_STATUS_META: Record<
  BookStatus,
  { label: string; badgeClass: string }
> = {
  reading: {
    label: "Lendo",
    badgeClass: "bg-success-soft text-success border-success-border",
  },
  finished: {
    label: "Concluído",
    badgeClass: "bg-info-soft text-info border-info-border",
  },
  to_read: {
    label: "Quero Ler",
    badgeClass: "bg-surface-raised text-content-muted border-border",
  },
  abandoned: {
    label: "Abandonado",
    badgeClass: "bg-warning-soft text-warning border-warning-border",
  },
};

export const READING_EVENT_META: Record<
  ReadingEventType,
  { label: string; badgeClass: string }
> = {
  started: {
    label: "Iniciou",
    badgeClass: "bg-success-soft text-success border-success-border",
  },
  progress: {
    label: "Leitura",
    badgeClass: "bg-purple-soft text-purple border-purple-border",
  },
  finished: {
    label: "Concluiu",
    badgeClass: "bg-info-soft text-info border-info-border",
  },
  abandoned: {
    label: "Abandonou",
    badgeClass: "bg-warning-soft text-warning border-warning-border",
  },
  note: {
    label: "Resumo",
    badgeClass: "bg-surface-raised text-content-muted border-border",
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
