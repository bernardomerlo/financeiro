import type { NoteProperties, NoteType } from "./types";

export type KnowledgeSpaceId =
  | "work"
  | "projects"
  | "tech"
  | "study"
  | "people"
  | "personal";

export interface KnowledgeSpaceDef {
  id: KnowledgeSpaceId;
  label: string;
  shortLabel: string;
  description: string;
  storageCategory: string;
  defaultNoteType: NoteType;
  accentClass: string;
  pillClass: string;
}

export const KNOWLEDGE_SPACES: KnowledgeSpaceDef[] = [
  {
    id: "work",
    label: "Trabalho",
    shortLabel: "Trabalho",
    description: "Sistemas, chamados, arquiteturas e entregas",
    storageCategory: "Empresas",
    defaultNoteType: "system",
    accentClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    pillClass: "bg-success-soft text-success border-success-border",
  },
  {
    id: "projects",
    label: "Projetos",
    shortLabel: "Projetos",
    description: "Iniciativas pessoais, ideias e quadros Kanban",
    storageCategory: "Projetos",
    defaultNoteType: "project",
    accentClass: "bg-orange-50 text-orange-800 border-orange-200",
    pillClass: "bg-warning-soft text-warning border-warning-border",
  },
  {
    id: "tech",
    label: "Tecnologias",
    shortLabel: "Tech",
    description: "Linguagens, bancos, frameworks e guias",
    storageCategory: "Tecnologias",
    defaultNoteType: "tech",
    accentClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
    pillClass: "bg-indigo-soft text-indigo border-indigo-border",
  },
  {
    id: "study",
    label: "Estudos",
    shortLabel: "Estudos",
    description: "Disciplinas, semestres e resumos acadêmicos",
    storageCategory: "Faculdade",
    defaultNoteType: "course",
    accentClass: "bg-sky-50 text-sky-800 border-sky-200",
    pillClass: "bg-info-soft text-info border-info-border",
  },
  {
    id: "people",
    label: "Pessoas",
    shortLabel: "Pessoas",
    description: "Contatos, papéis, e-mails e telefones",
    storageCategory: "Contatos",
    defaultNoteType: "contact",
    accentClass: "bg-purple-50 text-purple-800 border-purple-200",
    pillClass: "bg-purple-soft text-purple border-purple-border",
  },
  {
    id: "personal",
    label: "Pessoal",
    shortLabel: "Pessoal",
    description: "Referências, música, xadrez, finanças e notas livres",
    storageCategory: "Pessoal",
    defaultNoteType: "general",
    accentClass: "bg-slate-100 text-slate-700 border-slate-300",
    pillClass: "bg-surface-raised text-content-muted border-border",
  },
];

export const KNOWLEDGE_SPACE_MAP: Record<KnowledgeSpaceId, KnowledgeSpaceDef> =
  KNOWLEDGE_SPACES.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<KnowledgeSpaceId, KnowledgeSpaceDef>
  );

export const CLEAN_NOTE_TYPE_META: Record<
  NoteType,
  { label: string; badgeClass: string }
> = {
  general: {
    label: "Nota",
    badgeClass: "bg-surface-raised text-content-muted border-border",
  },
  contact: {
    label: "Pessoa",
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
    label: "Disciplina",
    badgeClass: "bg-info-soft text-info border-info-border",
  },
  tech: {
    label: "Guia Técnico",
    badgeClass: "bg-indigo-soft text-indigo border-indigo-border",
  },
  project: {
    label: "Projeto",
    badgeClass: "bg-warning-soft text-warning border-warning-border",
  },
  kanban: {
    label: "Quadro",
    badgeClass: "bg-[#fce7f3] text-[#9d174d] border-[#fbcfe8]",
  },
  canvas: {
    label: "Mapa Visual",
    badgeClass: "bg-[#ecfeff] text-[#155e75] border-[#a5f3fc]",
  },
};

export function isKnowledgeSpaceId(
  value: string | null | undefined
): value is KnowledgeSpaceId {
  return Boolean(value && value in KNOWLEDGE_SPACE_MAP);
}

/**
 * Maps stored DB categories (including legacy Obsidian imports)
 * and noteType into clean, dynamic Space IDs without mutating URLs.
 */
