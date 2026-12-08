import type {
  KanbanColumn,
  KnowledgeTreeFolder,
  NoteProperties,
  NoteSummaryDTO,
  NoteType,
} from "./types";

export const KNOWN_KNOWLEDGE_CATEGORIES = [
  "Contatos",
  "Empresas",
  "Faculdade",
  "Financeiro",
  "Música",
  "Projetos",
  "Tecnologias",
  "Xadrez",
  "Extra",
] as const;

export const NOTE_TYPE_META: Record<
  NoteType,
  { label: string; badgeClass: string }
> = {
  general: {
    label: "Nota",
    badgeClass: "bg-surface-raised text-content-muted border-border",
  },
  contact: {
    label: "Contato",
    badgeClass: "bg-purple-soft text-purple border-purple-border",
  },
  system: {
    label: "Sistema",
    badgeClass: "bg-success-soft text-success border-success-border",
  },
  ticket: {
    label: "Chamado",
    badgeClass: "bg-warning-soft text-warning border-warning-border",
  },
  course: {
    label: "Faculdade",
    badgeClass: "bg-info-soft text-info border-info-border",
  },
  tech: {
    label: "Tecnologia",
    badgeClass: "bg-indigo-soft text-indigo border-indigo-border",
  },
  project: {
    label: "Projeto",
    badgeClass: "bg-warning-soft text-warning border-warning-border",
  },
  kanban: {
    label: "Kanban",
    badgeClass: "bg-[#fce7f3] text-[#9d174d] border-[#fbcfe8]",
  },
  canvas: {
    label: "Diagrama",
    badgeClass: "bg-[#ecfeff] text-[#155e75] border-[#a5f3fc]",
  },
};

export function slugifySegment(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildNoteSlug(folderPath: string, title: string): string {
  const folderParts = folderPath
    .split(/[\\/]/)
    .map((p) => slugifySegment(p))
    .filter(Boolean);
  const titleSeg = slugifySegment(title) || "nota";

  // Avoid repeating identical folder + file name when they coincide cleanly only if desired;
  // keep full path so `Empresas/SEFAZ/Alpha/Agência Virtual` + `Agência Virtual` stays collision-free
  return [...folderParts, titleSeg].join("/");
}

export function normalizeLookupKey(raw: string): string {
  const noSection = raw.split("#")[0] ?? raw;
  const noAlias = noSection.split("|")[0] ?? noSection;
  return noAlias
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ");
}

export function parseTagsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      return arr
        .map((x) => (typeof x === "string" ? x.replace(/^#/, "").trim() : ""))
        .filter(Boolean);
    }
  } catch {
    // ignore
  }
  return [];
}

export function parsePropertiesJson(
  raw: string | null | undefined
): NoteProperties {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    if (obj && typeof obj === "object") {
      return obj as NoteProperties;
    }
  } catch {
    // ignore
  }
  return {};
}

export function buildExcerpt(markdown: string, noteType: NoteType): string {
  if (noteType === "canvas") return "Diagrama visual interativo (Canvas)";
  if (!markdown) return "";
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`>#~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.slice(0, 140);
}

export function parseKanbanColumns(markdown: string): {
  columns: KanbanColumn[];
  footer: string;
} {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const columns: KanbanColumn[] = [];
  let current: KanbanColumn | null = null;
  let footerStartIdx = lines.length;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.startsWith("%%")) {
      footerStartIdx = i;
      break;
    }
    const heading = trimmed.match(/^##\s+(.+)$/);
    if (heading) {
      current = { name: heading[1].trim(), cards: [] };
      columns.push(current);
      continue;
    }
    const task = trimmed.match(/^-\s+\[([ xX])\]\s+(.+)$/);
    if (task && current) {
      const cleanCard = task[2].replace(/\s+\^[a-z0-9_-]+$/i, "").trim();
      current.cards.push({
        id: `kcard_${i}_${current.cards.length}`,
        title: cleanCard,
        done: task[1].toLowerCase() === "x",
      });
    }
  }

  const footer = lines.slice(footerStartIdx).join("\n").trim();
  return { columns, footer };
}

export function serializeKanbanColumns(
  columns: KanbanColumn[],
  footer = ""
): string {
  const blocks = columns.map((col) => {
    const lines = [`## ${col.name}`, ""];
    for (const c of col.cards) {
      lines.push(`- [${c.done ? "x" : " "}] ${c.title}`);
    }
    lines.push("");
    return lines.join("\n");
  });
  if (footer.trim()) {
    blocks.push(footer.trim());
  }
  return blocks.join("\n").trim() + "\n";
}

