"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
} from "lucide-react";
import { SPRING_GENTLE, SPRING_SNAPPY } from "@/core/components/motion-primitives";
import {
  parseKanbanColumns,
  serializeKanbanColumns,
} from "@/modules/knowledge/knowledge-utils";
import type { KanbanColumn } from "@/modules/knowledge/types";

export function KanbanBoardView({
  markdown,
  onChangeMarkdown,
}: {
  markdown: string;
  onChangeMarkdown: (nextMarkdown: string) => void;
}) {
  const parsed = parseKanbanColumns(markdown);
  const [columns, setColumns] = useState<KanbanColumn[]>(parsed.columns);
  const [draftByCol, setDraftByCol] = useState<Record<number, string>>({});

  function commitColumns(next: KanbanColumn[]) {
    setColumns(next);
    onChangeMarkdown(serializeKanbanColumns(next, parsed.footer));
  }

  function handleAddCard(colIdx: number) {
    const title = (draftByCol[colIdx] ?? "").trim();
    if (!title) return;
    const next = columns.map((col, idx) =>
      idx === colIdx
        ? {
            ...col,
            cards: [
              ...col.cards,
              { id: `kc_${Date.now()}`, title, done: false },
            ],
          }
        : col
    );
    setDraftByCol((d) => ({ ...d, [colIdx]: "" }));
    commitColumns(next);
  }

  function handleMoveCard(fromCol: number, cardIdx: number, delta: -1 | 1) {
    const toCol = fromCol + delta;
    if (toCol < 0 || toCol >= columns.length) return;
    const card = columns[fromCol]?.cards[cardIdx];
    if (!card) return;
    const next = columns.map((col, idx) => {
      if (idx === fromCol) {
        return { ...col, cards: col.cards.filter((_, i) => i !== cardIdx) };
      }
      if (idx === toCol) {
        return { ...col, cards: [...col.cards, card] };
      }
      return col;
    });
    commitColumns(next);
  }

  function handleToggleDone(colIdx: number, cardIdx: number) {
    const next = columns.map((col, idx) =>
      idx === colIdx
        ? {
            ...col,
            cards: col.cards.map((c, ci) =>
              ci === cardIdx ? { ...c, done: !c.done } : c
            ),
          }
        : col
    );
    commitColumns(next);
  }

  function handleDeleteCard(colIdx: number, cardIdx: number) {
    const next = columns.map((col, idx) =>
      idx === colIdx
        ? { ...col, cards: col.cards.filter((_, i) => i !== cardIdx) }
        : col
    );
    commitColumns(next);
  }

  return (
    <div className="flex gap-3 overflow-x-auto pb-2 thin-scroll">
      {columns.map((col, colIdx) => (
        <div
          key={col.name}
          className="w-64 shrink-0 rounded-xl border border-border bg-surface-soft p-2.5 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-extrabold text-content">
              {col.name}
            </h3>
            <span className="px-1.5 py-0.5 rounded-full bg-surface border border-border text-[10px] font-bold text-content-muted tabular-nums">
              {col.cards.length}
            </span>
          </div>

          <div className="space-y-1.5 flex-1">
            <AnimatePresence initial={false}>
              {col.cards.map((card, cardIdx) => (
                <motion.div
                  key={card.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={SPRING_GENTLE}
                  className="p-2 rounded-lg bg-surface border border-border shadow-2xs space-y-1.5 text-xs"
                >
                  <div className="flex items-start gap-1.5">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.82 }}
                      transition={SPRING_SNAPPY}
                      onClick={() => handleToggleDone(colIdx, cardIdx)}
                      className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        card.done
                          ? "bg-brand-bg border-brand text-white"
                          : "bg-surface border-border"
                      }`}
                    >
                      {card.done && <Check className="w-2.5 h-2.5" />}
                    </motion.button>
                    <span
                      className={`flex-1 min-w-0 break-words transition-colors ${
                        card.done
                          ? "line-through text-content-muted"
                          : "text-content font-medium"
                      }`}
                    >
                      {card.title}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-border-soft">
                    <div className="flex items-center gap-1">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.86 }}
                        disabled={colIdx === 0}
                        onClick={() => handleMoveCard(colIdx, cardIdx, -1)}
                        className="p-0.5 rounded hover:bg-surface-raised disabled:opacity-30 cursor-pointer"
                        title="Mover para coluna anterior"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </motion.button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.86 }}
                        disabled={colIdx === columns.length - 1}
                        onClick={() => handleMoveCard(colIdx, cardIdx, 1)}
                        className="p-0.5 rounded hover:bg-surface-raised disabled:opacity-30 cursor-pointer"
                        title="Mover para próxima coluna"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </motion.button>
                    </div>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.86 }}
                      onClick={() => handleDeleteCard(colIdx, cardIdx)}
                      className="p-0.5 text-content-muted hover:text-danger cursor-pointer"
                      title="Remover card"
                    >
                      <Trash2 className="w-3 h-3" />
                    </motion.button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddCard(colIdx);
            }}
            className="flex items-center gap-1 pt-1 min-w-0"
          >
            <input
              type="text"
              value={draftByCol[colIdx] ?? ""}
              onChange={(e) =>
                setDraftByCol((d) => ({ ...d, [colIdx]: e.target.value }))
              }
              placeholder="+ Card..."
              className="flex-1 min-w-0 w-full h-7 px-2 rounded-lg border border-border bg-surface text-[11px]"
            />
            <button
              type="submit"
              className="h-7 w-7 rounded-lg bg-brand-bg text-white flex items-center justify-center shrink-0 cursor-pointer"
              title="Adicionar card"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      ))}
    </div>
  );
}
