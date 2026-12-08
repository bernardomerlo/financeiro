"use client";

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { ComputedDayRow, DayLineItem } from "@/lib/cashflow-engine";
import { formatBRL, formatFullDate } from "@/lib/format";
import {
  dayHasHoverPreview,
  filterDayItemsByScope,
  type DayPreviewAnchorRect,
  type DayPreviewScope,
} from "./day-preview-utils";

interface DayTransactionsHoverPreviewProps {
  dayRow: ComputedDayRow | null;
  anchorRect: DayPreviewAnchorRect | null;
  scope?: DayPreviewScope;
}

const CARD_WIDTH = 344;
const VIEWPORT_PADDING = 12;

function getItemBadgeMeta(type: DayLineItem["type"]) {
  if (type === "income") {
    return {
      label: "Entrada",
      badgeClass: "bg-success-soft text-success border-success-border",
      amountClass: "text-success",
      sign: "+",
    };
  }
  if (type === "expense_daily") {
    return {
      label: "Diário",
      badgeClass: "bg-warning-soft text-warning border-warning-border",
      amountClass: "text-warning",
      sign: "-",
    };
  }
  return {
    label: "Saída",
    badgeClass: "bg-danger-soft text-danger border-danger-border",
    amountClass: "text-danger",
    sign: "-",
  };
}

function resolveScopedHasSimulation(
  dayRow: ComputedDayRow,
  scope: DayPreviewScope,
  filteredItems: DayLineItem[]
): boolean {
  if (scope === "all" || scope === "balance") {
    return dayRow.hasSimulation;
  }
  if (scope === "income") {
    return (
      dayRow.simulatedIncomeTotal > 0 ||
      filteredItems.some((item) => item.source === "simulation")
    );
  }
  if (scope === "expense_fixed") {
    return filteredItems.some((item) => item.source === "simulation");
  }
  return (
    filteredItems.some((item) => item.source === "simulation") ||
    (dayRow.hasSimulation &&
      dayRow.isDailyOverridden &&
      filteredItems.length === 0)
  );
}

function getHeaderPillMeta(dayRow: ComputedDayRow, scope: DayPreviewScope) {
  switch (scope) {
    case "income":
      return {
        text: `Entrada: +${formatBRL(dayRow.incomeTotal)}`,
        className: "bg-success-soft text-success border border-success-border",
      };
    case "expense_fixed":
      return {
        text: `Saída: -${formatBRL(dayRow.fixedExpenseTotal)}`,
        className: "bg-danger-soft text-danger border border-danger-border",
      };
    case "expense_daily":
      return {
        text: `Diário: ${formatBRL(dayRow.dailyAmount)}`,
        className: "bg-warning-soft text-warning border border-warning-border",
      };
    case "balance":
    case "all":
    default:
      return {
        text: `Saldo: ${formatBRL(dayRow.projectedBalance)}`,
        className: dayRow.liquidity.bgClass,
      };
  }
}

function getFooterMeta(
  dayRow: ComputedDayRow,
  scope: DayPreviewScope,
  filteredCount: number
) {
  switch (scope) {
    case "balance":
      return {
        left: `${dayRow.items.length} ${
          dayRow.items.length === 1 ? "lançamento" : "lançamentos"
        } no dia`,
        right: "Passe na data para listar tudo",
      };
    case "income":
      return {
        left: `${filteredCount} ${
          filteredCount === 1 ? "entrada" : "entradas"
        } no dia`,
        right: "Clique para editar",
      };
    case "expense_fixed":
      return {
        left: `${filteredCount} ${
          filteredCount === 1 ? "saída" : "saídas"
        } no dia`,
        right: "Clique para editar",
      };
    case "expense_daily":
      return {
        left:
          filteredCount > 0
            ? `${filteredCount} ${
                filteredCount === 1
                  ? "lançamento diário"
                  : "lançamentos diários"
              }`
            : dayRow.isDailyOverridden
            ? "Diário ajustado"
            : "Nota do dia",
        right: `(${
          dayRow.isDailyOverridden ? "ajustado" : "meta"
        }) • Clique para editar`,
      };
    case "all":
    default:
      return {
        left: `${filteredCount} ${
          filteredCount === 1 ? "lançamento" : "lançamentos"
        } no dia`,
        right: "Clique na data para editar",
      };
  }
}

