import { asc, desc, eq, or } from "drizzle-orm";
import { client, db, ensureSchema } from "@/db";
import { settings } from "@/db/schema";
import {
  BI_SETTING_KEYS,
  parseTicketSla,
  type TicketSlaConfig,
} from "@/core/bi/config";
import { bujoDays, bujoEntityLinks } from "@/modules/bujo/schema";
import { books } from "@/modules/library/schema";
import { knowledgeAssets, notes } from "./schema";
import {
  computeKnowledgeHealthReport,
  type KnowledgeHealthReport,
} from "./health-analytics";
import {
  buildExcerpt,
  buildKnowledgeFolderTree,
  parsePropertiesJson,
  parseTagsJson,
} from "./knowledge-utils";
import {
  getNoteContextLabel,
  isTicketOpenStatus,
  resolveNoteSpace,
  SEARCH_HL_END,
  SEARCH_HL_START,
  type KnowledgeSpaceId,
} from "./knowledge-spaces";
import {
  buildTicketTimeline,
  linkTicketHierarchy,
  type EnrichedTicket,
} from "./ticket-lifecycle";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import type {
  KnowledgeDashboardData,
  KnowledgeSearchHit,
  NoteConnectionItem,
  NoteDetailData,
  NoteDTO,
  NoteSummaryDTO,
  NoteType,
} from "./types";

function mapSummary(row: typeof notes.$inferSelect): NoteSummaryDTO {
  const noteType = (row.noteType as NoteType) || "general";
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    folderPath: row.folderPath,
    noteType,
    tags: parseTagsJson(row.tags),
    properties: parsePropertiesJson(row.propertiesJson),
    isPinned: Boolean(row.isPinned),
    isArchived: Boolean(row.isArchived),
    excerpt: buildExcerpt(row.contentMarkdown, noteType),
    updatedAt: row.updatedAt,
  };
}

function mapFull(row: typeof notes.$inferSelect): NoteDTO {
  return {
    ...mapSummary(row),
    contentMarkdown: row.contentMarkdown,
    createdAt: row.createdAt,
  };
}

export async function getKnowledgeDashboardData(): Promise<KnowledgeDashboardData> {
  await ensureSchema();

  const rows = await db
    .select()
    .from(notes)
    .where(eq(notes.isArchived, 0))
    .orderBy(desc(notes.isPinned), desc(notes.updatedAt), asc(notes.title));

  const mapped = rows.map(mapSummary);
  const tree = buildKnowledgeFolderTree(mapped);

  const catMap = new Map<string, number>();
  for (const n of mapped) {
    catMap.set(n.category, (catMap.get(n.category) ?? 0) + 1);
  }
  const categories = Array.from(catMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));

  const tickets = mapped.filter((n) => n.noteType === "ticket");
  const openTicketsCount = tickets.filter((t) =>
    isTicketOpenStatus(t.properties.status)
  ).length;

  return {
    notes: mapped,
    tree,
    categories,
    stats: {
      totalNotes: mapped.length,
      contactsCount: mapped.filter((n) => n.noteType === "contact").length,
      systemsCount: mapped.filter((n) => n.noteType === "system").length,
      openTicketsCount,
      totalTicketsCount: tickets.length,
      coursesCount: mapped.filter((n) => n.noteType === "course").length,
      techCount: mapped.filter((n) => n.noteType === "tech").length,
      projectsCount: mapped.filter((n) => n.noteType === "project" || n.noteType === "kanban").length,
    },
  };
}

export async function getEnrichedTicketsData(): Promise<EnrichedTicket[]> {
  await ensureSchema();
  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const rows = await db
    .select()
    .from(notes)
    .where(eq(notes.isArchived, 0))
    .orderBy(desc(notes.updatedAt), asc(notes.title));

  const ticketRows = rows.filter((r) => r.noteType === "ticket");
  const enriched = ticketRows.map((row) =>
    buildTicketTimeline(mapSummary(row), row.contentMarkdown, todayIso)
  );
  return linkTicketHierarchy(enriched);
}

