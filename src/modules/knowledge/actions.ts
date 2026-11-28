"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { client, db, ensureSchema } from "@/db";
import { bujoEntityLinks } from "@/modules/bujo/schema";
import {
  buildNoteSlug,
  extractNoteOutboundLinks,
} from "./knowledge-utils";
import { notes } from "./schema";
import type { NoteProperties, NoteType } from "./types";

function revalidateKnowledgePaths(slug?: string) {
  revalidatePath("/");
  revalidatePath("/notas");
  if (slug) {
    revalidatePath(`/notas/${slug}`);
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
