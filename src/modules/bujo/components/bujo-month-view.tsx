"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Moon,
  Save,
} from "lucide-react";
import { toast } from "sonner";
import { formatBRL, formatShortDate } from "@/lib/format";
import { formatDurationHoursMinutes } from "@/modules/health/health-sync";
import { saveBujoMonthConsiderationsAction } from "@/modules/bujo/actions";
import { WEEKDAY_NAMES_PT } from "@/modules/bujo/bujo-utils";
import { useSerializedMutationQueue } from "@/modules/bujo/use-mutation-queue";
import { NavLink } from "@/core/components/nav-link";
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
    <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
        <span className="font-extrabold text-[#141f17]">{title}</span>
        <span className="text-[11px] text-[#526657]">
          Faixa ideal: {idealMinY}–{idealMaxY} {unit}
        </span>
      </div>

      {validPoints.length === 0 ? (
        <div className="h-36 flex items-center justify-center text-xs text-[#526657] border border-dashed border-[#d5ded8] rounded-lg">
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
                fill="#526657"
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
      <FadeSection className="bg-white rounded-xl border border-[#cfd8d2] p-3 shadow-2xs flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 max-w-full">
          <motion.div whileTap={{ scale: 0.92 }} transition={SPRING_SNAPPY} className="shrink-0">
            <NavLink
              href={`/bujo/mes/${data.prevYearMonth}`}
              icon={<ChevronLeft className="w-4 h-4" />}
              spinnerClassName="w-4 h-4 animate-spin text-[#2d6a3e]"
              className="w-8 h-8 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] flex items-center justify-center shrink-0"
              title={`Mês anterior (${data.prevYearMonth})`}
            />
          </motion.div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-extrabold text-[#141f17]">
                {data.monthName} de {data.year}
              </h1>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                  isSyncing || dirty
                    ? "bg-[#fff3cd] text-[#7c5800]"
                    : "bg-[#eff3f0] text-[#526657]"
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
                    <CheckCircle2 className="w-2.5 h-2.5 text-[#2d6a3e]" />
                    <span>Salvo</span>
                  </>
                )}
              </span>
            </div>
            <p className="text-[11px] text-[#526657]">
              Agregação automática de tarefas, sono, hábitos e gastos do mês
            </p>
          </div>
          <motion.div whileTap={{ scale: 0.92 }} transition={SPRING_SNAPPY} className="shrink-0">
            <NavLink
              href={`/bujo/mes/${data.nextYearMonth}`}
              icon={<ChevronRight className="w-4 h-4" />}
              spinnerClassName="w-4 h-4 animate-spin text-[#2d6a3e]"
              className="w-8 h-8 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] flex items-center justify-center shrink-0"
              title={`Próximo mês (${data.nextYearMonth})`}
            />
          </motion.div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
          <span className="px-2.5 py-1 rounded-lg bg-[#eff3f0] border border-[#d5ded8] font-semibold">
            Sono médio:{" "}
            <strong>
              {data.stats.avgSleepMinutes != null
                ? formatDurationHoursMinutes(data.stats.avgSleepMinutes)
                : "--"}
            </strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-[#eff3f0] border border-[#d5ded8] font-semibold">
            Score médio: <strong>{data.stats.avgSleepScore ?? "--"}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] font-bold">
            💪 {data.stats.gymDays} • 🚴 {data.stats.cardioDays} • 💊{" "}
            {data.stats.vitaminDays} • 📖 {data.stats.readingDays}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-[#eff3f0] border border-[#d5ded8] font-semibold">
            Diário Mês:{" "}
            <strong>{formatBRL(data.stats.totalDailySpent)}</strong>
          </span>
        </div>
      </FadeSection>

      {/* Calendar Grid */}
      <FadeSection
        delay={0.04}
        className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2"
      >
        <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider">
          Calendário do Mês & Compromissos Pendentes
        </h2>

        <div className="overflow-x-auto thin-scroll -mx-1 px-1">
          <div className="grid grid-cols-7 gap-1 min-w-[540px] sm:min-w-0">
            {WEEKDAY_NAMES_PT.map((dow) => (
              <div
                key={dow}
                className="text-center text-[11px] font-bold text-[#526657] py-1"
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
                      ? "border-2 border-[#2d6a3e] bg-[#e8f5e9]/60"
                      : isPast
                        ? "border-[#e4ebe6] bg-[#f8faf8]/70 hover:bg-[#eff3f0]"
                        : "border-[#cfd8d2] bg-white hover:bg-[#f8faf8]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11px] font-extrabold tabular-nums ${
                        isToday ? "text-[#1b5e20]" : "text-[#141f17]"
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
                        className="text-[10px] leading-tight font-medium text-[#2d6a3e] truncate"
                        title={task.title}
                      >
                        • {task.title}
                      </div>
                    ))}
                    {dayRow && dayRow.pendingTasks.length > 2 && (
                      <div className="text-[9px] font-bold text-[#526657]">
                        +{dayRow.pendingTasks.length - 2} mais
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[9px] text-[#526657] tabular-nums">
                    <span>
                      {dayRow?.sleepScore != null ? `💤${dayRow.sleepScore}` : ""}
                    </span>
                    <span>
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
        <div className="lg:col-span-6 bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider">
              Considerações de {data.monthName}
            </h2>
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              transition={SPRING_SNAPPY}
              onClick={() => flushConsiderations(considerations, true)}
              className="h-7 px-2.5 rounded-lg bg-[#2d6a3e] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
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
            className="w-full p-2.5 rounded-lg border border-[#c5d1c8] text-xs text-[#141f17] focus:outline-none focus:ring-2 focus:ring-[#2d6a3e]"
          />
        </div>

        <div className="lg:col-span-6 bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider">
              Compromissos do Log Anual ({data.annualCommitments.length})
            </h2>
            <Link
              href={`/bujo/anual/${data.year}`}
              className="text-[11px] font-bold text-[#2d6a3e] hover:underline shrink-0"
            >
              Gerenciar no Log Anual →
            </Link>
          </div>

          {data.annualCommitments.length === 0 ? (
            <div className="text-xs text-[#526657] py-4 text-center">
              Nenhum marco registrado no Log Anual para {data.monthName}.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto thin-scroll">
              {data.annualCommitments.map((c) => (
                <div
                  key={c.id}
                  className="p-2 rounded-lg bg-[#f8faf8] border border-[#e4ebe6] text-xs flex items-center justify-between gap-2 min-w-0"
                >
                  <span
                    className={`min-w-0 break-words ${
                      c.status !== "todo"
                        ? "line-through text-[#526657]"
                        : "font-medium text-[#141f17]"
                    }`}
                  >
                    {c.title}
                  </span>
                  {c.date && (
                    <Link
                      href={`/bujo/${c.date}`}
                      className="text-[10px] font-bold text-[#2d6a3e] bg-[#e8f5e9] px-1.5 py-0.5 rounded shrink-0"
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
        className="bg-white rounded-xl border border-[#cfd8d2] shadow-2xs overflow-hidden"
      >
        <div className="px-3.5 py-2.5 border-b border-[#e4ebe6] flex items-center justify-between">
          <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-[#2d6a3e]" />
            <span>Tabela Consolidada do Mês</span>
          </h2>
          <Moon className="w-3.5 h-3.5 text-[#526657]" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-xs text-left border-collapse">
            <thead className="bg-[#eff3f0] text-[#4e6153] font-bold">
              <tr>
                <th className="py-2 px-3 whitespace-nowrap">Data</th>
                <th className="py-2 px-2 whitespace-nowrap">Sono</th>
                <th className="py-2 px-2 whitespace-nowrap">Nota Sono</th>
                <th className="py-2 px-2 text-center whitespace-nowrap">Academia</th>
                <th className="py-2 px-2 text-center whitespace-nowrap">Cardio</th>
                <th className="py-2 px-2 text-center whitespace-nowrap">Vitamina</th>
                <th className="py-2 px-2 text-center whitespace-nowrap">Leitura</th>
                <th className="py-2 px-3 text-right whitespace-nowrap">Diário (R$)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e4ebe6] tabular-nums">
              {data.days.map((row) => (
                <tr
                  key={row.date}
                  className={`hover:bg-[#f8faf8] ${
                    row.date === todayIso ? "bg-[#e8f5e9]/40 font-semibold" : ""
                  }`}
                >
                  <td className="py-1.5 px-3">
                    <Link
                      href={`/bujo/${row.date}`}
                      className="text-[#2d6a3e] font-semibold hover:underline"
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
                            ? "bg-[#e8f5e9] text-[#1b5e20]"
                            : "bg-[#ffebee] text-[#9e1c1c]"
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
                  <td className="py-1.5 px-3 text-right font-semibold">
                    {row.dailySpent > 0 ? formatBRL(row.dailySpent) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </FadeSection>
    </div>
  );
}
