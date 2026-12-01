"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Clock,
  ExternalLink,
  Folder,
  FolderOpen,
  HeartPulse,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Network,
  PanelLeftOpen,
  Pin,
  Plus,
  Search,
  Sparkles,
  Tag,
  Ticket,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { NavLink } from "@/core/components/nav-link";
import {
  FADE_UP_VARIANTS,
  FadeSection,
  SPRING_SNAPPY,
  StaggerGrid,
  StaggerItem,
  TabPill,
} from "@/core/components/motion-primitives";
import { startNavProgress } from "@/core/lib/nav-progress-bus";
import { transitionTicketStatusAction } from "@/modules/knowledge/actions";
import {
  CLEAN_NOTE_TYPE_META,
  formatAndSplitSearchSnippet,
  formatRelativePt,
  getNoteContextLabel,
  isTicketOpenStatus,
  KNOWLEDGE_SPACE_MAP,
  resolveNoteSpace,
} from "@/modules/knowledge/knowledge-spaces";
import { buildKnowledgeFolderTree } from "@/modules/knowledge/knowledge-utils";
import {
  TICKET_STAGES,
  TICKET_STAGE_ORDER,
  normalizeTicketStage,
  type EnrichedTicket,
  type TicketStage,
} from "@/modules/knowledge/ticket-lifecycle";
import type {
  KnowledgeDashboardData,
  KnowledgeSearchHit,
  KnowledgeTreeFolder,
  NoteSummaryDTO,
  NoteType,
} from "@/modules/knowledge/types";
import type { TicketSlaConfig } from "@/core/bi/config";
import type { KnowledgeHealthReport } from "@/modules/knowledge/health-analytics";
import { KnowledgeGraphView } from "./knowledge-graph-view";
import { KnowledgeHealthView } from "./knowledge-health-view";
import { useKnowledgeWorkspace } from "./knowledge-workspace-shell";
import { TicketManagerView } from "./ticket-manager-view";

export type KnowledgeMainView = "home" | "tickets" | "graph" | "health";

function SnippetHighlighter({
  snippet,
  fallbackExcerpt,
}: {
  snippet: string | null;
  fallbackExcerpt: string;
}) {
  if (!snippet) {
    return fallbackExcerpt ? (
      <p className="text-xs text-[#4e6153] line-clamp-2 leading-relaxed">
        {fallbackExcerpt}
      </p>
    ) : null;
  }

  const segments = formatAndSplitSearchSnippet(snippet);
  return (
    <p className="text-xs text-[#37473b] leading-relaxed line-clamp-2">
      {segments.map((seg, i) =>
        seg.highlighted ? (
          <mark
            key={i}
            className="bg-[#fff3cd] text-[#141f17] font-bold px-0.5 rounded"
          >
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={i}>{seg.text}</React.Fragment>
        )
      )}
    </p>
  );
}

function findFolderNode(
  folders: KnowledgeTreeFolder[],
  targetPath: string
): KnowledgeTreeFolder | null {
  for (const f of folders) {
    if (f.path === targetPath) return f;
    const hit = findFolderNode(f.children, targetPath);
    if (hit) return hit;
  }
  return null;
}

function collectFolderNotes(folder: KnowledgeTreeFolder): NoteSummaryDTO[] {
  const out = [...folder.notes];
  for (const ch of folder.children) {
    out.push(...collectFolderNotes(ch));
  }
  return out;
}

