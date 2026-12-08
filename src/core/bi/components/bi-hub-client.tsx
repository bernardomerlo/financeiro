"use client";

import React, { useMemo, useState, useTransition } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  Database,
  FileText,
  HeartPulse,
  Layers,
  Library,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { TopNavbar } from "@/core/components/top-navbar";
import { NavLink } from "@/core/components/nav-link";
import { SegmentedTabs } from "@/core/components/segmented-tabs";
import { formatBRL, formatShortDate } from "@/lib/format";
import { classifyExerciseCategory } from "@/modules/health/health-sync";
import {
  deleteBiDigestAction,
  generateBiDigestAction,
  saveVitalityWeightsAction,
  updateBiDigestNotesAction,
} from "../actions";
import { computeProactiveAlerts, type ProactiveAlert } from "../alerts-engine";
import type { VitalityWeights } from "../config";
import { computeCorrelations, computeKeystoneHabits } from "../correlations";
import type { HealthSeverity } from "../data-health";
import {
  addDays,
  isWeekend,
  previousPeriod,
  resolvePeriod,
  type PeriodPreset,
} from "../period";
import type { BiDigestDTO, BiHubServerPayload } from "../server";
import {
  buildUnifiedDataset,
  type FinanceBasis,
  type UnifiedDay,
} from "../unified-dataset";
import {
  computeScoreTrend,
  computeVitalityScore,
  type PillarResult,
} from "../vitality-score";

type BiTab = "executive" | "correlations" | "data_health" | "digests";
type DayFilter = "all" | "weekday" | "weekend";

const PRESETS: Array<{ id: PeriodPreset; label: string }> = [
  { id: "7D", label: "7D" },
  { id: "30D", label: "30D" },
  { id: "90D", label: "90D" },
  { id: "MONTH", label: "Mês" },
  { id: "QUARTER", label: "Trim" },
  { id: "YTD", label: "YTD" },
  { id: "ALL", label: "Tudo" },
];

function severityBadge(sev: HealthSeverity) {
  if (sev === "critical")
    return "bg-danger-soft text-danger border-danger-border";
  if (sev === "warning")
    return "bg-warning-soft text-warning border-warning-border";
  return "bg-success-soft text-success border-success-border";
}

function alertBoxClass(sev: ProactiveAlert["severity"]) {
  if (sev === "critical") return "bg-danger-soft border-danger-border";
  if (sev === "warning") return "bg-warning-soft border-warning-border";
  return "bg-indigo-soft border-indigo-border";
}

