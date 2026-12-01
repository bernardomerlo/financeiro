import type { LibraryGoals } from "@/core/bi/config";
import type { LibraryAnalytics } from "./analytics";

export type BookStatus = "reading" | "finished" | "abandoned" | "to_read";

export type ReadingEventType =
  | "started"
  | "progress"
  | "finished"
  | "abandoned"
  | "note";

export interface BookDTO {
  id: string;
  title: string;
  author: string;
  tags: string[];
  totalPages: number | null;
  currentPage: number;
  progressPct: number;
  status: BookStatus;
  publishedDate: string | null;
  coverUrl: string | null;
  rating: number | null;
  notesMarkdown: string;
  startedAt: string | null;
  finishedAt: string | null;
  sessionsCount: number;
  lastReadDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReadingLogDTO {
  id: string;
  bookId: string;
  bookTitle?: string;
  date: string;
  eventType: ReadingEventType;
  pageNumber: number | null;
  pagesReadDelta: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryDashboardData {
  books: BookDTO[];
  recentLogs: ReadingLogDTO[];
  summary: {
    totalBooks: number;
    readingCount: number;
    finishedCount: number;
    abandonedCount: number;
    toReadCount: number;
    finishedCurrentYearCount: number;
    pagesReadCurrentYear: number;
    readingDaysCurrentYear: number;
    totalPagesReadAllTime: number;
  };
  currentYear: number;
  todayIso: string;
  goals: LibraryGoals;
  analytics: LibraryAnalytics;
}

export interface BookDetailData {
  book: BookDTO;
  logs: ReadingLogDTO[];
}
