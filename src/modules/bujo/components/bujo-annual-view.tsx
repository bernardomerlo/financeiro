"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Ban,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Target,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { formatShortDate } from "@/lib/format";
import { formatDurationHoursMinutes } from "@/modules/health/health-sync";
import {
  createBujoTaskAction,
  deleteBujoTaskAction,
  toggleBujoTaskStatusAction,
} from "@/modules/bujo/actions";
import { useSerializedMutationQueue } from "@/modules/bujo/use-mutation-queue";
import { NavLink } from "@/core/components/nav-link";
import { SegmentedTabs } from "@/core/components/segmented-tabs";
import {
  EASE_FLUID,
  FadeSection,
  SPRING_SNAPPY,
} from "@/core/components/motion-primitives";
import {
  ANNUAL_HEATMAP_LENSES,
  evaluateHeatmapLens,
  type AnnualHeatmapLens,
} from "../analytics";
import type {
  BujoAnnualHeatmapDay,
  BujoAnnualMonthSection,
  BujoAnnualViewData,
  BujoTaskDTO,
  BujoTaskStatus,
} from "../types";

interface BujoAnnualViewProps {
  data: BujoAnnualViewData;
  todayIso: string;
}

function getHeatmapSquareColor(day: BujoAnnualHeatmapDay): string {
  if (day.color === "green") {
    if (day.intensity >= 92) return "#196127";
    if (day.intensity >= 85) return "#2e8840";
    if (day.intensity >= 80) return "#49af5d";
    return "#7bc96f";
  }
  if (day.color === "red") {
    if (day.intensity >= 40) return "#bd2a00";
    if (day.intensity >= 30) return "#e73400";
    if (day.intensity >= 20) return "#ff4d1a";
    return "#ff9e82";
  }
  return "#ebedf0";
}

function updateTaskListStatus(
  list: BujoTaskDTO[],
  targetId: string,
  status: BujoTaskStatus,
  completedAt: string | null
): BujoTaskDTO[] {
  return list.map((item) => {
    if (item.id === targetId) {
      return { ...item, status, completedAt };
    }
    if (item.subtasks.some((s) => s.id === targetId)) {
      return {
        ...item,
        subtasks: item.subtasks.map((s) =>
          s.id === targetId ? { ...s, status, completedAt } : s
        ),
      };
    }
    return item;
  });
}

function removeTaskFromList(list: BujoTaskDTO[], targetId: string): BujoTaskDTO[] {
  return list
    .filter((item) => item.id !== targetId)
    .map((item) => ({
      ...item,
      subtasks: item.subtasks.filter((s) => s.id !== targetId),
    }));
}

