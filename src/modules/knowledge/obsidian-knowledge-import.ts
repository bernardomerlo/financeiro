import { createHash } from "node:crypto";
import {
  buildNoteSlug,
  extractNoteOutboundLinks,
  normalizeLookupKey,
} from "./knowledge-utils";
import type { NoteEntityRef, NoteProperties, NoteType } from "./types";

export interface RawVaultKnowledgeFile {
  relativePath: string; // e.g. "Empresas/SEFAZ/Alpha/Agência Virtual/Agência Virtual.md" or "Extra/Frases.md"
  rawContent: string;
}

export interface ParsedImportedNote {
  id: string;
  slug: string;
  title: string;
  category: string;
  folderPath: string;
  noteType: NoteType;
  tags: string[];
  properties: NoteProperties;
  contentMarkdown: string;
  referencedImages: string[];
  outboundLinks: Array<{ targetSlug: string; targetRaw: string }>;
}

function deterministicNoteId(slug: string): string {
  const hash = createHash("sha1").update(slug).digest("hex").slice(0, 16);
  return `imp_note_${hash}`;
}

function unquote(raw: string): string {
  return raw.replace(/^["']|["']$/g, "").trim();
}

export function parseFrontmatterYamlSimple(rawContent: string): {
  meta: Record<string, string | string[]>;
  body: string;
} {
  const normalized = rawContent.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const meta: Record<string, string | string[]> = {};

  if (lines[0]?.trim() !== "---") {
    return { meta, body: normalized };
  }

  let endIdx = -1;
  let currentListKey: string | null = null;

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "---") {
      endIdx = i;
      break;
    }

    if (currentListKey && /^\s+-\s+/.test(line)) {
      const val = unquote(line.replace(/^\s+-\s+/, ""));
      if (val) {
        const prev = meta[currentListKey];
        if (Array.isArray(prev)) prev.push(val);
        else meta[currentListKey] = [val];
      }
      continue;
    }
    currentListKey = null;

    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1].trim();
    const rawVal = kv[2].trim();

    if (rawVal === "[]") {
      meta[key] = [];
    } else if (!rawVal) {
      meta[key] = [];
      currentListKey = key;
    } else if (rawVal.startsWith("[") && rawVal.endsWith("]")) {
      meta[key] = rawVal
        .slice(1, -1)
        .split(",")
        .map((x) => unquote(x))
        .filter(Boolean);
    } else {
      meta[key] = unquote(rawVal);
    }
  }

  if (endIdx === -1) {
    return { meta: {}, body: normalized };
  }

  return {
    meta,
    body: lines.slice(endIdx + 1).join("\n"),
  };
}

function toStringArray(val: string | string[] | undefined): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((v) => v.trim()).filter(Boolean);
  return val ? [val.trim()] : [];
}

function toSingleString(val: string | string[] | undefined): string | null {
  if (!val) return null;
  if (Array.isArray(val)) return val[0]?.trim() || null;
  return val.trim() || null;
}

function extractUrlFromValue(raw: string | null): string | null {
  if (!raw) return null;
  const mdMatch = raw.match(/\[[^\]]+\]\((https?:\/\/[^)]+)\)/);
  if (mdMatch) return mdMatch[1];
  const bareMatch = raw.match(/https?:\/\/[^\s)]+/);
  return bareMatch ? bareMatch[0] : raw.trim() || null;
}

function resolveRefEntry(
  raw: string,
  lookup: Map<string, string>
): NoteEntityRef {
  const wikilink = raw.match(/^\[\[([^\]]+)\]\]$/);
  const inner = wikilink ? wikilink[1] : raw;
  const [targetAndSection, alias] = inner.split("|");
  const target = (targetAndSection || inner).split("#")[0].trim();
  const label = (alias || target).trim();
  const slug = lookup.get(normalizeLookupKey(target)) ?? null;
  return { label, slug };
}

function classifyNoteType(
  isCanvas: boolean,
  category: string,
  title: string,
  meta: Record<string, string | string[]>
): NoteType {
  if (isCanvas) return "canvas";
  if (toSingleString(meta["kanban-plugin"])) return "kanban";
  if (
    category === "Contatos" ||
    toSingleString(meta["type"])?.toLowerCase() === "contact"
  ) {
    return "contact";
  }
  if (category === "Empresas") {
    const isTicket =
      Boolean(toSingleString(meta["start"])) ||
      Boolean(toSingleString(meta["tarefa"])) ||
      Boolean(toSingleString(meta["status"])) ||
      Boolean(toStringArray(meta["link"]).length) ||
      /^(TK|CSS|BG)-/i.test(title);
    return isTicket ? "ticket" : "system";
  }
  if (category === "Faculdade") return "course";
  if (category === "Tecnologias") return "tech";
  if (category === "Projetos") return "project";
  return "general";
}

