"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  GitBranch,
  Link2,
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
import { TopNavbar } from "@/core/components/top-navbar";
import { NavLink } from "@/core/components/nav-link";
import { startNavProgress, stopNavProgress } from "@/core/lib/nav-progress-bus";
import { useSerializedMutationQueue } from "@/modules/bujo/use-mutation-queue";
import {
  deleteNoteAction,
  updateNoteAction,
} from "@/modules/knowledge/actions";
import {
  CLEAN_NOTE_TYPE_META,
  formatRelativePt,
  getNoteContextLabel,
  KNOWLEDGE_SPACES,
  KNOWLEDGE_SPACE_MAP,
  resolveNoteSpace,
  type KnowledgeSpaceId,
} from "@/modules/knowledge/knowledge-spaces";
import type {
  NoteDetailData,
  NoteEntityRef,
  NoteProperties,
  NoteSummaryDTO,
  NoteType,
} from "@/modules/knowledge/types";
import { CanvasViewer } from "./canvas-viewer";
import { KanbanBoardView } from "./kanban-board-view";
import { KnowledgeQuickDrawer } from "./knowledge-quick-drawer";
import { NewNoteModal } from "./new-note-modal";
import { RichNoteMarkdown } from "./rich-note-markdown";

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
      <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#526657]">
        {label}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {items.map((ref, idx) =>
          ref.slug ? (
            <NavLink
              key={`${ref.slug}-${idx}`}
              href={`/notas/${ref.slug}`}
              className="px-2 py-0.5 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-[11px] font-bold text-[#1b5e20] hover:bg-[#d8eedb]"
            >
              <span>{ref.label}</span>
            </NavLink>
          ) : (
            <span
              key={`${ref.label}-${idx}`}
              className="px-2 py-0.5 rounded-full bg-[#f4f6f4] border border-[#cfd8d2] text-[11px] font-semibold text-[#37473b]"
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
    <div className="flex items-start justify-between gap-2 text-xs py-1 border-b border-[#eff3f0] last:border-b-0">
      <span className="text-[11px] font-bold text-[#526657] shrink-0">
        {label}
      </span>
      {isUrl ? (
        <a
          href={value.trim()}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#2d6a3e] font-bold hover:underline inline-flex items-center gap-1 break-all text-right"
        >
          <span className="line-clamp-1">{value.trim()}</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </a>
      ) : (
        <span className="text-[#141f17] font-semibold break-all text-right">
          {value}
        </span>
      )}
    </div>
  );
}

export function NoteDetailClient({
  initialDetail,
  allNotes,
}: {
  initialDetail: NoteDetailData;
  allNotes: NoteSummaryDTO[];
}) {
  const router = useRouter();
  const { enqueue, waitForIdle, isSyncing } = useSerializedMutationQueue();

  const note = initialDetail.note;
  const [title, setTitle] = useState(note.title);
  const [category, setCategory] = useState(note.category);
  const [folderPath, setFolderPath] = useState(note.folderPath);
  const [noteType, setNoteType] = useState<NoteType>(note.noteType);
  const [tags, setTags] = useState<string[]>(note.tags);
  const [properties, setProperties] = useState<NoteProperties>(note.properties);
  const [contentMarkdown, setContentMarkdown] = useState(note.contentMarkdown);
  const [isPinned, setIsPinned] = useState(note.isPinned);

  const [mode, setMode] = useState<"view" | "edit">("view");
  const [editingProps, setEditingProps] = useState(false);
  const [newTagInput, setNewTagInput] = useState("");
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(false);

  const [newNoteOpen, setNewNoteOpen] = useState(false);
  const [indexDrawerOpen, setIndexDrawerOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Quick-jump search input right inside note header
  const [jumpQuery, setJumpQuery] = useState("");
  const [jumpOpen, setJumpOpen] = useState(false);

  // Link picker popover inside Markdown editor
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkPickerQuery, setLinkPickerQuery] = useState("");
  const [bujoDateInput, setBujoDateInput] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Two-step safe deletion confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setTitle(note.title);
    setCategory(note.category);
    setFolderPath(note.folderPath);
    setNoteType(note.noteType);
    setTags(note.tags);
    setProperties(note.properties);
    setContentMarkdown(note.contentMarkdown);
    setIsPinned(note.isPinned);
    setMode("view");
    setEditingProps(false);
    setHasUnsavedDraft(false);
    setConfirmDelete(false);
    setJumpQuery("");
    setJumpOpen(false);
  }, [note.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentSpaceId = resolveNoteSpace(category, noteType);
  const currentSpace = KNOWLEDGE_SPACE_MAP[currentSpaceId];
  const contextLabel = getNoteContextLabel({
    category,
    folderPath,
    noteType,
    properties,
  });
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
    }, 650);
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

  const handleToggleMode = async () => {
    if (mode === "edit") {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
        persistMarkdown(latestMarkdownRef.current, false);
      }
      await waitForIdle();
      setMode("view");
      router.refresh();
    } else {
      setMode("edit");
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
    const nextLabel = KNOWLEDGE_SPACE_MAP[nextSpace].label;
    setCategory(nextLabel);
    if (!folderPath || folderPath === category) {
      setFolderPath(nextLabel);
    }
  };

  const handleSaveMetadata = (e: React.FormEvent) => {
    e.preventDefault();
    const meta = latestMetaRef.current;
    enqueue({
      run: () =>
        updateNoteAction({
          id: note.id,
          title: meta.title,
          category: meta.category,
          folderPath: meta.folderPath,
          noteType: meta.noteType,
          tags: meta.tags,
          properties: meta.properties,
        }),
      errorMessage: "Erro ao atualizar propriedades da nota",
      onSuccess: () => {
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

  const insertCleanMarkdownLink = (label: string, href: string) => {
    const snippet = `[${label}](${href})`;
    const el = textareaRef.current;
    if (!el) {
      handleMarkdownChange(
        `${contentMarkdown}${contentMarkdown ? "\n" : ""}${snippet}`
      );
      setLinkPickerOpen(false);
      return;
    }

    const start = el.selectionStart ?? contentMarkdown.length;
    const end = el.selectionEnd ?? contentMarkdown.length;
    const updated = `${contentMarkdown.slice(0, start)}${snippet}${contentMarkdown.slice(end)}`;
    handleMarkdownChange(updated);
    setLinkPickerOpen(false);

    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const filteredPickerNotes = useMemo(() => {
    const q = linkPickerQuery.trim().toLowerCase();
    return initialDetail.allNoteRefs
      .filter((r) => r.slug !== note.slug)
      .filter(
        (r) =>
          !q ||
          r.title.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [initialDetail.allNoteRefs, linkPickerQuery, note.slug]);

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
      router.push(`/notas?space=${currentSpaceId}`);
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

  const hasTypedProperties =
    noteType === "contact" ||
    noteType === "system" ||
    noteType === "ticket" ||
    noteType === "course" ||
    Boolean(
      properties.docsUrl || properties.canvasRef || properties.aliases?.length
    );

  const isWideBoard =
    mode === "view" && (noteType === "kanban" || noteType === "canvas");
  const hasContextSidebar =
    hasTypedProperties ||
    initialDetail.relatedTickets.length > 0 ||
    initialDetail.outgoing.length > 0 ||
    initialDetail.backlinks.length > 0;

  return (
    <div className="min-h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17]">
      <TopNavbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-3 pb-16 space-y-3">
        {/* Compact Navigation & Quick-Jump Header */}
        <section className="bg-white rounded-2xl border border-[#cfd8d2] px-3.5 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setIndexDrawerOpen(true)}
              className="h-7 px-2.5 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-[11px] font-bold text-[#141f17] flex items-center gap-1 cursor-pointer"
              title="Abrir índice por Espaços"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 text-[#2d6a3e]" />
              <span>Índice</span>
            </button>

            <NavLink
              href="/notas"
              className="inline-flex items-center gap-1 font-bold text-[#526657] hover:text-[#2d6a3e]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Conhecimento</span>
            </NavLink>

            <span className="text-[#9fb0a3]">/</span>

            <NavLink
              href={`/notas?space=${currentSpaceId}`}
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${currentSpace.pillClass} hover:brightness-95`}
            >
              <span>{currentSpace.label}</span>
            </NavLink>

            {contextLabel && contextLabel !== currentSpace.label && (
              <>
                <span className="text-[#9fb0a3]">/</span>
                <span className="text-xs font-semibold text-[#526657]">
                  {contextLabel}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
            {/* Inline Quick Jump Search */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#526657] absolute left-2.5 top-2" />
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
                className="w-full h-7 pl-8 pr-7 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] text-[11px] focus:outline-none focus:bg-white focus:border-[#2d6a3e]"
              />
              {jumpQuery && (
                <button
                  type="button"
                  onClick={() => setJumpQuery("")}
                  className="absolute right-1.5 top-1.5 text-[#526657] hover:text-[#141f17] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {jumpOpen && jumpQuery.trim() && (
                <div className="absolute right-0 mt-1 w-80 max-w-[90vw] bg-white rounded-xl border border-[#cfd8d2] shadow-xl p-1.5 z-40 space-y-0.5">
                  {jumpSuggestions.length > 0 ? (
                    jumpSuggestions.map((item) => {
                      const sp =
                        KNOWLEDGE_SPACE_MAP[
                          resolveNoteSpace(item.category, item.noteType)
                        ];
                      return (
                        <NavLink
                          key={item.id}
                          href={`/notas/${item.slug}`}
                          className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[#f4f6f4] flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-bold text-[#141f17] truncate">
                            {item.title}
                          </span>
                          <span className="text-[10px] font-semibold text-[#526657] shrink-0">
                            {sp.shortLabel}
                          </span>
                        </NavLink>
                      );
                    })
                  ) : (
                    <div className="px-2.5 py-2 text-[11px] text-[#526657]">
                      Pressione Enter para busca completa FTS5 por “{jumpQuery}”
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setNewNoteOpen(true)}
              className="h-7 px-2.5 rounded-lg bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Nova</span>
            </button>
          </div>
        </section>

        {/* Main Workspace: 2 Columns on Desktop (or full width for Kanban / Visual Map) */}
        <div
          className={
            !isWideBoard && hasContextSidebar
              ? "grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start"
              : "space-y-3.5"
          }
        >
          {/* Document + Editor Surface */}
          <div
            className={
              !isWideBoard && hasContextSidebar
                ? "lg:col-span-8 space-y-3 min-w-0"
                : "space-y-3 min-w-0"
            }
          >
            {/* Title, Controls, Tags & Inline Metadata Editor */}
            <section className="bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${typeMeta.badgeClass}`}
                  >
                    {typeMeta.label}
                  </span>
                  <span className="text-[11px] text-[#6d7f72]">
                    Atualizada {formatRelativePt(note.updatedAt)}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f8faf8] border border-[#e5ebe7] text-[10px] font-bold text-[#526657]">
                    {isSyncing || hasUnsavedDraft ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin text-[#2d6a3e]" />
                        <span>{isSyncing ? "Salvando..." : "Editando..."}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3 text-[#2d6a3e]" />
                        <span>Sincronizado</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleTogglePin}
                    className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      isPinned
                        ? "bg-amber-50 border-amber-200 text-amber-800"
                        : "bg-white border-[#cfd8d2] text-[#526657] hover:bg-[#f4f6f4]"
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">
                      {isPinned ? "Fixada" : "Fixar"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEditingProps((v) => !v)}
                    className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer ${
                      editingProps
                        ? "bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]"
                        : "bg-white border-[#cfd8d2] text-[#526657] hover:bg-[#f4f6f4]"
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Propriedades</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleMode}
                    className={`h-8 px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      mode === "edit"
                        ? "bg-[#2d6a3e] text-white hover:bg-[#204f2d]"
                        : "bg-[#eff3f0] text-[#141f17] hover:bg-[#e1e9e3]"
                    }`}
                  >
                    {mode === "edit" ? (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Visualizar</span>
                      </>
                    ) : (
                      <>
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </>
                    )}
                  </button>

                  {confirmDelete ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={handleDeleteNote}
                        className="h-8 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                      >
                        {deleting ? "Excluindo..." : "Confirmar"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="h-8 px-2 rounded-lg border border-[#cfd8d2] text-xs font-bold text-[#526657] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      title="Excluir nota"
                      className="h-8 w-8 rounded-lg border border-[#cfd8d2] text-[#526657] hover:text-red-600 hover:border-red-300 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <h1 className="text-xl sm:text-2xl font-extrabold text-[#141f17] tracking-tight">
                {title}
              </h1>

              {(tags.length > 0 || editingProps) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {tags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f4f6f4] border border-[#d8e0da] text-[11px] font-semibold text-[#37473b]"
                    >
                      <Tag className="w-2.5 h-2.5 text-[#526657]" />
                      <span>{t}</span>
                      {editingProps && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(t)}
                          className="text-[#889a8d] hover:text-red-600 ml-0.5 cursor-pointer"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}

                  {editingProps && (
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
                        className="h-6 w-24 px-2 rounded-full border border-[#cfd8d2] text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={handleAddTag}
                        className="h-6 px-2 rounded-full bg-[#2d6a3e] text-white text-[10px] font-bold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  )}
                </div>
              )}

              {editingProps && (
                <form
                  onSubmit={handleSaveMetadata}
                  className="pt-3 border-t border-[#e5ebe7] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
                >
                  <div>
                    <label className="block text-[10px] font-bold text-[#526657] mb-1">
                      Título
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#526657] mb-1">
                      Espaço
                    </label>
                    <select
                      value={currentSpaceId}
                      onChange={(e) =>
                        handleSpaceChangeInEditor(
                          e.target.value as KnowledgeSpaceId
                        )
                      }
                      className="w-full h-8 px-2 rounded-lg border border-[#cfd8d2] text-xs bg-white"
                    >
                      {KNOWLEDGE_SPACES.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          {sp.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#526657] mb-1">
                      Grupo / Contexto
                    </label>
                    <input
                      type="text"
                      value={folderPath}
                      onChange={(e) => setFolderPath(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#526657] mb-1">
                      Formato
                    </label>
                    <select
                      value={noteType}
                      onChange={(e) => setNoteType(e.target.value as NoteType)}
                      className="w-full h-8 px-2 rounded-lg border border-[#cfd8d2] text-xs bg-white"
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
                        <label className="block text-[10px] font-bold text-[#526657] mb-1">
                          Status
                        </label>
                        <input
                          type="text"
                          value={properties.status ?? ""}
                          onChange={(e) =>
                            setProperties((p) => ({
                              ...p,
                              status: e.target.value,
                            }))
                          }
                          className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#526657] mb-1">
                          Início
                        </label>
                        <input
                          type="date"
                          value={properties.start ?? ""}
                          onChange={(e) =>
                            setProperties((p) => ({
                              ...p,
                              start: e.target.value,
                            }))
                          }
                          className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#526657] mb-1">
                          Conclusão
                        </label>
                        <input
                          type="date"
                          value={properties.end ?? ""}
                          onChange={(e) =>
                            setProperties((p) => ({ ...p, end: e.target.value }))
                          }
                          className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                        />
                      </div>
                    </>
                  )}

                  {noteType === "system" && (
                    <>
                      <div>
                        <label className="block text-[10px] font-bold text-[#526657] mb-1">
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
                          className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#526657] mb-1">
                          URL Dev
                        </label>
                        <input
                          type="text"
                          value={properties.dev ?? ""}
                          onChange={(e) =>
                            setProperties((p) => ({ ...p, dev: e.target.value }))
                          }
                          className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#526657] mb-1">
                          URL Homologação
                        </label>
                        <input
                          type="text"
                          value={properties.hom ?? ""}
                          onChange={(e) =>
                            setProperties((p) => ({ ...p, hom: e.target.value }))
                          }
                          className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#526657] mb-1">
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
                          className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                        />
                      </div>
                    </>
                  )}

                  {noteType === "contact" && (
                    <>
                      <div>
                        <label className="block text-[10px] font-bold text-[#526657] mb-1">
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
                          className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#526657] mb-1">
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
                          className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#526657] mb-1">
                          Cargos / Papéis (vírgula)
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
                          className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                        />
                      </div>
                    </>
                  )}

                  {noteType === "course" && (
                    <div>
                      <label className="block text-[10px] font-bold text-[#526657] mb-1">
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
                        className="w-full h-8 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                      />
                    </div>
                  )}

                  <div className="sm:col-span-2 lg:col-span-4 flex justify-end pt-1">
                    <button
                      type="submit"
                      className="h-8 px-3.5 rounded-lg bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Salvar Propriedades</span>
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* Note Content / Interactive Board / Live Editor */}
            <section className="bg-white rounded-2xl border border-[#cfd8d2] p-4 sm:p-5 shadow-2xs space-y-3">
              {mode === "edit" ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5ebe7] pb-2">
                    <span className="text-[11px] font-bold text-[#526657]">
                      Editor Markdown • Auto-save ativo (Ctrl+S salva agora)
                    </span>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setLinkPickerOpen((v) => !v)}
                        className="h-7 px-2.5 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-[11px] font-bold text-[#141f17] flex items-center gap-1 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5 text-[#2d6a3e]" />
                        <span>Conectar Nota / Dia</span>
                      </button>

                      {linkPickerOpen && (
                        <div className="absolute right-0 mt-1.5 w-80 bg-white rounded-xl border border-[#cfd8d2] shadow-xl p-3 z-30 space-y-2.5">
                          <div className="space-y-1.5">
                            <label className="block text-[10px] font-bold text-[#526657]">
                              Vincular dia do Bullet Journal
                            </label>
                            <div className="flex gap-1.5">
                              <input
                                type="date"
                                value={bujoDateInput}
                                onChange={(e) =>
                                  setBujoDateInput(e.target.value)
                                }
                                className="flex-1 h-7 px-2 rounded-lg border border-[#cfd8d2] text-xs"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  insertCleanMarkdownLink(
                                    bujoDateInput,
                                    `/bujo/${bujoDateInput}`
                                  )
                                }
                                className="h-7 px-2.5 rounded-lg bg-[#2d6a3e] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <CalendarDays className="w-3 h-3" />
                                <span>Inserir</span>
                              </button>
                            </div>
                          </div>

                          <div className="border-t border-[#e5ebe7] pt-2 space-y-1.5">
                            <label className="block text-[10px] font-bold text-[#526657]">
                              Conectar outra nota
                            </label>
                            <input
                              type="text"
                              value={linkPickerQuery}
                              onChange={(e) =>
                                setLinkPickerQuery(e.target.value)
                              }
                              placeholder="Filtrar notas..."
                              className="w-full h-7 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                            />
                            <div className="max-h-44 overflow-y-auto space-y-0.5">
                              {filteredPickerNotes.map((ref) => {
                                const sp =
                                  KNOWLEDGE_SPACE_MAP[
                                    resolveNoteSpace(ref.category, ref.noteType)
                                  ];
                                return (
                                  <button
                                    key={ref.id}
                                    type="button"
                                    onClick={() =>
                                      insertCleanMarkdownLink(
                                        ref.title,
                                        `/notas/${ref.slug}`
                                      )
                                    }
                                    className="w-full px-2 py-1.5 rounded-lg hover:bg-[#f4f6f4] text-left flex items-center justify-between gap-2 text-xs cursor-pointer"
                                  >
                                    <span className="font-semibold text-[#141f17] truncate">
                                      {ref.title}
                                    </span>
                                    <span className="text-[10px] text-[#526657] shrink-0">
                                      {sp.shortLabel}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <textarea
                    ref={textareaRef}
                    value={contentMarkdown}
                    onChange={(e) => handleMarkdownChange(e.target.value)}
                    rows={22}
                    placeholder="Escreva em Markdown..."
                    className="w-full p-3.5 rounded-xl border border-[#cfd8d2] bg-[#fafcfa] font-mono text-xs leading-relaxed text-[#141f17] focus:outline-none focus:border-[#2d6a3e] min-h-[400px]"
                  />
                </div>
              ) : noteType === "canvas" ? (
                <CanvasViewer rawJson={contentMarkdown} />
              ) : noteType === "kanban" ? (
                <KanbanBoardView
                  markdown={contentMarkdown}
                  onChangeMarkdown={handleMarkdownChange}
                />
              ) : (
                <RichNoteMarkdown content={contentMarkdown} />
              )}
            </section>
          </div>

          {/* Right Context Inspector Sidebar (Properties + Related Tickets + Links) */}
          {hasContextSidebar && (
            <aside
              className={
                !isWideBoard
                  ? "lg:col-span-4 space-y-3 lg:sticky lg:top-14"
                  : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
              }
            >
              {hasTypedProperties && (
                <section className="bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2.5">
                  {noteType === "contact" && (
                    <div className="space-y-2">
                      <div className="text-xs font-extrabold text-[#141f17] flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-[#2d6a3e]" />
                        <span>Dados de Contato</span>
                      </div>
                      {properties.role && properties.role.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {properties.role.map((r) => (
                            <span
                              key={r}
                              className="px-2 py-0.5 rounded-full bg-[#f3e8ff] border border-[#d8b4fe] text-[11px] font-bold text-[#6b21a8]"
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
                            className="flex items-center justify-between gap-2"
                          >
                            <a
                              href={`mailto:${mail}`}
                              className="inline-flex items-center gap-1.5 text-[#2d6a3e] font-semibold hover:underline truncate"
                            >
                              <Mail className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{mail}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopy(mail, mail)}
                              className="p-1 rounded hover:bg-[#eff3f0] text-[#526657] cursor-pointer"
                              title="Copiar e-mail"
                            >
                              {copiedKey === mail ? (
                                <Check className="w-3 h-3 text-[#2d6a3e]" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        ))}
                        {(properties.phone ?? []).map((tel) => (
                          <div
                            key={tel}
                            className="flex items-center justify-between gap-2"
                          >
                            <a
                              href={`tel:${tel}`}
                              className="inline-flex items-center gap-1.5 text-[#141f17] font-semibold hover:underline"
                            >
                              <Phone className="w-3.5 h-3.5 text-[#2d6a3e]" />
                              <span>{tel}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => handleCopy(tel, tel)}
                              className="p-1 rounded hover:bg-[#eff3f0] text-[#526657] cursor-pointer"
                              title="Copiar telefone"
                            >
                              {copiedKey === tel ? (
                                <Check className="w-3 h-3 text-[#2d6a3e]" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        ))}
                      </div>
                      {properties.lastContact && (
                        <div className="text-[11px] text-[#526657] pt-1 border-t border-[#eff3f0]">
                          Último contato:{" "}
                          <strong className="text-[#141f17]">
                            {properties.lastContact}
                          </strong>
                        </div>
                      )}
                    </div>
                  )}

                  {noteType === "system" && (
                    <div className="space-y-2.5">
                      <div className="text-xs font-extrabold text-[#141f17] flex items-center gap-1.5">
                        <GitBranch className="w-4 h-4 text-[#2d6a3e]" />
                        <span>Ambientes & Stack</span>
                      </div>
                      <div>
                        <EnvironmentLinkRow
                          label="Repo"
                          value={properties.repo}
                        />
                        <EnvironmentLinkRow
                          label="Dev"
                          value={properties.dev}
                        />
                        <EnvironmentLinkRow
                          label="Hom"
                          value={properties.hom}
                        />
                        <EnvironmentLinkRow
                          label="Prod"
                          value={properties.prod}
                        />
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
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-extrabold text-[#141f17] flex items-center gap-1.5">
                          <Ticket className="w-4 h-4 text-[#d97706]" />
                          <span>Status do Chamado</span>
                        </div>
                        {properties.status && (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#fff3cd] border border-[#ffe69c] text-xs font-extrabold text-[#7c5800]">
                            {properties.status}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs text-[#526657]">
                        {properties.start && (
                          <span>
                            Início:{" "}
                            <strong className="text-[#141f17]">
                              {properties.start}
                            </strong>
                          </span>
                        )}
                        {properties.end && (
                          <span>
                            Fim:{" "}
                            <strong className="text-[#141f17]">
                              {properties.end}
                            </strong>
                          </span>
                        )}
                      </div>
                      <EntityRefChips
                        label="Sistemas"
                        items={properties.systemRef}
                      />
                      <EnvironmentLinkRow
                        label="Link"
                        value={properties.externalUrl}
                      />
                    </div>
                  )}

                  {noteType === "course" && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-[#141f17]">
                          Disciplina
                        </span>
                        {properties.semester && (
                          <span className="px-2 py-0.5 rounded-full bg-[#e0f2fe] border border-[#bae6fd] text-[11px] font-bold text-[#0369a1]">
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
                    <EnvironmentLinkRow
                      label="Docs"
                      value={properties.docsUrl}
                    />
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
                <section className="bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#141f17]">
                    <Ticket className="w-4 h-4 text-[#d97706]" />
                    <span>
                      Chamados Vinculados ({initialDetail.relatedTickets.length})
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {initialDetail.relatedTickets.map((t) => (
                      <NavLink
                        key={t.id}
                        href={`/notas/${t.slug}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-[#e5ebe7] hover:border-[#2d6a3e] hover:bg-[#f8faf8] text-xs"
                      >
                        <span className="font-bold text-[#141f17] truncate">
                          {t.title}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#fff3cd] border border-[#ffe69c] text-[10px] font-bold text-[#7c5800] shrink-0">
                          {t.properties.status || "Aberto"}
                        </span>
                      </NavLink>
                    ))}
                  </div>
                </section>
              )}

              {initialDetail.outgoing.length > 0 && (
                <section className="bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2">
                  <div className="text-xs font-extrabold text-[#141f17] flex items-center gap-1.5">
                    <ArrowUpRight className="w-3.5 h-3.5 text-[#2d6a3e]" />
                    <span>Conexões ({initialDetail.outgoing.length})</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {initialDetail.outgoing.map((item) => (
                      <NavLink
                        key={item.id}
                        href={item.href}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f8faf8] border border-[#cfd8d2] hover:border-[#2d6a3e] text-xs font-semibold text-[#141f17]"
                      >
                        <span>{item.title}</span>
                      </NavLink>
                    ))}
                  </div>
                </section>
              )}

              {initialDetail.backlinks.length > 0 && (
                <section className="bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2">
                  <div className="text-xs font-extrabold text-[#141f17] flex items-center gap-1.5">
                    <Network className="w-3.5 h-3.5 text-[#2d6a3e]" />
                    <span>Citado por ({initialDetail.backlinks.length})</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {initialDetail.backlinks.map((item) => (
                      <NavLink
                        key={item.id}
                        href={item.href}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] hover:bg-[#d8eedb] text-xs font-bold text-[#1b5e20]"
                      >
                        <span>{item.title}</span>
                      </NavLink>
                    ))}
                  </div>
                </section>
              )}
            </aside>
          )}
        </div>
      </main>

      <KnowledgeQuickDrawer
        open={indexDrawerOpen}
        onClose={() => setIndexDrawerOpen(false)}
        notes={allNotes}
        activeSlug={note.slug}
        onOpenNewNote={() => setNewNoteOpen(true)}
      />

      <NewNoteModal
        open={newNoteOpen}
        onClose={() => setNewNoteOpen(false)}
        defaultSpace={currentSpaceId}
      />
    </div>
  );
}
