"use client";

import React, {
  Suspense,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  GraduationCap,
  HeartPulse,
  Home,
  Kanban,
  Layers,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  Search,
  Ticket,
  UserCheck,
  Workflow,
  X,
} from "lucide-react";
import { TopNavbar } from "@/core/components/top-navbar";
import { NavLink } from "@/core/components/nav-link";
import { SegmentedTabs } from "@/core/components/segmented-tabs";
import {
  EASE_FLUID,
  MODAL_BACKDROP_TRANSITION,
  SPRING_SHEET,
} from "@/core/components/motion-primitives";
import {
  isTicketOpenStatus,
  resolveNoteSpace,
} from "@/modules/knowledge/knowledge-spaces";
import { buildKnowledgeFolderTree } from "@/modules/knowledge/knowledge-utils";
import {
  TICKET_STAGES,
  normalizeTicketStage,
  type TicketStage,
} from "@/modules/knowledge/ticket-lifecycle";
import type {
  KnowledgeTreeFolder,
  NoteSummaryDTO,
  NoteType,
} from "@/modules/knowledge/types";
import { NewNoteModal } from "./new-note-modal";

interface KnowledgeWorkspaceContextValue {
  notes: NoteSummaryDTO[];
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (v: boolean) => void;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (v: boolean) => void;
  openNewNote: (opts?: {
    folderPath?: string;
    mode?: "note" | "ticket";
    ticketStage?: TicketStage;
  }) => void;
  upsertLocalNote: (note: NoteSummaryDTO) => void;
}

const KnowledgeWorkspaceContext =
  createContext<KnowledgeWorkspaceContextValue | null>(null);

export function useKnowledgeWorkspace() {
  return useContext(KnowledgeWorkspaceContext);
}

function getNoteIcon(note: NoteSummaryDTO) {
  if (note.noteType === "ticket") {
    const st = normalizeTicketStage(note.properties.status);
    return (
      <span
        className="w-2.5 h-2.5 rounded-full shrink-0"
        style={{ backgroundColor: TICKET_STAGES[st].color }}
        title={`Chamado (${TICKET_STAGES[st].shortLabel})`}
      />
    );
  }
  if (note.noteType === "system") {
    return <GitBranch className="w-3.5 h-3.5 text-emerald-700 shrink-0" />;
  }
  if (note.noteType === "contact") {
    return <UserCheck className="w-3.5 h-3.5 text-purple-700 shrink-0" />;
  }
  if (note.noteType === "tech") {
    return <Cpu className="w-3.5 h-3.5 text-indigo-700 shrink-0" />;
  }
  if (note.noteType === "course") {
    return <GraduationCap className="w-3.5 h-3.5 text-sky-700 shrink-0" />;
  }
  if (note.noteType === "kanban") {
    return <Kanban className="w-3.5 h-3.5 text-pink-700 shrink-0" />;
  }
  if (note.noteType === "canvas") {
    return <Workflow className="w-3.5 h-3.5 text-cyan-700 shrink-0" />;
  }
  return <FileText className="w-3.5 h-3.5 text-content-muted shrink-0" />;
}

function countFolderMetrics(folder: KnowledgeTreeFolder): {
  total: number;
  openTickets: number;
} {
  let total = folder.notes.length;
  let openTickets = folder.notes.filter(
    (n) => n.noteType === "ticket" && isTicketOpenStatus(n.properties.status)
  ).length;
  for (const child of folder.children) {
    const sub = countFolderMetrics(child);
    total += sub.total;
    openTickets += sub.openTickets;
  }
  return { total, openTickets };
}