export function rewriteObsidianBodyToCleanMarkdown(
  body: string,
  lookup: Map<string, string>
): { markdown: string; referencedImages: string[]; unresolvedTargets: string[] } {
  const referencedImages: string[] = [];
  const unresolvedTargets: string[] = [];

  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const outLines: string[] = [];
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      outLines.push(line);
      continue;
    }
    if (inFence) {
      outLines.push(line);
      continue;
    }

    // 1. Rewrite image embeds ![[filename.png|689]] -> ![filename.png|689](/uploads/knowledge/filename.png)
    let rewritten = line.replace(/!\[\[([^\]]+)\]\]/g, (_, inner: string) => {
      const parts = inner.split("|").map((p) => p.trim());
      const fileName = parts[0];
      const modifier = parts[1];
      if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(fileName)) {
        return `Referência: ${fileName}`;
      }
      if (!referencedImages.includes(fileName)) {
        referencedImages.push(fileName);
      }
      const alt = modifier ? `${fileName}|${modifier}` : fileName;
      return `![${alt}](/uploads/knowledge/${encodeURIComponent(fileName)})`;
    });

    // 2. Rewrite [[target#sec|alias]] cleanly without brackets
    rewritten = rewritten.replace(/\[\[([^\]]+)\]\]/g, (_, inner: string) => {
      const [targetAndSec, alias] = inner.split("|");
      const target = (targetAndSec || inner).split("#")[0].trim();
      const label = (alias || target).trim();

      if (/^\d{4}-\d{2}-\d{2}$/.test(target)) {
        return `[${label}](/bujo/${target})`;
      }

      const foundSlug = lookup.get(normalizeLookupKey(target));
      if (foundSlug) {
        return `[${label}](/notas/${foundSlug})`;
      }

      const fallbackSlug = normalizeLookupKey(target);
      if (fallbackSlug) unresolvedTargets.push(fallbackSlug);
      return label;
    });

    outLines.push(rewritten);
  }

  return {
    markdown: outLines.join("\n").trim(),
    referencedImages,
    unresolvedTargets,
  };
}

