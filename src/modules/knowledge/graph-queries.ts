import { eq } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { bujoDays, bujoEntityLinks } from "@/modules/bujo/schema";
import { books, readingLogs } from "@/modules/library/schema";
import { notes } from "./schema";
import { buildHubGraphPayload, type HubGraphPayload } from "./graph-builder";

export async function getHubGraphData(): Promise<HubGraphPayload> {
  await ensureSchema();

  const [noteRows, linkRows, dayRows, bookRows, logRows] = await Promise.all([
    db
      .select({
        id: notes.id,
        slug: notes.slug,
        title: notes.title,
        category: notes.category,
        folderPath: notes.folderPath,
        noteType: notes.noteType,
        tags: notes.tags,
        propertiesJson: notes.propertiesJson,
      })
      .from(notes)
      .where(eq(notes.isArchived, 0)),
    db
      .select({
        sourceType: bujoEntityLinks.sourceType,
        sourceId: bujoEntityLinks.sourceId,
        targetSlug: bujoEntityLinks.targetSlug,
      })
      .from(bujoEntityLinks),
    db
      .select({
        date: bujoDays.date,
        todayNote: bujoDays.todayNote,
      })
      .from(bujoDays),
    db
      .select({
        id: books.id,
        title: books.title,
        author: books.author,
        status: books.status,
        tags: books.tags,
      })
      .from(books),
    db
      .select({
        bookId: readingLogs.bookId,
        date: readingLogs.date,
      })
      .from(readingLogs),
  ]);

  return buildHubGraphPayload({
    notes: noteRows,
    entityLinks: linkRows,
    bujoDays: dayRows,
    books: bookRows,
    readingLogs: logRows,
  });
}
