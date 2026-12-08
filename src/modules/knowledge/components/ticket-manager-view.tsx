"use client";

import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  BarChart2,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Folder,
  FolderOpen,
  LayoutGrid,
  Plus,
  Search,
  Table as TableIcon,
} from "lucide-react";
import type { TicketSlaConfig } from "@/core/bi/config";
import { NavLink } from "@/core/components/nav-link";
import { SegmentedTabs } from "@/core/components/segmented-tabs";
import { TicketFlowV2Panel } from "./ticket-flow-v2-panel";
import {
  EASE_FLUID,
  SPRING_GENTLE,
  SPRING_SNAPPY,
  TabPill,
} from "@/core/components/motion-primitives";
import {
  TICKET_STAGES,
  TICKET_STAGE_ORDER,
  computeTicketAnalytics,
  diffDaysExclusive,
  diffDaysInclusive,
  type EnrichedTicket,
  type TicketStage,
} from "@/modules/knowledge/ticket-lifecycle";

type ManagerViewType = "kanban" | "gantt" | "table" | "calendar" | "analytics";
type GanttScale = "day" | "week";

interface TicketManagerViewProps {
  tickets: EnrichedTicket[];
  todayIso: string;
  initialSlaConfig?: TicketSlaConfig;
  onTransitionStatus: (ticketId: string, nextStage: TicketStage) => Promise<void> | void;
  onOpenNewTicket: (defaultStage?: TicketStage) => void;
}

