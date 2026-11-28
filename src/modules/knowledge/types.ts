export type NoteType =
  | "general"
  | "contact"
  | "system"
  | "ticket"
  | "course"
  | "tech"
  | "project"
  | "kanban"
  | "canvas";

export interface NoteEntityRef {
  label: string;
  slug: string | null;
}

export interface NoteProperties {
  // Contact
  name?: string;
  email?: string[];
  phone?: string[];
  role?: string[];
  lastContact?: string | null;
  project?: string | null;
  // System (Empresas)
  dev?: string | null;
  hom?: string | null;
  prod?: string | null;
  repo?: string | null;
  stack?: NoteEntityRef[];
  stakeholders?: NoteEntityRef[];
  child?: NoteEntityRef[];
  // Ticket (Chamado)
  start?: string | null;
  end?: string | null;
  status?: string | null;
  systemRef?: NoteEntityRef[];
  externalUrl?: string | null;
  // Course (Faculdade)
  professors?: NoteEntityRef[];
  semester?: string | null;
  // Tech / General
  docsUrl?: string | null;
  aliases?: string[];
  canvasRef?: NoteEntityRef | null;
}

export interface NoteSummaryDTO {
  id: string;
  slug: string;
  title: string;
  category: string;
  folderPath: string;
  noteType: NoteType;
  tags: string[];
  properties: NoteProperties;
  isPinned: boolean;
  isArchived: boolean;
  excerpt: string;
  updatedAt: string;
}

export interface NoteDTO extends NoteSummaryDTO {
  contentMarkdown: string;
  createdAt: string;
}

export interface NoteConnectionItem {
  id: string;
  direction: "outgoing" | "backlink";
  entityType: "note" | "bujo_day" | "bujo_task" | "book";
  title: string;
  subtitle?: string;
  href: string;
}

export interface KnowledgeTreeFolder {
  name: string;
  path: string;
  notes: NoteSummaryDTO[];
  children: KnowledgeTreeFolder[];
}

export interface KnowledgeDashboardData {
  notes: NoteSummaryDTO[];
  tree: KnowledgeTreeFolder[];
  categories: Array<{ name: string; count: number }>;
  stats: {
    totalNotes: number;
    contactsCount: number;
    systemsCount: number;
    openTicketsCount: number;
    totalTicketsCount: number;
    coursesCount: number;
    techCount: number;
    projectsCount: number;
  };
}

export interface NoteDetailData {
  note: NoteDTO;
  outgoing: NoteConnectionItem[];
  backlinks: NoteConnectionItem[];
  relatedTickets: NoteSummaryDTO[];
  allNoteRefs: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
    folderPath?: string;
    noteType?: NoteType;
  }>;
}

export interface KnowledgeSearchHit {
  id: string;
  slug: string;
  title: string;
  category: string;
  folderPath: string;
  noteType: NoteType;
  tags: string[];
  properties: NoteProperties;
  isPinned: boolean;
  excerpt: string;
  snippet: string | null;
  matchSources: Array<"title" | "content" | "tags" | "properties">;
  updatedAt: string;
}

export interface KanbanColumn {
  name: string;
  cards: Array<{ id: string; title: string; done: boolean }>;
}
