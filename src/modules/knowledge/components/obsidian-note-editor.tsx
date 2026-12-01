"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CalendarDays,
  Code2,
  Columns2,
  Eye,
  ImagePlus,
  Link2,
  Loader2,
  Pencil,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { EASE_FLUID, TabPill } from "@/core/components/motion-primitives";
import { createNoteAction } from "@/modules/knowledge/actions";
import {
  KNOWLEDGE_SPACE_MAP,
  resolveNoteSpace,
} from "@/modules/knowledge/knowledge-spaces";
import type { NoteSummaryDTO, NoteType } from "@/modules/knowledge/types";
import { RichNoteMarkdown } from "./rich-note-markdown";

export type EditorViewMode = "direct" | "split" | "raw";

interface MarkdownBlock {
  id: string;
  startLine: number;
  endLine: number; // inclusive
  text: string;
  kind: "code" | "math" | "table" | "callout" | "image" | "heading" | "text";
}

function splitMarkdownIntoBlocks(markdown: string): MarkdownBlock[] {
  if (!markdown.trim()) return [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Code fence block
    if (trimmed.startsWith("```")) {
      const start = i;
      let j = i + 1;
      while (j < lines.length && !lines[j].trim().startsWith("```")) {
        j++;
      }
      const end = Math.min(lines.length - 1, j);
      blocks.push({
        id: `blk_${start}`,
        startLine: start,
        endLine: end,
        text: lines.slice(start, end + 1).join("\n"),
        kind: "code",
      });
      i = end + 1;
      continue;
    }

    // Display math $$
    if (trimmed === "$$") {
      const start = i;
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== "$$") {
        j++;
      }
      const end = Math.min(lines.length - 1, j);
      blocks.push({
        id: `blk_${start}`,
        startLine: start,
        endLine: end,
        text: lines.slice(start, end + 1).join("\n"),
        kind: "math",
      });
      i = end + 1;
      continue;
    }

    // Table
    if (
      trimmed.startsWith("|") &&
      i + 1 < lines.length &&
      /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())
    ) {
      const start = i;
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith("|")) {
        j++;
      }
      const end = j - 1;
      blocks.push({
        id: `blk_${start}`,
        startLine: start,
        endLine: end,
        text: lines.slice(start, end + 1).join("\n"),
        kind: "table",
      });
      i = end + 1;
      continue;
    }

    // Callout / blockquote
    if (trimmed.startsWith(">")) {
      const start = i;
      let j = i + 1;
      while (j < lines.length && lines[j].trim().startsWith(">")) {
        j++;
      }
      const end = j - 1;
      blocks.push({
        id: `blk_${start}`,
        startLine: start,
        endLine: end,
        text: lines.slice(start, end + 1).join("\n"),
        kind: "callout",
      });
      i = end + 1;
      continue;
    }

    // Image
    if (/^!\[[^\]]*\]\([^)]+\)$/.test(trimmed) || /^!\[\[[^\]]+\]\]$/.test(trimmed)) {
      blocks.push({
        id: `blk_${i}`,
        startLine: i,
        endLine: i,
        text: line,
        kind: "image",
      });
      i++;
      continue;
    }

    // Heading
    if (/^#{1,6}\s+/.test(trimmed)) {
      blocks.push({
        id: `blk_${i}`,
        startLine: i,
        endLine: i,
        text: line,
        kind: "heading",
      });
      i++;
      continue;
    }

    // Paragraph or contiguous list/text until blank line or structural block
    const start = i;
    let j = i + 1;
    while (j < lines.length) {
      const nextTrim = lines[j].trim();
      if (
        !nextTrim ||
        nextTrim.startsWith("```") ||
        nextTrim === "$$" ||
        nextTrim.startsWith(">") ||
        /^#{1,6}\s+/.test(nextTrim) ||
        /^!\[[^\]]*\]\([^)]+\)$/.test(nextTrim) ||
        /^!\[\[[^\]]+\]\]$/.test(nextTrim) ||
        (nextTrim.startsWith("|") &&
          j + 1 < lines.length &&
          /^\|[\s:|-]+\|$/.test(lines[j + 1].trim()))
      ) {
        break;
      }
      j++;
    }
    const end = j - 1;
    blocks.push({
      id: `blk_${start}`,
      startLine: start,
      endLine: end,
      text: lines.slice(start, end + 1).join("\n"),
      kind: "text",
    });
    i = end + 1;
  }

  return blocks;
}

