import { isTicketOpenStatus, getNoteContextLabel } from "./knowledge-spaces";
import { parsePropertiesJson, parseTagsJson } from "./knowledge-utils";
import type { NoteType } from "./types";

export type GraphNodeGroup =
  | "system"
  | "ticket_open"
  | "ticket_done"
  | "contact"
  | "tech"
  | "course"
  | "project"
  | "personal"
  | "bujo_day"
  | "book"
  | "tag";

export interface HubGraphNode {
  id: string;
  entityType: "note" | "bujo_day" | "book" | "tag";
  group: GraphNodeGroup;
  label: string;
  subtitle: string;
  href: string | null;
  slug?: string;
  folderPath?: string;
  noteType?: NoteType;
  degree: number;
}

export interface HubGraphEdge {
  id: string;
  source: string;
  target: string;
  kind: "link" | "property" | "reading" | "tag";
}

export interface HubGraphPayload {
  nodes: HubGraphNode[];
  edges: HubGraphEdge[];
  groupCounts: Record<GraphNodeGroup, number>;
}

export const GRAPH_GROUP_META: Record<
  GraphNodeGroup,
  { label: string; color: string; layer: "notes" | "tickets" | "bujo" | "books" | "tags" }
> = {
  system: { label: "Sistemas", color: "#22c55e", layer: "notes" },
  ticket_open: { label: "Chamados Abertos", color: "#f59e0b", layer: "tickets" },
  ticket_done: { label: "Chamados Concluídos", color: "#84cc16", layer: "tickets" },
  contact: { label: "Pessoas", color: "#eab308", layer: "notes" },
  tech: { label: "Tecnologias", color: "#38bdf8", layer: "notes" },
  course: { label: "Estudos / Faculdade", color: "#a855f7", layer: "notes" },
  project: { label: "Projetos & Quadros", color: "#fb7185", layer: "notes" },
  personal: { label: "Pessoal / Notas", color: "#94a3b8", layer: "notes" },
  bujo_day: { label: "BuJo (Dias)", color: "#ec4899", layer: "bujo" },
  book: { label: "Biblioteca (Livros)", color: "#fb923c", layer: "books" },
  tag: { label: "Tags (#)", color: "#2dd4bf", layer: "tags" },
};

export interface RawGraphNoteInput {
  id: string;
  slug: string;
  title: string;
  category: string;
  folderPath: string;
  noteType: string;
  tags: string;
  propertiesJson: string;
}

export interface RawGraphEntityLinkInput {
  sourceType: string;
  sourceId: string;
  targetSlug: string;
}

export interface RawGraphBujoDayInput {
  date: string;
  todayNote: string;
}

export interface RawGraphBookInput {
  id: string;
  title: string;
  author: string;
  status: string;
  tags: string;
}

export interface RawGraphReadingLogInput {
  bookId: string;
  date: string;
}

function resolveNoteGraphGroup(
  noteType: NoteType,
  status?: string | null
): GraphNodeGroup {
  if (noteType === "system") return "system";
  if (noteType === "ticket") {
    return isTicketOpenStatus(status) ? "ticket_open" : "ticket_done";
  }
  if (noteType === "contact") return "contact";
  if (noteType === "tech") return "tech";
  if (noteType === "course") return "course";
  if (noteType === "project" || noteType === "kanban" || noteType === "canvas") {
    return "project";
  }
  return "personal";
}