export function importKnowledgeFilesBatch(
  rawFiles: RawVaultKnowledgeFile[]
): ParsedImportedNote[] {
  // Pass 1: compute unique slugs & lookup table (title + name + aliases + .canvas)
  const slugCounts = new Map<string, number>();
  const lookup = new Map<string, string>();
  const intermediate: Array<{
    file: RawVaultKnowledgeFile;
    slug: string;
    title: string;
    category: string;
    folderPath: string;
    isCanvas: boolean;
    meta: Record<string, string | string[]>;
    body: string;
  }> = [];

  const sorted = [...rawFiles].sort((a, b) =>
    a.relativePath.localeCompare(b.relativePath, "pt-BR")
  );

  for (const file of sorted) {
    const posixRel = file.relativePath.replace(/\\/g, "/");
    const parts = posixRel.split("/");
    const fileName = parts[parts.length - 1] ?? "nota.md";
    const isCanvas = fileName.toLowerCase().endsWith(".canvas");
    const title = isCanvas
      ? fileName.replace(/\.canvas$/i, "") + " (Canvas)"
      : fileName.replace(/\.md$/i, "");
    const folderParts = parts.slice(0, -1);
    const category = folderParts[0] || "Geral";
    const folderPath = folderParts.join("/") || category;

    let slug = buildNoteSlug(folderPath, title);
    const seenCount = slugCounts.get(slug) ?? 0;
    slugCounts.set(slug, seenCount + 1);
    if (seenCount > 0) {
      slug = `${slug}-${seenCount + 1}`;
    }

    const { meta, body } = isCanvas
      ? { meta: {}, body: file.rawContent.trim() }
      : parseFrontmatterYamlSimple(file.rawContent);

    const baseKey = normalizeLookupKey(fileName.replace(/\.(md|canvas)$/i, ""));
    if (!lookup.has(baseKey)) lookup.set(baseKey, slug);
    if (isCanvas) {
      const withExtKey = normalizeLookupKey(fileName);
      if (!lookup.has(withExtKey)) lookup.set(withExtKey, slug);
    }

    const metaName = toSingleString(meta["name"]);
    if (metaName) {
      const k = normalizeLookupKey(metaName);
      if (k && !lookup.has(k)) lookup.set(k, slug);
    }
    for (const al of toStringArray(meta["aliases"])) {
      const k = normalizeLookupKey(al);
      if (k && !lookup.has(k)) lookup.set(k, slug);
    }

    intermediate.push({
      file,
      slug,
      title: metaName || title,
      category,
      folderPath,
      isCanvas,
      meta,
      body,
    });
  }

  // Pass 2: build full DTOs + typed properties + resolved links
  return intermediate.map((item) => {
    const noteType = classifyNoteType(
      item.isCanvas,
      item.category,
      item.title,
      item.meta
    );

    const rawTags = toStringArray(item.meta["tags"]);
    const cleanTags = Array.from(
      new Set(rawTags.map((t) => t.replace(/^#/, "").trim()).filter(Boolean))
    );

    const properties: NoteProperties = {};
    const extraTargetSlugs: string[] = [];

    if (noteType === "contact") {
      properties.name = toSingleString(item.meta["name"]) ?? item.title;
      properties.email = toStringArray(item.meta["email"]);
      properties.phone = toStringArray(item.meta["phone"]);
      properties.role = toStringArray(item.meta["role"]);
      properties.lastContact = toSingleString(item.meta["lastContact"]);
      properties.project = toSingleString(item.meta["project"]);
    } else if (noteType === "system") {
      properties.dev = toSingleString(item.meta["dev"]);
      properties.hom = toSingleString(item.meta["hom"]);
      properties.prod = toSingleString(item.meta["prod"]);
      properties.repo = toSingleString(item.meta["repo"]);
      properties.stack = toStringArray(item.meta["stack"]).map((r) => {
        const ref = resolveRefEntry(r, lookup);
        if (ref.slug) extraTargetSlugs.push(ref.slug);
        return ref;
      });
      properties.stakeholders = toStringArray(item.meta["stakeholders"]).map((r) => {
        const ref = resolveRefEntry(r, lookup);
        if (ref.slug) extraTargetSlugs.push(ref.slug);
        return ref;
      });
      properties.child = toStringArray(item.meta["child"]).map((r) => {
        const ref = resolveRefEntry(r, lookup);
        if (ref.slug) extraTargetSlugs.push(ref.slug);
        return ref;
      });
    } else if (noteType === "ticket") {
      properties.start = toSingleString(item.meta["start"]);
      properties.end = toSingleString(item.meta["end"]);
      properties.status = toSingleString(item.meta["status"]);
      properties.externalUrl = toSingleString(item.meta["tarefa"]);
      properties.systemRef = toStringArray(item.meta["link"]).map((r) => {
        const ref = resolveRefEntry(r, lookup);
        if (ref.slug) extraTargetSlugs.push(ref.slug);
        return ref;
      });
    } else if (noteType === "course") {
      const folderParts = item.folderPath.split("/");
      properties.semester =
        folderParts.find((p) => /^\d{4}-\d{2}$/.test(p)) ?? null;
      properties.professors = toStringArray(item.meta["Professor"]).map((r) => {
        const ref = resolveRefEntry(r, lookup);
        if (ref.slug) extraTargetSlugs.push(ref.slug);
        return ref;
      });
    } else if (noteType === "tech") {
      properties.docsUrl = extractUrlFromValue(
        toSingleString(item.meta["documentacao"])
      );
      properties.aliases = toStringArray(item.meta["aliases"]);
      const canvasRaw = toSingleString(item.meta["canvas"]);
      if (canvasRaw) {
        const ref = resolveRefEntry(canvasRaw, lookup);
        properties.canvasRef = ref;
        if (ref.slug) extraTargetSlugs.push(ref.slug);
      }
    }

    let finalMarkdown = item.body;
    let referencedImages: string[] = [];
    let unresolvedTargets: string[] = [];

    if (!item.isCanvas) {
      const rewritten = rewriteObsidianBodyToCleanMarkdown(item.body, lookup);
      finalMarkdown = rewritten.markdown;
      referencedImages = rewritten.referencedImages;
      unresolvedTargets = rewritten.unresolvedTargets;
    }

    const outboundLinks = extractNoteOutboundLinks(finalMarkdown, [
      ...extraTargetSlugs,
      ...unresolvedTargets,
    ]);

    return {
      id: deterministicNoteId(item.slug),
      slug: item.slug,
      title: item.title,
      category: item.category,
      folderPath: item.folderPath,
      noteType,
      tags: cleanTags,
      properties,
      contentMarkdown: finalMarkdown,
      referencedImages,
      outboundLinks,
    };
  });
}
