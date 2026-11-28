"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Check,
  Clock,
  Compass,
  Copy,
  Cpu,
  FileText,
  FolderKanban,
  GraduationCap,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Mail,
  PanelLeftOpen,
  Phone,
  Pin,
  Plus,
  Search,
  Sparkles,
  Tag,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { TopNavbar } from "@/core/components/top-navbar";
import { NavLink } from "@/core/components/nav-link";
import { startNavProgress } from "@/core/lib/nav-progress-bus";
import {
  CLEAN_NOTE_TYPE_META,
  formatAndSplitSearchSnippet,
  formatRelativePt,
  getNoteContextLabel,
  isKnowledgeSpaceId,
  isTicketOpenStatus,
  KNOWLEDGE_SPACES,
  KNOWLEDGE_SPACE_MAP,
  resolveNoteSpace,
  type KnowledgeSpaceId,
} from "@/modules/knowledge/knowledge-spaces";
import type {
  KnowledgeDashboardData,
  KnowledgeSearchHit,
  NoteSummaryDTO,
  NoteType,
} from "@/modules/knowledge/types";
import { KnowledgeQuickDrawer } from "./knowledge-quick-drawer";
import { NewNoteModal } from "./new-note-modal";

type HubTabId = "home" | KnowledgeSpaceId | "all";

const SPACE_ICONS: Record<KnowledgeSpaceId, React.ElementType> = {
  work: Briefcase,
  projects: FolderKanban,
  tech: Cpu,
  study: GraduationCap,
  people: Users,
  personal: Compass,
};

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

function getSmartSubline(note: NoteSummaryDTO): string | null {
  if (note.noteType === "ticket" && note.properties.status) {
    return note.properties.status;
  }
  if (note.noteType === "contact") {
    return (
      note.properties.role?.[0] ??
      note.properties.email?.[0] ??
      note.properties.phone?.[0] ??
      null
    );
  }
  if (note.noteType === "system") {
    if (note.properties.stack && note.properties.stack.length > 0) {
      return note.properties.stack
        .slice(0, 3)
        .map((s) => s.label)
        .join(" • ");
    }
    if (note.properties.prod) return "Produção ativa";
  }
  if (note.noteType === "course" && note.properties.professors?.length) {
    return `Prof. ${note.properties.professors.map((p) => p.label).join(", ")}`;
  }
  return null;
}

