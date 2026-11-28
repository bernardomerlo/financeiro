"use client";

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { ComputedDayRow, DayLineItem } from "@/lib/cashflow-engine";
import { formatBRL, formatFullDate } from "@/lib/format";
import {
  dayHasHoverPreview,
  sortDayItemsForPreview,
  type DayPreviewAnchorRect,
} from "./day-preview-utils";

interface DayTransactionsHoverPreviewProps {
  dayRow: ComputedDayRow | null;
  anchorRect: DayPreviewAnchorRect | null;
}

const CARD_WIDTH = 344;
const VIEWPORT_PADDING = 12;

function getItemBadgeMeta(type: DayLineItem["type"]) {
  if (type === "income") {
    return {
      label: "Entrada",
      badgeClass: "bg-[#e8f5e9] text-[#1b5e20] border-[#a5d6a7]",
      amountClass: "text-[#1b5e20]",
      sign: "+",
    };
  }
  if (type === "expense_daily") {
    return {
      label: "Diário",
      badgeClass: "bg-[#fff3cd] text-[#7c5800] border-[#ffe69c]",
      amountClass: "text-[#7c5800]",
      sign: "-",
    };
  }
  return {
    label: "Saída",
    badgeClass: "bg-[#ffebee] text-[#9e1c1c] border-[#ef9a9a]",
    amountClass: "text-[#9e1c1c]",
    sign: "-",
  };
}

