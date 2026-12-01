"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { client, db, ensureSchema } from "@/db";
import {
  BI_SETTING_KEYS,
  parseTicketSla,
  type TicketSlaConfig,
} from "@/core/bi/config";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { bujoEntityLinks } from "@/modules/bujo/schema";
import {
  buildNoteSlug,
  extractNoteOutboundLinks,
  parsePropertiesJson,
} from "./knowledge-utils";
import {
  applyTicketStatusTransition,
  normalizeTicketStage,
  type TicketStage,
} from "./ticket-lifecycle";
import { notes } from "./schema";
import type { NoteEntityRef, NoteProperties, NoteType } from "./types";

function revalidateKnowledgePaths(slug?: string, bujoDate?: string) {
  revalidatePath("/");
  revalidatePath("/notas");
  revalidatePath("/bujo");
  if (slug) {
    revalidatePath(`/notas/${slug}`);
  }
  if (bujoDate) {
    revalidatePath(`/bujo/${bujoDate}`);
  }
  revalidatePath("/financeiro/insights");
}

async function syncNoteFtsAndLinks(params: {
  id: string;
  title: string;
  category: string;
  folderPath: string;
  tags: string[];
  contentMarkdown: string;
  properties: NoteProperties;
}) {
  const nowIso = new Date().toISOString();

  // Keep FTS5 in sync when available
  try {
    await client.execute({
      sql: `DELETE FROM notes_fts WHERE note_id = ?`,
      args: [params.id],
    });
    await client.execute({
      sql: `INSERT INTO notes_fts (note_id, title, category, folder_path, tags, content)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        params.id,
        params.title,
        params.category,
        params.folderPath,
        params.tags.join(" "),
        params.contentMarkdown,
      ],
    });
  } catch {
    // Graceful if FTS5 disabled locally
  }

  // Sync entity links cleanly
  const propSlugs: string[] = [];
  for (const list of [
    params.properties.stack,
    params.properties.stakeholders,
    params.properties.child,
    params.properties.systemRef,
    params.properties.professors,
  ]) {
    for (const ref of list ?? []) {
      if (ref.slug) propSlugs.push(ref.slug);
    }
  }
  if (params.properties.canvasRef?.slug) {
    propSlugs.push(params.properties.canvasRef.slug);
  }

  const outbound = extractNoteOutboundLinks(params.contentMarkdown, propSlugs);

  await db
    .delete(bujoEntityLinks)
    .where(
      and(
        eq(bujoEntityLinks.sourceType, "note"),
        eq(bujoEntityLinks.sourceId, params.id)
      )
    );

  if (outbound.length > 0) {
    await db.insert(bujoEntityLinks).values(
      outbound.map((lnk) => ({
        id: `nlink_${crypto.randomUUID()}`,
        sourceType: "note",
        sourceId: params.id,
        targetRaw: lnk.targetRaw,
        targetSlug: lnk.targetSlug,
        createdAt: nowIso,
      }))
    );
  }
}

export async function createNoteAction(input: {
  title: string;
  category: string;
  folderPath?: string;
  noteType?: NoteType;
  tags?: string[];
  properties?: NoteProperties;
  contentMarkdown?: string;
}): Promise<{ ok: boolean; id: string; slug: string }> {
  await ensureSchema();

  const cleanTitle = input.title.trim();
  if (!cleanTitle) {
    throw new Error("O título da nota é obrigatório.");
  }

  const category = input.category.trim() || "Projetos";
  const folderPath = input.folderPath?.trim() || category;
  let slug = buildNoteSlug(folderPath, cleanTitle);

  const collision = await db
    .select({ id: notes.id })
    .from(notes)
    .where(eq(notes.slug, slug))
    .limit(1);
  if (collision[0]) {
    slug = `${slug}-${Date.now().toString(36)}`;
  }

  const id = `note_${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  const cleanTags = Array.from(
    new Set(
      (input.tags ?? [])
        .map((t) => t.replace(/^#/, "").trim())
        .filter(Boolean)
    )
  );
  const properties = input.properties ?? {};
  const contentMarkdown = input.contentMarkdown ?? "";

  await db.insert(notes).values({
    id,
    slug,
    title: cleanTitle,
    category,
    folderPath,
    noteType: input.noteType ?? "general",
    tags: JSON.stringify(cleanTags),
    propertiesJson: JSON.stringify(properties),
    contentMarkdown,
    isPinned: 0,
    isArchived: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  await syncNoteFtsAndLinks({
    id,
    title: cleanTitle,
    category,
    folderPath,
    tags: cleanTags,
    contentMarkdown,
    properties,
  });

  revalidateKnowledgePaths(slug);
  return { ok: true, id, slug };
}

export async function updateNoteAction(input: {
  id: string;
  title?: string;
  category?: string;
  folderPath?: string;
  noteType?: NoteType;
  tags?: string[];
  properties?: NoteProperties;
  contentMarkdown?: string;
  isPinned?: boolean;
  isArchived?: boolean;
}): Promise<{ ok: boolean }> {
  await ensureSchema();

  const existing = await db
    .select()
    .from(notes)
    .where(eq(notes.id, input.id))
    .limit(1);
  const cur = existing[0];
  if (!cur) {
    throw new Error("Nota não encontrada.");
  }

  const nextTitle =
    input.title !== undefined ? input.title.trim() || cur.title : cur.title;
  const nextCategory =
    input.category !== undefined
      ? input.category.trim() || cur.category
      : cur.category;
  const nextFolderPath =
    input.folderPath !== undefined
      ? input.folderPath.trim() || cur.folderPath
      : cur.folderPath;
  const nextTags =
    input.tags !== undefined
      ? Array.from(
          new Set(
            input.tags
              .map((t) => t.replace(/^#/, "").trim())
              .filter(Boolean)
          )
        )
      : (JSON.parse(cur.tags || "[]") as string[]);
  const nextProps =
    input.properties !== undefined
      ? input.properties
      : (JSON.parse(cur.propertiesJson || "{}") as NoteProperties);
  const nextContent =
    input.contentMarkdown !== undefined
      ? input.contentMarkdown
      : cur.contentMarkdown;
  const nowIso = new Date().toISOString();

  await db
    .update(notes)
    .set({
      title: nextTitle,
      category: nextCategory,
      folderPath: nextFolderPath,
      noteType: input.noteType ?? cur.noteType,
      tags: JSON.stringify(nextTags),
      propertiesJson: JSON.stringify(nextProps),
      contentMarkdown: nextContent,
      isPinned:
        input.isPinned !== undefined ? (input.isPinned ? 1 : 0) : cur.isPinned,
      isArchived:
        input.isArchived !== undefined
          ? input.isArchived ? 1 : 0
          : cur.isArchived,
      updatedAt: nowIso,
    })
    .where(eq(notes.id, input.id));

  await syncNoteFtsAndLinks({
    id: cur.id,
    title: nextTitle,
    category: nextCategory,
    folderPath: nextFolderPath,
    tags: nextTags,
    contentMarkdown: nextContent,
    properties: nextProps,
  });

  revalidateKnowledgePaths(cur.slug);
  return { ok: true };
}

export async function deleteNoteAction(id: string): Promise<{ ok: boolean }> {
  await ensureSchema();

  const existing = await db
    .select({ slug: notes.slug })
    .from(notes)
    .where(eq(notes.id, id))
    .limit(1);

  await db
    .delete(bujoEntityLinks)
    .where(
      and(
        eq(bujoEntityLinks.sourceType, "note"),
        eq(bujoEntityLinks.sourceId, id)
      )
    );
  try {
    await client.execute({
      sql: `DELETE FROM notes_fts WHERE note_id = ?`,
      args: [id],
    });
  } catch {
    // ignore
  }
  await db.delete(notes).where(eq(notes.id, id));

  revalidateKnowledgePaths(existing[0]?.slug);
  return { ok: true };
}

export async function transitionTicketStatusAction(input: {
  id: string;
  nextStatus: string;
  dateIso?: string;
}): Promise<{
  ok: boolean;
  nextStage: TicketStage;
  properties: NoteProperties;
  contentMarkdown: string;
}> {
  await ensureSchema();

  const existing = await db
    .select()
    .from(notes)
    .where(eq(notes.id, input.id))
    .limit(1);
  const cur = existing[0];
  if (!cur) {
    throw new Error("Chamado não encontrado.");
  }

  const todayIso =
    input.dateIso ||
    getTodayIsoDate(new Date(), process.env.APP_TIMEZONE || undefined);
  const currentProps = parsePropertiesJson(cur.propertiesJson);
  const currentTags = JSON.parse(cur.tags || "[]") as string[];

  const result = applyTicketStatusTransition({
    properties: currentProps,
    contentMarkdown: cur.contentMarkdown,
    nextStatus: input.nextStatus,
    dateIso: todayIso,
  });

  const nowIso = new Date().toISOString();
  await db
    .update(notes)
    .set({
      propertiesJson: JSON.stringify(result.properties),
      contentMarkdown: result.contentMarkdown,
      updatedAt: nowIso,
    })
    .where(eq(notes.id, cur.id));

  await syncNoteFtsAndLinks({
    id: cur.id,
    title: cur.title,
    category: cur.category,
    folderPath: cur.folderPath,
    tags: currentTags,
    contentMarkdown: result.contentMarkdown,
    properties: result.properties,
  });

  revalidateKnowledgePaths(cur.slug, todayIso);
  return {
    ok: true,
    nextStage: result.nextStage,
    properties: result.properties,
    contentMarkdown: result.contentMarkdown,
  };
}

export async function createTicketAction(input: {
  kind: "css" | "bg" | "tk";
  codeOrTitle: string;
  systemNote?: { title: string; slug: string; folderPath: string } | null;
  childTicket?: { label: string; slug: string | null } | null;
  status?: string;
  externalUrl?: string;
  description?: string;
  tags?: string[];
  dateIso?: string;
}): Promise<{ ok: boolean; id: string; slug: string }> {
  await ensureSchema();

  const raw = input.codeOrTitle.trim();
  if (!raw) {
    throw new Error("Informe o número ou título do chamado.");
  }

  let title = raw;
  const upper = raw.toUpperCase();
  if (input.kind === "css" && !upper.startsWith("CSS-")) {
    title = `CSS-${raw}`;
  } else if (input.kind === "bg" && !upper.startsWith("BG-")) {
    title = `BG-${raw}`;
  } else if (input.kind === "tk" && !upper.startsWith("TK-") && /^\d+$/.test(raw)) {
    title = `TK-${raw}`;
  }

  const todayIso =
    input.dateIso ||
    getTodayIsoDate(new Date(), process.env.APP_TIMEZONE || undefined);
  const stage = normalizeTicketStage(input.status ?? "todo");
  const folderPath = input.systemNote?.folderPath || "Empresas/SEFAZ";
  const category = folderPath.split("/")[0] || "Empresas";

  const numericId = raw.replace(/^(CSS|BG|TK)-/i, "").trim();
  const autoUrl =
    input.externalUrl?.trim() ||
    (input.kind === "css" && /^\d+$/.test(numericId)
      ? `https://css.sefaz.es.gov.br/front/ticket.form.php?id=${numericId}`
      : input.kind !== "css" && /^\d+$/.test(numericId)
      ? `https://azure.sefaz.es.gov.br/SUAREC/SUDES/_backlogs/backlog/Alpha/Epics/?workitem=${numericId}`
      : "");

  const systemRef: NoteEntityRef[] = input.systemNote
    ? [{ label: input.systemNote.title, slug: input.systemNote.slug }]
    : [];
  const child: NoteEntityRef[] =
    input.childTicket && input.childTicket.label.trim()
      ? [
          {
            label: input.childTicket.label.trim(),
            slug: input.childTicket.slug,
          },
        ]
      : [];

  const properties: NoteProperties = {
    status: stage,
    start: todayIso,
    end: stage === "done" ? todayIso : null,
    externalUrl: autoUrl || null,
    systemRef,
    ...(child.length > 0 ? { child } : {}),
  };

  const descPart = input.description?.trim() ? `${input.description.trim()}\n\n` : "";
  const contentMarkdown = `${descPart}# History\n\n- [${todayIso}](/bujo/${todayIso}) - ${stage}\n`;

  const created = await createNoteAction({
    title,
    category,
    folderPath,
    noteType: "ticket",
    tags: input.tags ?? [],
    properties,
    contentMarkdown,
  });

  revalidateKnowledgePaths(created.slug, todayIso);
  return created;
}

export async function saveTicketSlaAction(
  input: Partial<TicketSlaConfig>
): Promise<{ ok: boolean; sla: TicketSlaConfig }> {
  await ensureSchema();
  const sanitized = parseTicketSla(JSON.stringify(input));
  await client.execute({
    sql: `INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`,
    args: [BI_SETTING_KEYS.ticketSla, JSON.stringify(sanitized)],
  });
  revalidatePath("/");
  revalidatePath("/notas");
  revalidatePath("/insights");
  return { ok: true, sla: sanitized };
}