export function buildKnowledgeFolderTree(
  notes: NoteSummaryDTO[]
): KnowledgeTreeFolder[] {
  const rootMap = new Map<string, KnowledgeTreeFolder>();

  const ensureFolder = (segments: string[]): KnowledgeTreeFolder => {
    let map = rootMap;
    let currentPath = "";
    let node!: KnowledgeTreeFolder;

    for (const seg of segments) {
      currentPath = currentPath ? `${currentPath}/${seg}` : seg;
      let existing = map.get(seg);
      if (!existing) {
        existing = {
          name: seg,
          path: currentPath,
          notes: [],
          children: [],
        };
        map.set(seg, existing);
      }
      node = existing;
      // Build temporary child map
      const childMap = new Map(existing.children.map((c) => [c.name, c]));
      // Keep reference synced via helper below
      map = childMap;
    }
    return node;
  };

  // Recursive helper cleanly attaching children
  interface MutableNode {
    name: string;
    path: string;
    notes: NoteSummaryDTO[];
    childMap: Map<string, MutableNode>;
  }
  const topMap = new Map<string, MutableNode>();

  for (const note of notes) {
    const parts = note.folderPath
      .split(/[\\/]/)
      .map((p) => p.trim())
      .filter(Boolean);
    const segs = parts.length > 0 ? parts : [note.category || "Geral"];

    let levelMap = topMap;
    let pathAcc = "";
    let targetNode!: MutableNode;

    for (const seg of segs) {
      pathAcc = pathAcc ? `${pathAcc}/${seg}` : seg;
      let found = levelMap.get(seg);
      if (!found) {
        found = { name: seg, path: pathAcc, notes: [], childMap: new Map() };
        levelMap.set(seg, found);
      }
      targetNode = found;
      levelMap = found.childMap;
    }
    targetNode.notes.push(note);
  }

  void ensureFolder;

  const freeze = (map: Map<string, MutableNode>): KnowledgeTreeFolder[] =>
    Array.from(map.values())
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map((n) => ({
        name: n.name,
        path: n.path,
        notes: [...n.notes].sort((a, b) =>
          a.title.localeCompare(b.title, "pt-BR")
        ),
        children: freeze(n.childMap),
      }));

  return freeze(topMap);
}

/**
 * Extracts outbound references to notes (`/notas/...`) and BuJo days (`/bujo/YYYY-MM-DD`)
 * from stored web Markdown OR raw [[wikilinks]].
 */
export function extractNoteOutboundLinks(
  markdown: string,
  extraSlugs: string[] = []
): Array<{ targetSlug: string; targetRaw: string }> {
  const seen = new Set<string>();
  const out: Array<{ targetSlug: string; targetRaw: string }> = [];

  const pushUnique = (slug: string, raw: string) => {
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug || seen.has(cleanSlug)) return;
    seen.add(cleanSlug);
    out.push({ targetSlug: cleanSlug, targetRaw: raw.trim() || cleanSlug });
  };

  // Standard web markdown links [Label](/notas/<slug>) or [Label](/bujo/YYYY-MM-DD)
  const mdLinkRegex = /\[([^\]]+)\]\(\/(notas|bujo)\/([^)#?\s]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = mdLinkRegex.exec(markdown)) !== null) {
    if (m[2] === "bujo" && /^\d{4}-\d{2}-\d{2}$/.test(m[3])) {
      pushUnique(m[3], m[1]);
    } else if (m[2] === "notas") {
      pushUnique(decodeURIComponent(m[3]), m[1]);
    }
  }

  // Also capture any raw [[target#sec|alias]] links if typed directly without autocomplete
  const wikiRegex = /(!)?\[\[([^\]]+)\]\]/g;
  while ((m = wikiRegex.exec(markdown)) !== null) {
    if (m[1] === "!") continue;
    const raw = m[2].trim();
    const target = (raw.split("|")[0] ?? raw).split("#")[0].trim();
    if (!target) continue;
    if (/^\d{4}-\d{2}-\d{2}$/.test(target)) {
      pushUnique(target, target);
    } else {
      pushUnique(normalizeLookupKey(target), target);
    }
  }

  for (const s of extraSlugs) {
    pushUnique(s, s);
  }

  return out;
}
