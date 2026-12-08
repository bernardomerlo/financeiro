"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Ban,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  ListChecks,
  Moon,
  PenLine,
  Skull,
} from "lucide-react";
import { toast } from "sonner";
import { NavLink } from "@/core/components/nav-link";
import { FadeSection } from "@/core/components/motion-primitives";
import { formatShortDate } from "@/lib/format";
import { formatDurationHoursMinutes } from "@/modules/health/health-sync";
import {
  migrateBujoTaskToDateAction,
  toggleBujoTaskStatusAction,
} from "../actions";
import type { WeeklyReviewAnalytics, ZombieTaskItem } from "../analytics";

function DeltaTag({
  value,
  suffix = "",
  invert = false,
}: {
  value: number | null;
  suffix?: string;
  invert?: boolean;
}) {
  if (value == null || value === 0) return null;
  const good = invert ? value < 0 : value > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[10px] font-bold tabular-nums ${
        good ? "text-success" : "text-danger"
      }`}
    >
      {value > 0 ? (
        <ArrowUpRight className="w-3 h-3" />
      ) : (
        <ArrowDownRight className="w-3 h-3" />
      )}
      {value > 0 ? "+" : ""}
      {value}
      {suffix}
    </span>
  );
}

export function BujoWeekView({
  data,
  todayIso,
}: {
  data: WeeklyReviewAnalytics;
  todayIso: string;
}) {
  const [zombies, setZombies] = useState<ZombieTaskItem[]>(data.zombies);
  const [isMutating, startMutation] = useTransition();

  const handleResolveZombie = (
    item: ZombieTaskItem,
    action: "done" | "cancelled" | "today" | "next_week"
  ) => {
    const prev = zombies;
    setZombies((list) => list.filter((z) => z.taskId !== item.taskId));

    startMutation(async () => {
      try {
        if (action === "done" || action === "cancelled") {
          await toggleBujoTaskStatusAction({
            id: item.taskId,
            status: action,
          });
          toast.success(
            action === "done"
              ? `Tarefa concluída: ${item.title}`
              : `Tarefa cancelada sem culpa: ${item.title}`
          );
        } else {
          const targetDate =
            action === "today" ? todayIso : data.nextWeekStart;
          await migrateBujoTaskToDateAction({
            id: item.taskId,
            targetDate,
          });
          toast.success(
            `Migrada para ${formatShortDate(targetDate)}: ${item.title}`
          );
        }
      } catch {
        setZombies(prev);
        toast.error("Não foi possível atualizar a tarefa.");
      }
    });
  };

  return (
    <div className="space-y-3">
      {/* Header + ISO Week Navigator */}
      <FadeSection className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <NavLink
            href={`/bujo/semana/${data.prevWeekStart}`}
            icon={<ChevronLeft className="w-4 h-4" />}
            spinnerClassName="w-4 h-4 animate-spin text-brand"
            className="w-8 h-8 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised flex items-center justify-center"
            title="Semana anterior"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base font-extrabold text-content">
                Revisão Semanal • {data.weekKey}
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-success-soft border border-success-border text-[10px] font-bold text-success">
                {formatShortDate(data.weekStart)} → {formatShortDate(data.weekEnd)}
              </span>
            </div>
            <p className="text-[11px] text-content-muted">
              Execução (raiz vs subtarefas), metas de hábitos, triagem de tarefas zumbi e compromissos da próxima semana
            </p>
          </div>
          <NavLink
            href={`/bujo/semana/${data.nextWeekStart}`}
            icon={<ChevronRight className="w-4 h-4" />}
            spinnerClassName="w-4 h-4 animate-spin text-brand"
            className="w-8 h-8 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised flex items-center justify-center"
            title="Próxima semana"
          />
        </div>

        <NavLink
          href="/bujo/semana"
          className="h-8 px-3 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-xs font-bold text-brand flex items-center gap-1"
        >
          <span>Semana Atual</span>
        </NavLink>
      </FadeSection>

      {/* Top KPI Cards (RN-28: Root vs Subtasks, Cancel rate separate, Sleep & Journal) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-content-muted">
            <span>Execução Tarefas-Raiz</span>
            <ListChecks className="w-3.5 h-3.5 text-brand" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-content tabular-nums">
              {data.tasks.root.executionPct != null
                ? `${data.tasks.root.executionPct}%`
                : "--"}
            </span>
            <DeltaTag value={data.deltas.rootExecutionPct} suffix=" pp" />
          </div>
          <div className="text-[10.5px] text-content-muted tabular-nums">
            {data.tasks.root.done} feitas • {data.tasks.root.open} abertas (canceladas fora)
          </div>
        </div>

        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-content-muted">
            <span>Subtarefas & Descarte</span>
            <Ban className="w-3.5 h-3.5 text-purple" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-content tabular-nums">
              {data.tasks.subtasks.executionPct != null
                ? `${data.tasks.subtasks.executionPct}%`
                : "--"}
            </span>
            {data.tasks.overallCancelRatePct != null && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold border ${
                  data.tasks.overallCancelRateAlert
                    ? "bg-danger-soft text-danger border-danger-border"
                    : "bg-surface-raised text-content-muted border-border"
                }`}
              >
                Descarte {data.tasks.overallCancelRatePct}%
              </span>
            )}
          </div>
          <div className="text-[10.5px] text-content-muted tabular-nums">
            {data.tasks.subtasks.done}/{data.tasks.subtasks.done + data.tasks.subtasks.open} subtarefas •{" "}
            {data.tasks.totalCancelled} cancelada(s)
          </div>
        </div>

        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-content-muted">
            <span>Sono Médio da Semana</span>
            <Moon className="w-3.5 h-3.5 text-info" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-content tabular-nums">
              {data.sleep.avgMinutes != null
                ? formatDurationHoursMinutes(data.sleep.avgMinutes)
                : "--"}
            </span>
            <DeltaTag value={data.deltas.avgSleepMinutes} suffix="m" />
          </div>
          <div className="text-[10.5px] text-content-muted tabular-nums">
            Score médio: <strong>{data.sleep.avgScore ?? "--"}</strong>{" "}
            <DeltaTag value={data.deltas.avgSleepScore} suffix=" pts" /> •{" "}
            {data.sleep.daysWithSleep} noite(s)
          </div>
        </div>

        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold text-content-muted">
            <span>Diário & Escrita</span>
            <PenLine className="w-3.5 h-3.5 text-warning" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-content tabular-nums">
              {data.journal.pct != null ? `${data.journal.pct}%` : "--"}
            </span>
            <DeltaTag value={data.deltas.journalDays} suffix="d" />
          </div>
          <div className="text-[10.5px] text-content-muted tabular-nums">
            {data.journal.daysWithNote} de {data.journal.elapsedDays} dia(s) com reflexão
          </div>
        </div>
      </div>

      {/* Cancel Rate > 25% Warning Banner (RN-28) */}
      {data.tasks.overallCancelRateAlert && (
        <div className="p-3 rounded-xl bg-warning-soft border border-warning-border flex items-center gap-2.5 text-xs text-warning">
          <AlertTriangle className="w-4 h-4 shrink-0 text-warning" />
          <span>
            <strong>Taxa de descarte elevada ({data.tasks.overallCancelRatePct}% &gt; 25%):</strong>{" "}
            sinal de planejamento otimista demais ou escopo inflado na semana. Considere planejar menos itens essenciais por dia.
          </span>
        </div>
      )}

      {/* Habits Progress + 7-Day Mon-Sun Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 bg-surface rounded-xl border border-border p-4 space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-content flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-warning" />
            <span>Metas de Hábitos da Semana</span>
          </h2>
          <div className="space-y-2.5">
            {data.habits.map((h) => (
              <div key={h.key} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-content">{h.label}</span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <DeltaTag value={h.deltaCount} suffix="d" />
                    <span className="font-extrabold text-brand">
                      {h.count}/{h.target}d
                    </span>
                  </div>
                </div>
                <div className="h-2 rounded-full bg-surface-raised overflow-hidden">
                  <div
                    className="h-full bg-brand-bg rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, h.pctOfTarget ?? 0)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 bg-surface rounded-xl border border-border p-4 space-y-3">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-content">
            Raio-X Dia a Dia (Seg–Dom)
          </h2>
          <div className="grid grid-cols-7 gap-1.5">
            {data.days.map((d) => {
              const isToday = d.date === todayIso;
              return (
                <Link
                  key={d.date}
                  href={`/bujo/${d.date}`}
                  className={`p-2 rounded-xl border text-center space-y-1 transition-colors hover:border-brand ${
                    isToday
                      ? "bg-surface-soft border-brand"
                      : "bg-surface-soft border-border-soft"
                  }`}
                >
                  <div className="text-[10px] font-extrabold text-content-muted">
                    {d.weekdayShort}
                  </div>
                  <div className="text-xs font-black text-content tabular-nums">
                    {d.date.slice(8, 10)}
                  </div>
                  <div className="text-[10px] font-bold text-brand tabular-nums">
                    {d.habitsCount}/4
                  </div>
                  <div className="text-[9.5px] text-content-muted tabular-nums">
                    {d.sleepScore != null ? `S:${d.sleepScore}` : "—"}
                  </div>
                  <div className="text-[9.5px] font-semibold text-content-muted tabular-nums">
                    ✓{d.rootTasksDone}
                    {d.rootTasksOpen > 0 ? ` •${d.rootTasksOpen}` : ""}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Zombie Tasks Triage Queue (RN-28) + Next Week Commitments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-8 bg-surface rounded-xl border border-border p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-content flex items-center gap-1.5">
                <Skull className="w-4 h-4 text-[#dc2626]" />
                <span>Fila de Triagem: Tarefas Zumbi ({zombies.length})</span>
              </h2>
              <p className="text-[11px] text-content-muted">
                Tarefas abertas há &gt; 7 dias desde a data planejada ou migradas ≥ 3 vezes (RN-28)
              </p>
            </div>
          </div>

          {zombies.length === 0 ? (
            <div className="p-4 rounded-xl bg-surface-soft border border-success-border flex items-center gap-2 text-xs font-bold text-success">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Nenhuma tarefa zumbi acumulada! Seu Bullet Journal está limpo.</span>
            </div>
          ) : (
            <div className="divide-y divide-[#eef2ef]">
              {zombies.map((z) => (
                <div
                  key={z.taskId}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="font-bold text-content break-words">
                      {z.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-content-muted">
                      {z.ageDays > 7 && (
                        <span className="px-1.5 py-0.2 rounded bg-danger-soft text-danger font-bold">
                          {z.ageDays}d em aberto
                        </span>
                      )}
                      {z.migrationCount >= 3 && (
                        <span className="px-1.5 py-0.2 rounded bg-warning-soft text-warning font-bold">
                          {z.migrationCount}x migrada
                        </span>
                      )}
                      {z.plannedDate && (
                        <span>Origem: {formatShortDate(z.plannedDate)}</span>
                      )}
                      {z.subtasksTotal > 0 && (
                        <span>
                          Subtarefas: {z.subtasksDone}/{z.subtasksTotal}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => handleResolveZombie(z, "done")}
                      className="h-7 px-2 rounded-lg bg-success-soft hover:bg-success-soft text-success text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      title="Marcar como concluída"
                    >
                      <Check className="w-3 h-3" />
                      <span>Feita</span>
                    </button>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => handleResolveZombie(z, "today")}
                      className="h-7 px-2 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-content text-[11px] font-semibold cursor-pointer"
                      title="Migrar para hoje"
                    >
                      Hoje
                    </button>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => handleResolveZombie(z, "next_week")}
                      className="h-7 px-2 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-content text-[11px] font-semibold cursor-pointer"
                      title="Agendar para próxima semana"
                    >
                      Próx. sem.
                    </button>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => handleResolveZombie(z, "cancelled")}
                      className="h-7 px-2 rounded-lg bg-danger-soft hover:bg-danger-soft text-danger text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      title="Cancelar sem culpa"
                    >
                      <Ban className="w-3 h-3" />
                      <span>Cancelar</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Next Week Annual Log Commitments */}
        <div className="lg:col-span-4 bg-surface rounded-xl border border-border p-4 space-y-3 h-fit">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-content flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4 text-brand" />
            <span>Próxima Semana ({data.nextWeekCommitments.length})</span>
          </h2>
          <p className="text-[11px] text-content-muted">
            Compromissos do Log Anual de {formatShortDate(data.nextWeekStart)} a{" "}
            {formatShortDate(data.nextWeekEnd)}
          </p>
          {data.nextWeekCommitments.length === 0 ? (
            <p className="text-xs text-content-muted py-2">
              Nenhum compromisso do Log Anual agendado para a próxima semana.
            </p>
          ) : (
            <div className="space-y-1.5">
              {data.nextWeekCommitments.map((c) => (
                <Link
                  key={c.id}
                  href={c.date ? `/bujo/${c.date}` : "/bujo/anual"}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-soft border border-border-soft hover:border-brand text-xs transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-content truncate">
                      {c.title}
                    </div>
                    {c.date && (
                      <div className="text-[10.5px] text-content-muted">
                        {formatShortDate(c.date)}
                      </div>
                    )}
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-brand shrink-0" />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
