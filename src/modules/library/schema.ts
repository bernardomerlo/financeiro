import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const books = sqliteTable("books", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  author: text("author").default("").notNull(),
  tags: text("tags").default("[]").notNull(), // JSON string array
  totalPages: integer("total_pages"),
  currentPage: integer("current_page").default(0).notNull(),
  status: text("status").default("to_read").notNull(), // 'reading' | 'finished' | 'abandoned' | 'to_read'
  publishedDate: text("published_date"),
  coverUrl: text("cover_url"),
  rating: integer("rating"), // optional 1..5
  notesMarkdown: text("notes_markdown").default("").notNull(),
  startedAt: text("started_at"), // YYYY-MM-DD
  finishedAt: text("finished_at"), // YYYY-MM-DD
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const readingLogs = sqliteTable("reading_logs", {
  id: text("id").primaryKey(),
  bookId: text("book_id").notNull(),
  date: text("date").notNull(), // YYYY-MM-DD
  eventType: text("event_type").default("progress").notNull(), // 'started' | 'progress' | 'finished' | 'abandoned' | 'note'
  pageNumber: integer("page_number"),
  pagesReadDelta: integer("pages_read_delta").default(0).notNull(),
  notes: text("notes").default("").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