export function resolveNoteSpace(
  category: string,
  noteType?: NoteType | string
): KnowledgeSpaceId {
  const cat = category.trim().toLowerCase();
  if (cat === "empresas" || cat === "trabalho") return "work";
  if (cat === "projetos" || cat === "projeto") return "projects";
  if (cat === "tecnologias" || cat === "tecnologia" || cat === "tech") {
    return "tech";
  }
  if (cat === "faculdade" || cat === "estudos") return "study";
  if (cat === "contatos" || cat === "pessoas") return "people";
  if (
    cat === "extra" ||
    cat === "pessoal" ||
    cat === "musica" ||
    cat === "música" ||
    cat === "xadrez" ||
    cat === "financeiro" ||
    cat === "geral"
  ) {
    return "personal";
  }

  if (noteType === "system" || noteType === "ticket") return "work";
  if (noteType === "project" || noteType === "kanban") return "projects";
  if (noteType === "tech") return "tech";
  if (noteType === "course") return "study";
  if (noteType === "contact") return "people";
  return "personal";
}

/**
 * Extracts a concise, Obsidian-free context label from folderPath/category/properties.
 */
export function getNoteContextLabel(input: {
  category: string;
  folderPath: string;
  noteType: NoteType | string;
  properties?: NoteProperties;
}): string {
  const spaceId = resolveNoteSpace(input.category, input.noteType);
  const parts = input.folderPath
    .split(/[\\/]/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (spaceId === "work") {
    // Strip legacy "Empresas/SEFAZ/..." prefix into concise label like "SEFAZ • Alpha" or "Superestágios"
    const rest = parts.filter(
      (p) =>
        p.toLowerCase() !== "empresas" && p.toLowerCase() !== "trabalho"
    );
    if (rest.length === 0) return "Trabalho";
    if (rest[0]?.toUpperCase() === "SEFAZ" && rest.length >= 2) {
      return rest.slice(0, 2).join(" • ");
    }
    return rest.slice(0, 2).join(" • ");
  }

  if (spaceId === "study") {
    if (input.properties?.semester) {
      return `Semestre ${input.properties.semester}`;
    }
    const sem = parts.find((p) => /^\d{4}-\d{1,2}$/.test(p));
    if (sem) return `Semestre ${sem.replace("-", "/")}`;
    return "Estudos";
  }

  if (spaceId === "personal") {
    const cleanCat = input.category.trim();
    if (
      cleanCat &&
      cleanCat.toLowerCase() !== "extra" &&
      cleanCat.toLowerCase() !== "pessoal"
    ) {
      return cleanCat;
    }
    return "Pessoal";
  }

  if (parts.length > 1) {
    return parts.slice(1).join(" • ");
  }

  return KNOWLEDGE_SPACE_MAP[spaceId].label;
}

export function isTicketOpenStatus(status?: string | null): boolean {
  const st = (status ?? "").trim().toLowerCase();
  return (
    st !== "prod" &&
    st !== "done" &&
    st !== "completed" &&
    st !== "closed" &&
    st !== "concluido" &&
    st !== "concluído" &&
    st !== "finalizado" &&
    st !== "fechado" &&
    st !== "cancelado" &&
    st !== "cancelled"
  );
}

export const SEARCH_HL_START = "@@HL@@";
export const SEARCH_HL_END = "@@/HL@@";

export interface SnippetSegment {
  text: string;
  highlighted: boolean;
}

/**
 * Cleans Markdown link URLs and code/heading noise around FTS5 highlight markers
 * and splits text into safe React segments (zero dangerouslySetInnerHTML).
 */
export function formatAndSplitSearchSnippet(rawSnippet: string): SnippetSegment[] {
  if (!rawSnippet) return [];

  // Preserve @@HL@@ / @@/HL@@ markers while turning [Label](/url) into Label
  const cleaned = rawSnippet
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*`>#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const segments: SnippetSegment[] = [];
  let cursor = 0;

  while (cursor < cleaned.length) {
    const startIdx = cleaned.indexOf(SEARCH_HL_START, cursor);
    if (startIdx === -1) {
      const tail = cleaned.slice(cursor);
      if (tail) segments.push({ text: tail, highlighted: false });
      break;
    }

    if (startIdx > cursor) {
      segments.push({
        text: cleaned.slice(cursor, startIdx),
        highlighted: false,
      });
    }

    const innerStart = startIdx + SEARCH_HL_START.length;
    const endIdx = cleaned.indexOf(SEARCH_HL_END, innerStart);
    if (endIdx === -1) {
      segments.push({
        text: cleaned.slice(innerStart),
        highlighted: false,
      });
      break;
    }

    const matchText = cleaned.slice(innerStart, endIdx);
    if (matchText) {
      segments.push({ text: matchText, highlighted: true });
    }
    cursor = endIdx + SEARCH_HL_END.length;
  }

  return segments;
}

export function formatRelativePt(iso: string, now = new Date()): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  const diffMs = now.getTime() - dt.getTime();
  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays <= 0) return "Hoje";
  if (diffDays === 1) return "Ontem";
  if (diffDays < 7) return `Há ${diffDays}d`;
  return dt.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "2-digit",
  });
}