export function buildHubGraphPayload(input: {
  notes: RawGraphNoteInput[];
  entityLinks: RawGraphEntityLinkInput[];
  bujoDays: RawGraphBujoDayInput[];
  books: RawGraphBookInput[];
  readingLogs: RawGraphReadingLogInput[];
}): HubGraphPayload {
  const nodeMap = new Map<string, HubGraphNode>();
  const noteIdToNodeId = new Map<string, string>();
  const noteSlugToNodeId = new Map<string, string>();
  const noteTitleToNodeId = new Map<string, string>();

  for (const n of input.notes) {
    const noteType = (n.noteType as NoteType) || "general";
    const props = parsePropertiesJson(n.propertiesJson);
    const group = resolveNoteGraphGroup(noteType, props.status);
    const nodeId = `note:${n.id}`;

    nodeMap.set(nodeId, {
      id: nodeId,
      entityType: "note",
      group,
      label: n.title,
      subtitle: getNoteContextLabel({
        category: n.category,
        folderPath: n.folderPath,
        noteType,
        properties: props,
      }),
      href: `/notas/${n.slug}`,
      slug: n.slug,
      folderPath: n.folderPath,
      noteType,
      degree: 0,
    });

    noteIdToNodeId.set(n.id, nodeId);
    noteSlugToNodeId.set(n.slug.toLowerCase(), nodeId);
    noteTitleToNodeId.set(n.title.trim().toLowerCase(), nodeId);
  }

  const ensureBujoDayNode = (date: string, preview?: string): string => {
    const nodeId = `bujo:${date}`;
    if (!nodeMap.has(nodeId)) {
      nodeMap.set(nodeId, {
        id: nodeId,
        entityType: "bujo_day",
        group: "bujo_day",
        label: date,
        subtitle: preview?.trim() ? preview.trim().slice(0, 60) : "Dia no Bullet Journal",
        href: `/bujo/${date}`,
        degree: 0,
      });
    }
    return nodeId;
  };

  for (const d of input.bujoDays) {
    if (d.todayNote.trim()) {
      ensureBujoDayNode(d.date, d.todayNote);
    }
  }

  for (const b of input.books) {
    const nodeId = `book:${b.id}`;
    nodeMap.set(nodeId, {
      id: nodeId,
      entityType: "book",
      group: "book",
      label: b.title,
      subtitle: b.author ? `Livro • ${b.author}` : "Livro na Biblioteca",
      href: `/biblioteca/${b.id}`,
      degree: 0,
    });
  }

  const ensureTagNode = (tagRaw: string): string | null => {
    const clean = tagRaw.replace(/^#/, "").trim();
    if (!clean) return null;
    const norm = clean.toLowerCase();
    const nodeId = `tag:${norm}`;
    if (!nodeMap.has(nodeId)) {
      nodeMap.set(nodeId, {
        id: nodeId,
        entityType: "tag",
        group: "tag",
        label: `#${clean}`,
        subtitle: "Tag do Hub",
        href: `/notas?q=${encodeURIComponent(clean)}`,
        degree: 0,
      });
    }
    return nodeId;
  };

  const edgeSet = new Set<string>();
  const edges: HubGraphEdge[] = [];

  const addEdge = (
    sourceId: string,
    targetId: string,
    kind: HubGraphEdge["kind"]
  ) => {
    if (sourceId === targetId) return;
    if (!nodeMap.has(sourceId) || !nodeMap.has(targetId)) return;
    const key =
      kind === "link" || kind === "property"
        ? [sourceId, targetId].sort().join("<>") + `:${kind}`
        : `${sourceId}->${targetId}:${kind}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    edges.push({
      id: `edge_${edges.length + 1}`,
      source: sourceId,
      target: targetId,
      kind,
    });
  };

  const resolveNoteTarget = (slugOrTitle: string): string | null => {
    const key = slugOrTitle.trim().toLowerCase();
    return noteSlugToNodeId.get(key) ?? noteTitleToNodeId.get(key) ?? null;
  };

  // 1. Property relationships + tags on notes
  for (const n of input.notes) {
    const srcId = `note:${n.id}`;
    const props = parsePropertiesJson(n.propertiesJson);
    const refs = [
      ...(props.stack ?? []),
      ...(props.stakeholders ?? []),
      ...(props.child ?? []),
      ...(props.systemRef ?? []),
      ...(props.professors ?? []),
      ...(props.canvasRef ? [props.canvasRef] : []),
    ];

    for (const ref of refs) {
      const targetId =
        (ref.slug ? resolveNoteTarget(ref.slug) : null) ??
        resolveNoteTarget(ref.label);
      if (targetId) addEdge(srcId, targetId, "property");
    }

    for (const t of parseTagsJson(n.tags)) {
      const tagId = ensureTagNode(t);
      if (tagId) addEdge(srcId, tagId, "tag");
    }
  }

  // 2. Entity links (notes <-> notes, notes <-> bujo_days, bujo_days <-> notes)
  for (const link of input.entityLinks) {
    let sourceNodeId: string | null = null;
    if (link.sourceType === "note") {
      sourceNodeId = noteIdToNodeId.get(link.sourceId) ?? null;
    } else if (
      link.sourceType === "bujo_day" &&
      /^\d{4}-\d{2}-\d{2}$/.test(link.sourceId)
    ) {
      sourceNodeId = ensureBujoDayNode(link.sourceId);
    }
    if (!sourceNodeId) continue;

    let targetNodeId: string | null = null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(link.targetSlug)) {
      targetNodeId = ensureBujoDayNode(link.targetSlug);
    } else {
      targetNodeId = resolveNoteTarget(link.targetSlug);
    }

    if (targetNodeId) {
      addEdge(sourceNodeId, targetNodeId, "link");
    }
  }

  // 3. Books <-> BuJo days (via reading_logs) + Book tags
  for (const log of input.readingLogs) {
    const bookNodeId = `book:${log.bookId}`;
    if (!nodeMap.has(bookNodeId)) continue;
    if (/^\d{4}-\d{2}-\d{2}$/.test(log.date)) {
      const dayNodeId = ensureBujoDayNode(log.date);
      addEdge(bookNodeId, dayNodeId, "reading");
    }
  }

  for (const b of input.books) {
    const bookNodeId = `book:${b.id}`;
    for (const t of parseTagsJson(b.tags)) {
      const tagId = ensureTagNode(t);
      if (tagId) addEdge(bookNodeId, tagId, "tag");
    }
  }

  // Compute node degree
  for (const edge of edges) {
    const src = nodeMap.get(edge.source);
    const dst = nodeMap.get(edge.target);
    if (src) src.degree += 1;
    if (dst) dst.degree += 1;
  }

  const nodes = Array.from(nodeMap.values());
  const groupCounts: Record<GraphNodeGroup, number> = {
    system: 0,
    ticket_open: 0,
    ticket_done: 0,
    contact: 0,
    tech: 0,
    course: 0,
    project: 0,
    personal: 0,
    bujo_day: 0,
    book: 0,
    tag: 0,
  };
  for (const node of nodes) {
    groupCounts[node.group] += 1;
  }

  return { nodes, edges, groupCounts };
}
