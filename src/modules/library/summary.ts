import { and, asc, gte, lte } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { books, readingLogs } from "./schema";

export interface LibraryDailyBookEntry {
  bookId: string;
  bookTitle: string;
  author: string;
  eventType: string;
  pageNumber: number | null;
  pagesReadDelta: number;
  notes: string;
}

export interface LibraryDailySummary {
  date: string;
  didRead: boolean;
  totalPagesDelta: number;
  sessionsCount: number;
  entries: LibraryDailyBookEntry[];
}

export async function getLibraryDailySummaryMap(
  startDate: string,
  endDate: string
): Promise<Map<string, LibraryDailySummary>> {
  await ensureSchema();

  const [logs, allBooks] = await Promise.all([
    db
      .select()
      .from(readingLogs)
      .where(and(gte(readingLogs.date, startDate), lte(readingLogs.date, endDate)))
      .orderBy(asc(readingLogs.date), asc(readingLogs.createdAt)),
    db.select({ id: books.id, title: books.title, author: books.author }).from(books),
  ]);

  const bookMap = new Map(allBooks.map((b) => [b.id, b]));
  const map = new Map<string, LibraryDailySummary>();

  for (const log of logs) {
    let summary = map.get(log.date);
    if (!summary) {
      summary = {
        date: log.date,
        didRead: true,
        totalPagesDelta: 0,
        sessionsCount: 0,
        entries: [],
      };
      map.set(log.date, summary);
    }

    const bookInfo = bookMap.get(log.bookId);
    summary.sessionsCount += 1;
    summary.totalPagesDelta += Math.max(0, log.pagesReadDelta);
    summary.entries.push({
      bookId: log.bookId,
      bookTitle: bookInfo?.title ?? "Livro",
      author: bookInfo?.author ?? "",
      eventType: log.eventType,
      pageNumber: log.pageNumber,
      pagesReadDelta: log.pagesReadDelta,
      notes: log.notes,
    });
  }

  return map;
}
