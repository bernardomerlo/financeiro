"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  GitBranch,
  Loader2,
  Mail,
  Network,
  PanelLeftOpen,
  Phone,
  Pin,
  Plus,
  Save,
  Search,
  SlidersHorizontal,
  Tag,
  Ticket,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { NavLink } from "@/core/components/nav-link";
import { EASE_FLUID, SPRING_SNAPPY } from "@/core/components/motion-primitives";
import { startNavProgress, stopNavProgress } from "@/core/lib/nav-progress-bus";
import { useSerializedMutationQueue } from "@/modules/bujo/use-mutation-queue";
import {
  deleteNoteAction,
  transitionTicketStatusAction,
  updateNoteAction,
} from "@/modules/knowledge/actions";
import {
  CLEAN_NOTE_TYPE_META,
  formatRelativePt,
  KNOWLEDGE_SPACES,
  KNOWLEDGE_SPACE_MAP,
  resolveNoteSpace,
  type KnowledgeSpaceId,
} from "@/modules/knowledge/knowledge-spaces";
import {
  TICKET_STAGES,
  TICKET_STAGE_ORDER,
  buildTicketTimeline,
  normalizeTicketStage,
  type TicketStage,
} from "@/modules/knowledge/ticket-lifecycle";
import type {
  NoteDetailData,
  NoteEntityRef,
  NoteProperties,
  NoteSummaryDTO,
  NoteType,
} from "@/modules/knowledge/types";
import { CanvasViewer } from "./canvas-viewer";
import { KanbanBoardView } from "./kanban-board-view";
import { KnowledgeGraphView } from "./knowledge-graph-view";
import { useKnowledgeWorkspace } from "./knowledge-workspace-shell";
import { ObsidianNoteEditor } from "./obsidian-note-editor";

function EntityRefChips({
  label,
  items,
}: {
  label: string;
  items?: NoteEntityRef[];
}) {
  if (!items || items.length === 0) return null;
  return (
    <div className="space-y-1">
      <span className="text-[10.5px] font-bold uppercase tracking-wider text-content-muted">
        {label}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {items.map((ref, idx) =>
          ref.slug ? (
            <NavLink
              key={`${ref.slug}-${idx}`}
              href={`/notas/${ref.slug}`}
              className="px-2 py-0.5 rounded-full bg-success-soft border border-success-border text-[11px] font-bold text-success hover:bg-success-soft max-w-full truncate"
            >
              <span className="truncate">{ref.label}</span>
            </NavLink>
          ) : (
            <span
              key={`${ref.label}-${idx}`}
              className="px-2 py-0.5 rounded-full bg-app border border-border text-[11px] font-semibold text-content-muted max-w-full truncate"
            >
              {ref.label}
            </span>
          )
        )}
      </div>
    </div>
  );
}

function EnvironmentLinkRow({
  label,
  value,
}: {
  label: string;
  value?: string | null;
}) {
  if (!value) return null;
  const isUrl = /^https?:\/\//i.test(value.trim());
  return (
    <div className="flex items-start justify-between gap-2 text-xs py-1 border-b border-border-soft last:border-b-0 min-w-0">
      <span className="text-[11px] font-bold text-content-muted shrink-0">
        {label}
      </span>
      {isUrl ? (
        <a
          href={value.trim()}
          target="_blank"
          rel="noopener noreferrer"
          className="text-brand font-bold hover:underline inline-flex items-center gap-1 break-all text-right min-w-0"
        >
          <span className="line-clamp-1">{value.trim()}</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      ) : (
        <span className="text-content font-semibold break-all text-right min-w-0">
          {value}
        </span>
      )}
    </div>
  );
}

