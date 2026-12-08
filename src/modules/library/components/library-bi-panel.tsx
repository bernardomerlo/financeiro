"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Calendar,
  Clock,
  Flame,
  Layers,
  SlidersHorizontal,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import type { LibraryGoals } from "@/core/bi/config";
import { formatShortDate } from "@/lib/format";
import {
  formatEtaDuration,
  type BookEta,
  type LibraryAnalytics,
} from "../analytics";

const HEATMAP_COLORS = [
  "#ebedf0",
  "#c6e48b",
  "#7bc96f",
  "#2e8840",
  "#196127",
];

export function BookEtaBadge({ eta }: { eta: BookEta | undefined }) {
  if (!eta) return null;

  if (eta.state === "stagnant") {
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-danger-soft border border-danger-border text-[10px] font-bold text-danger"
        title={`Sem log de leitura há ${eta.daysSinceLastLog ?? ">14"} dias (RN-30)`}
      >
        <AlertTriangle className="w-2.5 h-2.5" />
        <span>Estagnado ({eta.daysSinceLastLog}d)</span>
      </span>
    );
  }

  if (eta.state === "no_total") {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-surface-raised border border-border text-[10px] font-semibold text-content-muted">
        Sem total de páginas
      </span>
    );
  }

  if (eta.state === "ok" && eta.etaDays != null && eta.etaDate) {
    const sourceText =
      eta.source === "book"
        ? "ritmo do livro"
        : eta.source === "tag"
        ? `média tag ${eta.tag}`
        : "média geral";
    return (
      <span
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-success-soft border border-success-border text-[10px] font-bold text-success tabular-nums"
        title={`Previsão: ${formatShortDate(eta.etaDate)} • ${eta.pacePerDay} pág/dia (${sourceText})`}
      >
        <Clock className="w-2.5 h-2.5" />
        <span>
          ETA {formatEtaDuration(eta.etaDays)} ({eta.pacePerDay} p/d)
        </span>
      </span>
    );
  }

  return null;
}

