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
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#ffebee] border border-[#ef9a9a] text-[10px] font-bold text-[#9e1c1c]"
        title={`Sem log de leitura há ${eta.daysSinceLastLog ?? ">14"} dias (RN-30)`}
      >
        <AlertTriangle className="w-2.5 h-2.5" />
        <span>Estagnado ({eta.daysSinceLastLog}d)</span>
      </span>
    );
  }

  if (eta.state === "no_total") {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#eff3f0] border border-[#d5ded8] text-[10px] font-semibold text-[#526657]">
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
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#e8f5e9] border border-[#a5d6a7] text-[10px] font-bold text-[#1b5e20] tabular-nums"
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
      <div className="bg-white w-full max-w-sm rounded-2xl border border-[#cfd8d2] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#d8e0da] bg-[#eff3f0] flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#141f17]">
            <SlidersHorizontal className="w-4 h-4 text-[#2d6a3e]" />
            <span>Metas de Leitura (RN-30)</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white text-[#526657] cursor-pointer"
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
            <span className="font-bold text-[#37473b]">Livros concluídos por ano</span>
            <input
              type="number"
              min={1}
              max={200}
              value={booksPerYear}
              onChange={(e) => setBooksPerYear(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-[#cfd8d2] tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="font-bold text-[#37473b]">Meta de páginas por dia</span>
            <input
              type="number"
              min={1}
              max={500}
              value={pagesPerDay}
              onChange={(e) => setPagesPerDay(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-[#cfd8d2] tabular-nums"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#e4ebe6]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 rounded-lg border border-[#cfd8d2] bg-white font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-9 px-4 rounded-lg bg-[#2d6a3e] hover:bg-[#204f2d] text-white font-bold cursor-pointer disabled:opacity-60"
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
        <div className="lg:col-span-5 bg-white rounded-xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
              <Target className="w-4 h-4 text-[#2d6a3e]" />
              <span>Projeção Anual {projection.year}</span>
            </h2>
            <button
              type="button"
              onClick={onOpenGoals}
              className="text-[11px] font-bold text-[#2d6a3e] hover:underline cursor-pointer"
            >
              Editar metas
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1">
              <div className="text-[10.5px] font-bold text-[#526657]">
                Livros no Ano
              </div>
              <div className="text-xl font-black text-[#141f17] tabular-nums">
                {projection.booksFinished} / {projection.booksGoal}
              </div>
              <div
                className={`text-[10.5px] font-bold ${
                  projection.booksOnTrack ? "text-[#1b5e20]" : "text-[#8d5500]"
                }`}
              >
                Projeção: {projection.booksProjected} livros
              </div>
              {projection.booksNeededPerMonth != null && (
                <div className="text-[10px] text-[#526657]">
                  Precisa {projection.booksNeededPerMonth}/mês
                </div>
              )}
            </div>

            <div className="p-3 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1">
              <div className="text-[10.5px] font-bold text-[#526657]">
                Páginas no Ano
              </div>
              <div className="text-xl font-black text-[#141f17] tabular-nums">
                {projection.pagesYtd.toLocaleString("pt-BR")}
              </div>
              <div
                className={`text-[10.5px] font-bold ${
                  projection.pagesOnTrack ? "text-[#1b5e20]" : "text-[#8d5500]"
                }`}
              >
                Meta: {projection.pagesGoal.toLocaleString("pt-BR")} ({analytics.goals.pagesPerDay}/d)
              </div>
              <div className="text-[10px] text-[#526657]">
                Proj.: {projection.pagesProjected.toLocaleString("pt-BR")} pág.
              </div>
            </div>
          </div>

          {!projection.reliable && (
            <p className="text-[10.5px] text-[#8d5500] bg-[#fff8e1] border border-[#ffe082] rounded-lg px-2.5 py-1.5">
              Amostra inicial do ano ({projection.daysElapsed}d &lt; 14d): projeção anual ainda sensível a variações.
            </p>
          )}
        </div>

        {/* Pace 7D / 30D / 90D + Streaks */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#cfd8d2] p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#0284c7]" />
              <span>Ritmo de Leitura (Corrido vs Dia Ativo)</span>
            </h2>
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#fff8e1] border border-[#ffe082] text-[#8d5500] font-bold tabular-nums">
                <Flame className="w-3 h-3" /> Streak: {streak.current}d (rec. {streak.best}d)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            {pace.map((w) => (
              <div
                key={w.days}
                className="p-3 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1"
              >
                <div className="text-[10.5px] font-extrabold text-[#526657]">
                  Últimos {w.days}D
                </div>
                <div className="text-lg font-black text-[#141f17] tabular-nums">
                  {w.perCalendarDay} p/d
                </div>
                <div className="text-[10px] text-[#526657] tabular-nums">
                  {w.pages} pág • {w.activeDays}d ativos
                </div>
                <div className="text-[10px] font-bold text-[#2d6a3e] tabular-nums">
                  Dia ativo: {w.perActiveDay != null ? `${w.perActiveDay} p/d` : "—"}
                </div>
              </div>
            ))}
          </div>

          {/* WIP & Queue Strip */}
          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#e4ebe6] text-xs">
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#f8faf8] border border-[#e4ebe6]">
              <span className="font-bold text-[#526657] flex items-center gap-1">
                <BookOpen className="w-3.5 h-3.5 text-[#2d6a3e]" /> WIP Lendo
              </span>
              <span className="font-extrabold tabular-nums">
                {wip.active} ativo(s)
                {wip.stagnant > 0 && (
                  <span className="text-[#9e1c1c] ml-1">
                    • {wip.stagnant} estagnado(s)
                  </span>
                )}
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#f8faf8] border border-[#e4ebe6]">
              <span className="font-bold text-[#526657] flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-[#7c3aed]" /> Fila Quero Ler ({queue.toRead})
              </span>
              <span className="font-extrabold tabular-nums text-[#141f17]">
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
      <div className="bg-white rounded-xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#2d6a3e]" />
              <span>Heatmap de Leitura (Últimas 53 Semanas)</span>
            </h3>
            <p className="text-[11px] text-[#526657]">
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
                      cell.future ? "border border-dashed border-[#e4ebe6]" : ""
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
        <div className="lg:col-span-5 bg-white rounded-xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-[#2d6a3e]" />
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
                    className="w-full max-w-[18px] rounded-t bg-[#2d6a3e]"
                    style={{
                      height: `${Math.max(
                        m.pages > 0 ? 6 : 2,
                        Math.round((m.pages / maxMonthlyPages) * 100)
                      )}%`,
                      opacity: m.pages > 0 ? 0.9 : 0.2,
                    }}
                  />
                </div>
                <span className="text-[9px] font-bold text-[#526657] tabular-nums">
                  {m.month.slice(5, 7)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white rounded-xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
            Perfil por Dia da Semana (90D)
          </h3>
          <div className="space-y-1.5 text-xs">
            {weekdays.map((wd) => (
              <div key={wd.index} className="flex items-center gap-2">
                <span className="w-7 font-bold text-[#141f17]">{wd.label}</span>
                <div className="flex-1 h-2 rounded-full bg-[#eff3f0] overflow-hidden">
                  <div
                    className="h-full bg-[#2d6a3e] rounded-full"
                    style={{ width: `${wd.activeRatePct}%` }}
                  />
                </div>
                <span className="w-10 text-right font-bold tabular-nums text-[#2d6a3e]">
                  {wd.activeRatePct}%
                </span>
                <span className="w-14 text-right text-[10.5px] tabular-nums text-[#526657]">
                  {wd.avgPages} p/d
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3 bg-white rounded-xl border border-[#cfd8d2] p-4 shadow-2xs space-y-2.5 text-xs">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
            Funil & Ponto de Abandono
          </h3>
          <div className="space-y-1.5 tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#526657]">Iniciados</span>
              <span className="font-bold">{funnel.started}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#1b5e20] font-semibold">Concluídos</span>
              <span className="font-extrabold text-[#1b5e20]">
                {funnel.finished} ({funnel.completionRatePct ?? 0}%)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#0369a1] font-semibold">Em andamento</span>
              <span className="font-extrabold text-[#0369a1]">
                {funnel.reading} ({funnel.inProgressPct ?? 0}%)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9e1c1c] font-semibold">Abandonados</span>
              <span className="font-extrabold text-[#9e1c1c]">
                {funnel.abandoned} ({funnel.abandonRatePct ?? 0}%)
              </span>
            </div>
          </div>
          {funnel.abandonMidpointPct != null && (
            <div className="pt-2 border-t border-[#e4ebe6] text-[11px] text-[#526657]">
              Ponto médio de abandono:{" "}
              <strong className="text-[#141f17]">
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
