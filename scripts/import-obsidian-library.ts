import fs from "node:fs";
import path from "node:path";
import { client, ensureSchema } from "../src/db";
import {
  parseObsidianBookMarkdown,
  type ParsedObsidianBook,
} from "../src/modules/library/obsidian-library-import";

const DEFAULT_LIBRARY_DIR = path.join(
  "C:",
  "Users",
  "Bernardo",
  "Documents",
  "Tudo",
  "2 - Biblioteca",
  "Livros"
);

async function runBatchStatements(
  statements: Array<{ sql: string; args: Array<string | number | null> }>,
  chunkSize = 50
) {
  for (let i = 0; i < statements.length; i += chunkSize) {
    await client.batch(statements.slice(i, i + chunkSize), "write");
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const rootArg = args.find((a) => !a.startsWith("--"));
  const livrosDir = rootArg || DEFAULT_LIBRARY_DIR;

  if (!fs.existsSync(livrosDir)) {
    throw new Error(`Diretório não encontrado: ${livrosDir}`);
  }

  await ensureSchema();

  const mdFiles = fs
    .readdirSync(livrosDir)
    .filter((f) => f.endsWith(".md"))
    .sort();

  const parsedBooks: ParsedObsidianBook[] = [];
  for (const file of mdFiles) {
    const title = path.basename(file, ".md");
    const raw = fs.readFileSync(path.join(livrosDir, file), "utf8");
    parsedBooks.push(parseObsidianBookMarkdown(title, raw));
  }

  const totalLogs = parsedBooks.reduce((acc, b) => acc + b.logs.length, 0);
  const withNotes = parsedBooks.reduce(
    (acc, b) => acc + b.logs.filter((l) => l.notes.trim().length > 0).length,
    0
  );

  console.log(
    JSON.stringify(
      {
        mode: dryRun ? "DRY_RUN" : "WRITE",
        sourceDir: livrosDir,
        booksCount: parsedBooks.length,
        statusBreakdown: {
          reading: parsedBooks.filter((b) => b.status === "reading").length,
          finished: parsedBooks.filter((b) => b.status === "finished").length,
          abandoned: parsedBooks.filter((b) => b.status === "abandoned").length,
          to_read: parsedBooks.filter((b) => b.status === "to_read").length,
        },
        readingLogsCount: totalLogs,
        logsWithNotes: withNotes,
      },
      null,
      2
    )
  );

  if (dryRun) {
    console.log("Dry-run da Biblioteca concluído.");
    return;
  }

  const nowIso = new Date().toISOString();

  const bookStatements = parsedBooks.map((b) => ({
    sql: `INSERT INTO books (
            id, title, author, tags, total_pages, current_page, status,
            published_date, cover_url, rating, notes_markdown,
            started_at, finished_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '', ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            author = excluded.author,
            tags = excluded.tags,
            total_pages = COALESCE(books.total_pages, excluded.total_pages),
            current_page = MAX(books.current_page, excluded.current_page),
            status = excluded.status,
            published_date = COALESCE(books.published_date, excluded.published_date),
            cover_url = COALESCE(books.cover_url, excluded.cover_url),
            started_at = COALESCE(books.started_at, excluded.started_at),
            finished_at = COALESCE(books.finished_at, excluded.finished_at),
            updated_at = excluded.updated_at`,
    args: [
      b.id,
      b.title,
      b.author,
      JSON.stringify(b.tags),
      b.totalPages,
      b.currentPage,
      b.status,
      b.publishedDate,
      b.coverUrl,
      b.startedAt,
      b.finishedAt,
      nowIso,
      nowIso,
    ] as Array<string | number | null>,
  }));

  const logStatements = parsedBooks.flatMap((b) =>
    b.logs.map((l) => ({
      sql: `INSERT INTO reading_logs (
              id, book_id, date, event_type, page_number, pages_read_delta,
              notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              date = excluded.date,
              event_type = excluded.event_type,
              page_number = excluded.page_number,
              pages_read_delta = excluded.pages_read_delta,
              notes = CASE
                WHEN LENGTH(TRIM(reading_logs.notes)) > 0 THEN reading_logs.notes
                ELSE excluded.notes
              END,
              updated_at = excluded.updated_at`,
      args: [
        l.id,
        l.bookId,
        l.date,
        l.eventType,
        l.pageNumber,
        l.pagesReadDelta,
        l.notes,
        `${l.date}T12:00:00.000Z`,
        nowIso,
      ] as Array<string | number | null>,
    }))
  );

  await runBatchStatements(bookStatements);
  await runBatchStatements(logStatements);

  console.log(
    `Importação concluída: ${bookStatements.length} livros e ${logStatements.length} registros de leitura sincronizados no Turso.`
  );
}

main().catch((err) => {
  console.error("Erro fatal na importação da Biblioteca:", err);
  process.exit(1);
});