export function KnowledgeHomeClient({
  initialData,
  initialSpace = "home",
  initialQuery = "",
}: {
  initialData: KnowledgeDashboardData;
  initialSpace?: string;
  initialQuery?: string;
}) {
  const router = useRouter();
  const initialTab: HubTabId =
    initialSpace === "all"
      ? "all"
      : isKnowledgeSpaceId(initialSpace)
      ? initialSpace
      : "home";

  const [activeTab, setActiveTab] = useState<HubTabId>(initialTab);
  const [viewMode, setViewMode] = useState<"cards" | "list">("cards");
  const [sortMode, setSortMode] = useState<"recent" | "alpha">("recent");
  const [workSubFilter, setWorkSubFilter] = useState<string>("all");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  // Full-text search state
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [searchTypeFilter, setSearchTypeFilter] = useState<string>("all");
  const [searchHits, setSearchHits] = useState<KnowledgeSearchHit[] | null>(
    null
  );
  const [searchLoading, setSearchLoading] = useState(false);
  const [selectedSearchIdx, setSelectedSearchIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [newNoteOpen, setNewNoteOpen] = useState(false);
  const [indexDrawerOpen, setIndexDrawerOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Press "/" to focus search bar quickly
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

  // Group all notes into 6 semantic spaces
  const spaceStats = useMemo(() => {
    const bySpace = new Map<KnowledgeSpaceId, NoteSummaryDTO[]>();
    for (const sp of KNOWLEDGE_SPACES) {
      bySpace.set(sp.id, []);
    }
    for (const n of initialData.notes) {
      const sid = resolveNoteSpace(n.category, n.noteType);
      bySpace.get(sid)?.push(n);
    }
    return bySpace;
  }, [initialData.notes]);

  const pinnedNotes = useMemo(
    () => initialData.notes.filter((n) => n.isPinned),
    [initialData.notes]
  );

  const openTickets = useMemo(
    () =>
      initialData.notes.filter(
        (n) =>
          n.noteType === "ticket" && isTicketOpenStatus(n.properties.status)
      ),
    [initialData.notes]
  );

  const recentNotes = useMemo(
    () =>
      [...initialData.notes]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 8),
    [initialData.notes]
  );

  // Sync URL query param lightly without server reload
  const switchTab = (next: HubTabId) => {
    setActiveTab(next);
    setSelectedTag(null);
    setWorkSubFilter("all");
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "home") url.searchParams.delete("space");
      else url.searchParams.set("space", next);
      window.history.replaceState({}, "", url.toString());
    }
  };

  // Run full-text FTS5 backend search whenever query changes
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

    const spaceParam = isKnowledgeSpaceId(activeTab) ? activeTab : "all";
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q,
          space: spaceParam,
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
  }, [searchQuery, activeTab, searchTypeFilter]);

  // Instant 0ms local fallback/optimistic matches while FTS5 fetches
  const instantLocalHits = useMemo<KnowledgeSearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const activeSpaceFilter = isKnowledgeSpaceId(activeTab) ? activeTab : null;

    return initialData.notes
      .filter((n) => {
        if (
          activeSpaceFilter &&
          resolveNoteSpace(n.category, n.noteType) !== activeSpaceFilter
        ) {
          return false;
        }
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
  }, [initialData.notes, searchQuery, activeTab, searchTypeFilter]);

  const effectiveSearchResults = searchHits ?? instantLocalHits;
  const isSearching = searchQuery.trim().length > 0;

  // Filtered notes for the currently selected Space / All tab
  const currentTabNotes = useMemo(() => {
    let base =
      activeTab === "all" || activeTab === "home"
        ? initialData.notes
        : spaceStats.get(activeTab) ?? [];

    if (activeTab === "work" && workSubFilter !== "all") {
      if (workSubFilter === "open_tickets") {
        base = base.filter(
          (n) =>
            n.noteType === "ticket" && isTicketOpenStatus(n.properties.status)
        );
      } else if (workSubFilter === "tickets") {
        base = base.filter((n) => n.noteType === "ticket");
      } else if (workSubFilter === "systems") {
        base = base.filter(
          (n) => n.noteType === "system" || n.noteType === "canvas"
        );
      } else {
        const subLower = workSubFilter.toLowerCase();
        base = base.filter((n) =>
          n.folderPath.toLowerCase().includes(subLower)
        );
      }
    }

    if (selectedTag) {
      base = base.filter((n) => n.tags.includes(selectedTag));
    }

    const sorted = [...base];
    if (sortMode === "alpha") {
      sorted.sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
    } else {
      sorted.sort(
        (a, b) =>
          Number(b.isPinned) - Number(a.isPinned) ||
          b.updatedAt.localeCompare(a.updatedAt) ||
          a.title.localeCompare(b.title, "pt-BR")
      );
    }
    return sorted;
  }, [
    activeTab,
    initialData.notes,
    spaceStats,
    workSubFilter,
    selectedTag,
    sortMode,
  ]);

  // Top tags inside active space
  const activeSpaceTags = useMemo(() => {
    const base =
      activeTab === "all" || activeTab === "home"
        ? initialData.notes
        : spaceStats.get(activeTab) ?? [];
    const counts = new Map<string, number>();
    for (const n of base) {
      for (const t of n.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))
      .slice(0, 10);
  }, [activeTab, initialData.notes, spaceStats]);

  // Dynamic Work subgroups derived automatically from real notes
  const workSubgroups = useMemo(() => {
    const workNotes = spaceStats.get("work") ?? [];
    const groups = new Set<string>();
    for (const n of workNotes) {
      const ctx = getNoteContextLabel({
        category: n.category,
        folderPath: n.folderPath,
        noteType: n.noteType,
        properties: n.properties,
      });
      const top = ctx.split("•").pop()?.trim();
      if (top && top !== "Trabalho") groups.add(top);
    }
    return Array.from(groups).slice(0, 5);
  }, [spaceStats]);

  // Courses grouped by semester when inside Estudos tab
  const studySemesterGroups = useMemo(() => {
    if (activeTab !== "study") return [];
    const map = new Map<string, NoteSummaryDTO[]>();
    for (const n of currentTabNotes) {
      const ctx = getNoteContextLabel({
        category: n.category,
        folderPath: n.folderPath,
        noteType: n.noteType,
        properties: n.properties,
      });
      const list = map.get(ctx) ?? [];
      list.push(n);
      map.set(ctx, list);
    }
    return Array.from(map.entries()).sort((a, b) =>
      b[0].localeCompare(a[0], "pt-BR")
    );
  }, [activeTab, currentTabNotes]);

  const handleCopyValue = (id: string, value: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void navigator.clipboard.writeText(value);
    setCopiedId(id);
    toast.success(`Copiado: ${value}`);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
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
    <div className="min-h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17]">
      <TopNavbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-4 pb-16 space-y-4">
        {/* Hero Command Header + Prominent Full-Text Search */}
        <section className="bg-white rounded-2xl border border-[#cfd8d2] p-4 sm:p-5 shadow-2xs space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-extrabold tracking-tight text-[#141f17]">
                    Conhecimento
                  </h1>
                  <span className="px-2 py-0.5 rounded-full bg-[#f4f6f4] border border-[#d8e0da] text-[10px] font-bold text-[#526657] tabular-nums">
                    {initialData.stats.totalNotes} notas
                  </span>
                </div>
                <p className="text-xs text-[#526657]">
                  Navegue por espaços ou pesquise dentro de qualquer nota,
                  sistema, matéria ou contato.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIndexDrawerOpen(true)}
                className="h-9 px-3 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-xs font-bold text-[#141f17] flex items-center gap-1.5 cursor-pointer"
              >
                <PanelLeftOpen className="w-3.5 h-3.5 text-[#2d6a3e]" />
                <span>Índice</span>
              </button>
              <button
                type="button"
                onClick={() => setNewNoteOpen(true)}
                className="h-9 px-3.5 rounded-xl bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Plus className="w-4 h-4" />
                <span>Nova Nota</span>
              </button>
            </div>
          </div>

          {/* Search Command Input */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              {searchLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#2d6a3e] absolute left-3.5 top-3" />
              ) : (
                <Search className="w-4 h-4 text-[#526657] absolute left-3.5 top-3" />
              )}
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Pesquisar em títulos, conteúdo completo Markdown, tags, e-mails, chamados..."
                className="w-full h-10 pl-10 pr-20 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] text-xs sm:text-sm text-[#141f17] placeholder:text-[#7c8e81] focus:outline-none focus:bg-white focus:border-[#2d6a3e] focus:ring-2 focus:ring-[#2d6a3e]/15"
              />
              <div className="absolute right-2.5 top-2 flex items-center gap-1.5">
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="p-1 rounded-md hover:bg-[#e5ebe7] text-[#526657] cursor-pointer"
                    title="Limpar busca"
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
                className="h-10 px-3 rounded-xl border border-[#cfd8d2] bg-white text-xs font-bold text-[#141f17] focus:outline-none focus:border-[#2d6a3e]"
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

          {/* Segmented Spaces Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 thin-scroll">
            <button
              type="button"
              onClick={() => switchTab("home")}
              className={`h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 border transition-colors cursor-pointer ${
                activeTab === "home"
                  ? "bg-[#141f17] text-white border-[#141f17]"
                  : "bg-[#f8faf8] text-[#4e6153] border-[#d8e0da] hover:bg-[#eff3f0]"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Início</span>
            </button>

            {KNOWLEDGE_SPACES.map((space) => {
              const Icon = SPACE_ICONS[space.id];
              const count = spaceStats.get(space.id)?.length ?? 0;
              const isActive = activeTab === space.id;

              return (
                <button
                  key={space.id}
                  type="button"
                  onClick={() => switchTab(space.id)}
                  className={`h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 border transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#2d6a3e] text-white border-[#2d6a3e]"
                      : "bg-[#f8faf8] text-[#4e6153] border-[#d8e0da] hover:bg-[#eff3f0]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{space.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-white border border-[#d8e0da] text-[#526657]"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => switchTab("all")}
              className={`h-8 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 border transition-colors cursor-pointer ${
                activeTab === "all"
                  ? "bg-[#141f17] text-white border-[#141f17]"
                  : "bg-[#f8faf8] text-[#4e6153] border-[#d8e0da] hover:bg-[#eff3f0]"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Tudo ({initialData.stats.totalNotes})</span>
            </button>
          </div>
        </section>

        {/* MODE 1: ACTIVE FULL-TEXT SEARCH RESULTS */}
        {isSearching ? (
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="text-xs font-bold text-[#526657]">
                {effectiveSearchResults.length} resultado(s) para{" "}
                <strong className="text-[#141f17]">“{searchQuery}”</strong>
                {isKnowledgeSpaceId(activeTab)
                  ? ` em ${KNOWLEDGE_SPACE_MAP[activeTab].label}`
                  : " em todo o Conhecimento"}
                <span className="hidden sm:inline text-[#6d7f72]">
                  {" "}
                  • ↑ ↓ para navegar, Enter para abrir
                </span>
              </div>
              {isKnowledgeSpaceId(activeTab) && (
                <button
                  type="button"
                  onClick={() => switchTab("home")}
                  className="text-xs font-bold text-[#2d6a3e] hover:underline cursor-pointer"
                >
                  Buscar em todos os espaços
                </button>
              )}
            </div>

            {effectiveSearchResults.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#cfd8d2] p-10 text-center space-y-2">
                <Search className="w-7 h-7 text-[#93a397] mx-auto" />
                <p className="text-sm font-bold text-[#141f17]">
                  Nenhuma nota encontrada para “{searchQuery}”
                </p>
                <p className="text-xs text-[#526657]">
                  Tente termos mais curtos ou limpe os filtros de espaço/formato.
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
                  const context = getNoteContextLabel({
                    category: hit.category,
                    folderPath: hit.folderPath,
                    noteType: hit.noteType,
                    properties: hit.properties,
                  });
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
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${space.pillClass}`}
                            >
                              {space.label}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${typeMeta.badgeClass}`}
                            >
                              {typeMeta.label}
                            </span>
                            {context && context !== space.label && (
                              <span className="text-[11px] font-semibold text-[#526657]">
                                {context}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {hit.isPinned && (
                              <Pin className="w-3.5 h-3.5 text-[#d97706] shrink-0" />
                            )}
                            <h3 className="text-sm font-extrabold text-[#141f17]">
                              {hit.title}
                            </h3>
                          </div>

                          <SnippetHighlighter
                            snippet={hit.snippet}
                            fallbackExcerpt={hit.excerpt}
                          />
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0 text-[10px] text-[#526657]">
                          <span>{formatRelativePt(hit.updatedAt)}</span>
                          <div className="flex gap-1">
                            {hit.matchSources.map((src) => (
                              <span
                                key={src}
                                className="px-1.5 py-0.5 rounded bg-[#f4f6f4] border border-[#e4ebe6] font-semibold"
                              >
                                {src === "title"
                                  ? "Título"
                                  : src === "tags"
                                  ? "Tag"
                                  : src === "properties"
                                  ? "Dados"
                                  : "Conteúdo"}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </NavLink>
                  );
                })}
              </div>
            )}
          </section>
        ) : activeTab === "home" ? (
          /* MODE 2: DYNAMIC HOME OVERVIEW */
          <div className="space-y-4">
            {/* Quick Space Launchers */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {KNOWLEDGE_SPACES.map((space) => {
                const Icon = SPACE_ICONS[space.id];
                const items = spaceStats.get(space.id) ?? [];
                let dynamicDetail = space.description;

                if (space.id === "work") {
                  const openCnt = items.filter(
                    (n) =>
                      n.noteType === "ticket" &&
                      isTicketOpenStatus(n.properties.status)
                  ).length;
                  const sysCnt = items.filter(
                    (n) => n.noteType === "system"
                  ).length;
                  dynamicDetail = `${sysCnt} sistemas • ${openCnt} chamado(s) em andamento`;
                } else if (space.id === "study") {
                  const sems = Array.from(
                    new Set(
                      items
                        .map((n) => n.properties.semester)
                        .filter(Boolean) as string[]
                    )
                  ).sort((a, b) => b.localeCompare(a));
                  dynamicDetail = sems[0]
                    ? `Semestre atual ${sems[0]} • ${items.length} disciplinas`
                    : `${items.length} disciplinas`;
                } else if (space.id === "projects") {
                  const hasKanban = items.some((n) => n.noteType === "kanban");
                  dynamicDetail = hasKanban
                    ? `${items.length} projetos • Quadro Kanban ativo`
                    : `${items.length} projetos registrados`;
                } else if (space.id === "people") {
                  dynamicDetail = `${items.length} pessoas com e-mail, cargo ou telefone`;
                } else if (space.id === "tech") {
                  dynamicDetail = `${items.length} linguagens, bancos e ferramentas`;
                } else if (space.id === "personal") {
                  dynamicDetail = `${items.length} notas pessoais, música, xadrez e finanças`;
                }

                return (
                  <button
                    key={space.id}
                    type="button"
                    onClick={() => switchTab(space.id)}
                    className="bg-white rounded-2xl border border-[#cfd8d2] hover:border-[#2d6a3e] hover:shadow-xs p-4 text-left transition-all flex items-start justify-between gap-3 cursor-pointer group"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${space.accentClass}`}
                      >
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h2 className="text-sm font-extrabold text-[#141f17] group-hover:text-[#2d6a3e] transition-colors">
                            {space.label}
                          </h2>
                          <span className="px-1.5 py-0.2 rounded-full bg-[#f4f6f4] border border-[#e4ebe6] text-[10px] font-bold text-[#526657] tabular-nums">
                            {items.length}
                          </span>
                        </div>
                        <p className="text-xs text-[#526657] mt-0.5 line-clamp-1">
                          {dynamicDetail}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#8fa395] group-hover:text-[#2d6a3e] shrink-0 mt-1 transition-colors" />
                  </button>
                );
              })}
            </section>

            {/* Dynamic Action Radar: Open Tickets + Pinned + Recent */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
              {/* Open Tickets */}
              <div className="lg:col-span-5 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
                    <Ticket className="w-4 h-4 text-[#d97706]" />
                    <span>Chamados em Andamento ({openTickets.length})</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("work");
                      setWorkSubFilter("open_tickets");
                    }}
                    className="text-[11px] font-bold text-[#2d6a3e] hover:underline cursor-pointer"
                  >
                    Ver todos →
                  </button>
                </div>

                {openTickets.length === 0 ? (
                  <p className="text-xs text-[#526657] py-4 text-center">
                    Nenhum chamado pendente no momento.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {openTickets.slice(0, 6).map((ticket) => (
                      <NavLink
                        key={ticket.id}
                        href={`/notas/${ticket.slug}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[#e5ebe7] hover:border-[#2d6a3e] hover:bg-[#f8faf8] text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#141f17] truncate">
                            {ticket.title}
                          </div>
                          <div className="text-[10.5px] text-[#526657] truncate">
                            {ticket.properties.systemRef?.[0]?.label ??
                              getNoteContextLabel({
                                category: ticket.category,
                                folderPath: ticket.folderPath,
                                noteType: ticket.noteType,
                              })}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#fff3cd] text-[#7c5800] border border-[#ffe69c] text-[10px] font-bold shrink-0">
                          {ticket.properties.status || "Aberto"}
                        </span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>

              {/* Pinned Notes */}
              <div className="lg:col-span-3 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
                  <Pin className="w-4 h-4 text-[#d97706]" />
                  <span>Fixados ({pinnedNotes.length})</span>
                </h2>

                {pinnedNotes.length === 0 ? (
                  <p className="text-xs text-[#526657] py-4">
                    Fixe notas importantes para acesso rápido aqui.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {pinnedNotes.slice(0, 7).map((note) => {
                      const sp =
                        KNOWLEDGE_SPACE_MAP[
                          resolveNoteSpace(note.category, note.noteType)
                        ];
                      return (
                        <NavLink
                          key={note.id}
                          href={`/notas/${note.slug}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-[#e5ebe7] hover:border-[#2d6a3e] hover:bg-[#f8faf8] text-xs"
                        >
                          <span className="font-bold text-[#141f17] truncate">
                            {note.title}
                          </span>
                          <span className="text-[10px] font-semibold text-[#526657] shrink-0">
                            {sp.shortLabel}
                          </span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Recent Notes */}
              <div className="lg:col-span-4 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#2d6a3e]" />
                    <span>Recentes</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => switchTab("all")}
                    className="text-[11px] font-bold text-[#2d6a3e] hover:underline cursor-pointer"
                  >
                    Catálogo completo →
                  </button>
                </div>

                <div className="space-y-1.5">
                  {recentNotes.slice(0, 6).map((note) => {
                    const sp =
                      KNOWLEDGE_SPACE_MAP[
                        resolveNoteSpace(note.category, note.noteType)
                      ];
                    return (
                      <NavLink
                        key={note.id}
                        href={`/notas/${note.slug}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-[#e5ebe7] hover:border-[#2d6a3e] hover:bg-[#f8faf8] text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#141f17] truncate">
                            {note.title}
                          </div>
                          <div className="text-[10.5px] text-[#526657] truncate">
                            {sp.label} •{" "}
                            {CLEAN_NOTE_TYPE_META[note.noteType].label}
                          </div>
                        </div>
                        <span className="text-[10px] font-semibold text-[#6d7f72] shrink-0">
                          {formatRelativePt(note.updatedAt)}
                        </span>
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        ) : (
          /* MODE 3: DEDICATED SPACE / CATALOG VIEW */
          <section className="space-y-3">
            {/* Space Toolbar (Subfilters + Tags + View Toggle + Sort) */}
            <div className="bg-white rounded-2xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeTab === "work" && (
                    <>
                      {[
                        { id: "all", label: "Tudo" },
                        { id: "open_tickets", label: "Chamados Abertos" },
                        { id: "tickets", label: "Todos Chamados" },
                        { id: "systems", label: "Sistemas" },
                        ...workSubgroups.map((g) => ({ id: g, label: g })),
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setWorkSubFilter(f.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                            workSubFilter === f.id
                              ? "bg-[#2d6a3e] text-white border-[#2d6a3e]"
                              : "bg-[#f8faf8] text-[#526657] border-[#d8e0da] hover:bg-[#eff3f0]"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </>
                  )}

                  {activeTab !== "work" && (
                    <span className="text-xs font-extrabold text-[#141f17]">
                      {activeTab === "all"
                        ? "Catálogo Completo"
                        : KNOWLEDGE_SPACE_MAP[activeTab].label}{" "}
                      <span className="text-[#526657] font-semibold">
                        ({currentTabNotes.length})
                      </span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={sortMode}
                    onChange={(e) =>
                      setSortMode(e.target.value as "recent" | "alpha")
                    }
                    className="h-8 px-2.5 rounded-lg border border-[#cfd8d2] bg-white text-[11px] font-bold text-[#141f17]"
                  >
                    <option value="recent">Mais recentes</option>
                    <option value="alpha">Ordem A–Z</option>
                  </select>

                  <div className="flex items-center bg-[#eff3f0] p-0.5 rounded-lg border border-[#d8e0da]">
                    <button
                      type="button"
                      onClick={() => setViewMode("cards")}
                      className={`p-1 rounded-md cursor-pointer ${
                        viewMode === "cards"
                          ? "bg-white text-[#141f17] shadow-2xs"
                          : "text-[#526657]"
                      }`}
                      title="Visualizar em cards"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("list")}
                      className={`p-1 rounded-md cursor-pointer ${
                        viewMode === "list"
                          ? "bg-white text-[#141f17] shadow-2xs"
                          : "text-[#526657]"
                      }`}
                      title="Lista compacta"
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {activeSpaceTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-[#eff3f0]">
                  <span className="text-[10px] font-bold text-[#526657] mr-1">
                    Tags:
                  </span>
                  {activeSpaceTags.map(([tag, cnt]) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setSelectedTag((prev) => (prev === tag ? null : tag))
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border cursor-pointer ${
                        selectedTag === tag
                          ? "bg-[#141f17] text-white border-[#141f17]"
                          : "bg-[#f8faf8] text-[#4e6153] border-[#d8e0da] hover:bg-[#eff3f0]"
                      }`}
                    >
                      <Tag className="w-2.5 h-2.5" />
                      <span>{tag}</span>
                      <span className="opacity-70">({cnt})</span>
                    </button>
                  ))}
                  {selectedTag && (
                    <button
                      type="button"
                      onClick={() => setSelectedTag(null)}
                      className="text-[10.5px] font-bold text-[#2d6a3e] hover:underline ml-1 cursor-pointer"
                    >
                      Limpar tag
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* TAILORED VIEW: PESSOAS (Fast Directory with Direct Actions) */}
            {activeTab === "people" && viewMode === "cards" ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {currentTabNotes.map((person) => {
                  const primaryEmail = person.properties.email?.[0] ?? null;
                  const primaryPhone = person.properties.phone?.[0] ?? null;
                  return (
                    <div
                      key={person.id}
                      className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 hover:border-[#2d6a3e] transition-all flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <NavLink
                            href={`/notas/${person.slug}`}
                            className="text-sm font-extrabold text-[#141f17] hover:text-[#2d6a3e] hover:underline"
                          >
                            <span>{person.title}</span>
                          </NavLink>
                          <span className="text-[10px] text-[#6d7f72] shrink-0">
                            {formatRelativePt(person.updatedAt)}
                          </span>
                        </div>

                        {(person.properties.role ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {person.properties.role!.slice(0, 3).map((r) => (
                              <span
                                key={r}
                                className="px-2 py-0.5 rounded-full bg-[#f3e8ff] border border-[#d8b4fe] text-[10px] font-bold text-[#6b21a8]"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1 pt-2 border-t border-[#eff3f0] text-xs">
                        {primaryEmail && (
                          <div className="flex items-center justify-between gap-1">
                            <a
                              href={`mailto:${primaryEmail}`}
                              className="inline-flex items-center gap-1.5 text-[#2d6a3e] font-semibold hover:underline truncate"
                            >
                              <Mail className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{primaryEmail}</span>
                            </a>
                            <button
                              type="button"
                              onClick={(e) =>
                                handleCopyValue(
                                  `${person.id}_email`,
                                  primaryEmail,
                                  e
                                )
                              }
                              className="p-1 rounded hover:bg-[#eff3f0] text-[#526657] shrink-0 cursor-pointer"
                              title="Copiar e-mail"
                            >
                              {copiedId === `${person.id}_email` ? (
                                <Check className="w-3 h-3 text-[#2d6a3e]" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        )}
                        {primaryPhone && (
                          <div className="flex items-center justify-between gap-1">
                            <a
                              href={`tel:${primaryPhone}`}
                              className="inline-flex items-center gap-1.5 text-[#141f17] font-semibold hover:underline truncate"
                            >
                              <Phone className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />
                              <span>{primaryPhone}</span>
                            </a>
                            <button
                              type="button"
                              onClick={(e) =>
                                handleCopyValue(
                                  `${person.id}_tel`,
                                  primaryPhone,
                                  e
                                )
                              }
                              className="p-1 rounded hover:bg-[#eff3f0] text-[#526657] shrink-0 cursor-pointer"
                              title="Copiar telefone"
                            >
                              {copiedId === `${person.id}_tel` ? (
                                <Check className="w-3 h-3 text-[#2d6a3e]" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        )}
                        {!primaryEmail && !primaryPhone && (
                          <NavLink
                            href={`/notas/${person.slug}`}
                            className="text-[11px] font-bold text-[#2d6a3e] hover:underline"
                          >
                            <span>Abrir ficha →</span>
                          </NavLink>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : activeTab === "study" && viewMode === "cards" ? (
              /* TAILORED VIEW: ESTUDOS GROUPED BY SEMESTER */
              <div className="space-y-4">
                {studySemesterGroups.map(([semesterLabel, courses]) => (
                  <div key={semesterLabel} className="space-y-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#526657] px-1 flex items-center gap-1.5">
                      <GraduationCap className="w-3.5 h-3.5 text-[#0369a1]" />
                      <span>
                        {semesterLabel} ({courses.length})
                      </span>
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {courses.map((course) => {
                        const subline = getSmartSubline(course);
                        return (
                          <NavLink
                            key={course.id}
                            href={`/notas/${course.slug}`}
                            className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 hover:border-[#2d6a3e] hover:shadow-xs transition-all flex flex-col justify-between gap-2"
                          >
                            <div className="space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <h4 className="text-sm font-extrabold text-[#141f17]">
                                  {course.title}
                                </h4>
                                <span className="text-[10px] text-[#6d7f72] shrink-0">
                                  {formatRelativePt(course.updatedAt)}
                                </span>
                              </div>
                              {subline && (
                                <div className="text-[11px] font-semibold text-[#0369a1]">
                                  {subline}
                                </div>
                              )}
                              {course.excerpt && (
                                <p className="text-xs text-[#4e6153] line-clamp-2">
                                  {course.excerpt}
                                </p>
                              )}
                            </div>
                          </NavLink>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : viewMode === "list" ? (
              /* COMPACT TABLE LIST VIEW */
              <div className="bg-white rounded-2xl border border-[#cfd8d2] overflow-hidden shadow-2xs">
                <div className="divide-y divide-[#eff3f0]">
                  {currentTabNotes.map((note) => {
                    const space =
                      KNOWLEDGE_SPACE_MAP[
                        resolveNoteSpace(note.category, note.noteType)
                      ];
                    const typeMeta =
                      CLEAN_NOTE_TYPE_META[note.noteType] ??
                      CLEAN_NOTE_TYPE_META.general;
                    const context = getNoteContextLabel({
                      category: note.category,
                      folderPath: note.folderPath,
                      noteType: note.noteType,
                      properties: note.properties,
                    });
                    const subline = getSmartSubline(note);

                    return (
                      <NavLink
                        key={note.id}
                        href={`/notas/${note.slug}`}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#f8faf8] transition-colors text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          {note.isPinned ? (
                            <Pin className="w-3.5 h-3.5 text-[#d97706] shrink-0" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-[#526657] shrink-0" />
                          )}
                          <span className="font-extrabold text-[#141f17] truncate">
                            {note.title}
                          </span>
                          {subline && (
                            <span className="hidden md:inline text-[11px] text-[#526657] truncate">
                              — {subline}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {context && context !== space.label && (
                            <span className="hidden sm:inline text-[11px] font-semibold text-[#526657]">
                              {context}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${typeMeta.badgeClass}`}
                          >
                            {typeMeta.label}
                          </span>
                          <span className="text-[10.5px] text-[#6d7f72] w-14 text-right">
                            {formatRelativePt(note.updatedAt)}
                          </span>
                        </div>
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* CLEAN CARDS VIEW */
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {currentTabNotes.map((note) => {
                  const space =
                    KNOWLEDGE_SPACE_MAP[
                      resolveNoteSpace(note.category, note.noteType)
                    ];
                  const typeMeta =
                    CLEAN_NOTE_TYPE_META[note.noteType] ??
                    CLEAN_NOTE_TYPE_META.general;
                  const context = getNoteContextLabel({
                    category: note.category,
                    folderPath: note.folderPath,
                    noteType: note.noteType,
                    properties: note.properties,
                  });
                  const subline = getSmartSubline(note);

                  return (
                    <NavLink
                      key={note.id}
                      href={`/notas/${note.slug}`}
                      className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 hover:border-[#2d6a3e] hover:shadow-xs transition-all flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${typeMeta.badgeClass}`}
                            >
                              {typeMeta.label}
                            </span>
                            {context && context !== space.label && (
                              <span className="text-[11px] font-semibold text-[#526657] truncate">
                                {context}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-[#6d7f72] shrink-0">
                            {formatRelativePt(note.updatedAt)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {note.isPinned && (
                            <Pin className="w-3.5 h-3.5 text-[#d97706] shrink-0" />
                          )}
                          <h3 className="text-sm font-extrabold text-[#141f17] line-clamp-1">
                            {note.title}
                          </h3>
                        </div>

                        {subline && (
                          <div className="text-[11px] font-semibold text-[#2d6a3e] bg-[#eff5f0] px-2 py-0.5 rounded-md truncate">
                            {subline}
                          </div>
                        )}

                        {note.excerpt && (
                          <p className="text-xs text-[#4e6153] line-clamp-2 leading-relaxed">
                            {note.excerpt}
                          </p>
                        )}
                      </div>

                      {note.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1.5 border-t border-[#eff3f0]">
                          {note.tags.slice(0, 4).map((t) => (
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
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      <KnowledgeQuickDrawer
        open={indexDrawerOpen}
        onClose={() => setIndexDrawerOpen(false)}
        notes={initialData.notes}
        onOpenNewNote={() => setNewNoteOpen(true)}
      />

      <NewNoteModal
        open={newNoteOpen}
        onClose={() => setNewNoteOpen(false)}
        defaultSpace={isKnowledgeSpaceId(activeTab) ? activeTab : "projects"}
      />
    </div>
  );
}
