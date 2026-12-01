"use server";

import { revalidatePath } from "next/cache";
import { asc, eq } from "drizzle-orm";
import { client, db, ensureSchema } from "@/db";
import {
  BI_SETTING_KEYS,
  parseLibraryGoals,
  type LibraryGoals,
} from "@/core/bi/config";
import { isValidIsoDate } from "@/modules/bujo/bujo-utils";
import { normalizeBookCoverUrl } from "./library-utils";
import { books, readingLogs } from "./schema";
import type { BookStatus, ReadingEventType } from "./types";

function revalidateLibraryPaths(bookId?: string, date?: string) {
  revalidatePath("/");
  revalidatePath("/biblioteca");
  if (bookId) {
    revalidatePath(`/biblioteca/${bookId}`);
  }
  revalidatePath("/bujo");
  if (date) {
    revalidatePath(`/bujo/${date}`);
    revalidatePath(`/bujo/mes/${date.slice(0, 7)}`);
  }
  revalidatePath("/financeiro/insights");
}

function cleanTagsInput(tags: string[]): string[] {
  return Array.from(
    new Set(
      tags
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 12)
    )
  );
}

export async function createBookAction(input: {
  title: string;
  author?: string;
  tags?: string[];
  totalPages?: number | null;
  status?: BookStatus;
  publishedDate?: string | null;
  coverUrl?: string | null;
  notesMarkdown?: string;
}): Promise<{ ok: boolean; id: string }> {
  await ensureSchema();

  const cleanTitle = input.title.trim();
  if (!cleanTitle) {
    throw new Error("O título do livro é obrigatório.");
  }

  const id = `book_${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  const totalPages =
    input.totalPages != null && input.totalPages > 0
      ? Math.round(input.totalPages)
      : null;

  await db.insert(books).values({
    id,
    title: cleanTitle,
    author: input.author?.trim() ?? "",
    tags: JSON.stringify(cleanTagsInput(input.tags ?? [])),
    totalPages,
    currentPage: 0,
    status: input.status ?? "to_read",
    publishedDate: input.publishedDate?.trim() || null,
    coverUrl: normalizeBookCoverUrl(input.coverUrl),
    rating: null,
    notesMarkdown: input.notesMarkdown ?? "",
    startedAt: null,
    finishedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  revalidateLibraryPaths(id);
  return { ok: true, id };
}

export async function updateBookAction(input: {
  id: string;
  title?: string;
  author?: string;
  tags?: string[];
  totalPages?: number | null;
  currentPage?: number;
  status?: BookStatus;
  publishedDate?: string | null;
  coverUrl?: string | null;
  rating?: number | null;
  notesMarkdown?: string;
}): Promise<{ ok: boolean }> {
  await ensureSchema();

  const existing = await db
    .select()
    .from(books)
    .where(eq(books.id, input.id))
    .limit(1);
  if (!existing[0]) {
    throw new Error("Livro não encontrado.");
  }

  const nowIso = new Date().toISOString();
  const nextStatus = input.status ?? (existing[0].status as BookStatus);
  const nextTotalPages =
    input.totalPages !== undefined
      ? input.totalPages != null && input.totalPages > 0
        ? Math.round(input.totalPages)
        : null
      : existing[0].totalPages;

  let nextCurrentPage =
    input.currentPage !== undefined
      ? Math.max(0, Math.round(input.currentPage))
      : existing[0].currentPage;

  if (nextStatus === "finished" && nextTotalPages && nextCurrentPage < nextTotalPages) {
    nextCurrentPage = nextTotalPages;
  }

  const nextFinishedAt =
    nextStatus === "finished"
      ? existing[0].finishedAt || nowIso.slice(0, 10)
      : nextStatus === "reading" || nextStatus === "to_read"
        ? null
        : existing[0].finishedAt;

  await db
    .update(books)
    .set({
      ...(input.title !== undefined && { title: input.title.trim() || existing[0].title }),
      ...(input.author !== undefined && { author: input.author.trim() }),
      ...(input.tags !== undefined && {
        tags: JSON.stringify(cleanTagsInput(input.tags)),
      }),
      totalPages: nextTotalPages,
      currentPage: nextCurrentPage,
      status: nextStatus,
      ...(input.publishedDate !== undefined && {
        publishedDate: input.publishedDate?.trim() || null,
      }),
      ...(input.coverUrl !== undefined && {
        coverUrl: normalizeBookCoverUrl(input.coverUrl),
      }),
      ...(input.rating !== undefined && {
        rating:
          input.rating != null
            ? Math.max(1, Math.min(5, Math.round(input.rating)))
            : null,
      }),
      ...(input.notesMarkdown !== undefined && {
        notesMarkdown: input.notesMarkdown,
      }),
      finishedAt: nextFinishedAt,
      updatedAt: nowIso,
    })
    .where(eq(books.id, input.id));

  revalidateLibraryPaths(input.id);
  return { ok: true };
}

export async function deleteBookAction(bookId: string): Promise<{ ok: boolean }> {
  await ensureSchema();
  await db.delete(readingLogs).where(eq(readingLogs.bookId, bookId));
  await db.delete(books).where(eq(books.id, bookId));
  revalidateLibraryPaths(bookId);
  return { ok: true };
}

export async function logReadingSessionAction(input: {
  bookId: string;
  date: string;
  eventType: ReadingEventType;
  pageNumber?: number | null;
  notes?: string;
}): Promise<{ ok: boolean; logId: string }> {
  await ensureSchema();

  if (!isValidIsoDate(input.date)) {
    throw new Error("Data inválida para registro de leitura.");
  }

  const existingRows = await db
    .select()
    .from(books)
    .where(eq(books.id, input.bookId))
    .limit(1);
  const book = existingRows[0];
  if (!book) {
    throw new Error("Livro não encontrado.");
  }

  const nowIso = new Date().toISOString();
  const prevPage = Math.max(0, book.currentPage ?? 0);
  let targetPage =
    input.pageNumber != null && Number.isFinite(input.pageNumber)
      ? Math.max(0, Math.round(input.pageNumber))
      : null;

  let nextStatus = (book.status as BookStatus) || "to_read";
  let startedAt = book.startedAt;
  let finishedAt = book.finishedAt;

  if (input.eventType === "started") {
    if (!startedAt) startedAt = input.date;
    if (nextStatus === "to_read" || nextStatus === "abandoned") {
      nextStatus = "reading";
    }
  } else if (input.eventType === "finished") {
    nextStatus = "finished";
    finishedAt = input.date;
    if (!startedAt) startedAt = input.date;
    if (book.totalPages && (targetPage == null || targetPage < book.totalPages)) {
      targetPage = book.totalPages;
    }
  } else if (input.eventType === "abandoned") {
    nextStatus = "abandoned";
  } else if (input.eventType === "progress") {
    if (!startedAt) startedAt = input.date;
    if (nextStatus === "to_read") nextStatus = "reading";
    if (
      book.totalPages != null &&
      targetPage != null &&
      targetPage >= book.totalPages
    ) {
      nextStatus = "finished";
      finishedAt = input.date;
    }
  }

  const pagesReadDelta =
    targetPage != null ? Math.max(0, targetPage - prevPage) : 0;
  const nextCurrentPage =
    targetPage != null ? Math.max(prevPage, targetPage) : prevPage;

  const logId = `rlog_${crypto.randomUUID()}`;
  await db.insert(readingLogs).values({
    id: logId,
    bookId: input.bookId,
    date: input.date,
    eventType: input.eventType,
    pageNumber: targetPage,
    pagesReadDelta,
    notes: input.notes?.trim() ?? "",
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  await db
    .update(books)
    .set({
      currentPage: nextCurrentPage,
      status: nextStatus,
      startedAt,
      finishedAt,
      updatedAt: nowIso,
    })
    .where(eq(books.id, input.bookId));

  revalidateLibraryPaths(input.bookId, input.date);
  return { ok: true, logId };
}

export async function deleteReadingLogAction(
  logId: string,
  bookId: string
): Promise<{ ok: boolean }> {
  await ensureSchema();

  const existing = await db
    .select()
    .from(readingLogs)
    .where(eq(readingLogs.id, logId))
    .limit(1);
  const removedDate = existing[0]?.date;

  await db.delete(readingLogs).where(eq(readingLogs.id, logId));

  // Recompute currentPage safely from remaining logs
  const remainingLogs = await db
    .select()
    .from(readingLogs)
    .where(eq(readingLogs.bookId, bookId))
    .orderBy(asc(readingLogs.date), asc(readingLogs.createdAt));

  const maxPage = remainingLogs.reduce(
    (max, r) => (r.pageNumber != null && r.pageNumber > max ? r.pageNumber : max),
    0
  );

  await db
    .update(books)
    .set({
      currentPage: maxPage,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(books.id, bookId));

  revalidateLibraryPaths(bookId, removedDate);
  return { ok: true };
}

export async function saveLibraryGoalsAction(
  input: Partial<LibraryGoals>
): Promise<{ ok: boolean; goals: LibraryGoals }> {
  await ensureSchema();
  const sanitized = parseLibraryGoals(JSON.stringify(input));
  await client.execute({
    sql: `INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`,
    args: [BI_SETTING_KEYS.libraryGoals, JSON.stringify(sanitized)],
  });
  revalidatePath("/");
  revalidatePath("/biblioteca");
  revalidatePath("/insights");
  return { ok: true, goals: sanitized };
}