export async function getNoteDetailBySlug(
  slug: string
): Promise<NoteDetailData | null> {
  await ensureSchema();

  const [noteRows, allNotesRows] = await Promise.all([
    db.select().from(notes).where(eq(notes.slug, slug)).limit(1),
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
        contentMarkdown: notes.contentMarkdown,
        isPinned: notes.isPinned,
        isArchived: notes.isArchived,
        createdAt: notes.createdAt,
        updatedAt: notes.updatedAt,
      })
      .from(notes)
      .where(eq(notes.isArchived, 0))
      .orderBy(asc(notes.title)),
  ]);

  const row = noteRows[0];
  if (!row) return null;

  const note = mapFull(row);
  const noteById = new Map(allNotesRows.map((r) => [r.id, r]));
  const noteBySlug = new Map(allNotesRows.map((r) => [r.slug, r]));
  const noteTitleSlug = note.title.trim().toLowerCase();

  // Query outgoing & incoming entity links matching this note's id, slug, or normalized title
  const linkRows = await db
    .select()
    .from(bujoEntityLinks)
    .where(
      or(
        eq(bujoEntityLinks.sourceId, note.id),
        eq(bujoEntityLinks.targetSlug, note.slug),
        eq(bujoEntityLinks.targetSlug, noteTitleSlug)
      )
    );

  const outgoing: NoteConnectionItem[] = [];
  const backlinks: NoteConnectionItem[] = [];
  const seenOut = new Set<string>();
  const seenBack = new Set<string>();

  for (const l of linkRows) {
    if (l.sourceType === "note" && l.sourceId === note.id) {
      if (seenOut.has(l.targetSlug)) continue;
      seenOut.add(l.targetSlug);
      if (/^\d{4}-\d{2}-\d{2}$/.test(l.targetSlug)) {
        outgoing.push({
          id: l.id,
          direction: "outgoing",
          entityType: "bujo_day",
          title: l.targetSlug,
          subtitle: "Dia no Bullet Journal",
          href: `/bujo/${l.targetSlug}`,
        });
      } else {
        const targetNote = noteBySlug.get(l.targetSlug);
        if (targetNote) {
          outgoing.push({
            id: l.id,
            direction: "outgoing",
            entityType: "note",
            title: targetNote.title,
            subtitle: targetNote.category,
            href: `/notas/${targetNote.slug}`,
          });
        }
      }
      continue;
    }

    // Incoming backlink
    if (l.sourceId === note.id) continue;
    const key = `${l.sourceType}:${l.sourceId}`;
    if (seenBack.has(key)) continue;
    seenBack.add(key);

    if (l.sourceType === "note") {
      const srcNote = noteById.get(l.sourceId);
      if (srcNote) {
        backlinks.push({
          id: l.id,
          direction: "backlink",
          entityType: "note",
          title: srcNote.title,
          subtitle: srcNote.category,
          href: `/notas/${srcNote.slug}`,
        });
      }
    } else if (l.sourceType === "bujo_day" || l.sourceType === "bujo_task") {
      const dateMatch = l.sourceId.match(/\d{4}-\d{2}-\d{2}/);
      backlinks.push({
        id: l.id,
        direction: "backlink",
        entityType: l.sourceType === "bujo_day" ? "bujo_day" : "bujo_task",
        title: dateMatch ? dateMatch[0] : l.sourceId,
        subtitle:
          l.sourceType === "bujo_day" ? "Considerações do Dia (BuJo)" : "Tarefa no BuJo",
        href: dateMatch ? `/bujo/${dateMatch[0]}` : "/bujo",
      });
    }
  }

  // Also link related tickets when viewing a system note
  const relatedTickets =
    note.noteType === "system"
      ? allNotesRows
          .filter((r) => r.noteType === "ticket")
          .map(mapSummary)
          .filter((t) =>
            (t.properties.systemRef ?? []).some(
              (ref) =>
                ref.slug === note.slug ||
                ref.label.trim().toLowerCase() === noteTitleSlug
            )
          )
      : [];

  return {
    note,
    outgoing,
    backlinks,
    relatedTickets,
    allNoteRefs: allNotesRows.map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      category: r.category,
      folderPath: r.folderPath,
      noteType: (r.noteType as NoteType) || "general",
    })),
  };
}

