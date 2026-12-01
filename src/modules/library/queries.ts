import { asc, desc, eq } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { settings } from "@/db/schema";
import { BI_SETTING_KEYS, parseLibraryGoals } from "@/core/bi/config";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { buildLibraryAnalytics } from "./analytics";
import { books, readingLogs } from "./schema";
import {
  computeBookProgressPct,
  normalizeBookCoverUrl,
  parseTagsJson,
} from "./library-utils";
import type {
  BookDetailData,
  BookDTO,
  BookStatus,
  LibraryDashboardData,
  ReadingEventType,
  ReadingLogDTO,
} from "./types";

function mapBookRow(
  row: typeof books.$inferSelect,
  stats?: { sessionsCount: number; lastReadDate: string | null }
): BookDTO {
  const status = (row.status as BookStatus) || "to_read";
  const currentPage = Math.max(0, row.currentPage ?? 0);
  const totalPages = row.totalPages ?? null;

  return {
    id: row.id,
    title: row.title,
    author: row.author,
    tags: parseTagsJson(row.tags),
    totalPages,
    currentPage,
    progressPct: computeBookProgressPct(currentPage, totalPages, status),
    status,
    publishedDate: row.publishedDate ?? null,
    coverUrl: normalizeBookCoverUrl(row.coverUrl),
    rating: row.rating ?? null,
    notesMarkdown: row.notesMarkdown ?? "",
    startedAt: row.startedAt ?? null,
    finishedAt: row.finishedAt ?? null,
    sessionsCount: stats?.sessionsCount ?? 0,
    lastReadDate: stats?.lastReadDate ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapLogRow(
  row: typeof readingLogs.$inferSelect,
  bookTitle?: string
): ReadingLogDTO {
  return {
    id: row.id,
    bookId: row.bookId,
    bookTitle,
    date: row.date,
    eventType: (row.eventType as ReadingEventType) || "progress",
    pageNumber: row.pageNumber ?? null,
    pagesReadDelta: row.pagesReadDelta ?? 0,
    notes: row.notes ?? "",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function getLibraryDashboardData(): Promise<LibraryDashboardData> {
  await ensureSchema();

  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const currentYear = Number(todayIso.slice(0, 4));
  const yearPrefix = `${currentYear}-`;

  const [bookRows, logRows, goalSettingRows] = await Promise.all([
    db.select().from(books).orderBy(asc(books.title)),
    db
      .select()
      .from(readingLogs)
      .orderBy(desc(readingLogs.date), desc(readingLogs.createdAt)),
    db
      .select()
      .from(settings)
      .where(eq(settings.key, BI_SETTING_KEYS.libraryGoals))
      .limit(1),
  ]);

  const goals = parseLibraryGoals(goalSettingRows[0]?.value);

  const bookTitleMap = new Map(bookRows.map((b) => [b.id, b.title]));
  const statsByBook = new Map<
    string,
    { sessionsCount: number; lastReadDate: string | null }
  >();

  let pagesReadCurrentYear = 0;
  let totalPagesReadAllTime = 0;
  const readingDatesYear = new Set<string>();

  for (const log of logRows) {
    const delta = Math.max(0, log.pagesReadDelta ?? 0);
    totalPagesReadAllTime += delta;
    if (log.date.startsWith(yearPrefix)) {
      pagesReadCurrentYear += delta;
      readingDatesYear.add(log.date);
    }

    const st = statsByBook.get(log.bookId) ?? {
      sessionsCount: 0,
      lastReadDate: null,
    };
    st.sessionsCount += 1;
    if (!st.lastReadDate || log.date > st.lastReadDate) {
      st.lastReadDate = log.date;
    }
    statsByBook.set(log.bookId, st);
  }

  const mappedBooks = bookRows.map((b) =>
    mapBookRow(b, statsByBook.get(b.id))
  );

  // Sort books: currently reading first (most recently read first), then to_read, finished, abandoned
  const statusRank: Record<BookStatus, number> = {
    reading: 0,
    to_read: 1,
    finished: 2,
    abandoned: 3,
  };
  mappedBooks.sort((a, b) => {
    const rDiff = statusRank[a.status] - statusRank[b.status];
    if (rDiff !== 0) return rDiff;
    if (a.lastReadDate && b.lastReadDate && a.lastReadDate !== b.lastReadDate) {
      return b.lastReadDate.localeCompare(a.lastReadDate);
    }
    if (a.lastReadDate && !b.lastReadDate) return -1;
    if (!a.lastReadDate && b.lastReadDate) return 1;
    return a.title.localeCompare(b.title, "pt-BR");
  });

  const readingCount = mappedBooks.filter((b) => b.status === "reading").length;
  const finishedCount = mappedBooks.filter(
    (b) => b.status === "finished"
  ).length;
  const abandonedCount = mappedBooks.filter(
    (b) => b.status === "abandoned"
  ).length;
  const toReadCount = mappedBooks.filter((b) => b.status === "to_read").length;
  const finishedCurrentYearCount = mappedBooks.filter(
    (b) =>
      b.status === "finished" &&
      ((b.finishedAt && b.finishedAt.startsWith(yearPrefix)) ||
        (b.lastReadDate && b.lastReadDate.startsWith(yearPrefix)))
  ).length;

  const analytics = buildLibraryAnalytics({
    books: mappedBooks.map((b) => ({
      id: b.id,
      title: b.title,
      status: b.status,
      tags: b.tags,
      totalPages: b.totalPages,
      currentPage: b.currentPage,
      startedAt: b.startedAt,
      finishedDate: b.finishedAt ?? b.lastReadDate,
    })),
    logs: logRows.map((l) => ({
      bookId: l.bookId,
      date: l.date,
      pagesReadDelta: l.pagesReadDelta ?? 0,
    })),
    goals,
    today: todayIso,
  });

  return {
    books: mappedBooks,
    recentLogs: logRows
      .slice(0, 20)
      .map((l) => mapLogRow(l, bookTitleMap.get(l.bookId))),
    summary: {
      totalBooks: mappedBooks.length,
      readingCount,
      finishedCount,
      abandonedCount,
      toReadCount,
      finishedCurrentYearCount,
      pagesReadCurrentYear,
      readingDaysCurrentYear: readingDatesYear.size,
      totalPagesReadAllTime,
    },
    currentYear,
    todayIso,
    goals,
    analytics,
  };
}

export async function getBookDetailData(
  bookId: string
): Promise<BookDetailData | null> {
  await ensureSchema();

  const [bookRows, logRows] = await Promise.all([
    db.select().from(books).where(eq(books.id, bookId)).limit(1),
    db
      .select()
      .from(readingLogs)
      .where(eq(readingLogs.bookId, bookId))
      .orderBy(desc(readingLogs.date), desc(readingLogs.createdAt)),
  ]);

  const row = bookRows[0];
  if (!row) return null;

  const book = mapBookRow(row, {
    sessionsCount: logRows.length,
    lastReadDate: logRows[0]?.date ?? null,
  });

  return {
    book,
    logs: logRows.map((l) => mapLogRow(l, book.title)),
  };
}