export function NoteDetailClient({
  initialDetail,
  allNotes,
  todayIso,
}: {
  initialDetail: NoteDetailData;
  allNotes: NoteSummaryDTO[];
  todayIso: string;
}) {
  const router = useRouter();
  const workspace = useKnowledgeWorkspace();
  const { enqueue, waitForIdle, isSyncing } = useSerializedMutationQueue();

  const note = initialDetail.note;
  const [title, setTitle] = useState(note.title);
  const [editingTitle, setEditingTitle] = useState(false);
  const [category, setCategory] = useState(note.category);
  const [folderPath, setFolderPath] = useState(note.folderPath);
  const [noteType, setNoteType] = useState<NoteType>(note.noteType);
  const [tags, setTags] = useState<string[]>(note.tags);
  const [properties, setProperties] = useState<NoteProperties>(note.properties);
  const [contentMarkdown, setContentMarkdown] = useState(note.contentMarkdown);
  const [isPinned, setIsPinned] = useState(note.isPinned);

  const [editingProps, setEditingProps] = useState(false);
  const [kanbanRawMode, setKanbanRawMode] = useState(false);
  const [newTagInput, setNewTagInput] = useState("");
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [transitioningTicket, setTransitioningTicket] = useState(false);

  // Quick-jump search input right inside note header
  const [jumpQuery, setJumpQuery] = useState("");
  const [jumpOpen, setJumpOpen] = useState(false);

  // Two-step safe deletion confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setTitle(note.title);
    setEditingTitle(false);
    setCategory(note.category);
    setFolderPath(note.folderPath);
    setNoteType(note.noteType);
    setTags(note.tags);
    setProperties(note.properties);
    setContentMarkdown(note.contentMarkdown);
    setIsPinned(note.isPinned);
    setEditingProps(false);
    setKanbanRawMode(false);
    setHasUnsavedDraft(false);
    setConfirmDelete(false);
    setJumpQuery("");
    setJumpOpen(false);
  }, [note.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentSpaceId = resolveNoteSpace(category, noteType);
  const typeMeta =
    CLEAN_NOTE_TYPE_META[noteType] ?? CLEAN_NOTE_TYPE_META.general;

  const latestMarkdownRef = useRef(contentMarkdown);
  latestMarkdownRef.current = contentMarkdown;
  const latestMetaRef = useRef({
    title,
    category,
    folderPath,
    noteType,
    tags,
    properties,
    isPinned,
  });
  latestMetaRef.current = {
    title,
    category,
    folderPath,
    noteType,
    tags,
    properties,
    isPinned,
  };

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistMarkdown = (markdownToSave: string, refreshAfter = false) => {
    const previousSaved = note.contentMarkdown;
    setHasUnsavedDraft(false);
    enqueue({
      run: () =>
        updateNoteAction({
          id: note.id,
          contentMarkdown: markdownToSave,
        }),
      rollback: () => {
        setContentMarkdown(previousSaved);
      },
      errorMessage: "Erro ao salvar conteúdo da nota",
      onSuccess: () => {
        if (refreshAfter) router.refresh();
      },
    });
  };

  const handleMarkdownChange = (nextMarkdown: string) => {
    setContentMarkdown(nextMarkdown);
    setHasUnsavedDraft(true);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      persistMarkdown(latestMarkdownRef.current, false);
    }, 600);
  };

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
        void updateNoteAction({
          id: note.id,
          contentMarkdown: latestMarkdownRef.current,
        });
      }
    };
  }, [note.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        persistMarkdown(latestMarkdownRef.current, true);
        toast.success("Nota salva.");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const handleInlineTitleCommit = () => {
    setEditingTitle(false);
    const cleaned = title.trim();
    if (!cleaned) {
      setTitle(note.title);
      return;
    }
    if (cleaned === note.title) return;
    enqueue({
      run: () => updateNoteAction({ id: note.id, title: cleaned }),
      rollback: () => setTitle(note.title),
      errorMessage: "Erro ao renomear nota",
      onSuccess: () => {
        workspace?.upsertLocalNote({
          ...note,
          title: cleaned,
          properties,
          tags,
          isPinned,
        });
        toast.success("Título atualizado.");
        router.refresh();
      },
    });
  };

  const handleTicketStageClick = async (nextStage: TicketStage) => {
    if (transitioningTicket) return;
    setTransitioningTicket(true);
    try {
      await waitForIdle();
      const res = await transitionTicketStatusAction({
        id: note.id,
        nextStatus: nextStage,
        dateIso: todayIso,
      });
      setProperties(res.properties);
      setContentMarkdown(res.contentMarkdown);
      workspace?.upsertLocalNote({
        ...note,
        title,
        properties: res.properties,
        tags,
        isPinned,
      });
      toast.success(
        `Chamado movido para ${TICKET_STAGES[res.nextStage].shortLabel} (# History atualizado).`
      );
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erro ao avançar chamado."
      );
    } finally {
      setTransitioningTicket(false);
    }
  };

  const handleTogglePin = () => {
    const prev = isPinned;
    const next = !prev;
    setIsPinned(next);
    enqueue({
      run: () => updateNoteAction({ id: note.id, isPinned: next }),
      rollback: () => setIsPinned(prev),
      errorMessage: "Erro ao fixar nota",
      onSuccess: () => router.refresh(),
    });
  };

  const handleSpaceChangeInEditor = (nextSpace: KnowledgeSpaceId) => {
    const nextLabel = KNOWLEDGE_SPACE_MAP[nextSpace].storageCategory;
    setCategory(nextLabel);
    if (!folderPath || folderPath === category) {
      setFolderPath(nextLabel);
    }
  };

  const handleSaveMetadata = (e: React.FormEvent) => {
    e.preventDefault();
    const meta = latestMetaRef.current;
    const nextCategory =
      meta.folderPath.split(/[\\/]/)[0]?.trim() || meta.category;
    enqueue({
      run: () =>
        updateNoteAction({
          id: note.id,
          title: meta.title,
          category: nextCategory,
          folderPath: meta.folderPath,
          noteType: meta.noteType,
          tags: meta.tags,
          properties: meta.properties,
        }),
      errorMessage: "Erro ao atualizar propriedades da nota",
      onSuccess: () => {
        setCategory(nextCategory);
        setEditingProps(false);
        toast.success("Metadados atualizados.");
        router.refresh();
      },
    });
  };

  const handleAddTag = () => {
    const clean = newTagInput.replace(/^#/, "").trim();
    if (!clean || tags.includes(clean)) {
      setNewTagInput("");
      return;
    }
    const prev = tags;
    const next = [...tags, clean];
    setTags(next);
    setNewTagInput("");
    enqueue({
      run: () => updateNoteAction({ id: note.id, tags: next }),
      rollback: () => setTags(prev),
      errorMessage: "Erro ao adicionar tag",
      onSuccess: () => router.refresh(),
    });
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const prev = tags;
    const next = tags.filter((t) => t !== tagToRemove);
    setTags(next);
    enqueue({
      run: () => updateNoteAction({ id: note.id, tags: next }),
      rollback: () => setTags(prev),
      errorMessage: "Erro ao remover tag",
      onSuccess: () => router.refresh(),
    });
  };

  const jumpSuggestions = useMemo(() => {
    const q = jumpQuery.trim().toLowerCase();
    if (!q) return [];
    return allNotes
      .filter((n) => n.slug !== note.slug)
      .filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q)) ||
          n.excerpt.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [allNotes, jumpQuery, note.slug]);

  const handleDeleteNote = async () => {
    setDeleting(true);
    try {
      await waitForIdle();
      await deleteNoteAction(note.id);
      toast.success("Nota excluída.");
      startNavProgress("note-delete");
      router.push("/notas");
      router.refresh();
    } catch (err) {
      stopNavProgress("note-delete");
      setDeleting(false);
      toast.error(err instanceof Error ? err.message : "Erro ao excluir nota.");
    }
  };

  const handleCopy = (key: string, val: string) => {
    void navigator.clipboard.writeText(val);
    setCopiedKey(key);
    toast.success(`Copiado: ${val}`);
    setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1500);
  };

  const ticketTimeline = useMemo(() => {
    if (noteType !== "ticket") return null;
    return buildTicketTimeline(
      { ...note, title, properties },
      contentMarkdown,
      todayIso
    );
  }, [noteType, note, title, properties, contentMarkdown, todayIso]);

  const folderSegments = useMemo(
    () =>
      folderPath
        .split(/[\\/]/)
        .map((s) => s.trim())
        .filter(Boolean),
    [folderPath]
  );

  const hasTypedProperties =
    noteType === "contact" ||
    noteType === "system" ||
    noteType === "ticket" ||
    noteType === "course" ||
    Boolean(
      properties.docsUrl || properties.canvasRef || properties.aliases?.length
    );

  const isWideBoard = noteType === "kanban" || noteType === "canvas";

  return (
    <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-3 pb-16 space-y-3">
      {/* Compact Breadcrumb & Quick-Jump Header */}
      <section className="bg-surface rounded-2xl border border-border px-3.5 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => workspace?.setMobileSidebarOpen(true)}
            className="lg:hidden h-7 px-2.5 rounded-lg border border-border bg-surface-soft text-[11px] font-bold text-content flex items-center gap-1 cursor-pointer"
          >
            <PanelLeftOpen className="w-3.5 h-3.5 text-brand" />
            <span>Árvore</span>
          </button>

          <NavLink
            href="/notas"
            className="inline-flex items-center gap-1 font-bold text-content-muted hover:text-brand"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Conhecimento</span>
          </NavLink>

          {folderSegments.map((seg, idx) => {
            const subPath = folderSegments.slice(0, idx + 1).join("/");
            return (
              <React.Fragment key={subPath}>
                <span className="text-[#9fb0a3]">/</span>
                <NavLink
                  href={`/notas?folder=${encodeURIComponent(subPath)}`}
                  className="text-xs font-semibold text-content-muted hover:text-brand hover:underline max-w-[160px] truncate inline-block align-bottom"
                >
                  <span>{seg}</span>
                </NavLink>
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto sm:flex-initial justify-end">
          {/* Quick Jump Search */}
          <div className="relative min-w-0 flex-1 sm:flex-initial w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-2" />
            <input
              type="text"
              value={jumpQuery}
              onFocus={() => setJumpOpen(true)}
              onBlur={() => setTimeout(() => setJumpOpen(false), 160)}
              onChange={(e) => {
                setJumpQuery(e.target.value);
                setJumpOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && jumpQuery.trim()) {
                  e.preventDefault();
                  if (jumpSuggestions[0]) {
                    startNavProgress("note-jump");
                    router.push(`/notas/${jumpSuggestions[0].slug}`);
                  } else {
                    startNavProgress("note-search-redirect");
                    router.push(
                      `/notas?q=${encodeURIComponent(jumpQuery.trim())}`
                    );
                  }
                }
              }}
              placeholder="Pular para outra nota..."
              className="w-full h-7 pl-8 pr-7 rounded-lg border border-border bg-surface-soft text-[11px] focus:outline-none focus:bg-surface focus:border-brand"
            />
            {jumpQuery && (
              <button
                type="button"
                onClick={() => setJumpQuery("")}
                className="absolute right-1.5 top-1.5 text-content-muted hover:text-content cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            <AnimatePresence>
              {jumpOpen && jumpQuery.trim() && (
                <motion.div
                  key="note-quick-jump-dropdown"
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14, ease: EASE_FLUID }}
                  className="absolute left-0 sm:left-auto sm:right-0 mt-1 w-full sm:w-80 max-w-[calc(100vw-24px)] bg-surface rounded-xl border border-border shadow-xl p-1.5 z-40 space-y-0.5"
                >
                  {jumpSuggestions.length > 0 ? (
                    jumpSuggestions.map((item) => (
                      <NavLink
                        key={item.id}
                        href={`/notas/${item.slug}`}
                        className="w-full px-2.5 py-1.5 rounded-lg hover:bg-app flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-bold text-content truncate">
                          {item.title}
                        </span>
                        <span className="text-[10px] font-semibold text-content-muted shrink-0">
                          {item.category}
                        </span>
                      </NavLink>
                    ))
                  ) : (
                    <div className="px-2.5 py-2 text-[11px] text-content-muted">
                      Enter busca FTS5 por “{jumpQuery}”
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <NavLink
            href={`/notas?view=graph&focus=${encodeURIComponent(note.slug)}`}
            className="h-7 px-2.5 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-[11px] font-bold text-content hidden sm:flex items-center gap-1 shrink-0"
          >
            <Network className="w-3.5 h-3.5 text-brand" />
            <span>Grafo</span>
          </NavLink>

          <button
            type="button"
            onClick={() =>
              workspace?.openNewNote({
                mode: noteType === "ticket" ? "ticket" : "note",
                folderPath,
              })
            }
            className="h-7 px-2.5 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Nova</span>
          </button>
        </div>
      </section>

      {/* Main Workspace: Document Surface + Right Inspector (with Local Graph) */}
      <div
        className={
          !isWideBoard
            ? "grid grid-cols-1 xl:grid-cols-12 gap-4 items-start"
            : "space-y-4"
        }
      >
        {/* Document + Direct Editor Surface */}
        <div
          className={
            !isWideBoard ? "xl:col-span-8 space-y-3 min-w-0" : "space-y-3 min-w-0"
          }
        >
          {/* Note Header: Inline Title + Ticket Stepper + Inline Tags + Metadata */}
          <section className="bg-surface rounded-2xl border border-border p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${typeMeta.badgeClass}`}
                >
                  {typeMeta.label}
                </span>
                <span className="text-[11px] text-content-subtle">
                  Atualizada {formatRelativePt(note.updatedAt)}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-soft border border-border-soft text-[10px] font-bold text-content-muted">
                  {isSyncing || hasUnsavedDraft ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin text-brand" />
                      <span>{isSyncing ? "Salvando..." : "Editando..."}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-brand" />
                      <span>Salvo</span>
                    </>
                  )}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {noteType === "kanban" && (
                  <button
                    type="button"
                    onClick={() => setKanbanRawMode((v) => !v)}
                    className="h-8 px-2.5 rounded-lg border border-border bg-surface text-xs font-bold text-content-muted hover:bg-app cursor-pointer"
                  >
                    {kanbanRawMode ? "Ver Quadro" : "Markdown"}
                  </button>
                )}

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING_SNAPPY}
                  onClick={handleTogglePin}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    isPinned
                      ? "bg-amber-50 border-amber-200 text-amber-800"
                      : "bg-surface border-border text-content-muted hover:bg-app"
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {isPinned ? "Fixada" : "Fixar"}
                  </span>
                </motion.button>

                <button
                  type="button"
                  onClick={() => setEditingProps((v) => !v)}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    editingProps
                      ? "bg-success-soft border-success-border text-success"
                      : "bg-surface border-border text-content-muted hover:bg-app"
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Propriedades</span>
                </button>

                <AnimatePresence mode="wait">
                  {confirmDelete ? (
                    <motion.div
                      key="confirm-delete-bar"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.14, ease: EASE_FLUID }}
                      className="flex items-center gap-1"
                    >
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        disabled={deleting}
                        onClick={handleDeleteNote}
                        className="h-8 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                      >
                        {deleting ? "Excluindo..." : "Confirmar"}
                      </motion.button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="h-8 px-2 rounded-lg border border-border text-xs font-bold text-content-muted cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </motion.div>
                  ) : (
                    <motion.button
                      key="delete-trigger-btn"
                      type="button"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.14, ease: EASE_FLUID }}
                      whileTap={{ scale: 0.9 }}
                      onClick={() => setConfirmDelete(true)}
                      title="Excluir nota"
                      className="h-8 w-8 rounded-lg border border-border text-content-muted hover:text-red-600 hover:border-red-300 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Inline Editable Title */}
            {editingTitle ? (
              <input
                type="text"
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={handleInlineTitleCommit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleInlineTitleCommit();
                  if (e.key === "Escape") {
                    setTitle(note.title);
                    setEditingTitle(false);
                  }
                }}
                className="w-full text-xl sm:text-2xl font-extrabold text-content tracking-tight border-b-2 border-brand bg-surface-soft px-1 py-0.5 focus:outline-none"
              />
            ) : (
              <h1
                onClick={() => setEditingTitle(true)}
                title="Clique para editar o título"
                className="text-xl sm:text-2xl font-extrabold text-content tracking-tight cursor-text hover:text-brand transition-colors break-words"
              >
                {title}
              </h1>
            )}

            {/* 1-CLICK TICKET PIPELINE STEPPER (Life Manager) */}
            {noteType === "ticket" && ticketTimeline && (
              <div className="p-3 rounded-xl border border-border-soft bg-surface-soft space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-content">
                    <Ticket className="w-4 h-4 text-warning" />
                    <span>Andamento do Chamado (1 clique atualiza # History)</span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {TICKET_STAGE_ORDER.map((stageId) => {
                      const active = ticketTimeline.stage === stageId;
                      return (
                        <motion.button
                          key={stageId}
                          type="button"
                          whileTap={active ? undefined : { scale: 0.94 }}
                          transition={SPRING_SNAPPY}
                          disabled={transitioningTicket || active}
                          onClick={() => void handleTicketStageClick(stageId)}
                          className={`h-7 px-3 rounded-lg text-xs font-bold border transition-all ${
                            active
                              ? "text-white border-transparent shadow-2xs cursor-default"
                              : "bg-surface border-border text-content-muted hover:border-brand cursor-pointer"
                          }`}
                          style={
                            active
                              ? { backgroundColor: TICKET_STAGES[stageId].color }
                              : undefined
                          }
                        >
                          {TICKET_STAGES[stageId].shortLabel}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {ticketTimeline.history.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border-soft text-[11px]">
                    <span className="font-bold text-content-muted">Histórico:</span>
                    {ticketTimeline.history.map((h, i) => (
                      <React.Fragment key={`${h.date}_${i}`}>
                        {i > 0 && <span className="text-content-subtle">→</span>}
                        <NavLink
                          href={`/bujo/${h.date}`}
                          className="px-2 py-0.5 rounded-md font-bold text-white hover:brightness-95"
                          style={{
                            backgroundColor: TICKET_STAGES[h.stage].color,
                          }}
                        >
                          <span>
                            {TICKET_STAGES[h.stage].shortLabel} ({h.date.slice(5)})
                          </span>
                        </NavLink>
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Always-accessible Inline Tags */}
            <div className="flex flex-wrap items-center gap-1.5">
              {tags.map((t) => (
                <span
                  key={t}
                  className="group inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-app border border-border text-[11px] font-semibold text-content-muted"
                >
                  <Tag className="w-2.5 h-2.5 text-content-muted" />
                  <span>{t}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(t)}
                    className="text-[#889a8d] hover:text-red-600 ml-0.5 cursor-pointer"
                    title="Remover tag"
                  >
                    ×
                  </button>
                </span>
              ))}

              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                  placeholder="+ tag"
                  className="h-6 w-20 focus:w-28 transition-all px-2 rounded-full border border-dashed border-border text-[11px] focus:outline-none focus:border-brand"
                />
                {newTagInput.trim() && (
                  <button
                    type="button"
                    onClick={handleAddTag}
                    className="h-6 px-2 rounded-full bg-brand-bg text-white text-[10px] font-bold cursor-pointer"
                  >
                    Add
                  </button>
                )}
              </div>
            </div>

            <AnimatePresence initial={false}>
              {editingProps && (
                <motion.form
                  key="note-editing-props-panel"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2, ease: EASE_FLUID }}
                  onSubmit={handleSaveMetadata}
                  className="overflow-hidden"
                >
                  <div className="pt-3 border-t border-border-soft grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-content-muted mb-1">
                    Área Base
                  </label>
                  <select
                    value={currentSpaceId}
                    onChange={(e) =>
                      handleSpaceChangeInEditor(
                        e.target.value as KnowledgeSpaceId
                      )
                    }
                    className="w-full h-8 px-2 rounded-lg border border-border text-xs bg-surface"
                  >
                    {KNOWLEDGE_SPACES.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-content-muted mb-1">
                    Pasta na Árvore
                  </label>
                  <input
                    type="text"
                    value={folderPath}
                    onChange={(e) => setFolderPath(e.target.value)}
                    className="w-full h-8 px-2.5 rounded-lg border border-border text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-content-muted mb-1">
                    Formato
                  </label>
                  <select
                    value={noteType}
                    onChange={(e) => setNoteType(e.target.value as NoteType)}
                    className="w-full h-8 px-2 rounded-lg border border-border text-xs bg-surface"
                  >
                    {(Object.keys(CLEAN_NOTE_TYPE_META) as NoteType[]).map(
                      (k) => (
                        <option key={k} value={k}>
                          {CLEAN_NOTE_TYPE_META[k].label}
                        </option>
                      )
                    )}
                  </select>
                </div>

                {noteType === "ticket" && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        Status
                      </label>
                      <select
                        value={normalizeTicketStage(properties.status)}
                        onChange={(e) =>
                          setProperties((p) => ({
                            ...p,
                            status: e.target.value,
                          }))
                        }
                        className="w-full h-8 px-2 rounded-lg border border-border text-xs bg-surface"
                      >
                        {TICKET_STAGE_ORDER.map((st) => (
                          <option key={st} value={st}>
                            {TICKET_STAGES[st].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        Início
                      </label>
                      <input
                        type="date"
                        value={properties.start ?? ""}
                        onChange={(e) =>
                          setProperties((p) => ({
                            ...p,
                            start: e.target.value || null,
                          }))
                        }
                        className="w-full min-w-0 h-8 px-2.5 rounded-lg border border-border text-xs"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        Conclusão
                      </label>
                      <input
                        type="date"
                        value={properties.end ?? ""}
                        onChange={(e) =>
                          setProperties((p) => ({
                            ...p,
                            end: e.target.value || null,
                          }))
                        }
                        className="w-full min-w-0 h-8 px-2.5 rounded-lg border border-border text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        URL Externa
                      </label>
                      <input
                        type="text"
                        value={properties.externalUrl ?? ""}
                        onChange={(e) =>
                          setProperties((p) => ({
                            ...p,
                            externalUrl: e.target.value || null,
                          }))
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-border text-xs"
                      />
                    </div>
                  </>
                )}

                {noteType === "system" && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        Repositório
                      </label>
                      <input
                        type="text"
                        value={properties.repo ?? ""}
                        onChange={(e) =>
                          setProperties((p) => ({
                            ...p,
                            repo: e.target.value,
                          }))
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-border text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        URL Dev
                      </label>
                      <input
                        type="text"
                        value={properties.dev ?? ""}
                        onChange={(e) =>
                          setProperties((p) => ({ ...p, dev: e.target.value }))
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-border text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        URL Homologação
                      </label>
                      <input
                        type="text"
                        value={properties.hom ?? ""}
                        onChange={(e) =>
                          setProperties((p) => ({ ...p, hom: e.target.value }))
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-border text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        URL Produção
                      </label>
                      <input
                        type="text"
                        value={properties.prod ?? ""}
                        onChange={(e) =>
                          setProperties((p) => ({
                            ...p,
                            prod: e.target.value,
                          }))
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-border text-xs"
                      />
                    </div>
                  </>
                )}

                {noteType === "contact" && (
                  <>
                    <div>
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        Emails (vírgula)
                      </label>
                      <input
                        type="text"
                        value={(properties.email ?? []).join(", ")}
                        onChange={(e) =>
                          setProperties((p) => ({
                            ...p,
                            email: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          }))
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-border text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        Telefones (vírgula)
                      </label>
                      <input
                        type="text"
                        value={(properties.phone ?? []).join(", ")}
                        onChange={(e) =>
                          setProperties((p) => ({
                            ...p,
                            phone: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          }))
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-border text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-content-muted mb-1">
                        Cargos (vírgula)
                      </label>
                      <input
                        type="text"
                        value={(properties.role ?? []).join(", ")}
                        onChange={(e) =>
                          setProperties((p) => ({
                            ...p,
                            role: e.target.value
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          }))
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-border text-xs"
                      />
                    </div>
                  </>
                )}

                {noteType === "course" && (
                  <div>
                    <label className="block text-[10px] font-bold text-content-muted mb-1">
                      Semestre
                    </label>
                    <input
                      type="text"
                      value={properties.semester ?? ""}
                      onChange={(e) =>
                        setProperties((p) => ({
                          ...p,
                          semester: e.target.value,
                        }))
                      }
                      className="w-full h-8 px-2.5 rounded-lg border border-border text-xs"
                    />
                  </div>
                )}

                <div className="sm:col-span-2 lg:col-span-4 flex justify-end pt-1">
                  <button
                    type="submit"
                    className="h-8 px-3.5 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Salvar Propriedades</span>
                  </button>
                </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </section>

          {/* Direct Editor / Kanban / Canvas Surface */}
          <section className="bg-surface rounded-2xl border border-border p-4 sm:p-5 shadow-2xs min-w-0">
            {noteType === "canvas" ? (
              <CanvasViewer rawJson={contentMarkdown} />
            ) : noteType === "kanban" && !kanbanRawMode ? (
              <KanbanBoardView
                markdown={contentMarkdown}
                onChangeMarkdown={handleMarkdownChange}
              />
            ) : (
              <ObsidianNoteEditor
                markdown={contentMarkdown}
                onChangeMarkdown={handleMarkdownChange}
                allNotes={allNotes}
                currentNoteSlug={note.slug}
                currentCategory={category}
                currentFolderPath={folderPath}
                onNoteCreated={(created) => {
                  workspace?.upsertLocalNote(created);
                  router.refresh();
                }}
              />
            )}
          </section>
        </div>

        {/* Right Context Inspector Sidebar (Local Graph + Properties + Links) */}
        <aside
          className={
            !isWideBoard
              ? "xl:col-span-4 space-y-3 xl:sticky xl:top-3 min-w-0"
              : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 min-w-0"
          }
        >
          {/* Obsidian Local Graph */}
          <KnowledgeGraphView
            mode="local"
            focusNodeId={`note:${note.id}`}
            onExpandLocalToGlobal={() => {
              startNavProgress("graph-expand");
              router.push(`/notas?view=graph&focus=${encodeURIComponent(note.slug)}`);
            }}
          />

          {hasTypedProperties && (
            <section className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-2.5">
              {noteType === "contact" && (
                <div className="space-y-2">
                  <div className="text-xs font-extrabold text-content flex items-center gap-1.5">
                    <UserCheck className="w-4 h-4 text-brand" />
                    <span>Dados de Contato</span>
                  </div>
                  {properties.role && properties.role.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {properties.role.map((r) => (
                        <span
                          key={r}
                          className="px-2 py-0.5 rounded-full bg-purple-soft border border-purple-border text-[11px] font-bold text-purple"
                        >
                          {r}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="space-y-1.5 text-xs">
                    {(properties.email ?? []).map((mail) => (
                      <div
                        key={mail}
                        className="flex items-center justify-between gap-2 min-w-0"
                      >
                        <a
                          href={`mailto:${mail}`}
                          className="inline-flex items-center gap-1.5 text-brand font-semibold hover:underline truncate min-w-0"
                        >
                          <Mail className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{mail}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopy(mail, mail)}
                          className="p-1 rounded hover:bg-surface-raised text-content-muted shrink-0 cursor-pointer"
                        >
                          {copiedKey === mail ? (
                            <Check className="w-3 h-3 text-brand" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    ))}
                    {(properties.phone ?? []).map((tel) => (
                      <div
                        key={tel}
                        className="flex items-center justify-between gap-2 min-w-0"
                      >
                        <a
                          href={`tel:${tel}`}
                          className="inline-flex items-center gap-1.5 text-content font-semibold hover:underline min-w-0"
                        >
                          <Phone className="w-3.5 h-3.5 text-brand shrink-0" />
                          <span className="break-all">{tel}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => handleCopy(tel, tel)}
                          className="p-1 rounded hover:bg-surface-raised text-content-muted shrink-0 cursor-pointer"
                        >
                          {copiedKey === tel ? (
                            <Check className="w-3 h-3 text-brand" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {noteType === "system" && (
                <div className="space-y-2.5">
                  <div className="text-xs font-extrabold text-content flex items-center gap-1.5">
                    <GitBranch className="w-4 h-4 text-brand" />
                    <span>Ambientes & Stack</span>
                  </div>
                  <div>
                    <EnvironmentLinkRow label="Repo" value={properties.repo} />
                    <EnvironmentLinkRow label="Dev" value={properties.dev} />
                    <EnvironmentLinkRow label="Hom" value={properties.hom} />
                    <EnvironmentLinkRow label="Prod" value={properties.prod} />
                  </div>
                  <EntityRefChips label="Stack" items={properties.stack} />
                  <EntityRefChips
                    label="Pessoas"
                    items={properties.stakeholders}
                  />
                  <EntityRefChips label="Módulos" items={properties.child} />
                </div>
              )}

              {noteType === "ticket" && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-content">
                      Detalhes do Chamado
                    </span>
                    <span className="text-[11px] font-semibold text-content-muted tabular-nums">
                      {properties.start || "—"} → {properties.end || "Em aberto"}
                    </span>
                  </div>
                  <EntityRefChips
                    label="Sistemas"
                    items={properties.systemRef}
                  />
                  <EntityRefChips label="Filhos (TK)" items={properties.child} />
                  <EnvironmentLinkRow
                    label="Link"
                    value={properties.externalUrl}
                  />
                </div>
              )}

              {noteType === "course" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-content">
                      Disciplina
                    </span>
                    {properties.semester && (
                      <span className="px-2 py-0.5 rounded-full bg-info-soft border border-info-border text-[11px] font-bold text-info">
                        Semestre {properties.semester}
                      </span>
                    )}
                  </div>
                  <EntityRefChips
                    label="Professores"
                    items={properties.professors}
                  />
                </div>
              )}

              {properties.docsUrl && (
                <EnvironmentLinkRow label="Docs" value={properties.docsUrl} />
              )}
              {properties.canvasRef && (
                <EntityRefChips
                  label="Mapa Visual"
                  items={[properties.canvasRef]}
                />
              )}
            </section>
          )}

          {initialDetail.relatedTickets.length > 0 && (
            <section className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-content">
                <Ticket className="w-4 h-4 text-warning" />
                <span>
                  Chamados Vinculados ({initialDetail.relatedTickets.length})
                </span>
              </div>
              <div className="space-y-1.5">
                {initialDetail.relatedTickets.map((t) => {
                  const st = normalizeTicketStage(t.properties.status);
                  return (
                    <NavLink
                      key={t.id}
                      href={`/notas/${t.slug}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-border-soft hover:border-brand hover:bg-surface-soft text-xs"
                    >
                      <span className="font-bold text-content truncate">
                        {t.title}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white shrink-0"
                        style={{ backgroundColor: TICKET_STAGES[st].color }}
                      >
                        {TICKET_STAGES[st].shortLabel}
                      </span>
                    </NavLink>
                  );
                })}
              </div>
            </section>
          )}

          {initialDetail.outgoing.length > 0 && (
            <section className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-2">
              <div className="text-xs font-extrabold text-content flex items-center gap-1.5">
                <ArrowUpRight className="w-3.5 h-3.5 text-brand" />
                <span>Conexões ({initialDetail.outgoing.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {initialDetail.outgoing.map((item) => (
                  <NavLink
                    key={item.id}
                    href={item.href}
                    className="inline-flex items-center gap-1 max-w-full px-2.5 py-1 rounded-full bg-surface-soft border border-border hover:border-brand text-xs font-semibold text-content"
                  >
                    <span className="truncate">{item.title}</span>
                  </NavLink>
                ))}
              </div>
            </section>
          )}

          {initialDetail.backlinks.length > 0 && (
            <section className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-2">
              <div className="text-xs font-extrabold text-content flex items-center gap-1.5">
                <Network className="w-3.5 h-3.5 text-brand" />
                <span>Citado por ({initialDetail.backlinks.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {initialDetail.backlinks.map((item) => (
                  <NavLink
                    key={item.id}
                    href={item.href}
                    className="inline-flex items-center gap-1 max-w-full px-2.5 py-1 rounded-full bg-success-soft border border-success-border hover:bg-success-soft text-xs font-bold text-success"
                  >
                    <span className="truncate">{item.title}</span>
                  </NavLink>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}