export function KnowledgeHomeClient({
  initialData,
  initialTickets,
  initialHealthReport,
  initialSlaConfig,
  todayIso,
  initialView = "home",
  initialFolder = "",
  initialFocusSlug = "",
  initialQuery = "",
}: {
  initialData: KnowledgeDashboardData;
  initialTickets: EnrichedTicket[];
  initialHealthReport?: KnowledgeHealthReport;
  initialSlaConfig?: TicketSlaConfig;
  todayIso: string;
  initialView?: KnowledgeMainView;
  initialFolder?: string;
  initialFocusSlug?: string;
  initialQuery?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const workspace = useKnowledgeWorkspace();

  const [mainView, setMainView] = useState<KnowledgeMainView>(initialView);
  const [selectedFolder, setSelectedFolder] = useState<string>(initialFolder);
  const [folderViewMode, setFolderViewMode] = useState<"cards" | "list">("cards");
  const [tickets, setTickets] = useState<EnrichedTicket[]>(initialTickets);
  const [notes, setNotes] = useState<NoteSummaryDTO[]>(initialData.notes);

  useEffect(() => {
    setTickets(initialTickets);
  }, [initialTickets]);

  useEffect(() => {
    setNotes(initialData.notes);
  }, [initialData.notes]);

  // Sync URL query params when clicking sidebar navigation
  useEffect(() => {
    const v = searchParams.get("view");
    const f = searchParams.get("folder") ?? "";
    if (v === "tickets" || v === "graph" || v === "health") setMainView(v);
    else if (v === null) setMainView("home");
    setSelectedFolder(f);
  }, [searchParams]);

  // Full-text search state
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [searchTypeFilter, setSearchTypeFilter] = useState<string>("all");
  const [searchHits, setSearchHits] = useState<KnowledgeSearchHit[] | null>(
    null
  );
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedSearchIdx, setSelectedSearchIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !(
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement ||
          document.activeElement instanceof HTMLSelectElement
        )
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // FTS5 Search effect
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchHits(null);
      setSearchLoading(false);
      setSelectedSearchIdx(0);
      return;
    }

    const controller = new AbortController();
    setSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q,
          space: "all",
          type: searchTypeFilter,
        });
        const res = await fetch(
          `/api/knowledge/search?${params.toString()}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          setSearchHits(null);
          return;
        }
        const json = (await res.json()) as {
          ok?: boolean;
          hits?: KnowledgeSearchHit[];
        };
        setSearchHits(json.hits ?? []);
        setSelectedSearchIdx(0);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setSearchHits(null);
        }
      } finally {
        setSearchLoading(false);
      }
    }, 140);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchTypeFilter]);

  const instantLocalHits = useMemo<KnowledgeSearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return notes
      .filter((n) => {
        if (searchTypeFilter !== "all" && n.noteType !== searchTypeFilter) {
          return false;
        }
        const propText = [
          n.properties.status,
          n.properties.semester,
          n.properties.repo,
          ...(n.properties.email ?? []),
          ...(n.properties.phone ?? []),
          ...(n.properties.role ?? []),
          ...(n.properties.aliases ?? []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return (
          n.title.toLowerCase().includes(q) ||
          n.excerpt.toLowerCase().includes(q) ||
          n.folderPath.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q)) ||
          propText.includes(q)
        );
      })
      .slice(0, 24)
      .map((n) => ({
        ...n,
        snippet: null,
        matchSources: n.title.toLowerCase().includes(q)
          ? ["title"]
          : ["content"],
      }));
  }, [notes, searchQuery, searchTypeFilter]);

  const effectiveSearchResults = searchHits ?? instantLocalHits;
  const isSearching = searchQuery.trim().length > 0;

  const folderTree = useMemo(() => buildKnowledgeFolderTree(notes), [notes]);

  const activeFolderNode = useMemo(() => {
    if (!selectedFolder) return null;
    return findFolderNode(folderTree, selectedFolder);
  }, [folderTree, selectedFolder]);

  const activeFolderAllNotes = useMemo(() => {
    if (!activeFolderNode) return [];
    return collectFolderNotes(activeFolderNode).sort(
      (a, b) =>
        Number(b.isPinned) - Number(a.isPinned) ||
        b.updatedAt.localeCompare(a.updatedAt)
    );
  }, [activeFolderNode]);

  const openTickets = useMemo(
    () => tickets.filter((t) => t.stage !== "done"),
    [tickets]
  );

  const pinnedNotes = useMemo(
    () => notes.filter((n) => n.isPinned),
    [notes]
  );

  const recentNotes = useMemo(
    () =>
      [...notes]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 8),
    [notes]
  );

  const switchMainView = (view: KnowledgeMainView, folder = "") => {
    setMainView(view);
    setSelectedFolder(folder);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (view === "home") url.searchParams.delete("view");
      else url.searchParams.set("view", view);

      if (folder) url.searchParams.set("folder", folder);
      else url.searchParams.delete("folder");

      window.history.replaceState({}, "", url.toString());
    }
  };

  const handleTransitionTicket = async (
    ticketId: string,
    nextStage: TicketStage
  ) => {
    const prevTickets = tickets;
    const prevNotes = notes;

    // Optimistic update on both tickets & notes summary
    setTickets((curr) =>
      curr.map((t) =>
        t.note.id === ticketId
          ? {
              ...t,
              stage: nextStage,
              rawStatus: nextStage,
              endDate: nextStage === "done" ? todayIso : t.endDate,
              history: [
                ...t.history,
                { date: todayIso, rawStatus: nextStage, stage: nextStage },
              ],
              note: {
                ...t.note,
                properties: {
                  ...t.note.properties,
                  status: nextStage,
                  start: t.note.properties.start || todayIso,
                  end: nextStage === "done" ? todayIso : null,
                },
              },
            }
          : t
      )
    );
    setNotes((curr) =>
      curr.map((n) =>
        n.id === ticketId
          ? {
              ...n,
              properties: { ...n.properties, status: nextStage },
            }
          : n
      )
    );

    const targetNote = notes.find((n) => n.id === ticketId);
    if (targetNote && workspace) {
      workspace.upsertLocalNote({
        ...targetNote,
        properties: { ...targetNote.properties, status: nextStage },
      });
    }

    try {
      await transitionTicketStatusAction({
        id: ticketId,
        nextStatus: nextStage,
        dateIso: todayIso,
      });
      toast.success(
        `Status atualizado para ${TICKET_STAGES[nextStage].shortLabel} (# History gravado).`
      );
      router.refresh();
    } catch (err) {
      setTickets(prevTickets);
      setNotes(prevNotes);
      toast.error(
        err instanceof Error ? err.message : "Erro ao atualizar chamado."
      );
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setSearchQuery("");
      return;
    }
    if (!isSearching || effectiveSearchResults.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedSearchIdx((i) => (i + 1) % effectiveSearchResults.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedSearchIdx(
        (i) =>
          (i - 1 + effectiveSearchResults.length) %
          effectiveSearchResults.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = effectiveSearchResults[selectedSearchIdx];
      if (target) {
        startNavProgress("knowledge-search-enter");
        router.push(`/notas/${target.slug}`);
      }
    }
  };

  return (
    <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-4 pb-16 space-y-4">
      {/* Top Workspace Header + Mode Switcher + FTS5 Search */}
      <FadeSection className="bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0 max-w-full">
            <button
              type="button"
              onClick={() => workspace?.setMobileSidebarOpen(true)}
              className="lg:hidden h-8 px-2.5 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] text-xs font-bold text-[#141f17] flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 text-[#2d6a3e]" />
              <span>Árvore</span>
            </button>

            <div className="flex items-center bg-[#eff3f0] p-0.5 rounded-xl border border-[#d5ded8] max-w-full min-w-0 overflow-x-auto no-scrollbar">
              {[
                { id: "home", label: "Visão Geral", icon: Sparkles },
                {
                  id: "tickets",
                  label: `Chamados (${openTickets.length})`,
                  icon: Ticket,
                },
                { id: "graph", label: "Grafo do Hub", icon: Network },
                {
                  id: "health",
                  label: initialHealthReport
                    ? `Saúde (${initialHealthReport.healthScore}%)`
                    : "Saúde",
                  icon: HeartPulse,
                },
              ].map((m) => {
                const Icon = m.icon;
                const active = mainView === m.id && !selectedFolder;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => switchMainView(m.id as KnowledgeMainView)}
                    className={`relative px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? "text-[#141f17]"
                        : "text-[#4e6153] hover:text-[#141f17]"
                    }`}
                  >
                    {active && (
                      <TabPill
                        layoutId="knowledge-main-view-pill"
                        className="absolute inset-0 rounded-lg bg-white shadow-2xs"
                      />
                    )}
                    <Icon className="w-3.5 h-3.5 text-[#2d6a3e] relative z-10 shrink-0" />
                    <span className="relative z-10">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                workspace?.openNewNote({
                  mode: "ticket",
                  folderPath: selectedFolder || "Empresas/SEFAZ/Alpha",
                })
              }
              className="h-8 px-3 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-xs font-bold text-[#141f17] flex items-center gap-1.5 cursor-pointer"
            >
              <Ticket className="w-3.5 h-3.5 text-[#d97706]" />
              <span>Novo Chamado</span>
            </button>
            <button
              type="button"
              onClick={() =>
                workspace?.openNewNote({
                  mode: "note",
                  folderPath: selectedFolder,
                })
              }
              className="h-8 px-3.5 rounded-xl bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Nota</span>
            </button>
          </div>
        </div>

        {/* Search Command Bar */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            {searchLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#2d6a3e] absolute left-3.5 top-2.5" />
            ) : (
              <Search className="w-4 h-4 text-[#526657] absolute left-3.5 top-2.5" />
            )}
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Pesquisar em títulos, conteúdo Markdown, SQL, tags, e-mails, chamados..."
              className="w-full h-9 pl-10 pr-16 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] text-xs sm:text-sm text-[#141f17] placeholder:text-[#7c8e81] focus:outline-none focus:bg-white focus:border-[#2d6a3e] focus:ring-2 focus:ring-[#2d6a3e]/15"
            />
            <div className="absolute right-2.5 top-1.5 flex items-center gap-1.5">
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="p-1 rounded-md hover:bg-[#e5ebe7] text-[#526657] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white border border-[#d8e0da] text-[10px] font-bold text-[#526657]">
                  /
                </kbd>
              )}
            </div>
          </div>

          {isSearching && (
            <select
              value={searchTypeFilter}
              onChange={(e) => setSearchTypeFilter(e.target.value)}
              className="h-9 px-3 rounded-xl border border-[#cfd8d2] bg-white text-xs font-bold text-[#141f17]"
            >
              <option value="all">Todos formatos</option>
              {(Object.keys(CLEAN_NOTE_TYPE_META) as NoteType[]).map((t) => (
                <option key={t} value={t}>
                  {CLEAN_NOTE_TYPE_META[t].label}
                </option>
              ))}
            </select>
          )}
        </div>
      </FadeSection>

      {/* ACTIVE FTS5 SEARCH RESULTS */}
      {isSearching ? (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1 text-xs font-bold text-[#526657]">
            <span>
              {effectiveSearchResults.length} resultado(s) para “{searchQuery}”
              <span className="hidden sm:inline text-[#6d7f72]">
                {" "}
                • ↑ ↓ navegar, Enter abrir
              </span>
            </span>
          </div>

          {effectiveSearchResults.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#cfd8d2] p-10 text-center space-y-2">
              <Search className="w-7 h-7 text-[#93a397] mx-auto" />
              <p className="text-sm font-bold text-[#141f17]">
                Nenhuma nota encontrada para “{searchQuery}”
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {effectiveSearchResults.map((hit, idx) => {
                const sid = resolveNoteSpace(hit.category, hit.noteType);
                const space = KNOWLEDGE_SPACE_MAP[sid];
                const typeMeta =
                  CLEAN_NOTE_TYPE_META[hit.noteType] ??
                  CLEAN_NOTE_TYPE_META.general;
                const selected = idx === selectedSearchIdx;

                return (
                  <NavLink
                    key={hit.id}
                    href={`/notas/${hit.slug}`}
                    onMouseEnter={() => setSelectedSearchIdx(idx)}
                    className={`block bg-white rounded-xl border p-3.5 transition-all ${
                      selected
                        ? "border-[#2d6a3e] ring-2 ring-[#2d6a3e]/15 shadow-xs"
                        : "border-[#cfd8d2] hover:border-[#2d6a3e]"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${typeMeta.badgeClass}`}
                          >
                            {typeMeta.label}
                          </span>
                          <span className="font-semibold text-[#526657] break-words">
                            {hit.folderPath}
                          </span>
                        </div>
                        <h3 className="text-sm font-extrabold text-[#141f17] break-words">
                          {hit.title}
                        </h3>
                        <SnippetHighlighter
                          snippet={hit.snippet}
                          fallbackExcerpt={hit.excerpt}
                        />
                      </div>
                      <span className="text-[10.5px] text-[#526657] shrink-0">
                        {space.shortLabel} • {formatRelativePt(hit.updatedAt)}
                      </span>
                    </div>
                  </NavLink>
                );
              })}
            </div>
          )}
        </section>
      ) : mainView === "tickets" ? (
        /* LIFE MANAGER VIEW */
        <TicketManagerView
          tickets={tickets}
          todayIso={todayIso}
          initialSlaConfig={initialSlaConfig}
          onTransitionStatus={handleTransitionTicket}
          onOpenNewTicket={(stage) =>
            workspace?.openNewNote({
              mode: "ticket",
              ticketStage: stage ?? "todo",
            })
          }
        />
      ) : mainView === "graph" ? (
        /* FULL INTERACTIVE OBSIDIAN HUB GRAPH */
        <KnowledgeGraphView
          mode="global"
          initialFocusSlug={initialFocusSlug || undefined}
        />
      ) : mainView === "health" && initialHealthReport ? (
        /* KNOWLEDGE BASE HEALTH & PERSONAL CRM (RN-32) */
        <KnowledgeHealthView report={initialHealthReport} />
      ) : activeFolderNode ? (
        /* FOLDER DRILL-DOWN VIEW */
        <section className="space-y-3.5">
          <div className="bg-white rounded-2xl border border-[#cfd8d2] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <button
                type="button"
                onClick={() => switchMainView("home", "")}
                className="font-bold text-[#2d6a3e] hover:underline cursor-pointer"
              >
                Conhecimento
              </button>
              {activeFolderNode.path.split("/").map((seg, i, arr) => {
                const subPath = arr.slice(0, i + 1).join("/");
                return (
                  <React.Fragment key={subPath}>
                    <span className="text-[#8fa395]">/</span>
                    <button
                      type="button"
                      onClick={() => switchMainView("home", subPath)}
                      className={`font-bold cursor-pointer ${
                        i === arr.length - 1
                          ? "text-[#141f17]"
                          : "text-[#526657] hover:text-[#2d6a3e]"
                      }`}
                    >
                      {seg}
                    </button>
                  </React.Fragment>
                );
              })}
              <span className="px-2 py-0.5 rounded-full bg-[#f4f6f4] border border-[#d8e0da] text-[10px] font-bold text-[#526657]">
                {activeFolderAllNotes.length} item(ns)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center bg-[#eff3f0] p-0.5 rounded-lg border border-[#d8e0da]">
                <button
                  type="button"
                  onClick={() => setFolderViewMode("cards")}
                  className={`relative p-1 rounded-md cursor-pointer transition-colors ${
                    folderViewMode === "cards"
                      ? "text-[#141f17]"
                      : "text-[#526657]"
                  }`}
                >
                  {folderViewMode === "cards" && (
                    <TabPill
                      layoutId="knowledge-layout-mode-pill"
                      className="absolute inset-0 rounded-md bg-white shadow-2xs"
                    />
                  )}
                  <LayoutGrid className="w-3.5 h-3.5 relative z-10" />
                </button>
                <button
                  type="button"
                  onClick={() => setFolderViewMode("list")}
                  className={`relative p-1 rounded-md cursor-pointer transition-colors ${
                    folderViewMode === "list"
                      ? "text-[#141f17]"
                      : "text-[#526657]"
                  }`}
                >
                  {folderViewMode === "list" && (
                    <TabPill
                      layoutId="knowledge-layout-mode-pill"
                      className="absolute inset-0 rounded-md bg-white shadow-2xs"
                    />
                  )}
                  <List className="w-3.5 h-3.5 relative z-10" />
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  workspace?.openNewNote({
                    mode: "note",
                    folderPath: activeFolderNode.path,
                  })
                }
                className="h-8 px-3 rounded-xl bg-[#2d6a3e] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Criar nesta pasta</span>
              </button>
            </div>
          </div>

          {activeFolderNode.children.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {activeFolderNode.children.map((sub) => (
                <button
                  key={sub.path}
                  type="button"
                  onClick={() => switchMainView("home", sub.path)}
                  className="bg-white rounded-xl border border-[#cfd8d2] hover:border-[#2d6a3e] p-3.5 text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FolderOpen className="w-4 h-4 text-[#2d6a3e] shrink-0" />
                    <span className="text-sm font-extrabold text-[#141f17] truncate">
                      {sub.name}
                    </span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#8fa395] shrink-0" />
                </button>
              ))}
            </div>
          )}

          {folderViewMode === "list" ? (
            <div className="bg-white rounded-2xl border border-[#cfd8d2] divide-y divide-[#eff3f0]">
              {activeFolderAllNotes.map((n) => (
                <NavLink
                  key={n.id}
                  href={`/notas/${n.slug}`}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#f8faf8] text-xs"
                >
                  <span className="font-extrabold text-[#141f17] truncate">
                    {n.title}
                  </span>
                  <span className="text-[11px] text-[#526657] shrink-0">
                    {CLEAN_NOTE_TYPE_META[n.noteType].label} •{" "}
                    {formatRelativePt(n.updatedAt)}
                  </span>
                </NavLink>
              ))}
            </div>
          ) : (
            <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {activeFolderAllNotes.map((n) => (
                <StaggerItem key={n.id} whileHover={{ y: -2 }} transition={SPRING_SNAPPY} className="flex">
                  <NavLink
                    href={`/notas/${n.slug}`}
                    className="w-full bg-white rounded-xl border border-[#cfd8d2] hover:border-[#2d6a3e] hover:shadow-xs p-4 space-y-1.5 transition-all"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          CLEAN_NOTE_TYPE_META[n.noteType].badgeClass
                        }`}
                      >
                        {CLEAN_NOTE_TYPE_META[n.noteType].label}
                      </span>
                      <span className="text-[10.5px] text-[#526657]">
                        {formatRelativePt(n.updatedAt)}
                      </span>
                    </div>
                    <h3 className="text-sm font-extrabold text-[#141f17] truncate">
                      {n.title}
                    </h3>
                    {n.excerpt && (
                      <p className="text-xs text-[#4e6153] line-clamp-2">
                        {n.excerpt}
                      </p>
                    )}
                    {n.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {n.tags.slice(0, 3).map((t) => (
                          <span
                            key={t}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#f4f6f4] text-[10px] font-semibold text-[#526657]"
                          >
                            <Tag className="w-2.5 h-2.5" />
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </NavLink>
                </StaggerItem>
              ))}
            </StaggerGrid>
          )}
        </section>
      ) : (
        /* HOME OVERVIEW INSIDE WORKSPACE */
        <div className="space-y-4">
          {/* Open Tickets with 1-Click Stage Advance */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#cfd8d2] p-4 sm:p-5 shadow-2xs space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-2">
                  <Ticket className="w-4 h-4 text-[#d97706] shrink-0" />
                  <span>Chamados em Andamento ({openTickets.length})</span>
                </h2>
                <button
                  type="button"
                  onClick={() => switchMainView("tickets")}
                  className="text-xs font-bold text-[#2d6a3e] hover:underline cursor-pointer"
                >
                  Abrir Life Manager (Kanban & Gantt) →
                </button>
              </div>

              {openTickets.length === 0 ? (
                <p className="text-xs text-[#526657] py-6 text-center">
                  Nenhum chamado aberto no momento.
                </p>
              ) : (
                <StaggerGrid className="space-y-2">
                  {openTickets.map((t) => (
                    <StaggerItem
                      key={t.note.id}
                      className="rounded-xl border border-[#e4ebe6] hover:border-[#2d6a3e] bg-[#f8faf8] p-3 flex flex-wrap items-center justify-between gap-2.5 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <NavLink
                            href={`/notas/${t.note.slug}`}
                            className="text-sm font-extrabold text-[#141f17] hover:text-[#2d6a3e] hover:underline break-words"
                          >
                            <span>{t.note.title}</span>
                          </NavLink>
                          <span className="text-xs font-semibold text-[#526657] truncate max-w-full">
                            {t.systemLabel}
                          </span>
                          {t.note.properties.externalUrl && (
                            <a
                              href={t.note.properties.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#0369a1] hover:underline shrink-0"
                              title="Abrir no Azure / CSS"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                        <div className="text-[11px] text-[#526657] flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          <span>Início: {t.startDate}</span>
                          <span>•</span>
                          <span className="font-semibold text-[#7c5800]">
                            {t.currentStatusDays}d em{" "}
                            {TICKET_STAGES[t.stage].shortLabel}
                          </span>
                        </div>
                      </div>

                      {/* 1-Click Status Progression right on Home */}
                      <div className="flex flex-wrap items-center gap-1 shrink-0">
                        {TICKET_STAGE_ORDER.map((st) => (
                          <motion.button
                            key={st}
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            disabled={t.stage === st}
                            onClick={() =>
                              void handleTransitionTicket(t.note.id, st)
                            }
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                              t.stage === st
                                ? "text-white border-transparent cursor-default"
                                : "bg-white border-[#cfd8d2] text-[#4e6153] hover:border-[#2d6a3e] cursor-pointer"
                            }`}
                            style={
                              t.stage === st
                                ? { backgroundColor: TICKET_STAGES[st].color }
                                : undefined
                            }
                          >
                            {TICKET_STAGES[st].shortLabel}
                          </motion.button>
                        ))}
                      </div>
                    </StaggerItem>
                  ))}
                </StaggerGrid>
              )}
            </div>

            {/* Pinned & Recent Column */}
            <div className="lg:col-span-5 space-y-4">
              {/* Graph Quick Launcher */}
              <button
                type="button"
                onClick={() => switchMainView("graph")}
                className="w-full rounded-2xl border border-[#2c4033] bg-[#101813] hover:bg-[#15221a] text-white p-4 text-left flex items-center justify-between gap-3 cursor-pointer shadow-2xs transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                    <Network className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold">
                      Grafo de Conexões do Hub
                    </div>
                    <div className="text-xs text-emerald-200/80">
                      Visualize Notas, Chamados, Sistemas, BuJo, Livros e Tags conectados
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-emerald-300 shrink-0" />
              </button>

              {/* Pinned */}
              <div className="bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
                  <Pin className="w-4 h-4 text-[#d97706]" />
                  <span>Fixadas ({pinnedNotes.length})</span>
                </h2>
                {pinnedNotes.length === 0 ? (
                  <p className="text-xs text-[#526657]">
                    Fixe notas importantes para acesso rápido aqui.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {pinnedNotes.slice(0, 6).map((note) => (
                      <NavLink
                        key={note.id}
                        href={`/notas/${note.slug}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#e5ebe7] hover:border-[#2d6a3e] hover:bg-[#f8faf8] text-xs"
                      >
                        <span className="font-bold text-[#141f17] truncate">
                          {note.title}
                        </span>
                        <span className="text-[10.5px] text-[#526657] shrink-0 max-w-[45%] truncate">
                          {getNoteContextLabel({
                            category: note.category,
                            folderPath: note.folderPath,
                            noteType: note.noteType,
                            properties: note.properties,
                          })}
                        </span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent */}
              <div className="bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#2d6a3e]" />
                  <span>Recentes</span>
                </h2>
                <div className="space-y-1.5">
                  {recentNotes.slice(0, 6).map((note) => (
                    <NavLink
                      key={note.id}
                      href={`/notas/${note.slug}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#e5ebe7] hover:border-[#2d6a3e] hover:bg-[#f8faf8] text-xs"
                    >
                      <span className="font-bold text-[#141f17] truncate">
                        {note.title}
                      </span>
                      <span className="text-[10.5px] text-[#6d7f72] shrink-0">
                        {formatRelativePt(note.updatedAt)}
                      </span>
                    </NavLink>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Real Folder Hierarchy Overview */}
          <FadeSection
            delay={0.06}
            className="bg-white rounded-2xl border border-[#cfd8d2] p-4 sm:p-5 shadow-2xs space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#2d6a3e]" />
                <span>Pastas da Base de Conhecimento</span>
              </h2>
            </div>

            <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {folderTree.map((folder) => {
                const total = collectFolderNotes(folder).length;
                return (
                  <motion.button
                    key={folder.path}
                    variants={FADE_UP_VARIANTS}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    transition={SPRING_SNAPPY}
                    type="button"
                    onClick={() => switchMainView("home", folder.path)}
                    className="rounded-xl border border-[#e4ebe6] hover:border-[#2d6a3e] bg-[#f8faf8] hover:bg-white hover:shadow-xs p-3.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Folder className="w-5 h-5 text-[#2d6a3e] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-[#141f17] group-hover:text-[#2d6a3e] truncate">
                          {folder.name}
                        </div>
                        <div className="text-[11px] text-[#526657] tabular-nums">
                          {total} nota(s) • {folder.children.length} subpasta(s)
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#8fa395] group-hover:text-[#2d6a3e] shrink-0" />
                  </motion.button>
                );
              })}
            </StaggerGrid>
          </FadeSection>
        </div>
      )}
    </main>
  );
}