export async function searchKnowledgeNotes(opts: {
  query: string;
  space?: KnowledgeSpaceId | "all";
  noteType?: NoteType | "all";
  limit?: number;
}): Promise<KnowledgeSearchHit[]> {
  await ensureSchema();
  const q = opts.query.trim();
  const limit = opts.limit ?? 30;
  if (!q) return [];

  const tokens = q
    .replace(/["*^():[\]]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const ftsExpr = tokens.map((tok) => `${tok}*`).join(" ");
  const qLower = q.toLowerCase();

  type RawHit = {
    row: typeof notes.$inferSelect;
    snippet: string | null;
    fromFts: boolean;
  };
  const hitMap = new Map<string, RawHit>();

  if (ftsExpr) {
    try {
      const ftsRes = await client.execute({
        sql: `SELECT n.*, snippet(notes_fts, 5, ?, ?, '...', 22) AS fts_snippet
              FROM notes_fts f
              INNER JOIN notes n ON n.id = f.note_id
              WHERE notes_fts MATCH ? AND n.is_archived = 0
              ORDER BY bm25(notes_fts, 4.0, 1.5, 1.0, 2.0, 1.0), n.is_pinned DESC, n.updated_at DESC
              LIMIT ?`,
        args: [SEARCH_HL_START, SEARCH_HL_END, ftsExpr, limit * 2],
      });

      for (const r of ftsRes.rows) {
        const mappedRow: typeof notes.$inferSelect = {
          id: String(r.id),
          slug: String(r.slug),
          title: String(r.title),
          category: String(r.category),
          folderPath: String(r.folder_path),
          noteType: String(r.note_type),
          tags: String(r.tags ?? "[]"),
          propertiesJson: String(r.properties_json ?? "{}"),
          contentMarkdown: String(r.content_markdown ?? ""),
          isPinned: Number(r.is_pinned ?? 0),
          isArchived: Number(r.is_archived ?? 0),
          createdAt: String(r.created_at),
          updatedAt: String(r.updated_at),
        };
        hitMap.set(mappedRow.id, {
          row: mappedRow,
          snippet: r.fts_snippet ? String(r.fts_snippet) : null,
          fromFts: true,
        });
      }
    } catch {
      // Fallback below
    }
  }

  // Also search properties/substrings cleanly so emails, phone numbers, repo URLs, or partial substrings always match
  const likePattern = `%${qLower}%`;
  const likeRows = await client.execute({
    sql: `SELECT * FROM notes
          WHERE is_archived = 0
            AND (
              LOWER(title) LIKE ?
              OR LOWER(tags) LIKE ?
              OR LOWER(properties_json) LIKE ?
              OR LOWER(folder_path) LIKE ?
              OR LOWER(content_markdown) LIKE ?
            )
          ORDER BY is_pinned DESC, updated_at DESC
          LIMIT ?`,
    args: [likePattern, likePattern, likePattern, likePattern, likePattern, limit * 2],
  });

  for (const r of likeRows.rows) {
    const id = String(r.id);
    if (hitMap.has(id)) continue;
    hitMap.set(id, {
      row: {
        id,
        slug: String(r.slug),
        title: String(r.title),
        category: String(r.category),
        folderPath: String(r.folder_path),
        noteType: String(r.note_type),
        tags: String(r.tags ?? "[]"),
        propertiesJson: String(r.properties_json ?? "{}"),
        contentMarkdown: String(r.content_markdown ?? ""),
        isPinned: Number(r.is_pinned ?? 0),
        isArchived: Number(r.is_archived ?? 0),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      },
      snippet: null,
      fromFts: false,
    });
  }

  const hits: KnowledgeSearchHit[] = [];
  for (const entry of hitMap.values()) {
    const summary = mapSummary(entry.row);
    const spaceId = resolveNoteSpace(summary.category, summary.noteType);
    if (opts.space && opts.space !== "all" && spaceId !== opts.space) continue;
    if (
      opts.noteType &&
      opts.noteType !== "all" &&
      summary.noteType !== opts.noteType
    ) {
      continue;
    }

    const matchSources: KnowledgeSearchHit["matchSources"] = [];
    if (summary.title.toLowerCase().includes(qLower)) matchSources.push("title");
    if (summary.tags.some((t) => t.toLowerCase().includes(qLower))) {
      matchSources.push("tags");
    }
    if (entry.row.propertiesJson.toLowerCase().includes(qLower)) {
      matchSources.push("properties");
    }
    if (
      entry.row.contentMarkdown.toLowerCase().includes(qLower) ||
      (entry.fromFts && Boolean(entry.snippet))
    ) {
      matchSources.push("content");
    }

    hits.push({
      id: summary.id,
      slug: summary.slug,
      title: summary.title,
      category: summary.category,
      folderPath: summary.folderPath,
      noteType: summary.noteType,
      tags: summary.tags,
      properties: summary.properties,
      isPinned: summary.isPinned,
      excerpt: summary.excerpt,
      snippet: entry.snippet,
      matchSources: matchSources.length > 0 ? matchSources : ["content"],
      updatedAt: summary.updatedAt,
    });

    if (hits.length >= limit) break;
  }

  return hits;
}

export interface GlobalSearchResultItem {
  id: string;
  kind: "note" | "book" | "bujo_day" | "album";
  title: string;
  subtitle: string;
  href: string;
}

export async function searchHubEntities(
  rawQuery: string,
  limit = 16
): Promise<GlobalSearchResultItem[]> {
  await ensureSchema();
  const q = rawQuery.trim();
  if (!q) return [];

  const results: GlobalSearchResultItem[] = [];

  // 1. Search Knowledge notes via FTS5 (prefix token matching) with LIKE fallback
  const sanitizedFts = q
    .replace(/["*^():]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => `${tok}*`)
    .join(" ");

  let matchedNotes: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
    folder_path: string;
  }> = [];

  if (sanitizedFts) {
    try {
      const ftsRes = await client.execute({
        sql: `SELECT n.id, n.slug, n.title, n.category, n.folder_path
              FROM notes_fts f
              INNER JOIN notes n ON n.id = f.note_id
              WHERE notes_fts MATCH ? AND n.is_archived = 0
              ORDER BY bm25(notes_fts)
              LIMIT ?`,
        args: [sanitizedFts, limit],
      });
      matchedNotes = ftsRes.rows.map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        title: String(r.title),
        category: String(r.category),
        folder_path: String(r.folder_path),
      }));
    } catch {
      matchedNotes = [];
    }
  }

  if (matchedNotes.length === 0) {
    const likePattern = `%${q.toLowerCase()}%`;
    const likeRes = await client.execute({
      sql: `SELECT id, slug, title, category, folder_path
            FROM notes
            WHERE is_archived = 0
              AND (LOWER(title) LIKE ? OR LOWER(folder_path) LIKE ? OR LOWER(tags) LIKE ? OR LOWER(content_markdown) LIKE ?)
            ORDER BY is_pinned DESC, updated_at DESC
            LIMIT ?`,
      args: [likePattern, likePattern, likePattern, likePattern, limit],
    });
    matchedNotes = likeRes.rows.map((r) => ({
      id: String(r.id),
      slug: String(r.slug),
      title: String(r.title),
      category: String(r.category),
      folder_path: String(r.folder_path),
    }));
  }

  for (const n of matchedNotes) {
    results.push({
      id: `note_${n.id}`,
      kind: "note",
      title: n.title,
      subtitle: getNoteContextLabel({
        category: n.category,
        folderPath: n.folder_path,
        noteType: "general",
      }),
      href: `/notas/${n.slug}`,
    });
  }

  // 2. Search Books in Biblioteca, 1001 Albums, and BuJo Days
  const likePattern = `%${q.toLowerCase()}%`;
  const [bookRes, albumRes, dayRes] = await Promise.all([
    client.execute({
      sql: `SELECT id, title, author FROM books
            WHERE LOWER(title) LIKE ? OR LOWER(author) LIKE ? OR LOWER(tags) LIKE ?
            LIMIT 6`,
      args: [likePattern, likePattern, likePattern],
    }),
    client.execute({
      sql: `SELECT id, date, album_name, artist, remote_rating, local_rating
            FROM music_daily_albums
            WHERE LOWER(album_name) LIKE ?
               OR LOWER(artist) LIKE ?
               OR LOWER(genres_json) LIKE ?
               OR date LIKE ?
            ORDER BY date DESC
            LIMIT 6`,
      args: [likePattern, likePattern, likePattern, likePattern],
    }),
    db
      .select({ date: bujoDays.date, todayNote: bujoDays.todayNote })
      .from(bujoDays)
      .orderBy(desc(bujoDays.date))
      .limit(200),
  ]);

  for (const b of bookRes.rows) {
    results.push({
      id: `book_${String(b.id)}`,
      kind: "book",
      title: String(b.title),
      subtitle: `Biblioteca${b.author ? ` • ${String(b.author)}` : ""}`,
      href: `/biblioteca/${String(b.id)}`,
    });
  }

  for (const a of albumRes.rows) {
    const ratingVal =
      a.remote_rating != null
        ? Number(a.remote_rating)
        : a.local_rating != null
          ? Number(a.local_rating)
          : null;
    results.push({
      id: `album_${String(a.id)}`,
      kind: "album",
      title: String(a.album_name),
      subtitle: `1001 Albums • ${String(a.artist)} • ${String(a.date)}${
        ratingVal != null ? ` • ${ratingVal}★` : ""
      }`,
      href: `/bujo/${String(a.date)}`,
    });
  }

  const qLower = q.toLowerCase();
  for (const d of dayRes) {
    if (
      d.date.includes(qLower) ||
      d.todayNote.toLowerCase().includes(qLower)
    ) {
      results.push({
        id: `bujo_${d.date}`,
        kind: "bujo_day",
        title: `BuJo ${d.date}`,
        subtitle: d.todayNote.trim().slice(0, 60) || "Registro do dia",
        href: `/bujo/${d.date}`,
      });
      if (results.length >= limit + 6) break;
    }
  }

  return results.slice(0, limit);
}