interface AutocompleteCandidate {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  kind: "note" | "bujo" | "create";
}

function buildWikilinkCandidates(
  query: string,
  allNotes: NoteSummaryDTO[],
  currentNoteSlug: string
): AutocompleteCandidate[] {
  const q = query.trim().toLowerCase();
  const out: AutocompleteCandidate[] = [];

  const todayIso = new Date().toISOString().slice(0, 10);
  const yesterdayIso = new Date(Date.now() - 86_400_000)
    .toISOString()
    .slice(0, 10);

  if (!q || "hoje".includes(q) || todayIso.includes(q)) {
    out.push({
      id: "bujo_today",
      label: todayIso,
      subtitle: "Bullet Journal • Hoje",
      href: `/bujo/${todayIso}`,
      kind: "bujo",
    });
  }
  if ("ontem".includes(q) || yesterdayIso.includes(q)) {
    out.push({
      id: "bujo_yesterday",
      label: yesterdayIso,
      subtitle: "Bullet Journal • Ontem",
      href: `/bujo/${yesterdayIso}`,
      kind: "bujo",
    });
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(q) && q !== todayIso && q !== yesterdayIso) {
    out.push({
      id: `bujo_${q}`,
      label: q,
      subtitle: "Dia no Bullet Journal",
      href: `/bujo/${q}`,
      kind: "bujo",
    });
  }

  const noteHits = allNotes
    .filter((n) => n.slug !== currentNoteSlug)
    .filter(
      (n) =>
        !q ||
        n.title.toLowerCase().includes(q) ||
        n.category.toLowerCase().includes(q) ||
        (n.properties.aliases ?? []).some((a) => a.toLowerCase().includes(q)) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    )
    .sort((a, b) => {
      const aStarts = a.title.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.title.toLowerCase().startsWith(q) ? 0 : 1;
      return aStarts - bStarts || a.title.localeCompare(b.title, "pt-BR");
    })
    .slice(0, 8);

  for (const n of noteHits) {
    const sp = KNOWLEDGE_SPACE_MAP[resolveNoteSpace(n.category, n.noteType)];
    out.push({
      id: n.id,
      label: n.title,
      subtitle: `${sp.shortLabel} • ${n.folderPath}`,
      href: `/notas/${n.slug}`,
      kind: "note",
    });
  }

  const exactExists = allNotes.some(
    (n) => n.title.trim().toLowerCase() === q
  );
  if (
    query.trim().length >= 2 &&
    !exactExists &&
    !/^\d{4}-\d{2}-\d{2}$/.test(q)
  ) {
    out.push({
      id: "__create__",
      label: `Criar nota "${query.trim()}"`,
      subtitle: "Cria nova nota e insere link",
      href: "",
      kind: "create",
    });
  }

  return out;
}