export function BujoAnnualView({ data, todayIso }: BujoAnnualViewProps) {
  const { enqueue, isSyncing } = useSerializedMutationQueue();

  const [goals, setGoals] = useState<BujoTaskDTO[]>(data.goals);
  const [monthlySections, setMonthlySections] = useState<
    BujoAnnualMonthSection[]
  >(data.monthlySections);

  const [newGoalTitle, setNewGoalTitle] = useState("");
  const [newCommitmentDate, setNewCommitmentDate] = useState(todayIso);
  const [newCommitmentTitle, setNewCommitmentTitle] = useState("");
  const [hoveredDay, setHoveredDay] = useState<BujoAnnualHeatmapDay | null>(
    null
  );
  const [activeLens, setActiveLens] = useState<AnnualHeatmapLens>("sleep");

  useEffect(() => {
    setGoals(data.goals);
    setMonthlySections(data.monthlySections);
  }, [data.year, data.goals, data.monthlySections]);

  const heatmapWeeks = useMemo(() => {
    if (data.heatmapDays.length === 0) return [];
    const firstWeekday = data.heatmapDays[0].weekday;
    const padded: Array<BujoAnnualHeatmapDay | null> = [
      ...Array.from({ length: firstWeekday }, () => null),
      ...data.heatmapDays,
    ];
    while (padded.length % 7 !== 0) {
      padded.push(null);
    }
    const weeks: Array<Array<BujoAnnualHeatmapDay | null>> = [];
    for (let i = 0; i < padded.length; i += 7) {
      weeks.push(padded.slice(i, i + 7));
    }
    return weeks;
  }, [data.heatmapDays]);

  function handleAddGoal(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newGoalTitle.trim();
    if (!cleaned) return;

    const id = `btask_${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    const sortOrder = Date.now();
    const newGoal: BujoTaskDTO = {
      id,
      date: null,
      year: data.year,
      month: null,
      parentId: null,
      title: cleaned,
      url: null,
      status: "todo",
      source: "goal",
      sortOrder,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
    };

    setNewGoalTitle("");
    setGoals((prev) => [...prev, newGoal]);

    enqueue({
      run: () =>
        createBujoTaskAction({
          id,
          year: data.year,
          title: cleaned,
          source: "goal",
          sortOrder,
        }),
      rollback: () => setGoals((prev) => prev.filter((g) => g.id !== id)),
      errorMessage: "Erro ao adicionar objetivo anual",
    });
  }

  function handleAddCommitment(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newCommitmentTitle.trim();
    if (!cleaned || !newCommitmentDate) return;

    const targetYear = Number(newCommitmentDate.slice(0, 4));
    const targetMonth = Number(newCommitmentDate.slice(5, 7));
    const id = `btask_${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    const sortOrder = Date.now();

    const newItem: BujoTaskDTO = {
      id,
      date: newCommitmentDate,
      year: targetYear,
      month: targetMonth,
      parentId: null,
      title: cleaned,
      url: null,
      status: "todo",
      source: "annual_log",
      sortOrder,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
    };

    setNewCommitmentTitle("");
    if (targetYear === data.year) {
      setMonthlySections((prev) =>
        prev.map((sec) =>
          sec.monthNumber === targetMonth
            ? { ...sec, commitments: [...sec.commitments, newItem] }
            : sec
        )
      );
    } else {
      toast.success(
        `Compromisso agendado para ${formatShortDate(newCommitmentDate)} (${targetYear}).`
      );
    }

    enqueue({
      run: () =>
        createBujoTaskAction({
          id,
          date: newCommitmentDate,
          year: targetYear,
          month: targetMonth,
          title: cleaned,
          source: "annual_log",
          sortOrder,
        }),
      rollback: () =>
        setMonthlySections((prev) =>
          prev.map((sec) =>
            sec.monthNumber === targetMonth
              ? {
                  ...sec,
                  commitments: sec.commitments.filter((c) => c.id !== id),
                }
              : sec
          )
        ),
      errorMessage: "Erro ao agendar compromisso",
    });
  }

  function handleToggle(
    task: BujoTaskDTO,
    nextStatus: BujoTaskStatus,
    scope: "goal" | "commitment"
  ) {
    const prevStatus = task.status;
    const prevCompletedAt = task.completedAt;
    const nextCompletedAt =
      nextStatus === "done" ? new Date().toISOString() : null;

    if (scope === "goal") {
      setGoals((prev) =>
        updateTaskListStatus(prev, task.id, nextStatus, nextCompletedAt)
      );
    } else {
      setMonthlySections((prev) =>
        prev.map((sec) => ({
          ...sec,
          commitments: updateTaskListStatus(
            sec.commitments,
            task.id,
            nextStatus,
            nextCompletedAt
          ),
        }))
      );
    }

    enqueue({
      run: () => toggleBujoTaskStatusAction({ id: task.id, status: nextStatus }),
      rollback: () => {
        if (scope === "goal") {
          setGoals((prev) =>
            updateTaskListStatus(prev, task.id, prevStatus, prevCompletedAt)
          );
        } else {
          setMonthlySections((prev) =>
            prev.map((sec) => ({
              ...sec,
              commitments: updateTaskListStatus(
                sec.commitments,
                task.id,
                prevStatus,
                prevCompletedAt
              ),
            }))
          );
        }
      },
      errorMessage: "Erro ao atualizar status",
    });
  }

  function handleDelete(id: string, scope: "goal" | "commitment") {
    const prevGoals = goals;
    const prevSections = monthlySections;

    if (scope === "goal") {
      setGoals((prev) => removeTaskFromList(prev, id));
    } else {
      setMonthlySections((prev) =>
        prev.map((sec) => ({
          ...sec,
          commitments: removeTaskFromList(sec.commitments, id),
        }))
      );
    }

    enqueue({
      run: () => deleteBujoTaskAction(id),
      rollback: () => {
        setGoals(prevGoals);
        setMonthlySections(prevSections);
      },
      errorMessage: "Erro ao excluir item",
    });
  }

  const completedGoalsCount = goals.filter((g) => g.status === "done").length;

  return (
    <div className="space-y-3">
      {/* Year Header */}
      <FadeSection className="bg-white rounded-xl border border-[#cfd8d2] p-3 shadow-2xs flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 max-w-full">
          <motion.div whileTap={{ scale: 0.92 }} transition={SPRING_SNAPPY} className="shrink-0">
            <NavLink
              href={`/bujo/anual/${data.year - 1}`}
              icon={<ChevronLeft className="w-4 h-4" />}
              spinnerClassName="w-4 h-4 animate-spin text-[#2d6a3e]"
              className="w-8 h-8 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] flex items-center justify-center shrink-0"
              title={`Ano anterior (${data.year - 1})`}
            />
          </motion.div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-extrabold text-[#141f17]">
                Log Anual {data.year}
              </h1>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                  isSyncing
                    ? "bg-[#fff3cd] text-[#7c5800]"
                    : "bg-[#eff3f0] text-[#526657]"
                }`}
              >
                {isSyncing ? (
                  <>
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    <span>Sincronizando</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-2.5 h-2.5 text-[#2d6a3e]" />
                    <span>Salvo</span>
                  </>
                )}
              </span>
            </div>
            <p className="text-[11px] text-[#526657]">
              Objetivos anuais, Heatmap de hábitos & sono e compromissos mensais
            </p>
          </div>
          <motion.div whileTap={{ scale: 0.92 }} transition={SPRING_SNAPPY} className="shrink-0">
            <NavLink
              href={`/bujo/anual/${data.year + 1}`}
              icon={<ChevronRight className="w-4 h-4" />}
              spinnerClassName="w-4 h-4 animate-spin text-[#2d6a3e]"
              className="w-8 h-8 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] flex items-center justify-center shrink-0"
              title={`Próximo ano (${data.year + 1})`}
            />
          </motion.div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
          <span className="px-2.5 py-1 rounded-lg bg-[#eff3f0] border border-[#d5ded8] font-semibold">
            Score médio: <strong>{data.summary.avgSleepScore ?? "--"}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] font-bold">
            💪 {data.summary.gymDays} • 🚴 {data.summary.cardioDays} • 💊{" "}
            {data.summary.vitaminDays} • 📖 {data.summary.readingDays}
          </span>
        </div>
      </FadeSection>

      {/* Annual Heatmap (8 Lenses — RN-28) */}
      <FadeSection
        delay={0.04}
        className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider">
              Rastreador Anual Multi-Lente — {data.year}
            </h2>
            <p className="text-[11px] text-[#526657]">
              {ANNUAL_HEATMAP_LENSES.find((l) => l.id === activeLens)?.description} • Clique em qualquer dia para abrir
            </p>
          </div>

          {data.annualAnalytics?.lensSummaries[activeLens] && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
              <span className="px-2 py-0.5 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] font-bold">
                {data.annualAnalytics.lensSummaries[activeLens].activeDays}d ativos (
                {data.annualAnalytics.lensSummaries[activeLens].activePct ?? 0}%)
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#eff3f0] border border-[#d5ded8] text-[#37473b] font-bold">
                Streak atual: {data.annualAnalytics.lensSummaries[activeLens].currentStreak}d • Recorde:{" "}
                {data.annualAnalytics.lensSummaries[activeLens].bestStreak}d
              </span>
            </div>
          )}
        </div>

        {/* 8-Lens Selector Pills */}
        <SegmentedTabs<AnnualHeatmapLens>
          size="sm"
          desktopWrap
          value={activeLens}
          onChange={setActiveLens}
          ariaLabel="Lentes do rastreador anual"
          layoutId="bujo-annual-lens-tabs"
          tabs={ANNUAL_HEATMAP_LENSES.map((lens) => ({
            id: lens.id,
            label: lens.shortLabel,
            title: lens.description,
          }))}
        />

        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#141f17] min-h-[24px]">
          <AnimatePresence mode="wait">
            {hoveredDay ? (
              <motion.span
                key={`${hoveredDay.date}_${activeLens}`}
                initial={{ opacity: 0, y: 4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -3, scale: 0.98 }}
                transition={{ duration: 0.14, ease: EASE_FLUID }}
                className="inline-block max-w-full break-words px-2 py-0.5 rounded bg-[#eff3f0] border border-[#d5ded8]"
              >
                {hoveredDay.date} •{" "}
                {evaluateHeatmapLens(hoveredDay, activeLens).valueLabel} •{" "}
                {hoveredDay.sleepMinutes != null
                  ? formatDurationHoursMinutes(hoveredDay.sleepMinutes)
                  : "Sem sono"}{" "}
                {hoveredDay.didGym ? "💪" : ""}
                {hoveredDay.didVitamin ? "💊" : ""}
                {hoveredDay.didCardio ? "🚴" : ""}
                {hoveredDay.didReading ? "📖" : ""}
                {hoveredDay.albumTitle ? (
                  <span className="ml-1.5 text-[#1b5e20]">
                    • 🎵 {hoveredDay.albumTitle}
                    {hoveredDay.albumRating != null
                      ? ` (${hoveredDay.albumRating}★)`
                      : ""}
                  </span>
                ) : null}
              </motion.span>
            ) : (
              <motion.span
                key="heatmap-hint"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14, ease: EASE_FLUID }}
                className="text-[#526657]"
              >
                Passe o mouse sobre um dia para ver os detalhes
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1">
            {heatmapWeeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1">
                {week.map((day, dIdx) => {
                  if (!day) {
                    return (
                      <div
                        key={`pad-${wIdx}-${dIdx}`}
                        className="w-3.5 h-3.5"
                      />
                    );
                  }
                  const lensCell = evaluateHeatmapLens(day, activeLens);
                  const bg = activeLens === "sleep" ? getHeatmapSquareColor(day) : lensCell.bg;
                  const isToday = day.date === todayIso;
                  return (
                    <Link
                      key={day.date}
                      href={`/bujo/${day.date}`}
                      onMouseEnter={() => setHoveredDay(day)}
                      style={{ backgroundColor: bg }}
                      className={`w-3.5 h-3.5 rounded-[3px] flex items-center justify-center text-[7px] leading-none transition-transform hover:scale-125 ${
                        isToday ? "ring-2 ring-[#141f17]" : ""
                      }`}
                      title={`${day.date} • ${lensCell.valueLabel}`}
                    >
                      {activeLens === "sleep" && day.didGym ? "•" : ""}
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Goals Q1-Q4 Rhythm + Annual Log Punctuality */}
        {data.annualAnalytics && (
          <div className="pt-3 border-t border-[#e4ebe6] grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
            <div className="md:col-span-7 space-y-1.5">
              <div className="flex items-center justify-between font-bold text-[#141f17]">
                <span>Ritmo de Objetivos Anuais por Trimestre (Q1–Q4)</span>
                <span className="text-[#2d6a3e] tabular-nums">
                  {data.annualAnalytics.goalsRhythm.done}/
                  {data.annualAnalytics.goalsRhythm.done + data.annualAnalytics.goalsRhythm.open} concluídos
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {data.annualAnalytics.goalsRhythm.byQuarter.map((q) => (
                  <div
                    key={q.quarter}
                    className="p-2 rounded-lg bg-[#f8faf8] border border-[#e4ebe6] text-center"
                    title={q.titles.join(", ") || "Nenhum objetivo concluído"}
                  >
                    <div className="text-[10px] font-bold text-[#526657]">
                      {q.quarter} ({q.label})
                    </div>
                    <div className="text-base font-black text-[#141f17] tabular-nums">
                      {q.completedCount}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="md:col-span-5 p-2.5 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] flex flex-col justify-center gap-1">
              <div className="font-bold text-[#141f17]">
                Cumprimento do Log Anual {data.year}
              </div>
              <div className="text-[11px] text-[#4e6153] tabular-nums">
                Concluídos:{" "}
                <strong>
                  {data.annualAnalytics.annualLogPunctuality.fulfillmentPct ?? "--"}%
                </strong>{" "}
                ({data.annualAnalytics.annualLogPunctuality.done}/
                {data.annualAnalytics.annualLogPunctuality.done +
                  data.annualAnalytics.annualLogPunctuality.open}) • Pontualidade:{" "}
                <strong>
                  {data.annualAnalytics.annualLogPunctuality.punctualityPct ?? "--"}%
                </strong>
              </div>
              {data.annualAnalytics.goalsRhythm.daysSinceLastCompleted != null && (
                <div className="text-[10.5px] text-[#526657]">
                  Último objetivo concluído há{" "}
                  <strong>
                    {data.annualAnalytics.goalsRhythm.daysSinceLastCompleted}d
                  </strong>
                  {data.annualAnalytics.goalsRhythm.lastCompletedTitle
                    ? ` (${data.annualAnalytics.goalsRhythm.lastCompletedTitle})`
                    : ""}
                </div>
              )}
            </div>
          </div>
        )}
      </FadeSection>

      {/* Objetivos Anuais + Log Mensal */}
      <FadeSection delay={0.08} className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2.5 h-fit">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-[#2d6a3e]" />
              <span>Objetivos Anuais</span>
            </h2>
            <span className="text-[11px] font-bold text-[#2d6a3e]">
              {completedGoalsCount}/{goals.length}
            </span>
          </div>

          <form onSubmit={handleAddGoal} className="flex items-center gap-1.5 min-w-0">
            <input
              type="text"
              value={newGoalTitle}
              onChange={(e) => setNewGoalTitle(e.target.value)}
              placeholder="Novo objetivo do ano..."
              className="flex-1 w-full min-w-0 h-8 px-2.5 rounded-lg border border-[#c5d1c8] text-xs"
            />
            <button
              type="submit"
              disabled={!newGoalTitle.trim()}
              className="h-8 px-2.5 rounded-lg bg-[#2d6a3e] text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </form>

          <div className="space-y-1.5">
            {goals.length === 0 ? (
              <div className="text-xs text-[#526657] py-4 text-center">
                Nenhum objetivo cadastrado para {data.year}.
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {goals.map((goal) => {
                  const done = goal.status === "done";
                  return (
                    <motion.div
                      key={goal.id}
                      layout
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.18, ease: EASE_FLUID }}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#f8faf8] border border-[#e4ebe6] text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.84 }}
                          transition={SPRING_SNAPPY}
                          onClick={() =>
                            handleToggle(goal, done ? "todo" : "done", "goal")
                          }
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                            done
                              ? "bg-[#2d6a3e] border-[#2d6a3e] text-white"
                              : "bg-white border-[#8fa395]"
                          }`}
                        >
                          {done && <Check className="w-3 h-3" />}
                        </motion.button>
                        <span
                          className={`min-w-0 break-words transition-colors ${
                            done
                              ? "line-through text-[#526657]"
                              : "font-medium text-[#141f17]"
                          }`}
                        >
                          {goal.title}
                        </span>
                      </div>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        onClick={() => handleDelete(goal.id, "goal")}
                        className="p-1 text-[#526657] hover:text-[#9e1c1c] shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </motion.button>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider flex items-center gap-1.5">
              <CalendarPlus className="w-3.5 h-3.5 text-[#2d6a3e]" />
              <span>Log Mensal (Compromissos & Prazos)</span>
            </h2>
          </div>

          <form
            onSubmit={handleAddCommitment}
            className="grid grid-cols-1 sm:grid-cols-12 gap-1.5"
          >
            <input
              type="date"
              value={newCommitmentDate}
              onChange={(e) => setNewCommitmentDate(e.target.value)}
              className="sm:col-span-4 w-full min-w-0 h-8 px-2 rounded-lg border border-[#c5d1c8] text-xs font-semibold"
            />
            <input
              type="text"
              value={newCommitmentTitle}
              onChange={(e) => setNewCommitmentTitle(e.target.value)}
              placeholder="Ex.: ENADE - Tópicos Especiais II..."
              className="sm:col-span-6 w-full min-w-0 h-8 px-2.5 rounded-lg border border-[#c5d1c8] text-xs"
            />
            <button
              type="submit"
              disabled={!newCommitmentTitle.trim()}
              className="sm:col-span-2 h-8 px-2.5 rounded-lg bg-[#2d6a3e] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Agendar
            </button>
          </form>

          <div className="space-y-2.5">
            {monthlySections.map((sec) => (
              <div
                key={sec.monthNumber}
                className="p-2.5 rounded-lg bg-[#f8faf8] border border-[#e4ebe6] space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <Link
                    href={`/bujo/mes/${sec.yearMonth}`}
                    className="text-xs font-extrabold text-[#2d6a3e] hover:underline"
                  >
                    {sec.monthName}
                  </Link>
                  <span className="text-[10px] font-semibold text-[#526657]">
                    {sec.commitments.length} item(ns)
                  </span>
                </div>

                {sec.commitments.length === 0 ? (
                  <div className="text-[11px] text-[#526657] italic">
                    Nenhum compromisso agendado.
                  </div>
                ) : (
                  <div className="space-y-1">
                    <AnimatePresence initial={false}>
                      {sec.commitments.map((item) => {
                        const done = item.status === "done";
                        const cancelled = item.status === "cancelled";
                        return (
                          <motion.div
                            key={item.id}
                            layout
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96 }}
                            transition={{ duration: 0.18, ease: EASE_FLUID }}
                            className="space-y-1 bg-white rounded border border-[#e4ebe6] px-2 py-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.84 }}
                                  transition={SPRING_SNAPPY}
                                  onClick={() =>
                                    handleToggle(
                                      item,
                                      done ? "todo" : "done",
                                      "commitment"
                                    )
                                  }
                                  className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                    done
                                      ? "bg-[#2d6a3e] border-[#2d6a3e] text-white"
                                      : "bg-white border-[#8fa395]"
                                  }`}
                                >
                                  {done && <Check className="w-2.5 h-2.5" />}
                                </motion.button>
                                {item.date && (
                                  <Link
                                    href={`/bujo/${item.date}`}
                                    className="text-[10px] font-bold text-[#2d6a3e] bg-[#e8f5e9] px-1.5 py-0.2 rounded shrink-0"
                                  >
                                    {formatShortDate(item.date)}
                                  </Link>
                                )}
                                <span
                                  className={`min-w-0 break-words transition-colors ${
                                    done || cancelled
                                      ? "line-through text-[#526657]"
                                      : "text-[#141f17]"
                                  }`}
                                >
                                  {item.title}
                                </span>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.86 }}
                                  onClick={() =>
                                    handleToggle(
                                      item,
                                      cancelled ? "todo" : "cancelled",
                                      "commitment"
                                    )
                                  }
                                  className="p-0.5 text-[#526657] hover:text-[#7c5800] cursor-pointer"
                                  title="Cancelar"
                                >
                                  <Ban className="w-3 h-3" />
                                </motion.button>
                                <motion.button
                                  type="button"
                                  whileTap={{ scale: 0.86 }}
                                  onClick={() =>
                                    handleDelete(item.id, "commitment")
                                  }
                                  className="p-0.5 text-[#526657] hover:text-[#9e1c1c] cursor-pointer"
                                  title="Excluir"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </motion.button>
                              </div>
                            </div>

                            {item.subtasks.length > 0 && (
                              <div className="pl-5 space-y-0.5 border-l-2 border-[#d5ded8] ml-1.5">
                                {item.subtasks.map((sub) => (
                                  <div
                                    key={sub.id}
                                    className="flex items-center gap-1.5 text-[11px]"
                                  >
                                    <motion.button
                                      type="button"
                                      whileTap={{ scale: 0.84 }}
                                      transition={SPRING_SNAPPY}
                                      onClick={() =>
                                        handleToggle(
                                          sub,
                                          sub.status === "done" ? "todo" : "done",
                                          "commitment"
                                        )
                                      }
                                      className={`w-3 h-3 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                        sub.status === "done"
                                          ? "bg-[#2d6a3e] border-[#2d6a3e] text-white"
                                          : "bg-white border-[#8fa395]"
                                      }`}
                                    >
                                      {sub.status === "done" && (
                                        <Check className="w-2 h-2" />
                                      )}
                                    </motion.button>
                                    <span
                                      className={`min-w-0 break-words ${
                                        sub.status === "done"
                                          ? "line-through text-[#526657]"
                                          : ""
                                      }`}
                                    >
                                      {sub.title}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </FadeSection>
    </div>
  );
}
