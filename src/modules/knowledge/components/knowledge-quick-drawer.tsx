"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Pin,
  Plus,
  Search,
  X,
} from "lucide-react";
import { NavLink } from "@/core/components/nav-link";
import {
  CLEAN_NOTE_TYPE_META,
  getNoteContextLabel,
  KNOWLEDGE_SPACES,
  resolveNoteSpace,
  type KnowledgeSpaceId,
} from "@/modules/knowledge/knowledge-spaces";
import type { NoteSummaryDTO, NoteType } from "@/modules/knowledge/types";

interface KnowledgeQuickDrawerProps {
  open: boolean;
  onClose: () => void;
  notes: NoteSummaryDTO[];
  activeSlug?: string;
  onOpenNewNote?: () => void;
}

export function KnowledgeQuickDrawer({
  open,
  onClose,
  notes,
  activeSlug,
  onOpenNewNote,
}: KnowledgeQuickDrawerProps) {
  const [filterText, setFilterText] = useState("");
  const [expandedSpaces, setExpandedSpaces] = useState<
    Record<KnowledgeSpaceId, boolean>
  >({
    work: true,
    projects: true,
    tech: true,
    study: true,
    people: false,
    personal: true,
  });

  const groupedBySpace = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const groups = new Map<KnowledgeSpaceId, NoteSummaryDTO[]>();
    for (const sp of KNOWLEDGE_SPACES) {
      groups.set(sp.id, []);
    }

    for (const note of notes) {
      if (q) {
        const ctx = getNoteContextLabel({
          category: note.category,
          folderPath: note.folderPath,
          noteType: note.noteType,
          properties: note.properties,
        }).toLowerCase();
        const hit =
          note.title.toLowerCase().includes(q) ||
          ctx.includes(q) ||
          note.tags.some((t) => t.toLowerCase().includes(q));
        if (!hit) continue;
      }
      const sid = resolveNoteSpace(note.category, note.noteType);
      groups.get(sid)?.push(note);
    }

    return groups;
  }, [notes, filterText]);

  if (!open) return null;

  const isFiltering = filterText.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex justify-start"
      onClick={onClose}
    >
      <aside
        className="w-80 max-w-[88vw] bg-white h-full border-r border-[#cfd8d2] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-3 border-b border-[#e5ebe7] bg-[#f8faf8] flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
              Índice por Espaços
            </h2>
            <p className="text-[10px] text-[#526657]">
              {notes.length} notas organizadas
            </p>
          </div>
          <div className="flex items-center gap-1">
            {onOpenNewNote && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNewNote();
                }}
                className="h-7 px-2 rounded-lg bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Nova</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[#e5ebe7] text-[#526657] cursor-pointer"
              aria-label="Fechar índice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-2.5 border-b border-[#e5ebe7]">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#526657] absolute left-2.5 top-2" />
            <input
              type="text"
              autoFocus
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filtrar título ou contexto..."
              className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] text-xs focus:outline-none focus:border-[#2d6a3e]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-2 space-y-2">
          {KNOWLEDGE_SPACES.map((space) => {
            const list = groupedBySpace.get(space.id) ?? [];
            if (isFiltering && list.length === 0) return null;
            const expanded = isFiltering || expandedSpaces[space.id];

            return (
              <div
                key={space.id}
                className="rounded-xl border border-[#e5ebe7] bg-[#fafcfa] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSpaces((prev) => ({
                      ...prev,
                      [space.id]: !prev[space.id],
                    }))
                  }
                  className="w-full px-2.5 py-2 flex items-center justify-between text-xs font-extrabold text-[#141f17] hover:bg-[#eff3f0] cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    {expanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#526657]" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[#526657]" />
                    )}
                    <span>{space.label}</span>
                  </span>
                  <span className="px-1.5 py-0.2 rounded-full bg-white border border-[#d8e0da] text-[10px] text-[#526657] tabular-nums">
                    {list.length}
                  </span>
                </button>

                {expanded && list.length > 0 && (
                  <div className="px-1.5 pb-1.5 space-y-0.5 max-h-64 overflow-y-auto thin-scroll">
                    {list.map((n) => {
                      const active = n.slug === activeSlug;
                      const typeMeta =
                        CLEAN_NOTE_TYPE_META[n.noteType as NoteType] ??
                        CLEAN_NOTE_TYPE_META.general;
                      return (
                        <NavLink
                          key={n.id}
                          href={`/notas/${n.slug}`}
                          onClick={onClose}
                          icon={
                            n.isPinned ? (
                              <Pin className="w-3 h-3 text-[#d97706] shrink-0" />
                            ) : (
                              <FileText className="w-3 h-3 text-[#526657] shrink-0" />
                            )
                          }
                          spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
                          className={`w-full px-2 py-1.5 rounded-lg text-[11px] flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? "bg-[#e8f5e9] text-[#1b5e20] font-bold border border-[#a5d6a7]"
                              : "text-[#37473b] hover:bg-white"
                          }`}
                        >
                          <span className="truncate flex-1">{n.title}</span>
                          <span className="text-[9.5px] font-semibold text-[#6d7f72] shrink-0">
                            {typeMeta.label}
                          </span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