function WikilinkAutocompletePopover({
  candidates,
  query,
  onSelect,
  onCreateNote,
  selectedIdx,
}: {
  candidates: AutocompleteCandidate[];
  query: string;
  onSelect: (cand: AutocompleteCandidate) => void;
  onCreateNote: (title: string) => void;
  selectedIdx: number;
}) {
  if (candidates.length === 0) return null;

  return (
    <div className="mt-1.5 w-full max-w-md bg-white rounded-xl border border-[#2d6a3e] shadow-xl p-1.5 z-40 space-y-0.5">
      <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#526657] flex items-center justify-between">
        <span>Conectar Nota / Dia ([[)</span>
        <span>↑ ↓ Enter • Esc</span>
      </div>
      <div className="max-h-52 overflow-y-auto thin-scroll space-y-0.5">
        {candidates.map((cand, idx) => {
          const active = idx === selectedIdx % candidates.length;
          return (
            <button
              key={cand.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                if (cand.kind === "create") onCreateNote(query.trim());
                else onSelect(cand);
              }}
              className={`w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-xs cursor-pointer ${
                active
                  ? "bg-[#e8f5e9] text-[#1b5e20] font-bold"
                  : "hover:bg-[#f4f6f4] text-[#141f17]"
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                {cand.kind === "bujo" ? (
                  <CalendarDays className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />
                ) : cand.kind === "create" ? (
                  <Plus className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />
                ) : (
                  <Link2 className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />
                )}
                <span className="truncate">{cand.label}</span>
              </span>
              <span className="text-[10px] text-[#526657] shrink-0 truncate max-w-[140px]">
                {cand.subtitle}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AutoGrowMarkdownTextarea({
  value,
  onChange,
  onBlur,
  onCancel,
  onPasteImage,
  allNotes,
  currentNoteSlug,
  currentCategory,
  currentFolderPath,
  onNoteCreated,
  placeholder,
  minRows = 2,
  autoFocus = false,
  textareaRefOut,
}: {
  value: string;
  onChange: (next: string) => void;
  onBlur?: () => void;
  onCancel?: () => void;
  onPasteImage: (file: File, insertAt: (snippet: string) => void) => void;
  allNotes: NoteSummaryDTO[];
  currentNoteSlug: string;
  currentCategory: string;
  currentFolderPath: string;
  onNoteCreated?: (newNote: NoteSummaryDTO) => void;
  placeholder?: string;
  minRows?: number;
  autoFocus?: boolean;
  textareaRefOut?: React.MutableRefObject<HTMLTextAreaElement | null>;
}) {
  const localRef = useRef<HTMLTextAreaElement | null>(null);
  const [wikiMatch, setWikiMatch] = useState<{
    startIdx: number;
    endIdx: number;
    query: string;
  } | null>(null);
  const [selectedIdx, setSelectedIdx] = useState(0);

  const setRefs = (el: HTMLTextAreaElement | null) => {
    localRef.current = el;
    if (textareaRefOut) textareaRefOut.current = el;
  };

  useEffect(() => {
    if (autoFocus && localRef.current) {
      localRef.current.focus();
      const len = localRef.current.value.length;
      localRef.current.setSelectionRange(len, len);
    }
  }, [autoFocus]);

  // Auto-resize height smoothly
  useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(el.scrollHeight, minRows * 24 + 16)}px`;
  }, [value, minRows]);

  const checkWikilinkTrigger = (text: string, cursorPos: number) => {
    const before = text.slice(0, cursorPos);
    const m = before.match(/\[\[([^\[\]\n]*)$/);
    if (m && m.index !== undefined) {
      setWikiMatch({
        startIdx: m.index,
        endIdx: cursorPos,
        query: m[1],
      });
      setSelectedIdx(0);
    } else {
      setWikiMatch(null);
    }
  };

  const insertSnippetAt = (snippet: string, replaceStart?: number, replaceEnd?: number) => {
    const el = localRef.current;
    const s = replaceStart ?? el?.selectionStart ?? value.length;
    const e = replaceEnd ?? el?.selectionEnd ?? value.length;
    // Consume optional auto-closed ]]
    const trailingClose = value.slice(e, e + 2) === "]]" ? 2 : 0;
    const nextVal = `${value.slice(0, s)}${snippet}${value.slice(e + trailingClose)}`;
    onChange(nextVal);
    setWikiMatch(null);

    requestAnimationFrame(() => {
      if (localRef.current) {
        localRef.current.focus();
        const pos = s + snippet.length;
        localRef.current.setSelectionRange(pos, pos);
      }
    });
  };

  const handleCreateInlineNote = async (title: string) => {
    if (!wikiMatch) return;
    try {
      const res = await createNoteAction({
        title,
        category: currentCategory,
        folderPath: currentFolderPath,
        noteType: "general" as NoteType,
      });
      const created: NoteSummaryDTO = {
        id: res.id,
        slug: res.slug,
        title,
        category: currentCategory,
        folderPath: currentFolderPath,
        noteType: "general",
        tags: [],
        properties: {},
        isPinned: false,
        isArchived: false,
        excerpt: "",
        updatedAt: new Date().toISOString(),
      };
      onNoteCreated?.(created);
      insertSnippetAt(
        `[${title}](/notas/${res.slug})`,
        wikiMatch.startIdx,
        wikiMatch.endIdx
      );
      toast.success(`Nota "${title}" criada e conectada.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar nota.");
    }
  };

  const wikiCandidates = useMemo(
    () =>
      wikiMatch
        ? buildWikilinkCandidates(wikiMatch.query, allNotes, currentNoteSlug)
        : [],
    [wikiMatch, allNotes, currentNoteSlug]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (wikiMatch && wikiCandidates.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((i) => (i + 1) % wikiCandidates.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx(
          (i) => (i - 1 + wikiCandidates.length) % wikiCandidates.length
        );
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setWikiMatch(null);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        const chosen =
          wikiCandidates[selectedIdx % wikiCandidates.length];
        if (chosen) {
          e.preventDefault();
          if (chosen.kind === "create") {
            void handleCreateInlineNote(wikiMatch.query.trim());
          } else {
            insertSnippetAt(
              `[${chosen.label}](${chosen.href})`,
              wikiMatch.startIdx,
              wikiMatch.endIdx
            );
          }
          return;
        }
      }
    }

    if (e.key === "Escape" && !wikiMatch && onCancel) {
      e.preventDefault();
      onCancel();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && onBlur) {
      e.preventDefault();
      onBlur();
    }
  };

  return (
    <div className="relative">
      <textarea
        ref={setRefs}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          checkWikilinkTrigger(
            e.target.value,
            e.target.selectionStart ?? e.target.value.length
          );
        }}
        onClick={(e) => {
          const el = e.currentTarget;
          checkWikilinkTrigger(el.value, el.selectionStart ?? el.value.length);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          setTimeout(() => {
            setWikiMatch(null);
            onBlur?.();
          }, 120);
        }}
        onPaste={(e) => {
          const items = e.clipboardData?.items;
          if (!items) return;
          for (const item of Array.from(items)) {
            if (item.type.startsWith("image/")) {
              const file = item.getAsFile();
              if (file) {
                e.preventDefault();
                onPasteImage(file, (snippet) => insertSnippetAt(snippet));
                return;
              }
            }
          }
        }}
        placeholder={placeholder}
        rows={minRows}
        className="w-full p-2.5 rounded-xl border border-[#2d6a3e] bg-[#fafcfa] font-mono text-xs sm:text-[13px] leading-relaxed text-[#141f17] focus:outline-none focus:ring-2 focus:ring-[#2d6a3e]/15 resize-y"
      />

      <AnimatePresence>
        {wikiMatch && wikiCandidates.length > 0 && (
          <motion.div
            key="wikilink-autocomplete"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: EASE_FLUID }}
          >
            <WikilinkAutocompletePopover
              candidates={wikiCandidates}
              query={wikiMatch.query}
              selectedIdx={selectedIdx}
              onSelect={(cand) =>
                insertSnippetAt(
                  `[${cand.label}](${cand.href})`,
                  wikiMatch.startIdx,
                  wikiMatch.endIdx
                )
              }
              onCreateNote={(title) => void handleCreateInlineNote(title)}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ObsidianNoteEditor({
  markdown,
  onChangeMarkdown,
  allNotes,
  currentNoteSlug,
  currentCategory,
  currentFolderPath,
  onNoteCreated,
}: {
  markdown: string;
  onChangeMarkdown: (next: string) => void;
  allNotes: NoteSummaryDTO[];
  currentNoteSlug: string;
  currentCategory: string;
  currentFolderPath: string;
  onNoteCreated?: (newNote: NoteSummaryDTO) => void;
}) {
  const [viewMode, setViewMode] = useState<EditorViewMode>("direct");
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [blockDraft, setBlockDraft] = useState("");
  const [appendDraft, setAppendDraft] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);

  // Quick link picker popover
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkPickerQuery, setLinkPickerQuery] = useState("");
  const [bujoDateInput, setBujoDateInput] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const mainTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const blocks = useMemo(() => splitMarkdownIntoBlocks(markdown), [markdown]);

  const uploadAndInsertImage = async (
    file: File,
    insertCallback?: (snippet: string) => void
  ) => {
    setUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/knowledge/upload", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        url?: string;
        filename?: string;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.url) {
        throw new Error(json.error || "Falha ao enviar imagem.");
      }
      const snippet = `![${json.filename || "imagem"}](${json.url})`;
      if (insertCallback) {
        insertCallback(snippet);
      } else {
        const trimmed = markdown.trimEnd();
        onChangeMarkdown(trimmed ? `${trimmed}\n\n${snippet}\n` : `${snippet}\n`);
      }
      toast.success("Imagem anexada na nota.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao anexar imagem.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleToggleCheckboxLine = (lineIdx: number, nextChecked: boolean) => {
    const lines = markdown.replace(/\r\n/g, "\n").split("\n");
    const target = lines[lineIdx];
    if (!target) return;
    lines[lineIdx] = target.replace(
      /^(\s*-\s+\[)[ xX](\])/,
      `$1${nextChecked ? "x" : " "}$2`
    );
    onChangeMarkdown(lines.join("\n"));
  };

  const commitBlockEdit = (block: MarkdownBlock) => {
    const lines = markdown.replace(/\r\n/g, "\n").split("\n");
    const replacementLines = blockDraft.replace(/\r\n/g, "\n").split("\n");
    const updated = [
      ...lines.slice(0, block.startLine),
      ...replacementLines,
      ...lines.slice(block.endLine + 1),
    ].join("\n");
    setEditingBlockId(null);
    if (updated !== markdown) {
      onChangeMarkdown(updated);
    }
  };

  const commitAppendDraft = () => {
    const trimmed = appendDraft.trim();
    if (!trimmed) return;
    const base = markdown.trimEnd();
    const next = base ? `${base}\n\n${appendDraft.trimEnd()}\n` : `${appendDraft.trimEnd()}\n`;
    setAppendDraft("");
    onChangeMarkdown(next);
  };

  const insertLinkIntoActiveEditor = (label: string, href: string) => {
    const snippet = `[${label}](${href})`;
    if (viewMode === "direct" && !editingBlockId) {
      const base = markdown.trimEnd();
      onChangeMarkdown(base ? `${base}\n${snippet}` : snippet);
      setLinkPickerOpen(false);
      return;
    }
    const el = mainTextareaRef.current;
    if (el && (viewMode === "split" || viewMode === "raw")) {
      const s = el.selectionStart ?? markdown.length;
      const e = el.selectionEnd ?? markdown.length;
      const updated = `${markdown.slice(0, s)}${snippet}${markdown.slice(e)}`;
      onChangeMarkdown(updated);
      setLinkPickerOpen(false);
      return;
    }
    setBlockDraft((prev) => `${prev}${prev ? " " : ""}${snippet}`);
    setLinkPickerOpen(false);
  };

  const filteredPickerNotes = useMemo(() => {
    const q = linkPickerQuery.trim().toLowerCase();
    return allNotes
      .filter((n) => n.slug !== currentNoteSlug)
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.category.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [allNotes, linkPickerQuery, currentNoteSlug]);

  return (
    <div
      className="space-y-3"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = e.dataTransfer?.files?.[0];
        if (file && file.type.startsWith("image/")) {
          e.preventDefault();
          void uploadAndInsertImage(file);
        }
      }}
    >
      {/* Slim Live Editor Toolbar */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#e5ebe7]">
        <div className="flex items-center bg-[#eff3f0] p-0.5 rounded-xl border border-[#d5ded8] max-w-full min-w-0 overflow-x-auto no-scrollbar">
          {[
            { id: "direct", label: "Direto (Live)", icon: Eye },
            { id: "split", label: "Lado a Lado", icon: Columns2 },
            { id: "raw", label: "Markdown", icon: Code2 },
          ].map((m) => {
            const Icon = m.icon;
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (editingBlockId) {
                    const blk = blocks.find((b) => b.id === editingBlockId);
                    if (blk) commitBlockEdit(blk);
                  }
                  setViewMode(m.id as EditorViewMode);
                }}
                className={`relative px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? "text-[#141f17]"
                    : "text-[#4e6153] hover:text-[#141f17]"
                }`}
              >
                {active && (
                  <TabPill
                    layoutId="obsidian-editor-mode-pill"
                    className="absolute inset-0 rounded-lg bg-white shadow-2xs"
                  />
                )}
                <Icon className="w-3.5 h-3.5 text-[#2d6a3e] relative z-10 shrink-0" />
                <span className="relative z-10">{m.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadAndInsertImage(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={uploadingImage}
            onClick={() => fileInputRef.current?.click()}
            className="h-7 px-2.5 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-[11px] font-bold text-[#141f17] flex items-center gap-1 cursor-pointer disabled:opacity-50"
            title="Anexar ou colar imagem (Ctrl+V)"
          >
            {uploadingImage ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2d6a3e]" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5 text-[#2d6a3e]" />
            )}
            <span>Imagem</span>
          </button>

          <button
            type="button"
            onClick={() => setLinkPickerOpen((v) => !v)}
            className="h-7 px-2.5 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-[11px] font-bold text-[#141f17] flex items-center gap-1 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-[#2d6a3e]" />
            <span>Conectar [[</span>
          </button>
        </div>

        <AnimatePresence>
          {linkPickerOpen && (
            <motion.div
              key="obsidian-link-picker-popover"
              initial={{ opacity: 0, y: -6, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.97 }}
              transition={{ duration: 0.15, ease: EASE_FLUID }}
              className="absolute left-0 right-0 sm:left-auto sm:right-0 top-full mt-1.5 sm:w-80 max-w-full bg-white rounded-xl border border-[#cfd8d2] shadow-xl p-3 z-30 space-y-2.5"
            >
              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold text-[#526657]">
                  Vincular dia do Bullet Journal
                </label>
                <div className="flex gap-1.5 min-w-0">
                  <input
                    type="date"
                    value={bujoDateInput}
                    onChange={(e) => setBujoDateInput(e.target.value)}
                    className="flex-1 min-w-0 w-full h-7 px-2 rounded-lg border border-[#cfd8d2] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      insertLinkIntoActiveEditor(
                        bujoDateInput,
                        `/bujo/${bujoDateInput}`
                      )
                    }
                    className="h-7 px-2.5 rounded-lg bg-[#2d6a3e] text-white text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Inserir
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
                  onChange={(e) => setLinkPickerQuery(e.target.value)}
                  placeholder="Filtrar notas..."
                  className="w-full h-7 px-2.5 rounded-lg border border-[#cfd8d2] text-xs"
                />
                <div className="max-h-44 overflow-y-auto space-y-0.5 thin-scroll">
                  {filteredPickerNotes.map((ref) => (
                    <button
                      key={ref.id}
                      type="button"
                      onClick={() =>
                        insertLinkIntoActiveEditor(ref.title, `/notas/${ref.slug}`)
                      }
                      className="w-full px-2 py-1.5 rounded-lg hover:bg-[#f4f6f4] text-left flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <span className="font-semibold text-[#141f17] truncate">
                        {ref.title}
                      </span>
                      <span className="text-[10px] text-[#526657] shrink-0">
                        {ref.category}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* MODE 1: DIRECT OBSIDIAN LIVE BLOCKS */}
      {viewMode === "direct" && (
        <div className="space-y-1.5">
          {blocks.map((block) => {
            const isEditing = editingBlockId === block.id;
            if (isEditing) {
              return (
                <div key={block.id} className="py-1">
                  <AutoGrowMarkdownTextarea
                    value={blockDraft}
                    onChange={setBlockDraft}
                    onBlur={() => commitBlockEdit(block)}
                    onCancel={() => setEditingBlockId(null)}
                    onPasteImage={(file, cb) => void uploadAndInsertImage(file, cb)}
                    allNotes={allNotes}
                    currentNoteSlug={currentNoteSlug}
                    currentCategory={currentCategory}
                    currentFolderPath={currentFolderPath}
                    onNoteCreated={onNoteCreated}
                    autoFocus
                    minRows={Math.max(2, Math.min(12, block.endLine - block.startLine + 1))}
                  />
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[10px] text-[#526657]">
                    <span>Digite [[ para linkar • Ctrl+V cola imagem • Esc ou clique fora salva</span>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        commitBlockEdit(block);
                      }}
                      className="font-bold text-[#2d6a3e] hover:underline shrink-0 cursor-pointer"
                    >
                      Concluir bloco
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={block.id}
                onClick={() => {
                  setEditingBlockId(block.id);
                  setBlockDraft(block.text);
                }}
                className="group relative rounded-xl px-2 py-1 -mx-2 hover:bg-[#f4f7f5] transition-colors cursor-text"
                title="Clique para editar este trecho diretamente"
              >
                <span className="opacity-0 group-hover:opacity-100 absolute right-2 top-1.5 px-1.5 py-0.5 rounded bg-white border border-[#d8e0da] text-[10px] font-bold text-[#526657] pointer-events-none inline-flex items-center gap-1 shadow-2xs">
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Editar</span>
                </span>
                <RichNoteMarkdown
                  content={block.text}
                  lineOffset={block.startLine}
                  onToggleCheckboxLine={handleToggleCheckboxLine}
                />
              </div>
            );
          })}

          {/* Always-ready inline append box at the bottom */}
          <div className="pt-3 mt-2 border-t border-dashed border-[#d8e0da]">
            <AutoGrowMarkdownTextarea
              value={appendDraft}
              onChange={setAppendDraft}
              onBlur={commitAppendDraft}
              onPasteImage={(file, cb) => void uploadAndInsertImage(file, cb)}
              allNotes={allNotes}
              currentNoteSlug={currentNoteSlug}
              currentCategory={currentCategory}
              currentFolderPath={currentFolderPath}
              onNoteCreated={onNoteCreated}
              placeholder={
                blocks.length === 0
                  ? "Comece a escrever direto aqui... (digite [[ para conectar notas/dias ou cole uma imagem com Ctrl+V)"
                  : "+ Continuar escrevendo... (digite [[ para linkar ou cole imagem Ctrl+V)"
              }
              minRows={blocks.length === 0 ? 8 : 2}
            />
            {appendDraft.trim() && (
              <div className="mt-1.5 flex justify-end">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitAppendDraft();
                  }}
                  className="h-7 px-3 rounded-lg bg-[#2d6a3e] text-white text-xs font-bold cursor-pointer"
                >
                  Adicionar trecho
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: SPLIT LIVE (SIDE-BY-SIDE) */}
      {viewMode === "split" && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 items-start">
          <div className="min-w-0">
            <AutoGrowMarkdownTextarea
              value={markdown}
              onChange={onChangeMarkdown}
              onPasteImage={(file, cb) => void uploadAndInsertImage(file, cb)}
              allNotes={allNotes}
              currentNoteSlug={currentNoteSlug}
              currentCategory={currentCategory}
              currentFolderPath={currentFolderPath}
              onNoteCreated={onNoteCreated}
              placeholder="Escreva em Markdown... ([[ para conectar, Ctrl+V para colar imagem)"
              minRows={20}
              textareaRefOut={mainTextareaRef}
            />
          </div>
          <div className="min-w-0 p-4 rounded-xl border border-[#e4ebe6] bg-[#fafcfa] min-h-[420px]">
            <RichNoteMarkdown
              content={markdown}
              onToggleCheckboxLine={handleToggleCheckboxLine}
            />
          </div>
        </div>
      )}

      {/* MODE 3: RAW MARKDOWN */}
      {viewMode === "raw" && (
        <AutoGrowMarkdownTextarea
          value={markdown}
          onChange={onChangeMarkdown}
          onPasteImage={(file, cb) => void uploadAndInsertImage(file, cb)}
          allNotes={allNotes}
          currentNoteSlug={currentNoteSlug}
          currentCategory={currentCategory}
          currentFolderPath={currentFolderPath}
          onNoteCreated={onNoteCreated}
          placeholder="Escreva em Markdown... ([[ para conectar, Ctrl+V para colar imagem)"
          minRows={22}
          autoFocus
          textareaRefOut={mainTextareaRef}
        />
      )}
    </div>
  );
}