export async function getTicketSlaConfig(): Promise<TicketSlaConfig> {
  await ensureSchema();
  const rows = await db
    .select()
    .from(settings)
    .where(eq(settings.key, BI_SETTING_KEYS.ticketSla))
    .limit(1);
  return parseTicketSla(rows[0]?.value);
}

export async function getKnowledgeHealthData(
  explicitTodayIso?: string
): Promise<KnowledgeHealthReport> {
  await ensureSchema();
  const todayIso =
    explicitTodayIso ??
    getTodayIsoDate(new Date(), process.env.APP_TIMEZONE || undefined);

  const [noteRows, linkRows, assetRows] = await Promise.all([
    db
      .select({
        id: notes.id,
        slug: notes.slug,
        title: notes.title,
        category: notes.category,
        folderPath: notes.folderPath,
        noteType: notes.noteType,
        propertiesJson: notes.propertiesJson,
        contentMarkdown: notes.contentMarkdown,
        isArchived: notes.isArchived,
        createdAt: notes.createdAt,
        updatedAt: notes.updatedAt,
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
        id: knowledgeAssets.id,
        filename: knowledgeAssets.filename,
        sizeBytes: knowledgeAssets.sizeBytes,
      })
      .from(knowledgeAssets),
  ]);

  return computeKnowledgeHealthReport({
    todayIso,
    notes: noteRows.map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      category: r.category,
      folderPath: r.folderPath,
      noteType: ((r.noteType as NoteType) || "general"),
      properties: parsePropertiesJson(r.propertiesJson),
      contentMarkdown: r.contentMarkdown ?? "",
      isArchived: Boolean(r.isArchived),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    })),
    entityLinks: linkRows,
    assets: assetRows,
  });
}