export function DayTransactionsHoverPreview({
  dayRow,
  anchorRect,
}: DayTransactionsHoverPreviewProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>({
    left: anchorRect ? anchorRect.right + 10 : 12,
    top: anchorRect ? anchorRect.top : 12,
  });

  const isVisible = Boolean(dayRow && anchorRect && dayHasHoverPreview(dayRow));

  const sortedItems = useMemo(
    () => (dayRow ? sortDayItemsForPreview(dayRow.items) : []),
    [dayRow]
  );

  useLayoutEffect(() => {
    if (!isVisible || !anchorRect || typeof window === "undefined") return;

    const cardWidth = Math.min(CARD_WIDTH, window.innerWidth - VIEWPORT_PADDING * 2);
    const fitsRight =
      anchorRect.right + 10 + cardWidth <= window.innerWidth - VIEWPORT_PADDING;
    const rawLeft = fitsRight
      ? anchorRect.right + 10
      : anchorRect.left - cardWidth - 10;
    const clampedLeft = Math.max(
      VIEWPORT_PADDING,
      Math.min(rawLeft, window.innerWidth - cardWidth - VIEWPORT_PADDING)
    );

    const cardHeight = cardRef.current?.offsetHeight ?? 240;
    const maxTop = Math.max(
      VIEWPORT_PADDING,
      window.innerHeight - cardHeight - VIEWPORT_PADDING
    );
    const clampedTop = Math.max(
      VIEWPORT_PADDING,
      Math.min(anchorRect.top - 10, maxTop)
    );

    setPosition({ left: clampedLeft, top: clampedTop });
  }, [isVisible, anchorRect, dayRow?.date, sortedItems.length]);

  if (!isVisible || !dayRow) return null;

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, scale: 0.96, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: 4 }}
      transition={{ duration: 0.11, ease: "easeOut" }}
      style={{
        left: position.left,
        top: position.top,
        width: `${CARD_WIDTH}px`,
      }}
      className="fixed z-50 pointer-events-none max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] overflow-hidden bg-white/98 backdrop-blur-md rounded-xl border border-[#2d6a3e]/40 shadow-2xl flex flex-col"
    >
      {/* Header: Data & Saldo do Dia */}
      <div className="px-3 py-2 bg-[#eff3f0] border-b border-[#d8e0da] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs font-extrabold text-[#141f17] truncate">
            {formatFullDate(dayRow.date)}
          </span>
          {dayRow.isToday && (
            <span className="px-1.5 py-0.2 rounded bg-[#1b5e20] text-white text-[9.5px] font-bold">
              HOJE
            </span>
          )}
          {dayRow.hasSimulation && (
            <span className="px-1.5 py-0.2 rounded bg-[#fdf6e2] border border-[#d9c27e] text-[#7c5800] text-[9.5px] font-bold">
              Simulação
            </span>
          )}
        </div>

        <span
          className={`px-2 py-0.5 rounded text-[11px] font-extrabold tabular-nums shrink-0 ${dayRow.liquidity.bgClass}`}
        >
          Saldo: {formatBRL(dayRow.projectedBalance)}
        </span>
      </div>

      {/* Compact Numeric Totals Strip */}
      <div className="px-3 py-1.5 bg-[#f8faf8] border-b border-[#e4ebe6] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums">
        {dayRow.incomeTotal > 0 && (
          <span className="font-bold text-[#1b5e20]">
            Entr: +{formatBRL(dayRow.incomeTotal)}
          </span>
        )}
        {dayRow.fixedExpenseTotal > 0 && (
          <span className="font-bold text-[#9e1c1c]">
            Saída: -{formatBRL(dayRow.fixedExpenseTotal)}
          </span>
        )}
        <span className="font-semibold text-[#526657]">
          Diário:{" "}
          <strong className="text-[#141f17]">
            {formatBRL(dayRow.dailyAmount)}
          </strong>{" "}
          <span className="text-[10px]">
            ({dayRow.isDailyOverridden ? "ajustado" : "meta"})
          </span>
        </span>
      </div>

      {/* All Items of the Day */}
      <div className="px-3 py-2 space-y-1.5 overflow-hidden">
        {sortedItems.length > 0 ? (
          <div className="divide-y divide-[#eff3f0]">
            {sortedItems.map((item) => {
              const meta = getItemBadgeMeta(item.type);
              return (
                <div
                  key={item.id}
                  className="py-1 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-[11px]"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span
                      className={`px-1.5 py-0.2 rounded border text-[9px] font-bold uppercase shrink-0 ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    <span className="font-semibold text-[#141f17] truncate">
                      {item.title}
                      {item.installmentLabel
                        ? ` (${item.installmentLabel})`
                        : ""}
                    </span>
                    {item.category && (
                      <span className="px-1 py-0.2 rounded bg-[#eff3f0] text-[#4e6153] text-[9.5px] font-semibold shrink-0">
                        {item.category}
                      </span>
                    )}
                    {item.source === "recurring" && (
                      <span className="px-1 py-0.2 rounded bg-[#e8f5e9] text-[#1b5e20] text-[9px] font-bold shrink-0">
                        Fixo
                      </span>
                    )}
                    {item.source === "simulation" && (
                      <span className="px-1 py-0.2 rounded bg-[#fdf6e2] text-[#7c5800] text-[9px] font-bold shrink-0">
                        Sim
                      </span>
                    )}
                  </div>

                  <span
                    className={`font-extrabold tabular-nums shrink-0 ${meta.amountClass}`}
                  >
                    {meta.sign} {formatBRL(item.amount)}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-[11px] text-[#4e6153]">
            Diário ajustado manualmente para{" "}
            <strong className="text-[#141f17]">
              {formatBRL(dayRow.dailyAmount)}
            </strong>{" "}
            (meta padrão {formatBRL(dayRow.dailyTarget)}).
          </div>
        )}

        {dayRow.dailyNote?.trim() && (
          <div className="px-2 py-1 rounded-lg bg-[#fffaf0] border border-[#f3deb3] text-[10.5px] text-[#6d4c00]">
            Nota: {dayRow.dailyNote.trim()}
          </div>
        )}
      </div>

      {/* Footer Hint */}
      <div className="px-3 py-1 bg-[#f8faf8] border-t border-[#e4ebe6] flex items-center justify-between text-[10px] text-[#526657]">
        <span>
          {sortedItems.length}{" "}
          {sortedItems.length === 1 ? "lançamento" : "lançamentos"} no dia
        </span>
        <span>Clique na data para editar</span>
      </div>
    </motion.div>
  );
}