export function DayTransactionsHoverPreview({
  dayRow,
  anchorRect,
  scope = "all",
}: DayTransactionsHoverPreviewProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>({
    left: anchorRect ? anchorRect.right + 10 : 12,
    top: anchorRect ? anchorRect.top : 12,
  });

  const isVisible = Boolean(
    dayRow && anchorRect && dayHasHoverPreview(dayRow, scope)
  );

  const filteredItems = useMemo(
    () => (dayRow ? filterDayItemsByScope(dayRow.items, scope) : []),
    [dayRow, scope]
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
  }, [isVisible, anchorRect, dayRow?.date, scope, filteredItems.length]);

  if (!isVisible || !dayRow) return null;

  const hasSimulation = resolveScopedHasSimulation(dayRow, scope, filteredItems);
  const headerPill = getHeaderPillMeta(dayRow, scope);
  const footerMeta = getFooterMeta(dayRow, scope, filteredItems.length);
  const showTotalsStrip = scope === "all" || scope === "balance";

  const dailyNoteText = dayRow.dailyNote?.trim() ?? "";
  const showDailyNote =
    Boolean(dailyNoteText) &&
    (scope === "all" || scope === "balance" || scope === "expense_daily");
  const showItemsList = scope !== "balance" && filteredItems.length > 0;
  const showManualDailyFallback =
    (scope === "all" || scope === "expense_daily") &&
    filteredItems.length === 0 &&
    dayRow.isDailyOverridden &&
    dayRow.dailyAmount > 0;
  const showIncomeTotalFallback =
    scope === "income" && filteredItems.length === 0 && dayRow.incomeTotal > 0;
  const showFixedTotalFallback =
    scope === "expense_fixed" &&
    filteredItems.length === 0 &&
    dayRow.fixedExpenseTotal > 0;
  const hasBodyContent =
    showItemsList ||
    showManualDailyFallback ||
    showIncomeTotalFallback ||
    showFixedTotalFallback ||
    showDailyNote;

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
      className="fixed z-50 pointer-events-none max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] overflow-hidden bg-surface-glass backdrop-blur-md rounded-xl border border-brand/40 shadow-2xl flex flex-col"
    >
      {/* Header: Data & Métrica Principal do Escopo */}
      <div className="px-3 py-2 bg-surface-raised border-b border-border flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs font-extrabold text-content truncate">
            {formatFullDate(dayRow.date)}
          </span>
          {dayRow.isToday && (
            <span className="px-1.5 py-0.2 rounded bg-brand-strong-bg text-white text-[9.5px] font-bold">
              HOJE
            </span>
          )}
          {hasSimulation && (
            <span className="px-1.5 py-0.2 rounded bg-warning-soft border border-warning-border text-warning text-[9.5px] font-bold">
              Simulação
            </span>
          )}
        </div>

        <span
          className={`px-2 py-0.5 rounded text-[11px] font-extrabold tabular-nums shrink-0 ${headerPill.className}`}
        >
          {headerPill.text}
        </span>
      </div>

      {/* Compact Numeric Totals Strip (only for full day / balance composition) */}
      {showTotalsStrip && (
        <div className="px-3 py-1.5 bg-surface-soft border-b border-border-soft flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums">
          {dayRow.incomeTotal > 0 && (
            <span className="font-bold text-success">
              Entr: +{formatBRL(dayRow.incomeTotal)}
            </span>
          )}
          {dayRow.fixedExpenseTotal > 0 && (
            <span className="font-bold text-danger">
              Saída: -{formatBRL(dayRow.fixedExpenseTotal)}
            </span>
          )}
          <span className="font-semibold text-content-muted">
            Diário:{" "}
            <strong className="text-content">
              {formatBRL(dayRow.dailyAmount)}
            </strong>{" "}
            <span className="text-[10px]">
              ({dayRow.isDailyOverridden ? "ajustado" : "meta"})
            </span>
          </span>
        </div>
      )}

      {/* Scoped Items / Fallback / Notes */}
      {hasBodyContent && (
        <div className="px-3 py-2 space-y-1.5 overflow-hidden">
          {showItemsList && (
            <div className="divide-y divide-[#eff3f0]">
              {filteredItems.map((item) => {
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
                      <span className="font-semibold text-content truncate">
                        {item.title}
                        {item.installmentLabel
                          ? ` (${item.installmentLabel})`
                          : ""}
                      </span>
                      {item.category && (
                        <span className="px-1 py-0.2 rounded bg-surface-raised text-content-muted text-[9.5px] font-semibold shrink-0">
                          {item.category}
                        </span>
                      )}
                      {item.source === "recurring" && (
                        <span className="px-1 py-0.2 rounded bg-success-soft text-success text-[9px] font-bold shrink-0">
                          Fixo
                        </span>
                      )}
                      {item.source === "simulation" && (
                        <span className="px-1 py-0.2 rounded bg-warning-soft text-warning text-[9px] font-bold shrink-0">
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
          )}

          {showManualDailyFallback && (
            <div className="text-[11px] text-content-muted">
              Diário ajustado manualmente para{" "}
              <strong className="text-content">
                {formatBRL(dayRow.dailyAmount)}
              </strong>{" "}
              (meta padrão {formatBRL(dayRow.dailyTarget)}).
            </div>
          )}

          {showIncomeTotalFallback && (
            <div className="text-[11px] text-content-muted">
              Total de entradas no dia:{" "}
              <strong className="text-success">
                +{formatBRL(dayRow.incomeTotal)}
              </strong>
              .
            </div>
          )}

          {showFixedTotalFallback && (
            <div className="text-[11px] text-content-muted">
              Total de saídas no dia:{" "}
              <strong className="text-danger">
                -{formatBRL(dayRow.fixedExpenseTotal)}
              </strong>
              .
            </div>
          )}

          {showDailyNote && (
            <div className="px-2 py-1 rounded-lg bg-warning-soft border border-[#f3deb3] text-[10.5px] text-[#6d4c00]">
              Nota: {dailyNoteText}
            </div>
          )}
        </div>
      )}

      {/* Footer Hint */}
      <div className="px-3 py-1 bg-surface-soft border-t border-border-soft flex items-center justify-between text-[10px] text-content-muted">
        <span>{footerMeta.left}</span>
        <span>{footerMeta.right}</span>
      </div>
    </motion.div>
  );
}