export function LibraryGoalsModal({
  goals,
  isSaving,
  onClose,
  onSave,
}: {
  goals: LibraryGoals;
  isSaving: boolean;
  onClose: () => void;
  onSave: (next: LibraryGoals) => void;
}) {
  const [booksPerYear, setBooksPerYear] = useState(String(goals.booksPerYear));
  const [pagesPerDay, setPagesPerDay] = useState(String(goals.pagesPerDay));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/45 backdrop-blur-[1px]">
      <div className="bg-surface w-full max-w-sm rounded-2xl border border-border shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-border bg-surface-raised flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-extrabold text-content">
            <SlidersHorizontal className="w-4 h-4 text-brand" />
            <span>Metas de Leitura (RN-30)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-surface text-content-muted cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave({
              booksPerYear: Math.max(1, Math.round(Number(booksPerYear) || 12)),
              pagesPerDay: Math.max(1, Math.round(Number(pagesPerDay) || 20)),
            });
          }}
          className="p-4 space-y-3 text-xs"
        >
          <label className="block space-y-1">
            <span className="font-bold text-content-muted">Livros concluídos por ano</span>
            <input
              type="number"
              min={1}
              max={200}
              value={booksPerYear}
              onChange={(e) => setBooksPerYear(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-border tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-bold text-content-muted">Meta de páginas por dia</span>
            <input
              type="number"
              min={1}
              max={500}
              value={pagesPerDay}
              onChange={(e) => setPagesPerDay(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-border tabular-nums"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-border-soft">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 rounded-lg border border-border bg-surface font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-9 px-4 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white font-bold cursor-pointer disabled:opacity-60"
            >
              {isSaving ? "Salvando..." : "Salvar Metas"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function LibraryBiPanel({
  analytics,
  onOpenGoals,
}: {
  analytics: LibraryAnalytics;
  onOpenGoals: () => void;
}) {
  const { projection, pace, streak, heatmap, monthly, weekdays, funnel, wip, queue } =
    analytics;
  const maxMonthlyPages = Math.max(...monthly.map((m) => m.pages), 1);

  return (
    <div className="space-y-3.5">
      {/* Row 1: Annual Projection + Pace 7/30/90d + Streaks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Annual Projection vs Goals */}
        <div className="lg:col-span-5 bg-surface rounded-xl border border-border p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-content flex items-center gap-1.5">
              <Target className="w-4 h-4 text-brand" />
              <span>Projeção Anual {projection.year}</span>
            </h2>
            <button
              type="button"
              onClick={onOpenGoals}
              className="text-[11px] font-bold text-brand hover:underline cursor-pointer"
            >
              Editar metas
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-surface-soft border border-border-soft space-y-1">
              <div className="text-[10.5px] font-bold text-content-muted">
                Livros no Ano
              </div>
              <div className="text-xl font-black text-content tabular-nums">
                {projection.booksFinished} / {projection.booksGoal}
              </div>
              <div
                className={`text-[10.5px] font-bold ${
                  projection.booksOnTrack ? "text-success" : "text-warning"
                }`}
              >
                Projeção: {projection.booksProjected} livros
              </div>
              {projection.booksNeededPerMonth != null && (
                <div className="text-[10px] text-content-muted">
                  Precisa {projection.booksNeededPerMonth}/mês
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-surface-soft border border-border-soft space-y-1">
              <div className="text-[10.5px] font-bold text-content-muted">
                Páginas no Ano
              </div>
              <div className="text-xl font-black text-content tabular-nums">
                {projection.pagesYtd.toLocaleString("pt-BR")}
              </div>
              <div
                className={`text-[10.5px] font-bold ${
                  projection.pagesOnTrack ? "text-success" : "text-warning"
                }`}
              >
                Meta: {projection.pagesGoal.toLocaleString("pt-BR")} ({analytics.goals.pagesPerDay}/d)
              </div>
              <div className="text-[10px] text-content-muted">
                Proj.: {projection.pagesProjected.toLocaleString("pt-BR")} pág.
              </div>
            </div>
          </div>

          {!projection.reliable && (
            <p className="text-[10.5px] text-warning bg-warning-soft border border-warning-border rounded-lg px-2.5 py-1.5">
              Amostra inicial do ano ({projection.daysElapsed}d &lt; 14d): projeção anual ainda sensível a variações.
            </p>
          )}
        </div>

        {/* Pace 7D / 30D / 90D + Streaks */}
        <div className="lg:col-span-7 bg-surface rounded-xl border border-border p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-content flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-info" />
              <span>Ritmo de Leitura (Corrido vs Dia Ativo)</span>
            </h2>
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-warning-soft border border-warning-border text-warning font-bold tabular-nums">
                <Flame className="w-3 h-3" /> Streak: {streak.current}d (rec. {streak.best}d)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            {pace.map((w) => (
              <div
                key={w.days}
                className="p-3 rounded-xl bg-surface-soft border border-border-soft space-y-1"
              >
                <div className="text-[10.5px] font-extrabold text-content-muted">
                  Últimos {w.days}D
                </div>
                <div className="text-lg font-black text-content tabular-nums">
                  {w.perCalendarDay} p/d
                </div>
                <div className="text-[10px] text-content-muted tabular-nums">
                  {w.pages} pág • {w.activeDays}d ativos
                </div>
                <div className="text-[10px] font-bold text-brand tabular-nums">
                  Dia ativo: {w.perActiveDay != null ? `${w.perActiveDay} p/d` : "—"}
                </div>
              </div>
            ))}
          </div>

          {/* WIP & Queue Strip */}
          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-border-soft text-xs">
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-surface-soft border border-border-soft">
              <span className="font-bold text-content-muted flex items-center gap-1">
                <BookOpen className="w-3.5 h-3.5 text-brand" /> WIP Lendo
              </span>
              <span className="font-extrabold tabular-nums">
                {wip.active} ativo(s)
                {wip.stagnant > 0 && (
                  <span className="text-danger ml-1">
                    • {wip.stagnant} estagnado(s)
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-surface-soft border border-border-soft">
              <span className="font-bold text-content-muted flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-purple" /> Fila Quero Ler ({queue.toRead})
              </span>
              <span className="font-extrabold tabular-nums text-content">
                {queue.monthsToClear != null
                  ? queue.yearsToClear != null && queue.yearsToClear >= 1
                    ? `~${queue.yearsToClear} ano(s)`
                    : `~${queue.monthsToClear} meses`
                  : "—"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: 53-Week Reading Heatmap */}
      <div className="bg-surface rounded-xl border border-border p-4 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-content flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-brand" />
              <span>Heatmap de Leitura (Últimas 53 Semanas)</span>
            </h3>
            <p className="text-[11px] text-content-muted">
              {heatmap.activeDays} dia(s) com leitura • Pico: {heatmap.maxPages} pág./dia
            </p>
          </div>
        </div>
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1">
            {heatmap.weeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1">
                {week.map((cell) => (
                  <div
                    key={cell.date}
                    style={{
                      backgroundColor: cell.future
                        ? "transparent"
                        : HEATMAP_COLORS[cell.level],
                    }}
                    className={`w-3 h-3 rounded-[2px] ${
                      cell.future ? "border border-dashed border-border-soft" : ""
                    }`}
                    title={
                      cell.future
                        ? cell.date
                        : `${formatShortDate(cell.date)}: ${cell.pages} página(s)`
                    }
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 3: 12-Month Series + Weekday Profile + Funnel & Abandonment */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 bg-surface rounded-xl border border-border p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-content flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-brand" />
            <span>Páginas & Livros Concluídos (12M)</span>
          </h3>
          <div className="grid grid-cols-12 gap-1 items-end h-32 pt-2">
            {monthly.map((m) => (
              <div
                key={m.month}
                className="flex flex-col items-center justify-end h-full gap-1"
                title={`${m.month}: ${m.pages} pág. • ${m.activeDays}d ativos • ${m.booksFinished} livro(s) concluído(s)`}
              >
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className="w-full max-w-[18px] rounded-t bg-brand-bg"
                    style={{
                      height: `${Math.max(
                        m.pages > 0 ? 6 : 2,
                        Math.round((m.pages / maxMonthlyPages) * 100)
                      )}%`,
                      opacity: m.pages > 0 ? 0.9 : 0.2,
                    }}
                  />
                </div>
                <span className="text-[9px] font-bold text-content-muted tabular-nums">
                  {m.month.slice(5, 7)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 bg-surface rounded-xl border border-border p-4 shadow-2xs space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
            Perfil por Dia da Semana (90D)
          </h3>
          <div className="space-y-1.5 text-xs">
            {weekdays.map((wd) => (
              <div key={wd.index} className="flex items-center gap-2">
                <span className="w-7 font-bold text-content">{wd.label}</span>
                <div className="flex-1 h-2 rounded-full bg-surface-raised overflow-hidden">
                  <div
                    className="h-full bg-brand-bg rounded-full"
                    style={{ width: `${wd.activeRatePct}%` }}
                  />
                </div>
                <span className="w-10 text-right font-bold tabular-nums text-brand">
                  {wd.activeRatePct}%
                </span>
                <span className="w-14 text-right text-[10.5px] tabular-nums text-content-muted">
                  {wd.avgPages} p/d
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3 bg-surface rounded-xl border border-border p-4 shadow-2xs space-y-2.5 text-xs">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
            Funil & Ponto de Abandono
          </h3>
          <div className="space-y-1.5 tabular-nums">
            <div className="flex justify-between">
              <span className="text-content-muted">Iniciados</span>
              <span className="font-bold">{funnel.started}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-success font-semibold">Concluídos</span>
              <span className="font-extrabold text-success">
                {funnel.finished} ({funnel.completionRatePct ?? 0}%)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-info font-semibold">Em andamento</span>
              <span className="font-extrabold text-info">
                {funnel.reading} ({funnel.inProgressPct ?? 0}%)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-danger font-semibold">Abandonados</span>
              <span className="font-extrabold text-danger">
                {funnel.abandoned} ({funnel.abandonRatePct ?? 0}%)
              </span>
            </div>
          </div>
          {funnel.abandonMidpointPct != null && (
            <div className="pt-2 border-t border-border-soft text-[11px] text-content-muted">
              Ponto médio de abandono:{" "}
              <strong className="text-content">
                {funnel.abandonMidpointPct}%
              </strong>{" "}
              do livro (mediana {funnel.abandonMidpointMedianPct}%, n={funnel.abandonMidpointSample})
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