function FolderTreeBranch({
  folder,
  depth,
  activeSlug,
  expandedFolders,
  toggleFolder,
  forceExpand,
  onCreateInside,
  onNavigate,
}: {
  folder: KnowledgeTreeFolder;
  depth: number;
  activeSlug: string | null;
  expandedFolders: Record<string, boolean>;
  toggleFolder: (path: string) => void;
  forceExpand: boolean;
  onCreateInside: (folderPath: string) => void;
  onNavigate?: () => void;
}) {
  const isExpanded = forceExpand || Boolean(expandedFolders[folder.path]);
  const metrics = useMemo(() => countFolderMetrics(folder), [folder]);

  return (
    <div>
      <div
        className="group flex items-center justify-between gap-1 rounded-lg hover:bg-surface-raised pr-1 py-1 text-xs"
        style={{ paddingLeft: `${Math.min(depth, 5) * 12 + 4}px` }}
      >
        <button
          type="button"
          onClick={() => toggleFolder(folder.path)}
          className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-content-muted shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-content-muted shrink-0" />
          )}
          {isExpanded ? (
            <FolderOpen className="w-3.5 h-3.5 text-brand shrink-0" />
          ) : (
            <Folder className="w-3.5 h-3.5 text-content-muted shrink-0" />
          )}
          <span className="font-bold text-content truncate">
            {folder.name}
          </span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {metrics.openTickets > 0 && (
            <span
              className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 text-[9.5px] font-extrabold tabular-nums"
              title={`${metrics.openTickets} chamado(s) aberto(s)`}
            >
              {metrics.openTickets}
            </span>
          )}
          <span className="text-[10px] text-content-subtle tabular-nums group-hover:hidden">
            {metrics.total}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCreateInside(folder.path);
            }}
            title={`Nova nota em ${folder.name}`}
            className="hidden group-hover:flex w-5 h-5 rounded hover:bg-surface text-brand items-center justify-center cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            key={`folder-children-${folder.path}`}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.16, ease: EASE_FLUID }}
            className="overflow-hidden"
          >
            <div className="space-y-0.5 mt-0.5">
              {folder.children.map((child) => (
                <FolderTreeBranch
                  key={child.path}
                  folder={child}
                  depth={depth + 1}
                  activeSlug={activeSlug}
                  expandedFolders={expandedFolders}
                  toggleFolder={toggleFolder}
                  forceExpand={forceExpand}
                  onCreateInside={onCreateInside}
                  onNavigate={onNavigate}
                />
              ))}

              {folder.notes.map((n) => {
                const isActive = activeSlug === n.slug;
                return (
                  <NavLink
                    key={n.id}
                    href={`/notas/${n.slug}`}
                    onClick={onNavigate}
                    className={`flex items-center justify-between gap-1.5 rounded-lg py-1 pr-2 text-xs transition-colors ${
                      isActive
                        ? "bg-success-soft text-success font-extrabold border border-success-border"
                        : "text-content-muted hover:bg-surface"
                    }`}
                    style={{ paddingLeft: `${Math.min(depth + 1, 5) * 12 + 12}px` }}
                  >
                    <span className="flex items-center gap-1.5 min-w-0 flex-1">
                      {getNoteIcon(n)}
                      <span className="truncate">{n.title}</span>
                    </span>
                    {n.isPinned && (
                      <Pin className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                    )}
                  </NavLink>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function WorkspaceQuickViewsInner({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  const searchParams = useSearchParams();
  const viewParam = searchParams.get("view");
  const folderParam = searchParams.get("folder");

  const activeQuickView =
    pathname === "/notas" && !folderParam
      ? viewParam === "tickets" || viewParam === "graph" || viewParam === "health"
        ? viewParam
        : "home"
      : null;

  return (
    <WorkspaceQuickViewsList
      activeQuickView={activeQuickView}
      onNavigate={onNavigate}
    />
  );
}

function WorkspaceQuickViewsList({
  activeQuickView,
  onNavigate,
}: {
  activeQuickView: "home" | "tickets" | "graph" | "health" | null;
  onNavigate?: () => void;
}) {
  const items = [
    {
      id: "home" as const,
      href: "/notas",
      label: "Início",
      title: "Visão Geral do Conhecimento",
      icon: <Home className="w-3 h-3 shrink-0" aria-hidden="true" />,
    },
    {
      id: "tickets" as const,
      href: "/notas?view=tickets",
      label: "Flow",
      title: "Fluxo e Chamados",
      icon: (
        <Ticket
          className="w-3 h-3 text-warning shrink-0"
          aria-hidden="true"
        />
      ),
    },
    {
      id: "graph" as const,
      href: "/notas?view=graph",
      label: "Grafo",
      title: "Grafo Global do Hub",
      icon: (
        <Network
          className="w-3 h-3 text-brand shrink-0"
          aria-hidden="true"
        />
      ),
    },
    {
      id: "health" as const,
      href: "/notas?view=health",
      label: "Saúde CRM",
      title: "Saúde do Conhecimento & CRM",
      icon: (
        <HeartPulse
          className="w-3 h-3 text-brand shrink-0"
          aria-hidden="true"
        />
      ),
    },
  ];

  return (
    <nav
      aria-label="Visões rápidas do Conhecimento"
      className="p-2 border-b border-border-soft grid grid-cols-2 gap-1 text-[11px] font-bold"
    >
      {items.map((item) => {
        const isActive = activeQuickView === item.id;
        return (
          <NavLink
            key={item.id}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            title={item.title}
            onClick={onNavigate}
            className={`h-7 px-2 min-w-0 rounded-lg flex items-center justify-center gap-1.5 border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
              isActive
                ? "bg-success-soft border-success-border text-success"
                : "bg-surface-soft border-border-soft text-content-muted hover:bg-surface-raised hover:text-content"
            }`}
          >
            {item.icon}
            <span className="truncate">{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}

export function KnowledgeWorkspaceShell({
  initialNotes,
  children,
}: {
  initialNotes: NoteSummaryDTO[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [notes, setNotes] = useState<NoteSummaryDTO[]>(initialNotes);

  useEffect(() => {
    setNotes(initialNotes);
  }, [initialNotes]);

  const activeSlug = useMemo(() => {
    if (!pathname.startsWith("/notas/")) return null;
    const raw = pathname.slice("/notas/".length);
    return decodeURIComponent(raw);
  }, [pathname]);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [treeFilter, setTreeFilter] = useState("");
  const [quickMode, setQuickMode] = useState<"all" | "pinned" | "open_tickets">(
    "all"
  );
  const [expandedFolders, setExpandedFolders] = useState<
    Record<string, boolean>
  >({
    Empresas: true,
    "Empresas/SEFAZ": true,
    "Empresas/SEFAZ/Alpha": true,
    Projetos: true,
  });

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"note" | "ticket">("note");
  const [modalFolderPath, setModalFolderPath] = useState("");
  const [modalTicketStage, setModalTicketStage] = useState<TicketStage>("todo");

  // Auto-expand ancestor folders of the active note
  useEffect(() => {
    if (!activeSlug) return;
    const activeNote = notes.find((n) => n.slug === activeSlug);
    if (!activeNote) return;
    const parts = activeNote.folderPath
      .split(/[\\/]/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    setExpandedFolders((prev) => {
      const next = { ...prev };
      let acc = "";
      let changed = false;
      for (const seg of parts) {
        acc = acc ? `${acc}/${seg}` : seg;
        if (!next[acc]) {
          next[acc] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeSlug, notes]);

  const filteredTreeNotes = useMemo(() => {
    const q = treeFilter.trim().toLowerCase();
    return notes.filter((n) => {
      if (quickMode === "pinned" && !n.isPinned) return false;
      if (
        quickMode === "open_tickets" &&
        !(n.noteType === "ticket" && isTicketOpenStatus(n.properties.status))
      ) {
        return false;
      }
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.folderPath.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [notes, treeFilter, quickMode]);

  const folderTree = useMemo(
    () => buildKnowledgeFolderTree(filteredTreeNotes),
    [filteredTreeNotes]
  );

  const toggleFolder = (path: string) => {
    setExpandedFolders((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  const openNewNote = (opts?: {
    folderPath?: string;
    mode?: "note" | "ticket";
    ticketStage?: TicketStage;
  }) => {
    setModalFolderPath(opts?.folderPath ?? "");
    setModalMode(opts?.mode ?? "note");
    setModalTicketStage(opts?.ticketStage ?? "todo");
    setModalOpen(true);
  };

  const upsertLocalNote = (note: NoteSummaryDTO) => {
    setNotes((prev) => {
      const exists = prev.some((n) => n.id === note.id);
      if (exists) return prev.map((n) => (n.id === note.id ? note : n));
      return [note, ...prev];
    });
  };

  const defaultSpaceForModal = useMemo(() => {
    if (!modalFolderPath) return "projects";
    const top = modalFolderPath.split(/[\\/]/)[0] || "";
    return resolveNoteSpace(top, "general" as NoteType);
  }, [modalFolderPath]);

  const sidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-surface">
      {/* Sidebar Header */}
      <div className="px-3 py-2.5 border-b border-border-soft bg-surface-soft flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 text-brand shrink-0" />
          <span className="text-xs font-extrabold text-content truncate">
            Conhecimento ({notes.length})
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => openNewNote({ mode: "note" })}
            title="Nova Nota"
            className="h-7 px-2 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3 h-3 shrink-0" />
            <span>Nota</span>
          </button>
          <button
            type="button"
            onClick={() => openNewNote({ mode: "ticket" })}
            title="Novo Chamado"
            aria-label="Novo Chamado"
            className="h-7 w-7 rounded-lg border border-border bg-surface hover:bg-surface-raised text-warning flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <Ticket className="w-3.5 h-3.5" />
          </button>
          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Fechar árvore de pastas"
              title="Fechar árvore de pastas"
              className="h-7 w-7 rounded-lg hover:bg-surface-raised text-content-muted flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Recolher barra lateral"
              title="Recolher barra lateral"
              className="h-7 w-7 rounded-lg hover:bg-surface-raised text-content-muted flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Workspace Quick Views */}
      <Suspense
        fallback={
          <WorkspaceQuickViewsList
            activeQuickView={null}
            onNavigate={() => isMobile && setMobileSidebarOpen(false)}
          />
        }
      >
        <WorkspaceQuickViewsInner
          pathname={pathname}
          onNavigate={() => isMobile && setMobileSidebarOpen(false)}
        />
      </Suspense>

      {/* Tree Filter + Quick Mode */}
      <div className="p-2 border-b border-border-soft space-y-1.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-2 pointer-events-none" />
          <input
            type="text"
            value={treeFilter}
            onChange={(e) => setTreeFilter(e.target.value)}
            placeholder="Filtrar pasta ou nota..."
            aria-label="Filtrar pasta ou nota"
            className="w-full h-7 pl-8 pr-7 rounded-lg border border-border bg-surface-soft text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus:bg-surface focus:border-brand"
          />
          {treeFilter && (
            <button
              type="button"
              onClick={() => setTreeFilter("")}
              aria-label="Limpar filtro"
              title="Limpar filtro"
              className="absolute right-0.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded text-content-muted hover:text-content hover:bg-surface-raised cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <SegmentedTabs<"all" | "open_tickets" | "pinned">
          size="sm"
          desktopWrap={false}
          value={quickMode}
          onChange={setQuickMode}
          ariaLabel="Filtrar árvore de notas"
          layoutId={
            isMobile
              ? "knowledge-mobile-sidebar-tab-pill"
              : "knowledge-sidebar-tab-pill"
          }
          tabClassName="flex-1 justify-center px-2 text-[11px]"
          tabs={[
            { id: "all", label: "Árvore" },
            { id: "open_tickets", label: "Abertos" },
            { id: "pinned", label: "Fixadas" },
          ]}
        />
      </div>

      {/* Real Folder Hierarchy Tree */}
      <div className="flex-1 overflow-y-auto thin-scroll p-2 space-y-0.5">
        {folderTree.length === 0 ? (
          <div className="py-8 text-center text-xs text-content-muted">
            Nenhuma nota corresponde ao filtro.
          </div>
        ) : (
          folderTree.map((folder) => (
            <FolderTreeBranch
              key={folder.path}
              folder={folder}
              depth={0}
              activeSlug={activeSlug}
              expandedFolders={expandedFolders}
              toggleFolder={toggleFolder}
              forceExpand={
                treeFilter.trim().length > 0 || quickMode !== "all"
              }
              onCreateInside={(fp) =>
                openNewNote({ folderPath: fp, mode: "note" })
              }
              onNavigate={() => isMobile && setMobileSidebarOpen(false)}
            />
          ))
        )}
      </div>
    </div>
  );

  return (
    <KnowledgeWorkspaceContext.Provider
      value={{
        notes,
        sidebarCollapsed,
        setSidebarCollapsed,
        mobileSidebarOpen,
        setMobileSidebarOpen,
        openNewNote,
        upsertLocalNote,
      }}
    >
      <div className="min-h-dvh flex flex-col bg-app text-content">
        <TopNavbar />

        <div className="flex-1 flex min-h-0">
          {/* Persistent Desktop Folder Sidebar */}
          {!sidebarCollapsed && (
            <aside className="hidden lg:flex w-72 xl:w-[300px] shrink-0 border-r border-border bg-surface sticky top-[var(--topbar-h)] h-[calc(100dvh-var(--topbar-h))] flex-col">
              {sidebarContent(false)}
            </aside>
          )}

          {/* Mobile Drawer */}
          <AnimatePresence>
            {mobileSidebarOpen && (
              <motion.div
                key="knowledge-mobile-drawer-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={MODAL_BACKDROP_TRANSITION}
                className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex lg:hidden overflow-hidden"
                onClick={() => setMobileSidebarOpen(false)}
              >
                <motion.aside
                  key="knowledge-mobile-drawer-panel"
                  initial={{ x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%" }}
                  transition={SPRING_SHEET}
                  className="w-80 max-w-[88vw] h-full border-r border-border shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  {sidebarContent(true)}
                </motion.aside>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Center + Right Workspace Pane */}
          <div id="main-content" className="flex-1 min-w-0 flex flex-col">
            {sidebarCollapsed && (
              <div className="hidden lg:flex items-center gap-2 px-4 pt-3">
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(false)}
                  className="h-8 px-2.5 rounded-lg border border-border bg-surface hover:bg-surface-raised text-xs font-bold text-content flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <PanelLeftOpen className="w-3.5 h-3.5 text-brand" />
                  <span>Mostrar Árvore</span>
                </button>
              </div>
            )}
            {children}
          </div>
        </div>

        <NewNoteModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          defaultSpace={defaultSpaceForModal}
          initialFolderPath={modalFolderPath}
          initialMode={modalMode}
          initialTicketStage={modalTicketStage}
          allNotes={notes}
          onCreatedNote={() => router.refresh()}
        />
      </div>
    </KnowledgeWorkspaceContext.Provider>
  );
}