/** Pure SVG 5-pillar Radar chart */
function VitalityRadarSvg({ pillars }: { pillars: PillarResult[] }) {
  const cx = 110;
  const cy = 105;
  const maxR = 72;
  const count = pillars.length || 5;

  const pt = (i: number, ratio: number) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    return [cx + Math.cos(angle) * maxR * ratio, cy + Math.sin(angle) * maxR * ratio];
  };

  const rings = [0.25, 0.5, 0.75, 1];
  const polyPoints = pillars
    .map((p, i) => {
      const val = p.score != null ? p.score / 100 : 0;
      const [x, y] = pt(i, val);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg viewBox="0 0 220 210" className="w-full max-w-[230px] mx-auto">
      {rings.map((r) => (
        <polygon
          key={r}
          points={pillars
            .map((_, i) => pt(i, r).map((n) => n.toFixed(1)).join(","))
            .join(" ")}
          fill="none"
          stroke="#d5ded8"
          strokeWidth={r === 1 ? "1.2" : "0.7"}
          strokeDasharray={r === 1 ? undefined : "2 2"}
        />
      ))}
      {pillars.map((_, i) => {
        const [x, y] = pt(i, 1);
        return (
          <line
            key={i}
            x1={cx}
            y1={cy}
            x2={x}
            y2={y}
            stroke="#d5ded8"
            strokeWidth="0.8"
          />
        );
      })}
      <polygon
        points={polyPoints}
        fill="rgba(45, 106, 62, 0.22)"
        stroke="var(--brand)"
        strokeWidth="2"
      />
      {pillars.map((p, i) => {
        const val = p.score != null ? p.score / 100 : 0;
        const [px, py] = pt(i, val);
        const [lx, ly] = pt(i, 1.24);
        return (
          <g key={p.key}>
            <circle
              cx={px}
              cy={py}
              r={p.score == null ? 3 : 4}
              fill={p.score == null ? "#94a3b8" : "#2d6a3e"}
              stroke="white"
              strokeWidth="1.2"
            />
            <text
              x={lx}
              y={ly}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-[#141f17] text-[9px] font-bold"
            >
              {p.label.split(" ")[0]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** Pure SVG Sparkline for Vitality Score trend */
function ScoreSparklineSvg({
  points,
}: {
  points: Array<{ date: string; score: number | null }>;
}) {
  const valid = points
    .map((p, idx) => ({ ...p, idx }))
    .filter((p): p is { date: string; score: number; idx: number } => p.score != null);
  if (valid.length < 2) {
    return (
      <div className="h-14 flex items-center justify-center text-[11px] text-content-muted">
        Aguardando histórico para tendência
      </div>
    );
  }
  const w = 260;
  const h = 56;
  const pad = 6;
  const xStep = (w - pad * 2) / Math.max(points.length - 1, 1);
  const yFor = (s: number) => h - pad - (s / 100) * (h - pad * 2);
  const path = valid
    .map((p, i) => `${i === 0 ? "M" : "L"} ${(pad + p.idx * xStep).toFixed(1)} ${yFor(p.score).toFixed(1)}`)
    .join(" ");
  const last = valid[valid.length - 1];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-14 overflow-visible">
      <line x1={pad} y1={yFor(75)} x2={w - pad} y2={yFor(75)} stroke="var(--border)" strokeDasharray="3 3" strokeWidth="1" />
      <path d={path} fill="none" stroke="var(--brand)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx={pad + last.idx * xStep}
        cy={yFor(last.score)}
        r="3.5"
        fill="var(--brand)"
        stroke="white"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function summarizeWindow(days: UnifiedDay[]) {
  const spent = days.reduce((a, d) => a + d.dailySpent, 0);
  const sleepDays = days.filter((d) => d.sleepMinutes != null);
  const avgSleepMin =
    sleepDays.length > 0
      ? Math.round(sleepDays.reduce((a, d) => a + (d.sleepMinutes ?? 0), 0) / sleepDays.length)
      : null;
  const scored = days.filter((d) => d.sleepScore != null);
  const avgSleepScore =
    scored.length > 0
      ? Math.round(scored.reduce((a, d) => a + (d.sleepScore ?? 0), 0) / scored.length)
      : null;
  const activeDays = days.filter((d) => d.didGym || d.didCardio || d.exerciseCount > 0).length;
  const rootDone = days.reduce((a, d) => a + d.rootDone, 0);
  const rootOpen = days.reduce((a, d) => a + d.rootOpen, 0);
  const execPct = rootDone + rootOpen > 0 ? Math.round((rootDone / (rootDone + rootOpen)) * 100) : null;
  const pagesRead = days.reduce((a, d) => a + d.pagesRead, 0);
  const ticketsTouched = days.reduce((a, d) => a + d.ticketsTouched, 0);
  return { spent, avgSleepMin, avgSleepScore, activeDays, rootDone, execPct, pagesRead, ticketsTouched };
}

function DeltaPill({
  current,
  previous,
  invertGood = false,
  suffix = "",
}: {
  current: number | null;
  previous: number | null;
  invertGood?: boolean;
  suffix?: string;
}) {
  if (current == null || previous == null) return null;
  const diff = current - previous;
  if (Math.abs(diff) < 0.05) {
    return <span className="text-[10px] font-bold text-content-muted">= 0{suffix}</span>;
  }
  const good = invertGood ? diff < 0 : diff > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[10px] font-bold tabular-nums ${
        good ? "text-success" : "text-danger"
      }`}
    >
      {diff > 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {diff > 0 ? "+" : ""}
      {Number.isInteger(diff) ? diff : diff.toFixed(1)}
      {suffix}
    </span>
  );
}

export function BiHubClient({ payload }: { payload: BiHubServerPayload }) {
  const [activeTab, setActiveTab] = useState<BiTab>("executive");
  const [preset, setPreset] = useState<PeriodPreset>("30D");
  const [customFrom, setCustomFrom] = useState(() => addDays(payload.todayIso, -29));
  const [customTo, setCustomTo] = useState(() => payload.todayIso);
  const [comparePop, setComparePop] = useState(true);
  const [basis, setBasis] = useState<FinanceBasis>("competence");
  const [includeSimulations, setIncludeSimulations] = useState(false);
  const [dayFilter, setDayFilter] = useState<DayFilter>("all");
  const [weights, setWeights] = useState<VitalityWeights>(payload.config.vitalityWeights);
  const [showWeightsEditor, setShowWeightsEditor] = useState(false);
  const [isSavingWeights, startSaveWeights] = useTransition();
  const [digests, setDigests] = useState<BiDigestDTO[]>(payload.digests ?? []);
  const [digestDraftNotes, setDigestDraftNotes] = useState<Record<string, string>>({});
  const [isDigestBusy, startDigestTransition] = useTransition();

  const range = useMemo(
    () =>
      resolvePeriod(
        preset,
        payload.todayIso,
        { from: customFrom, to: customTo },
        payload.earliestDate
      ),
    [preset, payload.todayIso, customFrom, customTo, payload.earliestDate]
  );

  const prevRange = useMemo(() => previousPeriod(range), [range]);

  const filterDays = (days: UnifiedDay[]) => {
    if (dayFilter === "weekday") return days.filter((d) => !isWeekend(d.date));
    if (dayFilter === "weekend") return days.filter((d) => isWeekend(d.date));
    return days;
  };

  const currentDaysRaw = useMemo(
    () =>
      buildUnifiedDataset({
        from: range.from,
        to: range.to,
        basis,
        includeSimulations,
        transactions: payload.transactions,
        sleeps: payload.sleeps,
        exercises: payload.exercises,
        bujoDays: payload.bujoDays,
        bujoTasks: payload.bujoTasks,
        notifications: payload.notifications,
        readingLogs: payload.readingLogs,
        ticketNotes: payload.ticketNotes,
        classifyExercise: classifyExerciseCategory,
      }),
    [range, basis, includeSimulations, payload]
  );

  const prevDaysRaw = useMemo(
    () =>
      comparePop
        ? buildUnifiedDataset({
            from: prevRange.from,
            to: prevRange.to,
            basis,
            includeSimulations,
            transactions: payload.transactions,
            sleeps: payload.sleeps,
            exercises: payload.exercises,
            bujoDays: payload.bujoDays,
            bujoTasks: payload.bujoTasks,
            notifications: payload.notifications,
            readingLogs: payload.readingLogs,
            ticketNotes: payload.ticketNotes,
            classifyExercise: classifyExerciseCategory,
          })
        : [],
    [comparePop, prevRange, basis, includeSimulations, payload]
  );

  const currentDays = useMemo(() => filterDays(currentDaysRaw), [currentDaysRaw, dayFilter]);
  const prevDays = useMemo(() => filterDays(prevDaysRaw), [prevDaysRaw, dayFilter]);

  const vitality = useMemo(
    () =>
      computeVitalityScore({
        days: currentDays,
        today: payload.todayIso,
        dailyTarget: payload.dailyTarget,
        weights,
        health: payload.config.healthGoals,
        library: payload.config.libraryGoals,
        knowledge: payload.knowledgeSnapshot,
        librarySnapshot: payload.librarySnapshot,
        pendingNotifications: payload.pendingNotificationsCount,
      }),
    [currentDays, payload, weights]
  );

  const prevVitality = useMemo(
    () =>
      comparePop && prevDays.length > 0
        ? computeVitalityScore({
            days: prevDays,
            today: prevRange.to,
            dailyTarget: payload.dailyTarget,
            weights,
            health: payload.config.healthGoals,
            library: payload.config.libraryGoals,
            knowledge: payload.knowledgeSnapshot,
            librarySnapshot: payload.librarySnapshot,
            pendingNotifications: payload.pendingNotificationsCount,
          })
        : null,
    [comparePop, prevDays, prevRange.to, payload, weights]
  );

  const days30 = useMemo(
    () =>
      buildUnifiedDataset({
        from: addDays(payload.todayIso, -29),
        to: payload.todayIso,
        basis,
        includeSimulations,
        transactions: payload.transactions,
        sleeps: payload.sleeps,
        exercises: payload.exercises,
        bujoDays: payload.bujoDays,
        bujoTasks: payload.bujoTasks,
        notifications: payload.notifications,
        readingLogs: payload.readingLogs,
        ticketNotes: payload.ticketNotes,
        classifyExercise: classifyExerciseCategory,
      }),
    [payload, basis, includeSimulations]
  );

  const trend30d = useMemo(
    () =>
      computeScoreTrend(
        days30,
        {
          dailyTarget: payload.dailyTarget,
          weights,
          health: payload.config.healthGoals,
          library: payload.config.libraryGoals,
          knowledge: payload.knowledgeSnapshot,
          librarySnapshot: payload.librarySnapshot,
          pendingNotifications: payload.pendingNotificationsCount,
        },
        payload.todayIso,
        24
      ),
    [days30, payload, weights]
  );

  const alerts = useMemo(
    () =>
      computeProactiveAlerts({
        days30,
        today: payload.todayIso,
        dailyTarget: payload.dailyTarget,
        healthGoals: payload.config.healthGoals,
        dataHealth: payload.dataHealth,
        zombieTasksCount: payload.zombieTasksCount,
        openTicketsCount: payload.knowledgeSnapshot.openTickets,
        forgottenTicketsCount: payload.knowledgeSnapshot.forgottenTickets,
        stagnantBooksCount: payload.stagnantBooksCount,
      }),
    [days30, payload]
  );

  const correlations = useMemo(
    () => computeCorrelations(currentDays, payload.config.healthGoals, payload.todayIso),
    [currentDays, payload]
  );

  const keystones = useMemo(
    () => computeKeystoneHabits(currentDays, payload.todayIso),
    [currentDays, payload.todayIso]
  );

  const currSum = useMemo(() => summarizeWindow(currentDays), [currentDays]);
  const prevSum = useMemo(
    () => (comparePop ? summarizeWindow(prevDays) : null),
    [comparePop, prevDays]
  );

  const handleSaveWeights = () => {
    startSaveWeights(async () => {
      try {
        const res = await saveVitalityWeightsAction(weights);
        if (res?.ok && res.weights) {
          setWeights(res.weights);
          toast.success("Pesos do Hub Vitality Score salvos!");
          setShowWeightsEditor(false);
        }
      } catch {
        toast.error("Não foi possível salvar os pesos.");
      }
    });
  };

  const handleGenerateDigest = (periodType: "weekly" | "monthly" | "annual") => {
    startDigestTransition(async () => {
      try {
        const res = await generateBiDigestAction({
          periodType,
          referenceDate: payload.todayIso,
        });
        if (res?.ok && res.digest) {
          setDigests((prev) => [
            res.digest,
            ...prev.filter((d) => d.id !== res.digest.id),
          ]);
          toast.success(`Digest ${res.digest.periodKey} congelado com sucesso!`);
        }
      } catch {
        toast.error("Erro ao gerar digest executivo.");
      }
    });
  };

  const handleSaveDigestNotes = (id: string, fallback: string) => {
    const notes = digestDraftNotes[id] ?? fallback;
    startDigestTransition(async () => {
      try {
        await updateBiDigestNotesAction({ id, executiveNotes: notes });
        setDigests((prev) =>
          prev.map((d) => (d.id === id ? { ...d, executiveNotes: notes } : d))
        );
        toast.success("Notas executivas salvas!");
      } catch {
        toast.error("Erro ao salvar notas do digest.");
      }
    });
  };

  const handleDeleteDigest = (id: string) => {
    startDigestTransition(async () => {
      try {
        await deleteBiDigestAction(id);
        setDigests((prev) => prev.filter((d) => d.id !== id));
        toast.success("Digest removido.");
      } catch {
        toast.error("Erro ao remover digest.");
      }
    });
  };

  return (
    <div className="min-h-dvh bg-app text-content flex flex-col">
      <TopNavbar />

      <main
        id="main-content"
        className="w-full max-w-[1640px] mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 flex-1"
      >
        {/* Header & Primary Tabs */}
        <div className="bg-surface rounded-2xl border border-border p-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="w-5 h-5 text-brand shrink-0" />
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-content">
                Central Personal BI 360°
              </h1>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap shrink-0 ${severityBadge(
                  payload.dataHealth.overallSeverity
                )}`}
              >
                Data Health {payload.dataHealth.overallScore}%
              </span>
            </div>
            <p className="text-xs text-content-muted mt-0.5">
              Inteligência inter-modular unificando Finanças, Saúde, BuJo, Biblioteca e Conhecimento ({formatShortDate(range.from)} → {formatShortDate(range.to)})
            </p>
          </div>

          <SegmentedTabs<BiTab>
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Seções da Central BI 360°"
            layoutId="bi-hub-tabs"
            desktopWrap
            tabs={[
              {
                id: "executive",
                label: "Visão Executiva 360°",
                icon: <BarChart3 className="w-3.5 h-3.5" />,
              },
              {
                id: "correlations",
                label: "Correlações & Lag",
                badge: correlations.filter((c) => c.reliability !== "insufficient").length,
                icon: <TrendingUp className="w-3.5 h-3.5" />,
              },
              {
                id: "data_health",
                label: "Saúde dos Dados",
                icon: <Database className="w-3.5 h-3.5" />,
              },
              {
                id: "digests",
                label: "Digests",
                badge: digests.length,
                icon: <FileText className="w-3.5 h-3.5" />,
              },
            ]}
          />
        </div>

        {/* Global Persistent Filter Bar (RN-22, RN-23) */}
        <div className="bg-surface rounded-2xl border border-border p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                  preset === p.id
                    ? "bg-[#141f17] text-white border-[#141f17]"
                    : "bg-surface-soft text-content-muted border-border hover:bg-surface-raised"
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPreset("CUSTOM")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                preset === "CUSTOM"
                  ? "bg-[#141f17] text-white border-[#141f17]"
                  : "bg-surface-soft text-content-muted border-border hover:bg-surface-raised"
              }`}
            >
              Custom
            </button>
            {preset === "CUSTOM" && (
              <div className="flex flex-wrap items-center gap-1.5 sm:ml-1">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label="Data inicial do período"
                  className="h-7 px-2 rounded-lg border border-border text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                />
                <span className="text-xs text-content-muted">→</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label="Data final do período"
                  className="h-7 px-2 rounded-lg border border-border text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Competência vs Caixa */}
            <div className="flex items-center bg-surface-raised p-0.5 rounded-lg border border-border shrink-0">
              {(
                [
                  { id: "competence", label: "Competência" },
                  { id: "cash", label: "Caixa" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBasis(opt.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset ${
                    basis === opt.id
                      ? "bg-surface text-content shadow-2xs"
                      : "text-content-muted hover:text-content"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Day of week filter */}
            <div className="flex items-center bg-surface-raised p-0.5 rounded-lg border border-border shrink-0">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "weekday", label: "Úteis" },
                  { id: "weekend", label: "Fim Sem." },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDayFilter(opt.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset ${
                    dayFilter === opt.id
                      ? "bg-surface text-content shadow-2xs"
                      : "text-content-muted hover:text-content"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-soft border border-border cursor-pointer text-[11px] font-semibold whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={comparePop}
                onChange={(e) => setComparePop(e.target.checked)}
                className="accent-[#2d6a3e]"
              />
              <span>PoP</span>
            </label>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-soft border border-border cursor-pointer text-[11px] font-semibold whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={includeSimulations}
                onChange={(e) => setIncludeSimulations(e.target.checked)}
                className="accent-[#2d6a3e]"
              />
              <span>Simulações</span>
            </label>
          </div>
        </div>

        {/* TAB 1: EXECUTIVE 360° */}
        {activeTab === "executive" && (
          <div className="space-y-5">
            {/* Vitality Score + Radar + Sparkline + Alerts */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* Vitality Hero */}
              <div className="xl:col-span-5 bg-surface rounded-2xl border border-border p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-content-muted">
                      Hub Vitality Score (RN-27)
                    </h2>
                    <div className="flex items-baseline gap-2.5 mt-1">
                      <span className="text-4xl font-black text-content tabular-nums">
                        {vitality.score ?? "--"}
                      </span>
                      <span className="text-sm font-bold text-content-muted">/ 100</span>
                      {prevVitality && (
                        <DeltaPill
                          current={vitality.score}
                          previous={prevVitality.score}
                          suffix=" pts"
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-success-soft text-success border border-success-border">
                        Confiança: {vitality.confidencePct}%
                      </span>
                      <span className="text-[11px] text-content-muted">
                        {currentDays.length} dia(s) analisados
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowWeightsEditor((v) => !v)}
                    className="h-8 px-2.5 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-[11px] font-bold text-content-muted flex items-center gap-1 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Pesos</span>
                  </button>
                </div>

                {showWeightsEditor && (
                  <div className="p-3 rounded-xl bg-surface-soft border border-border space-y-2">
                    <div className="text-[11px] font-bold text-content">
                      Personalizar Pesos dos Pilares (normalizados para 100%)
                    </div>
                    {(Object.keys(weights) as Array<keyof VitalityWeights>).map((k) => (
                      <div key={k} className="flex items-center gap-2 text-xs">
                        <span className="w-28 capitalize text-content-muted font-semibold">
                          {vitality.pillars.find((p) => p.key === k)?.label}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          value={Math.round(weights[k])}
                          onChange={(e) =>
                            setWeights((prev) => ({ ...prev, [k]: Number(e.target.value) }))
                          }
                          className="flex-1 accent-[#2d6a3e]"
                        />
                        <span className="w-10 text-right font-bold tabular-nums">
                          {Math.round(weights[k])}%
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowWeightsEditor(false)}
                        className="px-2.5 py-1 rounded-lg border border-border bg-surface text-xs font-semibold cursor-pointer"
                      >
                        Fechar
                      </button>
                      <button
                        type="button"
                        disabled={isSavingWeights}
                        onClick={handleSaveWeights}
                        className="px-3 py-1 rounded-lg bg-brand-bg text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        {isSavingWeights ? "Salvando..." : "Salvar Pesos"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <VitalityRadarSvg pillars={vitality.pillars} />
                  <div className="space-y-2">
                    {vitality.pillars.map((p) => (
                      <div
                        key={p.key}
                        className="p-2 rounded-xl bg-surface-soft border border-border-soft text-xs"
                        title={p.drivers.join(" • ")}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-content">{p.label}</span>
                          <span className="font-extrabold tabular-nums text-brand">
                            {p.score != null ? `${p.score}` : "Sem dado"}
                          </span>
                        </div>
                        <div className="text-[10px] text-content-muted mt-0.5 flex justify-between">
                          <span>Peso efetivo: {p.effectiveWeight}%</span>
                          <span>Cobertura: {Math.round(p.coverage * 100)}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-border-soft">
                  <div className="flex items-center justify-between text-[11px] font-bold text-content-muted mb-1">
                    <span>Tendência (janela móvel 7d • últimos 30 dias)</span>
                    <span>Meta referência: 75</span>
                  </div>
                  <ScoreSparklineSvg points={trend30d} />
                  <p className="text-[11px] text-content-muted mt-1">{vitality.explanation}</p>
                </div>
              </div>

              {/* Proactive Alerts */}
              <div className="xl:col-span-7 bg-surface rounded-2xl border border-border p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-warning" />
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-content">
                      Radar de Alertas Proativos & Anomalias ({alerts.length})
                    </h2>
                  </div>
                  <span className="text-[11px] text-content-muted">
                    Baseline móvel 30d + gatilhos compostos
                  </span>
                </div>

                {alerts.length === 0 ? (
                  <div className="p-6 rounded-xl bg-surface-soft border border-success-border flex items-center gap-3 text-sm text-success font-semibold">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    Nenhuma anomalia ou risco composto detectado nos últimos 30 dias.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {alerts.map((a) => (
                      <div
                        key={a.id}
                        className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 ${alertBoxClass(
                          a.severity
                        )}`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-1">
                              {a.domains.map((dom) => (
                                <span
                                  key={dom}
                                  className="px-1.5 py-0.5 rounded bg-surface border border-border text-[10px] font-bold text-content-muted"
                                >
                                  {dom}
                                </span>
                              ))}
                            </div>
                            {a.metricBadge && (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-surface border border-border tabular-nums">
                                {a.metricBadge}
                              </span>
                            )}
                          </div>
                          <h3 className="text-xs font-extrabold text-content leading-snug">
                            {a.title}
                          </h3>
                          <p className="text-[11px] text-content-muted leading-relaxed">
                            {a.summary}
                          </p>
                        </div>
                        <div className="flex justify-end">
                          <NavLink
                            href={a.actionHref}
                            className="px-2.5 py-1 rounded-lg bg-surface hover:bg-surface-raised border border-border text-[11px] font-bold text-brand"
                          >
                            {a.actionLabel} →
                          </NavLink>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 5 Specialist Module PoP Strip & Deep-links */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="bg-surface rounded-2xl border border-border p-4 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content-muted flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-brand" /> Finanças ({basis === "competence" ? "Comp." : "Caixa"})
                  </span>
                  {prevSum && (
                    <DeltaPill current={currSum.spent} previous={prevSum.spent} invertGood />
                  )}
                </div>
                <div className="text-xl font-black tabular-nums">{formatBRL(currSum.spent)}</div>
                <div className="text-[11px] text-content-muted">
                  Gasto diário no período • {payload.pendingNotificationsCount} pendente(s)
                </div>
                <NavLink href="/financeiro/insights" className="text-[11px] font-bold text-brand hover:underline">
                  Abrir BI Financeiro →
                </NavLink>
              </div>

              <div className="bg-surface rounded-2xl border border-border p-4 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content-muted flex items-center gap-1.5">
                    <HeartPulse className="w-4 h-4 text-info" /> Saúde & Sono
                  </span>
                  {prevSum && (
                    <DeltaPill current={currSum.avgSleepScore} previous={prevSum.avgSleepScore} suffix=" pts" />
                  )}
                </div>
                <div className="text-xl font-black tabular-nums">
                  {currSum.avgSleepScore != null ? `${currSum.avgSleepScore}/100` : "--"}
                </div>
                <div className="text-[11px] text-content-muted">
                  {currSum.avgSleepMin != null
                    ? `${Math.floor(currSum.avgSleepMin / 60)}h${String(currSum.avgSleepMin % 60).padStart(2, "0")} méd.`
                    : "Sem sono"}{" "}
                  • {currSum.activeDays} dia(s) ativo(s)
                </div>
                <NavLink href="/saude" className="text-[11px] font-bold text-brand hover:underline">
                  Abrir BI Saúde →
                </NavLink>
              </div>

              <div className="bg-surface rounded-2xl border border-border p-4 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content-muted flex items-center gap-1.5">
                    <BookOpenCheck className="w-4 h-4 text-purple" /> Bullet Journal
                  </span>
                  {prevSum && (
                    <DeltaPill current={currSum.execPct} previous={prevSum.execPct} suffix="%" />
                  )}
                </div>
                <div className="text-xl font-black tabular-nums">
                  {currSum.execPct != null ? `${currSum.execPct}%` : "--"}
                </div>
                <div className="text-[11px] text-content-muted">
                  {currSum.rootDone} concluída(s) • {payload.zombieTasksCount} zumbi(s)
                </div>
                <NavLink href="/bujo/semana" className="text-[11px] font-bold text-brand hover:underline">
                  Revisão Semanal →
                </NavLink>
              </div>

              <div className="bg-surface rounded-2xl border border-border p-4 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content-muted flex items-center gap-1.5">
                    <Library className="w-4 h-4 text-warning" /> Biblioteca
                  </span>
                  {prevSum && (
                    <DeltaPill current={currSum.pagesRead} previous={prevSum.pagesRead} suffix=" pág" />
                  )}
                </div>
                <div className="text-xl font-black tabular-nums">{currSum.pagesRead} pág.</div>
                <div className="text-[11px] text-content-muted">
                  {payload.librarySnapshot.booksReading} lendo • {payload.stagnantBooksCount} estagnado(s)
                </div>
                <NavLink href="/biblioteca" className="text-[11px] font-bold text-brand hover:underline">
                  Abrir BI Biblioteca →
                </NavLink>
              </div>

              <div className="bg-surface rounded-2xl border border-border p-4 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-content-muted flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-[#0d9488]" /> Conhecimento
                  </span>
                </div>
                <div className="text-xl font-black tabular-nums">
                  {payload.knowledgeSnapshot.openTickets} abertos
                </div>
                <div className="text-[11px] text-content-muted">
                  {payload.knowledgeSnapshot.forgottenTickets} esquecido(s) • {currSum.ticketsTouched} mov.
                </div>
                <NavLink href="/notas?view=tickets" className="text-[11px] font-bold text-brand hover:underline">
                  Flow & Saúde Notas →
                </NavLink>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CORRELATIONS & KEYSTONE HABITS */}
        {activeTab === "correlations" && (
          <div className="space-y-5">
            <div className="bg-surface rounded-2xl border border-border p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-content">
                    Correlações Multimodais com Defasagem Temporal (RN-26)
                  </h2>
                  <p className="text-xs text-content-muted">
                    Spearman ρ + Mediana (resistente a outliers) • Alinhamento correto Treino(D) → Sono(D+1) • Régua: n &lt; 7 bloqueado, 7–13 Sinal Inicial, ≥ 14 Completo
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {correlations.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-xl border border-border bg-surface-soft flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-content-muted">
                          {c.lagLabel}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            c.reliability === "full"
                              ? "bg-success-soft text-success border-success-border"
                              : c.reliability === "initial"
                              ? "bg-warning-soft text-warning border-warning-border"
                              : "bg-surface-raised text-content-muted border-border"
                          }`}
                        >
                          {c.reliability === "full"
                            ? "Confiável"
                            : c.reliability === "initial"
                            ? "Sinal Inicial"
                            : "Coletando"}
                        </span>
                      </div>
                      <h3 className="text-xs font-extrabold text-content">{c.title}</h3>
                      <p className="text-xs text-content-muted leading-relaxed">{c.summary}</p>
                    </div>
                    <div className="text-[10px] text-content-muted flex items-center justify-between pt-2 border-t border-border-soft">
                      <span>Amostra: n = {c.n}</span>
                      {c.rho != null && <span className="font-bold">Spearman ρ = {c.rho.toFixed(2)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Keystone Habits */}
            <div className="bg-surface rounded-2xl border border-border p-5 space-y-3">
              <div>
                <h2 className="text-sm font-extrabold text-content">
                  Ranking de Hábitos-Âncora (Keystone Habits)
                </h2>
                <p className="text-xs text-content-muted">
                  Mede qual hábito gera o maior efeito cascata na execução de tarefas e no sono da noite seguinte (D+1)
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-border-soft text-[11px] text-content-muted">
                      <th className="py-2 pr-3">Hábito</th>
                      <th className="py-2 px-3">Dias c/ hábito</th>
                      <th className="py-2 px-3">Dias s/ hábito</th>
                      <th className="py-2 px-3">Δ Execução Tarefas</th>
                      <th className="py-2 px-3">Δ Sono D+1</th>
                      <th className="py-2 pl-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keystones.map((k) => (
                      <tr key={k.habit} className="border-b border-border-soft">
                        <td className="py-2.5 pr-3 font-bold">{k.habit}</td>
                        <td className="py-2.5 px-3 tabular-nums">{k.nWith}</td>
                        <td className="py-2.5 px-3 tabular-nums">{k.nWithout}</td>
                        <td className="py-2.5 px-3 tabular-nums font-bold">
                          {k.taskLiftPts != null
                            ? `${k.taskLiftPts >= 0 ? "+" : ""}${k.taskLiftPts.toFixed(0)} pp`
                            : "—"}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums font-bold">
                          {k.nextSleepLiftPts != null
                            ? `${k.nextSleepLiftPts >= 0 ? "+" : ""}${k.nextSleepLiftPts.toFixed(0)} pts`
                            : "—"}
                        </td>
                        <td className="py-2.5 pl-3">
                          <span className="text-[10px] font-bold text-content-muted">
                            {k.reliability === "full"
                              ? "Confiável"
                              : k.reliability === "initial"
                              ? "Sinal Inicial"
                              : "Amostra baixa"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: DATA HEALTH / GOVERNANCE */}
        {activeTab === "data_health" && (
          <div className="space-y-5">
            {/* Freshness + Reconciliation */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {payload.dataHealth.freshness.map((f) => (
                <div
                  key={f.source}
                  className="bg-surface rounded-2xl border border-border p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-content flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5 text-brand" />
                      {f.label}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${severityBadge(
                        f.severity
                      )}`}
                    >
                      {f.severity === "ok" ? "OK" : f.severity === "warning" ? "Atenção" : "Crítico"}
                    </span>
                  </div>
                  <p className="text-xs text-content-muted">{f.detail}</p>
                </div>
              ))}

              <div className="bg-surface rounded-2xl border border-border p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-content flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-brand" />
                    Higiene Financeira (30d)
                  </span>
                  <span className="text-xs font-black text-brand">
                    Score {payload.dataHealth.overallScore}%
                  </span>
                </div>
                <div className="text-xs text-content-muted space-y-0.5">
                  <div>
                    Pendentes MacroDroid:{" "}
                    <strong>
                      {payload.dataHealth.reconciliation.pendingNotificationsCount} (
                      {formatBRL(payload.dataHealth.reconciliation.pendingNotificationsAmount)})
                    </strong>
                  </div>
                  <div>
                    Despesas sem Tag:{" "}
                    <strong>
                      {payload.dataHealth.reconciliation.untaggedExpenseCount}/
                      {payload.dataHealth.reconciliation.totalExpenseCount} (
                      {payload.dataHealth.reconciliation.untaggedExpensePct}%)
                    </strong>
                  </div>
                  <div>
                    Não conciliadas:{" "}
                    <strong>{payload.dataHealth.reconciliation.unreconciledTxCount}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* 30-day Coverage Heatmap */}
            <div className="bg-surface rounded-2xl border border-border p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-extrabold text-content">
                    Matriz de Completude dos Últimos 30 Dias
                  </h2>
                  <p className="text-xs text-content-muted">
                    Verde = módulo com registro no dia • Cinza = lacuna de coleta
                  </p>
                </div>
              </div>
              <div className="space-y-2 overflow-x-auto">
                {payload.dataHealth.coverage.map((row) => (
                  <div key={row.module} className="flex items-center gap-3 min-w-[600px]">
                    <div className="w-24 text-xs font-bold text-content shrink-0">
                      {row.module}
                    </div>
                    <div className="flex-1 grid grid-cols-30 gap-1">
                      {row.dailyFlags.map((ok, idx) => (
                        <div
                          key={idx}
                          title={`${payload.dataHealth.heatmapDates[idx]} — ${row.module}: ${ok ? "OK" : "Sem registro"}`}
                          className={`h-5 rounded-sm ${
                            ok ? "bg-brand-bg" : "bg-surface-inset"
                          }`}
                        />
                      ))}
                    </div>
                    <div className="w-16 text-right text-xs font-extrabold tabular-nums text-content-muted">
                      {row.pct}%
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Overrides Audit + Referential Integrity */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 bg-surface rounded-2xl border border-border p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-content flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-brand" />
                  Auditoria de Overrides Manuais (30d)
                </h2>
                <div className="space-y-2.5">
                  {payload.dataHealth.overrides.map((o) => (
                    <div key={o.area} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-content">{o.area}</span>
                        <span className="tabular-nums text-content-muted">
                          {o.manual}/{o.total} ({o.manualPct}% manual)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-surface-raised overflow-hidden">
                        <div
                          className="h-full bg-brand-bg rounded-full"
                          style={{ width: `${Math.min(100, o.manualPct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7 bg-surface rounded-2xl border border-border p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-content flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-warning" />
                  Integridade Referencial & Higiene do Hub
                </h2>
                <div className="divide-y divide-[#eef2ef]">
                  {payload.dataHealth.integrity.map((issue) => (
                    <div
                      key={issue.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-content">{issue.label}</div>
                        <div className="text-[11px] text-content-muted">{issue.detail}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border tabular-nums ${severityBadge(
                            issue.severity
                          )}`}
                        >
                          {issue.count}
                        </span>
                        {issue.href && (
                          <NavLink
                            href={issue.href}
                            className="text-[11px] font-bold text-brand hover:underline"
                          >
                            Abrir →
                          </NavLink>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: EXECUTIVE DIGESTS (FROZEN SNAPSHOTS) */}
        {activeTab === "digests" && (
          <div className="space-y-5">
            <div className="bg-surface rounded-2xl border border-border p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-content flex items-center gap-2">
                  <FileText className="w-4 h-4 text-brand" />
                  Digests Executivos Congelados (`bi_digests`)
                </h2>
                <p className="text-xs text-content-muted mt-0.5">
                  Congele snapshots semanais, mensais ou anuais do Vitality Score, pilares e prioridades com anotações de revisão pessoal.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { type: "weekly", label: "Congelar Semana Atual" },
                    { type: "monthly", label: "Congelar Mês Atual" },
                    { type: "annual", label: "Congelar Ano Atual" },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.type}
                    type="button"
                    disabled={isDigestBusy}
                    onClick={() => handleGenerateDigest(btn.type)}
                    className="h-8 px-3 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>

            {digests.length === 0 ? (
              <div className="bg-surface rounded-2xl border border-dashed border-border p-8 text-center text-xs text-content-muted">
                Nenhum digest congelado ainda. Use um dos botões acima para gerar seu primeiro fechamento semanal, mensal ou anual.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {digests.map((dg) => {
                  const draft = digestDraftNotes[dg.id] ?? dg.executiveNotes;
                  const typeLabel =
                    dg.periodType === "weekly"
                      ? "Semanal"
                      : dg.periodType === "monthly"
                      ? "Mensal"
                      : "Anual";
                  return (
                    <div
                      key={dg.id}
                      className="bg-surface rounded-2xl border border-border p-5 space-y-4 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-full bg-success-soft border border-success-border text-[10px] font-extrabold text-success uppercase">
                                {typeLabel}
                              </span>
                              <span className="text-base font-black text-content tabular-nums">
                                {dg.periodKey}
                              </span>
                            </div>
                            <div className="text-[11px] text-content-muted mt-0.5">
                              {formatShortDate(dg.metricsSnapshot.from)} →{" "}
                              {formatShortDate(dg.metricsSnapshot.to)} • Gerado em{" "}
                              {dg.generatedAt.slice(0, 10)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="text-right">
                              <div className="text-xl font-black text-brand tabular-nums leading-none">
                                {dg.vitalityScore}
                              </div>
                              <div className="text-[10px] text-content-muted font-semibold">
                                Conf. {dg.confidencePct}%
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteDigest(dg.id)}
                              disabled={isDigestBusy}
                              className="p-1.5 rounded-lg border border-border-soft text-danger hover:bg-danger-soft cursor-pointer"
                              title="Excluir digest"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-5 gap-1.5">
                          {dg.pillarScores.map((p) => (
                            <div
                              key={p.key}
                              className="p-2 rounded-lg bg-surface-soft border border-border-soft text-center"
                            >
                              <div className="text-[9.5px] font-bold text-content-muted truncate">
                                {p.label.split(" ")[0]}
                              </div>
                              <div className="text-xs font-black text-content tabular-nums">
                                {p.score != null ? p.score : "—"}
                              </div>
                            </div>
                          ))}
                        </div>

                        <ul className="space-y-1 text-xs text-content-muted list-disc pl-4">
                          {dg.highlights.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>

                        {dg.actions.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-content-muted">
                              Ações Prioritárias Registradas
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {dg.actions.map((act, idx) => (
                                <NavLink
                                  key={idx}
                                  href={act.href}
                                  className="px-2 py-1 rounded-lg bg-warning-soft border border-warning-border text-[11px] font-semibold text-warning hover:underline"
                                >
                                  {act.title} →
                                </NavLink>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="pt-3 border-t border-border-soft space-y-2">
                        <label className="block text-[11px] font-bold text-content-muted">
                          Notas Executivas / Lições do Período
                        </label>
                        <textarea
                          rows={2}
                          value={draft}
                          onChange={(e) =>
                            setDigestDraftNotes((prev) => ({
                              ...prev,
                              [dg.id]: e.target.value,
                            }))
                          }
                          placeholder="Escreva conclusões, ajustes de rota ou aprendizados deste período..."
                          className="w-full rounded-xl border border-border bg-surface-soft px-3 py-2 text-xs text-content focus:outline-none focus:border-brand"
                        />
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={isDigestBusy}
                            onClick={() =>
                              handleSaveDigestNotes(dg.id, dg.executiveNotes)
                            }
                            className="h-7 px-3 rounded-lg bg-[#141f17] hover:bg-brand-bg text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <Save className="w-3 h-3" />
                            <span>Salvar Notas</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
