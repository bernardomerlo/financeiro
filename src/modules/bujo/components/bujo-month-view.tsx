"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Disc3,
  ExternalLink,
  Loader2,
  Moon,
  Save,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { formatBRL, formatShortDate } from "@/lib/format";
import { formatDurationHoursMinutes } from "@/modules/health/health-sync";
import { saveBujoMonthConsiderationsAction } from "@/modules/bujo/actions";
import { WEEKDAY_NAMES_PT } from "@/modules/bujo/bujo-utils";
import { useSerializedMutationQueue } from "@/modules/bujo/use-mutation-queue";
import { NavLink } from "@/core/components/nav-link";
import { TaskBatchEntry } from "./task-batch-entry";
import {
  EASE_FLUID,
  FadeSection,
  SPRING_SNAPPY,
} from "@/core/components/motion-primitives";
import type { BujoMonthViewData } from "../types";

interface BujoMonthViewProps {
  data: BujoMonthViewData;
  todayIso: string;
}

function SleepSvgChart({
  title,
  unit,
  points,
  minY,
  maxY,
  idealMinY,
  idealMaxY,
}: {
  title: string;
  unit: string;
  points: Array<{ label: string; value: number | null }>;
  minY: number;
  maxY: number;
  idealMinY: number;
  idealMaxY: number;
}) {
  const validPoints = points.filter((p) => p.value != null) as Array<{
    label: string;
    value: number;
  }>;

  const w = 640;
  const h = 180;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const yPos = (val: number) => {
    const clamped = Math.max(minY, Math.min(maxY, val));
    const ratio = (clamped - minY) / (maxY - minY || 1);
    return padT + plotH - ratio * plotH;
  };

  const xPos = (idx: number, total: number) => {
    if (total <= 1) return padL + plotW / 2;
    return padL + (idx / (total - 1)) * plotW;
  };

  const idealTop = yPos(idealMaxY);
  const idealBottom = yPos(idealMinY);

  const polyline = validPoints
    .map((pt, idx) => `${xPos(idx, validPoints.length)},${yPos(pt.value)}`)
    .join(" ");

  return (
    <div className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
        <span className="font-extrabold text-content">{title}</span>
        <span className="text-[11px] text-content-muted">
          Faixa ideal: {idealMinY}–{idealMaxY} {unit}
        </span>
      </div>

      {validPoints.length === 0 ? (
        <div className="h-36 flex items-center justify-center text-xs text-content-muted border border-dashed border-border rounded-lg">
          Sem dados de sono neste mês ainda.
        </div>
      ) : (
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-44">
          <rect
            x={padL}
            y={idealTop}
            width={plotW}
            height={Math.max(2, idealBottom - idealTop)}
            fill="rgba(45, 106, 62, 0.12)"
          />
          {[minY, Math.round((minY + maxY) / 2), maxY].map((tick) => (
            <g key={tick}>
              <line
                x1={padL}
                x2={w - padR}
                y1={yPos(tick)}
                y2={yPos(tick)}
                stroke="#e4ebe6"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 6}
                y={yPos(tick) + 3}
                textAnchor="end"
                fontSize="10"
                fill="var(--content-muted)"
              >
                {tick}
              </text>
            </g>
          ))}

          <motion.polyline
            fill="none"
            stroke="#0284c7"
            strokeWidth="2.2"
            points={polyline}
            initial={{ pathLength: 0, opacity: 0.4 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.55, ease: EASE_FLUID }}
          />

          {validPoints.map((pt, idx) => (
            <g key={`${pt.label}-${idx}`}>
              <circle
                cx={xPos(idx, validPoints.length)}
                cy={yPos(pt.value)}
                r="3.2"
                fill={pt.value >= idealMinY ? "#2d6a3e" : "#e11d48"}
                stroke="#ffffff"
                strokeWidth="1"
              >
                <title>
                  {pt.label}: {pt.value} {unit}
                </title>
              </circle>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

export function BujoMonthView({ data, todayIso }: BujoMonthViewProps) {
  const { enqueue, isSyncing } = useSerializedMutationQueue();
  const [considerations, setConsiderations] = useState(
    data.considerationsMarkdown
  );
  const [dirty, setDirty] = useState(false);
  const lastSavedRef = useRef(data.considerationsMarkdown);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    setConsiderations(data.considerationsMarkdown);
    lastSavedRef.current = data.considerationsMarkdown;
    setDirty(false);
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, [data.yearMonth, data.considerationsMarkdown]);

  const dayByDate = useMemo(
    () => new Map(data.days.map((d) => [d.date, d])),
    [data.days]
  );

  function flushConsiderations(textToSave: string, showToast = false) {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (textToSave === lastSavedRef.current) {
      setDirty(false);
      return;
    }

    const prevSaved = lastSavedRef.current;
    setDirty(false);
    enqueue({
      run: () =>
        saveBujoMonthConsiderationsAction({
          yearMonth: data.yearMonth,
          considerationsMarkdown: textToSave,
        }),
      onSuccess: () => {
        lastSavedRef.current = textToSave;
        if (showToast) toast.success("Considerações do mês salvas.");
      },
      rollback: () => {
        lastSavedRef.current = prevSaved;
        setDirty(true);
      },
      errorMessage: "Erro ao salvar considerações do mês",
    });
  }

  function handleChangeConsiderations(nextText: string) {
    setConsiderations(nextText);
    setDirty(nextText !== lastSavedRef.current);
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      flushConsiderations(nextText, false);
    }, 650);
  }

  return (
    <div className="space-y-3">
      {/* Month Header */}
      <FadeSection className="bg-surface rounded-xl border border-border p-3 shadow-2xs flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 max-w-full">
          <motion.div whileTap={{ scale: 0.92 }} transition={SPRING_SNAPPY} className="shrink-0">
            <NavLink
              href={`/bujo/mes/${data.prevYearMonth}`}
              icon={<ChevronLeft className="w-4 h-4" />}
              spinnerClassName="w-4 h-4 animate-spin text-brand"
              className="w-8 h-8 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised flex items-center justify-center shrink-0"
              title={`Mês anterior (${data.prevYearMonth})`}
            />
          </motion.div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-extrabold text-content">
                {data.monthName} de {data.year}
              </h1>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                  isSyncing || dirty
                    ? "bg-warning-soft text-warning"
                    : "bg-surface-raised text-content-muted"
                }`}
              >
                {isSyncing ? (
                  <>
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    <span>Salvando</span>
                  </>
                ) : dirty ? (
                  <span>Digitando...</span>
                ) : (
                  <>
                    <CheckCircle2 className="w-2.5 h-2.5 text-brand" />
                    <span>Salvo</span>
                  </>
                )}
              </span>
            </div>
            <p className="text-[11px] text-content-muted">
              Agregação automática de tarefas, sono, hábitos e gastos do mês
            </p>
          </div>
          <motion.div whileTap={{ scale: 0.92 }} transition={SPRING_SNAPPY} className="shrink-0">
            <NavLink
              href={`/bujo/mes/${data.nextYearMonth}`}
              icon={<ChevronRight className="w-4 h-4" />}
              spinnerClassName="w-4 h-4 animate-spin text-brand"
              className="w-8 h-8 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised flex items-center justify-center shrink-0"
              title={`Próximo mês (${data.nextYearMonth})`}
            />
          </motion.div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
          <span className="px-2.5 py-1 rounded-lg bg-surface-raised border border-border font-semibold">
            Sono médio:{" "}
            <strong>
              {data.stats.avgSleepMinutes != null
                ? formatDurationHoursMinutes(data.stats.avgSleepMinutes)
                : "--"}
            </strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-surface-raised border border-border font-semibold">
            Score médio: <strong>{data.stats.avgSleepScore ?? "--"}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-success-soft border border-success-border text-success font-bold">
            💪 {data.stats.gymDays} • 🚴 {data.stats.cardioDays} • 💊{" "}
            {data.stats.vitaminDays} • 📖 {data.stats.readingDays}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-surface-raised border border-border font-semibold">
            Diário Mês:{" "}
            <strong>{formatBRL(data.stats.totalDailySpent)}</strong>
          </span>
        </div>
      </FadeSection>

      {/* Calendar Grid */}
      <FadeSection
        delay={0.04}
        className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2"
      >
        <TaskBatchEntry year={data.year} yearMonth={data.yearMonth} />
        <h2 className="text-xs font-extrabold text-content uppercase tracking-wider">
          Calendário do Mês & Compromissos Pendentes
        </h2>

        <div className="overflow-x-auto thin-scroll -mx-1 px-1">
          <div className="grid grid-cols-7 gap-1 min-w-[540px] sm:min-w-0">
            {WEEKDAY_NAMES_PT.map((dow) => (
              <div
                key={dow}
                className="text-center text-[11px] font-bold text-content-muted py-1"
              >
                {dow}
              </div>
            ))}

            {data.calendarWeeks.flat().map((cell, idx) => {
              if (!cell.date || !cell.dayNumber) {
                return <div key={`empty-${idx}`} className="min-h-[76px]" />;
              }
              const dayRow = dayByDate.get(cell.date);
              const isToday = cell.date === todayIso;
              const isPast = cell.date < todayIso;

              return (
                <Link
                  key={cell.date}
                  href={`/bujo/${cell.date}`}
                  className={`min-h-[76px] min-w-0 overflow-hidden rounded-lg border p-1.5 flex flex-col justify-between transition-colors ${
                    isToday
                      ? "border-2 border-brand bg-success-soft/60"
                      : isPast
                        ? "border-border-soft bg-surface-soft/70 hover:bg-surface-raised"
                        : "border-border bg-surface hover:bg-surface-soft"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11px] font-extrabold tabular-nums ${
                        isToday ? "text-success" : "text-content"
                      }`}
                    >
                      {cell.dayNumber}
                    </span>
                    <span className="text-[10px] truncate">
                      {dayRow?.didGym ? "💪" : ""}
                      {dayRow?.didCardio ? "🚴" : ""}
                      {dayRow?.didVitamin ? "💊" : ""}
                      {dayRow?.didReading ? "📖" : ""}
                    </span>
                  </div>

                  <div className="space-y-0.5 my-1 min-w-0">
                    {dayRow?.pendingTasks.slice(0, 2).map((task) => (
                      <div
                        key={task.id}
                        className="text-[10px] leading-tight font-medium text-brand truncate"
                        title={task.title}
                      >
                        • {task.title}
                      </div>
                    ))}
                    {dayRow && dayRow.pendingTasks.length > 2 && (
                      <div className="text-[9px] font-bold text-content-muted">
                        +{dayRow.pendingTasks.length - 2} mais
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[9px] text-content-muted tabular-nums gap-1">
                    <span className="truncate">
                      {dayRow?.sleepScore != null ? `💤${dayRow.sleepScore}` : ""}
                      {dayRow?.dailyAlbum ? (
                        <span
                          className="ml-1 text-success font-bold"
                          title={`Álbum: ${dayRow.dailyAlbum.albumName} — ${dayRow.dailyAlbum.artist}${
                            dayRow.dailyAlbum.effectiveRating != null
                              ? ` (${dayRow.dailyAlbum.effectiveRating}★)`
                              : ""
                          }`}
                        >
                          🎵
                          {dayRow.dailyAlbum.effectiveRating != null
                            ? `${dayRow.dailyAlbum.effectiveRating}★`
                            : ""}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0">
                      {dayRow && dayRow.dailySpent > 0
                        ? `R$${Math.round(dayRow.dailySpent)}`
                        : ""}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </FadeSection>

      {/* Sleep Charts */}
      <FadeSection delay={0.08} className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <SleepSvgChart
          title="Horas de Sono"
          unit="h"
          minY={3}
          maxY={12}
          idealMinY={7}
          idealMaxY={10}
          points={data.days.map((d) => ({
            label: formatShortDate(d.date),
            value:
              d.sleepMinutes != null
                ? Number((d.sleepMinutes / 60).toFixed(2))
                : null,
          }))}
        />

        <SleepSvgChart
          title="Nota Sono (Sleep Score)"
          unit="pts"
          minY={30}
          maxY={100}
          idealMinY={75}
          idealMaxY={100}
          points={data.days.map((d) => ({
            label: formatShortDate(d.date),
            value: d.sleepScore,
          }))}
        />
      </FadeSection>

      {/* Monthly Considerations + Log Anual Commitments */}
      <FadeSection delay={0.12} className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-6 bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold text-content uppercase tracking-wider">
              Considerações de {data.monthName}
            </h2>
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              transition={SPRING_SNAPPY}
              onClick={() => flushConsiderations(considerations, true)}
              className="h-7 px-2.5 rounded-lg bg-brand-bg text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Salvar</span>
            </motion.button>
          </div>
          <textarea
            value={considerations}
            onChange={(e) => handleChangeConsiderations(e.target.value)}
            onBlur={() => {
              if (considerations !== lastSavedRef.current) {
                flushConsiderations(considerations, false);
              }
            }}
            rows={4}
            placeholder="Resumo e considerações gerais do mês..."
            className="w-full p-2.5 rounded-lg border border-border text-xs text-content focus:outline-none focus:ring-2 focus:ring-brand"
          />
        </div>

        <div className="lg:col-span-6 bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold text-content uppercase tracking-wider">
              Compromissos do Log Anual ({data.annualCommitments.length})
              {" · "}Registros diários ({data.dailyLogEntries.length})
            </h2>
            <Link
              href={`/bujo/anual/${data.year}`}
              className="text-[11px] font-bold text-brand hover:underline shrink-0"
            >
              Gerenciar no Log Anual →
            </Link>
          </div>

          {data.annualCommitments.length === 0 &&
          data.dailyLogEntries.length === 0 ? (
            <div className="text-xs text-content-muted py-4 text-center">
              Nenhum registro para {data.monthName}.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto thin-scroll">
              {data.dailyLogEntries.map((entry) => (
                <article
                  key={entry.date}
                  className="p-2 rounded-lg bg-surface-soft border border-border-soft text-xs space-y-1"
                >
                  <Link
                    href={`/bujo/${entry.date}`}
                    className="font-bold text-brand hover:underline"
                  >
                    {formatShortDate(entry.date)}
                  </Link>
                  {entry.note.trim() && (
                    <p className="whitespace-pre-wrap break-words line-clamp-3 text-content-muted">
                      {entry.note.trim()}
                    </p>
                  )}
                  {entry.tasks.length > 0 && (
                    <ul className="space-y-0.5">
                      {entry.tasks.map((task) => (
                        <li
                          key={task.id}
                          className={`break-words ${
                            task.status !== "todo"
                              ? "line-through text-content-muted"
                              : "text-content"
                          }`}
                        >
                          • {task.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
              {data.annualCommitments.map((c) => (
                <div
                  key={c.id}
                  className="p-2 rounded-lg bg-surface-soft border border-border-soft text-xs flex items-center justify-between gap-2 min-w-0"
                >
                  <span
                    className={`min-w-0 break-words ${
                      c.status !== "todo"
                        ? "line-through text-content-muted"
                        : "font-medium text-content"
                    }`}
                  >
                    {c.title}
                  </span>
                  {c.date && (
                    <Link
                      href={`/bujo/${c.date}`}
                      className="text-[10px] font-bold text-brand bg-success-soft px-1.5 py-0.5 rounded shrink-0"
                    >
                      {formatShortDate(c.date)}
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </FadeSection>

      {/* Consolidated Daily Table */}
      <FadeSection
        delay={0.16}
        className="bg-surface rounded-xl border border-border shadow-2xs overflow-hidden"
      >
        <div className="px-3.5 py-2.5 border-b border-border-soft flex items-center justify-between">
          <h2 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-brand" />
            <span>Tabela Consolidada do Mês</span>
          </h2>
          <Moon className="w-3.5 h-3.5 text-content-muted" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-xs text-left border-collapse">
            <thead className="bg-surface-raised text-content-muted font-bold">
              <tr>
                <th className="py-2 px-3 whitespace-nowrap">Data</th>
                <th className="py-2 px-2 whitespace-nowrap">Sono</th>
                <th className="py-2 px-2 whitespace-nowrap">Nota Sono</th>
                <th className="py-2 px-2 text-center whitespace-nowrap">Academia</th>
                <th className="py-2 px-2 text-center whitespace-nowrap">Cardio</th>
                <th className="py-2 px-2 text-center whitespace-nowrap">Vitamina</th>
                <th className="py-2 px-2 text-center whitespace-nowrap">Leitura</th>
                <th className="py-2 px-2 whitespace-nowrap">Álbum (1001)</th>
                <th className="py-2 px-3 text-right whitespace-nowrap">Diário (R$)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e4ebe6] tabular-nums">
              {data.days.map((row) => (
                <tr
                  key={row.date}
                  className={`hover:bg-surface-soft ${
                    row.date === todayIso ? "bg-success-soft/40 font-semibold" : ""
                  }`}
                >
                  <td className="py-1.5 px-3">
                    <Link
                      href={`/bujo/${row.date}`}
                      className="text-brand font-semibold hover:underline"
                    >
                      {row.date} ({row.weekdayShort})
                    </Link>
                  </td>
                  <td className="py-1.5 px-2">
                    {row.sleepMinutes != null
                      ? formatDurationHoursMinutes(row.sleepMinutes)
                      : "—"}
                  </td>
                  <td className="py-1.5 px-2">
                    {row.sleepScore != null ? (
                      <span
                        className={`px-1.5 py-0.2 rounded text-[11px] font-bold ${
                          row.sleepScore >= 75
                            ? "bg-success-soft text-success"
                            : "bg-danger-soft text-danger"
                        }`}
                      >
                        {row.sleepScore}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    {row.didGym ? "✅" : "❌"}
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    {row.didCardio ? "✅" : "❌"}
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    {row.didVitamin ? "✅" : "❌"}
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    {row.didReading ? "✅" : "❌"}
                  </td>
                  <td className="py-1.5 px-2 max-w-[220px]">
                    {row.dailyAlbum ? (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <a
                          href={row.dailyAlbum.spotifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-content hover:text-[#1db954] font-semibold truncate min-w-0"
                          title={`${row.dailyAlbum.albumName} — ${row.dailyAlbum.artist} (Abrir no Spotify)`}
                        >
                          <Disc3 className="w-3 h-3 text-[#1db954] shrink-0" />
                          <span className="truncate">
                            {row.dailyAlbum.albumName}
                          </span>
                          <ExternalLink className="w-2.5 h-2.5 opacity-60 shrink-0" />
                        </a>
                        {row.dailyAlbum.effectiveRating != null && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-warning-soft border border-warning-border text-[10px] font-bold text-warning shrink-0">
                            {row.dailyAlbum.effectiveRating}
                            <Star className="w-2.5 h-2.5 fill-[#f59e0b] text-warning" />
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-content-subtle">—</span>
                    )}
                  </td>
                  <td className="py-1.5 px-3 text-right font-semibold">
                    {row.dailySpent > 0 ? formatBRL(row.dailySpent) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FadeSection>

      {/* Monthly Executive BI Summary (RN-28) */}
      {data.executiveSummary && (
        <FadeSection className="bg-surface rounded-xl border border-border p-4 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-content">
                Resumo Executivo do Mês (RN-28)
              </h2>
              <p className="text-[11px] text-content-muted">
                Execução raiz vs subtarefas • Qualidade dos dias (0–4 hábitos) • Perfil Seg–Dom • Entidades mais mencionadas
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
              <span className="px-2 py-0.5 rounded-full bg-success-soft border border-success-border text-success font-bold">
                Raiz: {data.executiveSummary.tasks.root.executionPct ?? "--"}% (
                {data.executiveSummary.tasks.root.done}/
                {data.executiveSummary.tasks.root.done + data.executiveSummary.tasks.root.open})
              </span>
              <span className="px-2 py-0.5 rounded-full bg-surface-raised border border-border text-content-muted font-bold">
                Subtarefas: {data.executiveSummary.tasks.subtasks.executionPct ?? "--"}%
              </span>
              {data.executiveSummary.tasks.overallCancelRatePct != null && (
                <span
                  className={`px-2 py-0.5 rounded-full font-bold border ${
                    data.executiveSummary.tasks.overallCancelRateAlert
                      ? "bg-danger-soft text-danger border-danger-border"
                      : "bg-surface-soft text-content-muted border-border"
                  }`}
                >
                  Descarte: {data.executiveSummary.tasks.overallCancelRatePct}%
                </span>
              )}
            </div>
          </div>

          {/* 4 Habits KPIs with streaks & MoM deltas */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {data.executiveSummary.habits.map((h) => (
              <div
                key={h.key}
                className="p-3 rounded-xl bg-surface-soft border border-border-soft space-y-1 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-content">{h.label}</span>
                  <span className="font-black text-brand tabular-nums">
                    {h.pct != null ? `${h.pct}%` : "--"}
                  </span>
                </div>
                <div className="text-[10.5px] text-content-muted tabular-nums">
                  {h.daysDone}/{h.elapsedDays}d ({h.weeklyAvg}x/sem • meta {h.weeklyTarget}x)
                </div>
                <div className="flex items-center justify-between text-[10px] text-content-muted tabular-nums">
                  <span>
                    Streak: <strong>{h.currentStreak}d</strong> (rec. {h.bestStreak}d)
                  </span>
                  {h.deltaPct != null && h.deltaPct !== 0 && (
                    <span
                      className={`font-bold ${
                        h.deltaPct > 0 ? "text-success" : "text-danger"
                      }`}
                    >
                      {h.deltaPct > 0 ? "+" : ""}
                      {h.deltaPct}pp
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Day Quality Distribution + Weekday Profile + Top Entities */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-4 p-3 rounded-xl bg-surface-soft border border-border-soft space-y-2 text-xs">
              <div className="font-extrabold text-content">
                Qualidade dos Dias ({data.executiveSummary.dayQuality.elapsedDays}d decorridos)
              </div>
              <div className="h-3 rounded-full bg-surface-inset overflow-hidden flex">
                <div
                  className="bg-brand-strong-bg"
                  style={{ width: `${data.executiveSummary.dayQuality.perfectPct ?? 0}%` }}
                  title={`4/4 Perfeitos: ${data.executiveSummary.dayQuality.perfectDays}d`}
                />
                <div
                  className="bg-[#49af5d]"
                  style={{ width: `${data.executiveSummary.dayQuality.goodPct ?? 0}%` }}
                  title={`2–3/4 Bons: ${data.executiveSummary.dayQuality.goodDays}d`}
                />
                <div
                  className="bg-[#d97706]"
                  style={{ width: `${data.executiveSummary.dayQuality.lowPct ?? 0}%` }}
                  title={`1/4 Baixos: ${data.executiveSummary.dayQuality.lowDays}d`}
                />
                <div
                  className="bg-[#cbd5e1]"
                  style={{ width: `${data.executiveSummary.dayQuality.zeroPct ?? 0}%` }}
                  title={`0/4 Zerados: ${data.executiveSummary.dayQuality.zeroDays}d`}
                />
              </div>
              <div className="grid grid-cols-2 gap-1 text-[10.5px] text-content-muted tabular-nums">
                <span>🟢 4/4: <strong>{data.executiveSummary.dayQuality.perfectDays}d</strong></span>
                <span>🟩 2–3/4: <strong>{data.executiveSummary.dayQuality.goodDays}d</strong></span>
                <span>🟠 1/4: <strong>{data.executiveSummary.dayQuality.lowDays}d</strong></span>
                <span>⚪ 0/4: <strong>{data.executiveSummary.dayQuality.zeroDays}d</strong></span>
              </div>
              <div className="pt-1.5 border-t border-border-soft text-[10.5px] text-content-muted">
                Log Anual: <strong>{data.executiveSummary.annualLogFulfillment.fulfillmentPct ?? "--"}%</strong> cumprido •{" "}
                Diário escrito: <strong>{data.executiveSummary.journalPct ?? "--"}%</strong> ({data.executiveSummary.journalDays}d)
              </div>
            </div>

            <div className="lg:col-span-4 p-3 rounded-xl bg-surface-soft border border-border-soft space-y-1.5 text-xs">
              <div className="font-extrabold text-content">
                Perfil por Dia da Semana (Seg–Dom)
              </div>
              <div className="space-y-1">
                {data.executiveSummary.weekdayProfile.map((w) => (
                  <div key={w.weekdayIndex} className="flex items-center gap-2 text-[11px]">
                    <span className="w-7 font-bold text-content">{w.label}</span>
                    <div className="flex-1 h-2 rounded-full bg-surface-inset overflow-hidden">
                      <div
                        className="h-full bg-brand-bg rounded-full"
                        style={{ width: `${Math.min(100, ((w.avgHabits ?? 0) / 4) * 100)}%` }}
                      />
                    </div>
                    <span className="w-11 text-right font-bold tabular-nums text-brand">
                      {w.avgHabits != null ? `${w.avgHabits.toFixed(1)}/4` : "—"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4 p-3 rounded-xl bg-surface-soft border border-border-soft space-y-2 text-xs">
              <div className="font-extrabold text-content">
                Entidades Mais Citadas no Mês
              </div>
              {data.executiveSummary.topEntities.length === 0 ? (
                <p className="text-[11px] text-content-muted">
                  Nenhuma entidade conectada via links neste mês ainda.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {data.executiveSummary.topEntities.map((ent) =>
                    ent.href ? (
                      <Link
                        key={ent.slug}
                        href={ent.href}
                        className="px-2 py-1 rounded-lg bg-surface border border-border hover:border-brand text-[11px] font-bold text-content transition-colors"
                      >
                        {ent.label}{" "}
                        <span className="text-brand">({ent.count})</span>
                      </Link>
                    ) : (
                      <span
                        key={ent.slug}
                        className="px-2 py-1 rounded-lg bg-surface border border-border text-[11px] font-bold text-content-muted"
                      >
                        {ent.label} ({ent.count})
                      </span>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        </FadeSection>
      )}
    </div>
  );
}