function addDaysIso(iso: string, days: number): string {
  const dt = new Date(`${iso}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function formatBrShort(iso: string): string {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}`;
}

export function TicketManagerView({
  tickets,
  todayIso,
  initialSlaConfig,
  onTransitionStatus,
  onOpenNewTicket,
}: TicketManagerViewProps) {
  const [activeView, setActiveView] = useState<ManagerViewType>("kanban");
  const [ganttScale, setGanttScale] = useState<GanttScale>("day");
  const [showSegments, setShowSegments] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [systemFilter, setSystemFilter] = useState("all");
  const [showDone, setShowDone] = useState(true);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<TicketStage | null>(null);
  const [collapsedSystems, setCollapsedSystems] = useState<Set<string>>(
    () => new Set()
  );
  const [sortCol, setSortCol] = useState<
    "title" | "status" | "start" | "duration" | "rework"
  >("start");
  const [sortAsc, setSortAsc] = useState(false);
  const [calMonth, setCalMonth] = useState(() => todayIso.slice(0, 7));

  const systemsList = useMemo(() => {
    const set = new Set<string>();
    for (const t of tickets) {
      if (t.systemLabel) set.add(t.systemLabel);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (!showDone && t.stage === "done") return false;
      if (systemFilter !== "all" && t.systemLabel !== systemFilter) return false;
      if (q) {
        const hit =
          t.note.title.toLowerCase().includes(q) ||
          t.systemLabel.toLowerCase().includes(q) ||
          t.note.excerpt.toLowerCase().includes(q) ||
          t.note.tags.some((tag) => tag.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [tickets, showDone, systemFilter, searchQuery]);

  const analytics = useMemo(
    () => computeTicketAnalytics(filteredTickets),
    [filteredTickets]
  );

  // Gantt columns & grouped hierarchy
  const ganttData = useMemo(() => {
    if (filteredTickets.length === 0) return null;
    let minIso = todayIso;
    let maxIso = todayIso;
    for (const t of filteredTickets) {
      if (t.startDate < minIso) minIso = t.startDate;
      if (t.endDate > maxIso) maxIso = t.endDate;
    }
    const startWindow = addDaysIso(minIso, -4);
    const endWindow = addDaysIso(maxIso, 7);
    const colWidth = ganttScale === "day" ? 30 : 14;
    const totalDays = diffDaysInclusive(startWindow, endWindow);
    const days: Array<{ iso: string; dayNum: string; monthLabel: string; isToday: boolean; isWeekend: boolean }> = [];

    for (let i = 0; i < totalDays; i++) {
      const iso = addDaysIso(startWindow, i);
      const dt = new Date(`${iso}T12:00:00Z`);
      const wd = dt.getUTCDay();
      const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
      days.push({
        iso,
        dayNum: iso.slice(8, 10),
        monthLabel: `${monthNames[dt.getUTCMonth()]} ${iso.slice(2, 4)}`,
        isToday: iso === todayIso,
        isWeekend: wd === 0 || wd === 6,
      });
    }

    // Group by systemLabel, keeping BG -> child TK order
    const bySystem = new Map<string, EnrichedTicket[]>();
    for (const t of filteredTickets) {
      const grp = t.systemLabel || "Geral";
      const arr = bySystem.get(grp) ?? [];
      arr.push(t);
      bySystem.set(grp, arr);
    }

    const orderedGroups: Array<{
      system: string;
      rows: Array<{ ticket: EnrichedTicket; isChild: boolean }>;
    }> = [];

    for (const [system, list] of Array.from(bySystem.entries()).sort((a, b) =>
      a[0].localeCompare(b[0], "pt-BR")
    )) {
      const seen = new Set<string>();
      const rows: Array<{ ticket: EnrichedTicket; isChild: boolean }> = [];
      const bgs = list
        .filter((t) => t.kind === "bg" || t.childRefs.length > 0)
        .sort((a, b) => a.startDate.localeCompare(b.startDate));

      for (const bg of bgs) {
        if (!seen.has(bg.note.id)) {
          seen.add(bg.note.id);
          rows.push({ ticket: bg, isChild: false });
        }
        const children = list.filter((c) => c.parentBgId === bg.note.id);
        for (const ch of children) {
          if (!seen.has(ch.note.id)) {
            seen.add(ch.note.id);
            rows.push({ ticket: ch, isChild: true });
          }
        }
      }

      for (const rest of list.sort((a, b) =>
        b.startDate.localeCompare(a.startDate)
      )) {
        if (!seen.has(rest.note.id)) {
          seen.add(rest.note.id);
          rows.push({ ticket: rest, isChild: Boolean(rest.parentBgId) });
        }
      }

      orderedGroups.push({ system, rows });
    }

    return {
      startWindow,
      endWindow,
      colWidth,
      totalWidth: days.length * colWidth,
      days,
      orderedGroups,
    };
  }, [filteredTickets, ganttScale, todayIso]);

  // Sorted tickets for Table View
  const sortedTableTickets = useMemo(() => {
    const arr = [...filteredTickets];
    arr.sort((a, b) => {
      let cmp = 0;
      if (sortCol === "title") cmp = a.note.title.localeCompare(b.note.title, "pt-BR");
      else if (sortCol === "status") cmp = a.stage.localeCompare(b.stage);
      else if (sortCol === "start") cmp = a.startDate.localeCompare(b.startDate);
      else if (sortCol === "duration") cmp = a.totalLeadTimeDays - b.totalLeadTimeDays;
      else if (sortCol === "rework") cmp = a.reworkCount - b.reworkCount;
      return sortAsc ? cmp : -cmp;
    });
    return arr;
  }, [filteredTickets, sortCol, sortAsc]);

  // Monthly calendar matrix
  const calendarWeeks = useMemo(() => {
    const [yStr, mStr] = calMonth.split("-");
    const year = Number(yStr);
    const month = Number(mStr);
    const firstDt = new Date(Date.UTC(year, month - 1, 1, 12, 0, 0));
    const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const startPad = firstDt.getUTCDay();
    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startPad; i++) cells.push({ iso: null, dayNum: null });
    for (let d = 1; d <= totalDays; d++) {
      cells.push({
        iso: `${calMonth}-${String(d).padStart(2, "0")}`,
        dayNum: d,
      });
    }
    while (cells.length % 7 !== 0) cells.push({ iso: null, dayNum: null });
    const weeks: typeof cells[] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return weeks;
  }, [calMonth]);

  const shiftCalMonth = (delta: number) => {
    const [y, m] = calMonth.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1, 12, 0, 0));
    setCalMonth(dt.toISOString().slice(0, 7));
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-surface rounded-2xl border border-border p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3 min-w-0 max-w-full">
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <SegmentedTabs<ManagerViewType>
            size="sm"
            desktopWrap
            value={activeView}
            onChange={setActiveView}
            ariaLabel="Visualizações de Chamados"
            layoutId="ticket-view-pill"
            className="max-w-full"
            tabs={[
              {
                id: "kanban",
                label: "Kanban",
                icon: <LayoutGrid className="w-3.5 h-3.5" />,
              },
              {
                id: "gantt",
                label: "Gantt",
                icon: <BarChart2 className="w-3.5 h-3.5" />,
              },
              {
                id: "table",
                label: "Tabela",
                icon: <TableIcon className="w-3.5 h-3.5" />,
              },
              {
                id: "calendar",
                label: "Calendário",
                icon: <CalendarIcon className="w-3.5 h-3.5" />,
              },
              {
                id: "analytics",
                label: "Flow & Métricas",
                icon: <Activity className="w-3.5 h-3.5" />,
              },
            ]}
          />

          {activeView === "gantt" && (
            <div className="flex items-center gap-1.5">
              <div className="flex items-center bg-surface-raised p-0.5 rounded-lg border border-border">
                {(["day", "week"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setGanttScale(s)}
                    className={`relative px-2 py-1 rounded text-[11px] font-bold cursor-pointer transition-colors ${
                      ganttScale === s ? "text-content" : "text-content-muted"
                    }`}
                  >
                    {ganttScale === s && (
                      <TabPill
                        layoutId="ticket-gantt-scale-pill"
                        className="absolute inset-0 rounded bg-surface shadow-2xs"
                      />
                    )}
                    <span className="relative z-10">
                      {s === "day" ? "Dia" : "Semana"}
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowSegments((v) => !v)}
                className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  showSegments
                    ? "bg-success-soft border-success-border text-success"
                    : "bg-surface-soft border-border text-content-muted"
                }`}
              >
                Segmentos #History
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-content-muted absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar chamado..."
              className="w-full h-8 pl-8 pr-2.5 rounded-xl border border-border bg-surface-soft text-xs focus:outline-none focus:bg-surface focus:border-brand"
            />
          </div>

          <select
            value={systemFilter}
            onChange={(e) => setSystemFilter(e.target.value)}
            className="h-8 max-w-full min-w-0 px-2.5 rounded-xl border border-border bg-surface text-xs font-semibold text-content"
          >
            <option value="all">Todos sistemas</option>
            {systemsList.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <label className="h-8 px-2.5 rounded-xl border border-border bg-surface-soft flex items-center gap-1.5 text-xs font-semibold text-content-muted cursor-pointer">
            <input
              type="checkbox"
              checked={showDone}
              onChange={(e) => setShowDone(e.target.checked)}
              className="accent-[#2d6a3e]"
            />
            <span>Concluídos</span>
          </label>

          <button
            type="button"
            onClick={() => onOpenNewTicket("todo")}
            className="h-8 px-3 rounded-xl bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo Chamado</span>
          </button>
        </div>
      </div>

      <AnimatePresence mode="wait">
      {/* VIEW 1: KANBAN BOARD (Drag & Drop + 1-Click Stage Advance) */}
      {activeView === "kanban" && (
        <motion.div
          key="ticket-view-kanban"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: EASE_FLUID }}
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5"
        >
          {TICKET_STAGE_ORDER.map((stageId, stageIdx) => {
            const meta = TICKET_STAGES[stageId];
            const colTickets = filteredTickets.filter((t) => t.stage === stageId);
            const isOver = dragOverStage === stageId;

            return (
              <div
                key={stageId}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverStage(stageId);
                }}
                onDragLeave={() => setDragOverStage(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverStage(null);
                  const id = e.dataTransfer.getData("text/plain") || draggedId;
                  setDraggedId(null);
                  if (id) {
                    const found = tickets.find((t) => t.note.id === id);
                    if (found && found.stage !== stageId) {
                      void onTransitionStatus(id, stageId);
                    }
                  }
                }}
                className={`rounded-2xl border p-3 flex flex-col gap-2.5 min-h-[420px] transition-colors ${
                  isOver
                    ? "bg-success-soft/70 border-brand"
                    : "bg-surface-soft border-border"
                }`}
              >
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
                      {meta.shortLabel}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-surface border border-border text-[10px] font-bold text-content-muted tabular-nums">
                      {colTickets.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenNewTicket(stageId)}
                    title={`Criar chamado em ${meta.shortLabel}`}
                    className="w-6 h-6 rounded-lg hover:bg-surface border border-transparent hover:border-border text-content-muted flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2 flex-1">
                  {colTickets.map((t) => {
                    const nextStage = TICKET_STAGE_ORDER[stageIdx + 1];
                    return (
                      <motion.div
                        key={t.note.id}
                        layout="position"
                        transition={SPRING_GENTLE}
                      >
                        <div
                          draggable
                          onDragStart={(e) => {
                            setDraggedId(t.note.id);
                            e.dataTransfer.setData("text/plain", t.note.id);
                            e.dataTransfer.effectAllowed = "move";
                          }}
                          onDragEnd={() => {
                            setDraggedId(null);
                            setDragOverStage(null);
                          }}
                          className="bg-surface rounded-xl border border-border hover:border-brand p-3 shadow-2xs space-y-2 cursor-grab active:cursor-grabbing"
                        >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-1.5 py-0.2 rounded bg-surface-raised border border-border text-[9.5px] font-extrabold uppercase text-content-muted">
                                {t.kind}
                              </span>
                              <NavLink
                                href={`/notas/${t.note.slug}`}
                                className="text-xs font-extrabold text-content hover:text-brand hover:underline"
                              >
                                <span>{t.note.title}</span>
                              </NavLink>
                            </div>
                            <div className="text-[11px] font-semibold text-content-muted truncate mt-0.5">
                              {t.systemLabel}
                            </div>
                          </div>

                          {t.note.properties.externalUrl && (
                            <a
                              href={t.note.properties.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Abrir no Azure / CSS"
                              className="p-1 rounded-md hover:bg-surface-raised text-info shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>

                        {t.note.excerpt && (
                          <p className="text-[11px] text-content-muted line-clamp-2 leading-relaxed">
                            {t.note.excerpt}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-content-muted tabular-nums">
                          <span className="px-1.5 py-0.5 rounded bg-surface-soft border border-border-soft">
                            📅 {formatBrShort(t.startDate)}
                            {t.stage === "done" ? ` → ${formatBrShort(t.endDate)}` : ""}
                          </span>
                          {t.stage !== "done" && (
                            <span className="px-1.5 py-0.5 rounded bg-warning-soft/70 border border-warning-border font-bold text-warning">
                              ⏳ {t.currentStatusDays}d em {meta.shortLabel}
                            </span>
                          )}
                          {t.reworkCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-red-50 border border-red-200 font-bold text-red-700">
                              ⚡ {t.reworkCount}x retrabalho
                            </span>
                          )}
                        </div>

                        {/* Mini History Chips */}
                        {t.history.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-border-soft">
                            {t.history.slice(-4).map((h, i) => (
                              <React.Fragment key={`${h.date}_${i}`}>
                                {i > 0 && (
                                  <span className="text-[9px] text-content-subtle">→</span>
                                )}
                                <span
                                  className="px-1.5 py-0.2 rounded text-[9px] font-bold text-white"
                                  style={{
                                    backgroundColor: TICKET_STAGES[h.stage].color,
                                  }}
                                  title={`${h.date}: ${h.rawStatus}`}
                                >
                                  {TICKET_STAGES[h.stage].shortLabel}
                                </span>
                              </React.Fragment>
                            ))}
                          </div>
                        )}

                        {/* 1-Click Stage Buttons */}
                        <div className="flex flex-wrap items-center justify-between gap-1 pt-1.5 border-t border-border-soft">
                          <div className="flex flex-wrap items-center gap-1">
                            {TICKET_STAGE_ORDER.map((s) => (
                              <button
                                key={s}
                                type="button"
                                disabled={t.stage === s}
                                onClick={() => void onTransitionStatus(t.note.id, s)}
                                className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold cursor-pointer transition-colors ${
                                  t.stage === s
                                    ? "text-white cursor-default"
                                    : "bg-app hover:bg-surface-raised text-content-muted"
                                }`}
                                style={
                                  t.stage === s
                                    ? { backgroundColor: TICKET_STAGES[s].color }
                                    : undefined
                                }
                              >
                                {TICKET_STAGES[s].shortLabel}
                              </button>
                            ))}
                          </div>
                          {nextStage && (
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.94 }}
                              transition={SPRING_SNAPPY}
                              onClick={() =>
                                void onTransitionStatus(t.note.id, nextStage)
                              }
                              title={`Avançar para ${TICKET_STAGES[nextStage].shortLabel}`}
                              className="px-1.5 py-0.5 rounded bg-success-soft hover:bg-success-soft text-success text-[10px] font-bold flex items-center gap-0.5 cursor-pointer"
                            >
                              <span>Avançar</span>
                              <ArrowRight className="w-2.5 h-2.5" />
                            </motion.button>
                          )}
                        </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </motion.div>
      )}

      {/* VIEW 2: GANTT TIMELINE */}
      {activeView === "gantt" && (
        <motion.div
          key="ticket-view-gantt"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: EASE_FLUID }}
          className="bg-surface rounded-2xl border border-border overflow-hidden shadow-2xs"
        >
          {!ganttData ? (
            <div className="p-10 text-center text-xs text-content-muted">
              Nenhum chamado encontrado para exibir no Gantt.
            </div>
          ) : (
            <div className="flex flex-col lg:flex-row">
              {/* Left Table */}
              <div className="lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-r border-border">
                <div className="h-12 px-3 bg-surface-soft border-b border-border flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-content-muted">
                  <span>Sistema / Chamado</span>
                  <span>Status</span>
                </div>
                <div>
                  {ganttData.orderedGroups.map((grp) => {
                    const isCollapsed = collapsedSystems.has(grp.system);
                    return (
                      <React.Fragment key={grp.system}>
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedSystems((prev) => {
                              const next = new Set(prev);
                              if (next.has(grp.system)) next.delete(grp.system);
                              else next.add(grp.system);
                              return next;
                            })
                          }
                          className="w-full h-9 px-3 bg-app border-b border-border-soft flex items-center justify-between text-xs font-extrabold text-content hover:bg-surface-raised cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5 text-content-muted" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-content-muted" />
                            )}
                            {isCollapsed ? (
                              <Folder className="w-3.5 h-3.5 text-brand" />
                            ) : (
                              <FolderOpen className="w-3.5 h-3.5 text-brand" />
                            )}
                            <span className="truncate">{grp.system}</span>
                          </span>
                          <span className="text-[10px] font-bold text-content-muted">
                            {grp.rows.length}
                          </span>
                        </button>

                        {!isCollapsed &&
                          grp.rows.map(({ ticket, isChild }) => (
                            <div
                              key={ticket.note.id}
                              className="h-10 px-3 border-b border-border-soft flex items-center justify-between gap-2 text-xs hover:bg-surface-soft"
                            >
                              <div
                                className={`min-w-0 flex items-center gap-1 ${
                                  isChild ? "pl-4" : ""
                                }`}
                              >
                                {isChild && (
                                  <span className="text-content-subtle font-mono">└</span>
                                )}
                                <NavLink
                                  href={`/notas/${ticket.note.slug}`}
                                  className="font-bold text-content hover:text-brand hover:underline truncate"
                                >
                                  <span>{ticket.note.title}</span>
                                </NavLink>
                              </div>
                              <select
                                value={ticket.stage}
                                onChange={(e) =>
                                  void onTransitionStatus(
                                    ticket.note.id,
                                    e.target.value as TicketStage
                                  )
                                }
                                className={`h-6 px-1.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                                  TICKET_STAGES[ticket.stage].badgeClass
                                }`}
                              >
                                {TICKET_STAGE_ORDER.map((s) => (
                                  <option key={s} value={s}>
                                    {TICKET_STAGES[s].shortLabel}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ))}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {/* Right Scrollable Timeline */}
              <div className="flex-1 min-w-0 w-full overflow-x-auto thin-scroll">
                <div style={{ width: ganttData.totalWidth }}>
                  {/* Header */}
                  <div className="h-12 bg-surface-soft border-b border-border flex">
                    {ganttData.days.map((d, idx) => (
                      <div
                        key={d.iso}
                        style={{ width: ganttData.colWidth }}
                        className={`shrink-0 border-r border-border-soft flex flex-col items-center justify-center text-[10px] ${
                          d.isToday
                            ? "bg-success-soft font-extrabold text-success"
                            : d.isWeekend
                            ? "bg-app text-content-subtle"
                            : "text-content-muted"
                        }`}
                        title={d.iso}
                      >
                        {(ganttScale === "day" || idx % 7 === 0 || d.dayNum === "01") && (
                          <span>{d.dayNum}</span>
                        )}
                        {d.dayNum === "01" && (
                          <span className="text-[8px] font-bold uppercase">
                            {d.monthLabel.slice(0, 3)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Rows */}
                  <div className="relative">
                    {/* Today Vertical Marker */}
                    {(() => {
                      const todayIdx = ganttData.days.findIndex((d) => d.isToday);
                      if (todayIdx === -1) return null;
                      return (
                        <div
                          style={{
                            left:
                              todayIdx * ganttData.colWidth +
                              ganttData.colWidth / 2,
                          }}
                          className="absolute top-0 bottom-0 w-0.5 bg-red-500/70 z-10 pointer-events-none"
                        />
                      );
                    })()}

                    {ganttData.orderedGroups.map((grp) => {
                      const isCollapsed = collapsedSystems.has(grp.system);
                      return (
                        <React.Fragment key={grp.system}>
                          <div className="h-9 bg-app/70 border-b border-border-soft" />

                          {!isCollapsed &&
                            grp.rows.map(({ ticket }) => {
                              const offsetDays = diffDaysExclusive(
                                ganttData.startWindow,
                                ticket.startDate
                              );
                              const spanDays = diffDaysInclusive(
                                ticket.startDate,
                                ticket.endDate
                              );
                              const leftPx = Math.max(
                                0,
                                offsetDays * ganttData.colWidth
                              );
                              const widthPx = Math.max(
                                ganttData.colWidth,
                                spanDays * ganttData.colWidth
                              );

                              return (
                                <div
                                  key={ticket.note.id}
                                  className="h-10 border-b border-border-soft relative flex items-center"
                                >
                                  <NavLink
                                    href={`/notas/${ticket.note.slug}`}
                                    style={{ left: leftPx, width: widthPx }}
                                    title={`${ticket.note.title} (${ticket.stage}) • ${formatBrShort(
                                      ticket.startDate
                                    )} → ${formatBrShort(ticket.endDate)} • ${
                                      ticket.totalLeadTimeDays
                                    }d`}
                                    className="absolute h-6 rounded-md overflow-hidden border border-black/15 shadow-2xs flex items-center group"
                                  >
                                    {showSegments && ticket.segments.length > 0 ? (
                                      ticket.segments.map((seg, si) => {
                                        const pct = Math.max(
                                          10,
                                          (seg.durationDays /
                                            Math.max(1, ticket.totalLeadTimeDays)) *
                                            100
                                        );
                                        return (
                                          <div
                                            key={si}
                                            style={{
                                              width: `${pct}%`,
                                              backgroundColor: seg.color,
                                            }}
                                            className="h-full border-r border-white/25 last:border-r-0"
                                            title={`${TICKET_STAGES[seg.stage].shortLabel}: ${seg.durationDays}d (${seg.startDate} → ${seg.endDate})`}
                                          />
                                        );
                                      })
                                    ) : (
                                      <div
                                        style={{
                                          width: "100%",
                                          backgroundColor:
                                            TICKET_STAGES[ticket.stage].color,
                                        }}
                                        className="h-full"
                                      />
                                    )}
                                    <span className="absolute left-1.5 right-1.5 text-[10px] font-bold text-white drop-shadow-xs truncate pointer-events-none">
                                      {ticket.note.title}
                                    </span>
                                  </NavLink>
                                </div>
                              );
                            })}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* VIEW 3: TABLE VIEW */}
      {activeView === "table" && (
        <motion.div
          key="ticket-view-table"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: EASE_FLUID }}
          className="bg-surface rounded-2xl border border-border overflow-x-auto shadow-2xs"
        >
          <table className="w-full min-w-[720px] text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface-soft border-b border-border text-[11px] font-extrabold uppercase tracking-wider text-content-muted">
                {[
                  { id: "title", label: "Chamado / Sistema" },
                  { id: "status", label: "Status (1 clique)" },
                  { id: "start", label: "Início" },
                ].map((col) => (
                  <th key={col.id} className="px-3.5 py-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (sortCol === col.id) setSortAsc((v) => !v);
                        else {
                          setSortCol(col.id as typeof sortCol);
                          setSortAsc(true);
                        }
                      }}
                      className="hover:text-content cursor-pointer font-extrabold"
                    >
                      {col.label}
                    </button>
                  </th>
                ))}
                <th className="px-3.5 py-2.5">Conclusão</th>
                <th className="px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (sortCol === "duration") setSortAsc((v) => !v);
                      else {
                        setSortCol("duration");
                        setSortAsc(false);
                      }
                    }}
                    className="hover:text-content cursor-pointer font-extrabold"
                  >
                    Duração
                  </button>
                </th>
                <th className="px-3.5 py-2.5">Fluxo (# History)</th>
                <th className="px-3.5 py-2.5 text-right">Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff3f0]">
              {sortedTableTickets.map((t) => (
                <tr key={t.note.id} className="hover:bg-surface-soft">
                  <td className="px-3.5 py-2.5">
                    <NavLink
                      href={`/notas/${t.note.slug}`}
                      className="font-extrabold text-content hover:text-brand hover:underline block"
                    >
                      <span>{t.note.title}</span>
                    </NavLink>
                    <span className="text-[11px] text-content-muted">
                      {t.systemLabel}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="flex items-center gap-1">
                      {TICKET_STAGE_ORDER.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void onTransitionStatus(t.note.id, s)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer transition-colors ${
                            t.stage === s
                              ? "text-white border-transparent"
                              : "bg-surface border-border text-content-muted hover:bg-surface-raised"
                          }`}
                          style={
                            t.stage === s
                              ? { backgroundColor: TICKET_STAGES[s].color }
                              : undefined
                          }
                        >
                          {TICKET_STAGES[s].shortLabel}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 tabular-nums text-content-muted">
                    {t.startDate}
                  </td>
                  <td className="px-3.5 py-2.5 tabular-nums text-content-muted">
                    {t.stage === "done" ? t.endDate : "—"}
                  </td>
                  <td className="px-3.5 py-2.5 tabular-nums font-bold">
                    {t.totalLeadTimeDays}d
                  </td>
                  <td className="px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {t.history.length === 0 ? (
                        <span className="text-[11px] text-content-subtle">
                          Sem histórico ainda
                        </span>
                      ) : (
                        t.history.map((h, i) => (
                          <React.Fragment key={i}>
                            {i > 0 && (
                              <span className="text-[10px] text-content-subtle">→</span>
                            )}
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                              style={{
                                backgroundColor: TICKET_STAGES[h.stage].color,
                              }}
                            >
                              {TICKET_STAGES[h.stage].shortLabel} ({formatBrShort(h.date)})
                            </span>
                          </React.Fragment>
                        ))
                      )}
                      {t.reworkCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-[10px] font-bold text-red-700">
                          ⚡ {t.reworkCount}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    {t.note.properties.externalUrl && (
                      <a
                        href={t.note.properties.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-info font-semibold hover:underline"
                      >
                        <span>Abrir</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </motion.div>
      )}

      {/* VIEW 4: CALENDAR VIEW */}
      {activeView === "calendar" && (
        <motion.div
          key="ticket-view-calendar"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: EASE_FLUID }}
          className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftCalMonth(-1)}
                className="w-8 h-8 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCalMonth(todayIso.slice(0, 7))}
                className="h-8 px-3 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-xs font-bold cursor-pointer"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() => shiftCalMonth(1)}
                className="w-8 h-8 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <h3 className="text-sm font-extrabold text-content tabular-nums">
              {calMonth}
            </h3>
          </div>

          <div className="overflow-x-auto thin-scroll -mx-1 px-1">
            <div className="min-w-[540px] sm:min-w-0 space-y-1.5">
              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-content-muted">
                {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((w) => (
                  <div key={w} className="py-1">
                    {w}
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                {calendarWeeks.map((week, wi) => (
                  <div key={wi} className="grid grid-cols-7 gap-1.5">
                    {week.map((cell, ci) => {
                      if (!cell.iso) {
                        return (
                          <div
                            key={ci}
                            className="min-h-[96px] rounded-xl bg-surface-soft/50 border border-border-soft"
                          />
                        );
                      }
                      const dayTickets = filteredTickets.filter(
                        (t) => t.startDate <= cell.iso! && cell.iso! <= t.endDate
                      );
                      const isToday = cell.iso === todayIso;
                      return (
                        <div
                          key={cell.iso}
                          className={`min-h-[96px] min-w-0 overflow-hidden rounded-xl border p-1.5 flex flex-col gap-1 ${
                            isToday
                              ? "border-brand bg-success-soft/35"
                              : "border-border-soft bg-surface"
                          }`}
                        >
                          <div className="text-[11px] font-extrabold text-content-muted tabular-nums">
                            {cell.dayNum}
                          </div>
                          <div className="space-y-1 overflow-hidden min-w-0">
                            {dayTickets.slice(0, 3).map((t) => (
                              <NavLink
                                key={t.note.id}
                                href={`/notas/${t.note.slug}`}
                                style={{
                                  backgroundColor: TICKET_STAGES[t.stage].color,
                                }}
                                className="block px-1.5 py-0.5 rounded text-[10px] font-bold text-white truncate hover:brightness-95"
                              >
                                <span>{t.note.title}</span>
                              </NavLink>
                            ))}
                            {dayTickets.length > 3 && (
                              <div className="text-[9.5px] font-bold text-content-muted px-1">
                                +{dayTickets.length - 3} mais
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* VIEW 5: FLOW & ANALYTICS 2.0 (RN-29) */}
      {activeView === "analytics" && (
        <motion.div
          key="ticket-view-analytics"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: EASE_FLUID }}
          className="space-y-4"
        >
          <TicketFlowV2Panel
            tickets={filteredTickets}
            todayIso={todayIso}
            initialSlaConfig={initialSlaConfig}
          />

          {/* Recent Status Transitions */}
          <div className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
              Linha do Tempo Recente (# History)
            </h3>
            <div className="divide-y divide-[#eff3f0] text-xs">
              {analytics.recentTransitions.map((tr, i) => (
                <div
                  key={`${tr.ticketId}_${tr.date}_${i}`}
                  className="py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded bg-app border border-border-soft font-mono text-[11px] font-bold text-content-muted shrink-0">
                      {tr.date}
                    </span>
                    <NavLink
                      href={`/notas/${tr.ticketSlug}`}
                      className="font-extrabold text-content hover:text-brand hover:underline break-words"
                    >
                      <span>{tr.ticketTitle}</span>
                    </NavLink>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {tr.fromStage && (
                      <>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                          style={{
                            backgroundColor: TICKET_STAGES[tr.fromStage].color,
                          }}
                        >
                          {TICKET_STAGES[tr.fromStage].shortLabel}
                        </span>
                        <span className="text-content-muted">→</span>
                      </>
                    )}
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                      style={{
                        backgroundColor: TICKET_STAGES[tr.toStage].color,
                      }}
                    >
                      {TICKET_STAGES[tr.toStage].shortLabel}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
