"use client";

import React, { useEffect, useMemo } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  BookOpenCheck,
  CalendarCheck,
  CalendarRange,
  CheckCircle2,
  Database,
  Disc3,
  Dumbbell,
  Footprints,
  HeartPulse,
  Layers,
  LayoutGrid,
  Library,
  Moon,
  Network,
  Pill,
  ShieldAlert,
  Sparkles,
  Table2,
  Ticket,
  Wallet,
} from "lucide-react";
import { useCashflowStore } from "@/store/use-cashflow-store";
import {
  addMonthsToYearMonth,
  calculateCashflowProjection,
  type CashflowSettings,
  type DailyOverrideRecord,
  type RecurringOccurrenceRecord,
  type RecurringRuleRecord,
  type TransactionRecord,
} from "@/lib/cashflow-engine";
import { formatBRL, formatFullDate, formatShortDate } from "@/lib/format";
import { formatDurationHoursMinutes } from "@/modules/health/health-sync";
import type { MobileNotificationRecord } from "@/app/actions";
import type { HealthDashboardData } from "@/modules/health/actions";
import type { BujoDayViewData } from "@/modules/bujo/types";
import type { LibraryDashboardData } from "@/modules/library/types";
import type { KnowledgeDashboardData } from "@/modules/knowledge/types";
import type { HubMusicSnapshot } from "@/modules/music/types";
import type { CockpitBiSummary } from "@/core/bi/server";
import { DailyAlbumCard } from "@/modules/music/components/daily-album-card";
import { TopNavbar } from "@/core/components/top-navbar";
import {
  FADE_UP_VARIANTS,
  FadeSection,
  SPRING_SNAPPY,
  StaggerGrid,
  StaggerItem,
} from "@/core/components/motion-primitives";

interface HubReadingBookPreview {
  id: string;
  title: string;
  author: string;
  currentPage: number;
  totalPages: number | null;
  progressPct: number;
}

interface HubOpenTicketPreview {
  id: string;
  slug: string;
  title: string;
  status: string;
  systemLabel: string;
}

interface HubOverviewClientProps {
  initialCashflowData: {
    settings: CashflowSettings;
    transactions: TransactionRecord[];
    dailyOverrides: DailyOverrideRecord[];
    recurringRules: RecurringRuleRecord[];
    recurringOccurrences: RecurringOccurrenceRecord[];
  };
  initialNotifications: MobileNotificationRecord[];
  initialHealthData: HealthDashboardData;
  initialTodayBujo: BujoDayViewData;
  initialLibrarySummary?: LibraryDashboardData["summary"];
  initialReadingBooks?: HubReadingBookPreview[];
  initialKnowledgeStats?: KnowledgeDashboardData["stats"];
  initialOpenTickets?: HubOpenTicketPreview[];
  initialMusicSnapshot?: HubMusicSnapshot;
  initialBiSummary?: CockpitBiSummary;
}

function CockpitMiniSparkline({
  points,
}: {
  points: Array<{ date: string; score: number | null }>;
}) {
  const valid = points
    .map((p, idx) => ({ ...p, idx }))
    .filter((p): p is { date: string; score: number; idx: number } => p.score != null);
  if (valid.length < 2) {
    return (
      <div className="h-9 flex items-center text-[10px] text-content-muted">
        Coletando tendência 14d
      </div>
    );
  }
  const w = 132;
  const h = 36;
  const pad = 4;
  const xStep = (w - pad * 2) / Math.max(points.length - 1, 1);
  const yFor = (s: number) => h - pad - (s / 100) * (h - pad * 2);
  const d = valid
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"} ${(pad + p.idx * xStep).toFixed(1)} ${yFor(p.score).toFixed(1)}`
    )
    .join(" ");
  const last = valid[valid.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-[132px] h-9 overflow-visible shrink-0">
      <line
        x1={pad}
        y1={yFor(75)}
        x2={w - pad}
        y2={yFor(75)}
        stroke="#d5ded8"
        strokeDasharray="2 2"
        strokeWidth="1"
      />
      <path
        d={d}
        fill="none"
        stroke="var(--brand)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={pad + last.idx * xStep}
        cy={yFor(last.score)}
        r="3"
        fill="var(--brand)"
        stroke="white"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function HubOverviewClient({
  initialCashflowData,
  initialNotifications,
  initialHealthData,
  initialTodayBujo,
  initialLibrarySummary,
  initialReadingBooks = [],
  initialKnowledgeStats,
  initialOpenTickets = [],
  initialMusicSnapshot,
  initialBiSummary,
}: HubOverviewClientProps) {
  const {
    isHydrated,
    hydrateFromServer,
    settings,
    centerYearMonth,
    dbTransactions,
    dbDailyOverrides,
    recurringRules,
    recurringOccurrences,
    stagedTransactions,
    stagedOverrides,
    stagedDeletedTxIds,
    includeSimulations,
  } = useCashflowStore();

  useEffect(() => {
    hydrateFromServer(initialCashflowData);
  }, [initialCashflowData, hydrateFromServer]);

  const activeSettings = isHydrated ? settings : initialCashflowData.settings;
  const activeCenterYM = isHydrated
    ? centerYearMonth
    : initialCashflowData.settings.referenceToday.slice(0, 7);

  const visibleYearMonths: [string, string, string] = useMemo(
    () => [
      addMonthsToYearMonth(activeCenterYM, -1),
      activeCenterYM,
      addMonthsToYearMonth(activeCenterYM, 1),
    ],
    [activeCenterYM]
  );

  const mergedTransactions = useMemo(() => {
    const base = isHydrated
      ? dbTransactions
      : initialCashflowData.transactions;
    const deletedSet = new Set(stagedDeletedTxIds);
    return [
      ...base.filter((t) => !deletedSet.has(t.id)),
      ...stagedTransactions,
    ];
  }, [
    isHydrated,
    dbTransactions,
    initialCashflowData.transactions,
    stagedDeletedTxIds,
    stagedTransactions,
  ]);

  const mergedOverrides = useMemo(() => {
    const base = isHydrated
      ? dbDailyOverrides
      : initialCashflowData.dailyOverrides;
    const map = new Map<string, DailyOverrideRecord>();
    for (const o of base) map.set(o.date, o);
    if (includeSimulations) {
      for (const st of stagedOverrides) map.set(st.date, st);
    }
    return Array.from(map.values());
  }, [
    isHydrated,
    dbDailyOverrides,
    initialCashflowData.dailyOverrides,
    stagedOverrides,
    includeSimulations,
  ]);

  const projection = useMemo(
    () =>
      calculateCashflowProjection({
        settings: activeSettings,
        visibleYearMonths,
        transactions: mergedTransactions,
        dailyOverrides: mergedOverrides,
        recurringRules: isHydrated
          ? recurringRules
          : initialCashflowData.recurringRules,
        recurringOccurrences: isHydrated
          ? recurringOccurrences
          : initialCashflowData.recurringOccurrences,
        includeSimulations,
      }),
    [
      activeSettings,
      visibleYearMonths,
      mergedTransactions,
      mergedOverrides,
      isHydrated,
      recurringRules,
      initialCashflowData.recurringRules,
      recurringOccurrences,
      initialCashflowData.recurringOccurrences,
      includeSimulations,
    ]
  );

  const currentBalance =
    projection.todayRow?.projectedBalance ?? activeSettings.initialBalance;
  const centerMonthCol = projection.months[1];
  const endOfCenterMonthRow =
    centerMonthCol.days[centerMonthCol.days.length - 1] ?? null;
  const projectedEndOfMonth =
    endOfCenterMonthRow?.projectedBalance ?? currentBalance;

  const pendingNotificationsCount = initialNotifications.filter(
    (n) => n.status === "pending"
  ).length;

  const latestSleep = initialHealthData.sleeps[0] ?? null;
  const totalExercises = initialHealthData.exercises.length;
  const totalExerciseMinutes = initialHealthData.exercises.reduce(
    (acc, e) => acc + e.durationMinutes,
    0
  );
  const totalCalories = Math.round(
    initialHealthData.exercises.reduce(
      (acc, e) => acc + (e.caloriesKcal ?? 0),
      0
    )
  );

  const todayAllTasks = [
    ...initialTodayBujo.annualCommitments,
    ...initialTodayBujo.dayTasks,
  ];
  const todayPendingCount = todayAllTasks.filter(
    (t) => t.status === "todo"
  ).length;
  const todayDoneCount = todayAllTasks.filter(
    (t) => t.status === "done"
  ).length;

  return (
    <div className="min-h-dvh flex flex-col bg-app text-content">
      <TopNavbar />

      <main
        id="main-content"
        className="flex-1 max-w-[1640px] w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 pb-16 space-y-6"
      >
        {/* Hub Banner + Today Cockpit */}
        <FadeSection className="bg-surface rounded-2xl border border-border p-4 sm:p-6 min-w-0 shadow-2xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-brand-bg text-white flex items-center justify-center shrink-0 shadow-xs">
                <LayoutGrid className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-extrabold text-content tracking-tight break-words">
                  Personal Hub • Cockpit de Hoje
                </h1>
                <p className="text-sm text-content-muted capitalize">
                  {formatFullDate(initialTodayBujo.date)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <Link
                href="/bujo"
                className="h-10 px-4 rounded-xl bg-brand-bg hover:bg-brand-strong-bg text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-2xs transition-colors"
              >
                <BookOpenCheck className="w-4 h-4" />
                <span>Abrir BuJo de Hoje</span>
              </Link>
              <Link
                href="/notas?view=tickets"
                className="h-10 px-4 rounded-xl border border-border bg-surface-soft hover:bg-surface-raised text-xs sm:text-sm font-semibold text-content flex items-center gap-2 transition-colors"
              >
                <Ticket className="w-4 h-4 text-warning" />
                <span>Chamados</span>
              </Link>
              <Link
                href="/notas?view=graph"
                className="h-10 px-4 rounded-xl border border-border bg-surface-soft hover:bg-surface-raised text-xs sm:text-sm font-semibold text-content flex items-center gap-2 transition-colors"
              >
                <Network className="w-4 h-4 text-brand" />
                <span>Grafo Hub</span>
              </Link>
              <Link
                href="/insights"
                className="h-10 px-4 rounded-xl border border-brand/40 bg-success-soft hover:bg-success-soft text-xs sm:text-sm font-bold text-success flex items-center gap-2 transition-colors"
              >
                <Sparkles className="w-4 h-4 text-brand" />
                <span>BI 360°</span>
              </Link>
              <Link
                href="/financeiro"
                className="h-10 px-4 rounded-xl border border-border bg-surface-soft hover:bg-surface-raised text-xs sm:text-sm font-semibold text-content flex items-center gap-2 transition-colors"
              >
                <Wallet className="w-4 h-4 text-brand" />
                <span>Planilha Financeira</span>
              </Link>
            </div>
          </div>

          {/* Unified Today Strip */}
          <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-border-soft">
            <StaggerItem whileHover={{ y: -2 }} transition={SPRING_SNAPPY} className="flex">
              <Link
                href="/bujo"
                className="w-full p-4 rounded-xl bg-surface-soft border border-border-soft hover:border-brand hover:shadow-xs transition-colors space-y-1.5"
              >
                <div className="text-xs text-content-muted font-semibold flex items-center gap-1.5">
                  <CalendarCheck className="w-4 h-4 text-brand" />
                  <span>Tarefas Hoje</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-content tabular-nums">
                  {todayPendingCount} pendente(s) • {todayDoneCount} feita(s)
                </div>
                {initialTodayBujo.rolledOverTasks.length > 0 && (
                  <div className="text-xs font-semibold text-warning">
                    +{initialTodayBujo.rolledOverTasks.length} rolada(s) de ontem
                  </div>
                )}
              </Link>
            </StaggerItem>

            <StaggerItem whileHover={{ y: -2 }} transition={SPRING_SNAPPY} className="flex">
              <Link
                href="/saude"
                className="w-full p-4 rounded-xl bg-surface-soft border border-border-soft hover:border-brand hover:shadow-xs transition-colors space-y-1.5"
              >
                <div className="text-xs text-content-muted font-semibold flex items-center gap-1.5">
                  <Moon className="w-4 h-4 text-info" />
                  <span>Sono Hoje</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-content tabular-nums">
                  {initialTodayBujo.sleep.minutes != null
                    ? formatDurationHoursMinutes(initialTodayBujo.sleep.minutes)
                    : "Aguardando sync"}
                  {initialTodayBujo.sleep.score != null
                    ? ` (Score ${initialTodayBujo.sleep.score})`
                    : ""}
                </div>
              </Link>
            </StaggerItem>

            <StaggerItem whileHover={{ y: -2 }} transition={SPRING_SNAPPY} className="flex">
              <Link
                href="/bujo"
                className="w-full p-4 rounded-xl bg-surface-soft border border-border-soft hover:border-brand hover:shadow-xs transition-colors space-y-2"
              >
                <div className="text-xs text-content-muted font-semibold">
                  Hábitos de Hoje
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      initialTodayBujo.gym.value
                        ? "text-success"
                        : "text-content-subtle"
                    }`}
                  >
                    <Dumbbell className="w-4 h-4" />
                    <span>Academia</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      initialTodayBujo.cardio.value
                        ? "text-info"
                        : "text-content-subtle"
                    }`}
                  >
                    <Footprints className="w-4 h-4" />
                    <span>Cardio</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      initialTodayBujo.vitamin
                        ? "text-purple"
                        : "text-content-subtle"
                    }`}
                  >
                    <Pill className="w-4 h-4" />
                    <span>Vitamina</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      initialTodayBujo.reading.value
                        ? "text-warning"
                        : "text-content-subtle"
                    }`}
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Leitura</span>
                  </span>
                </div>
              </Link>
            </StaggerItem>

            <StaggerItem whileHover={{ y: -2 }} transition={SPRING_SNAPPY} className="flex">
              <Link
                href="/financeiro"
                className="w-full p-4 rounded-xl bg-surface-soft border border-border-soft hover:border-brand hover:shadow-xs transition-colors space-y-1.5"
              >
                <div className="text-xs text-content-muted font-semibold flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-brand" />
                  <span>Diário Hoje / Saldo</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-content tabular-nums">
                  {formatBRL(initialTodayBujo.financeSummary.dailySpent)} /{" "}
                  {formatBRL(currentBalance)}
                </div>
              </Link>
            </StaggerItem>
          </StaggerGrid>

          {/* Compact Personal BI 360° Executive Strip (RN-22, RN-27) */}
          {initialBiSummary && (
            <div className="pt-4 border-t border-border-soft grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
              {/* Vitality Score + 14d sparkline */}
              <Link
                href="/insights"
                className="lg:col-span-4 p-3.5 rounded-xl bg-gradient-to-br from-[#f6fbf7] to-[#eef6f0] border border-success-border hover:border-brand transition-colors flex items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-brand flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Vitality Score (7d)</span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-black text-content tabular-nums">
                      {initialBiSummary.vitality.score ?? "--"}
                    </span>
                    <span className="text-xs font-bold text-content-muted">/ 100</span>
                    <span className="ml-1 px-1.5 py-0.5 rounded-full bg-surface border border-success-border text-[10px] font-bold text-success tabular-nums">
                      Conf. {initialBiSummary.vitality.confidencePct}%
                    </span>
                  </div>
                  <div className="text-[10.5px] text-content-muted truncate">
                    {initialBiSummary.vitality.pillars
                      .filter((p) => p.score != null)
                      .map((p) => `${p.label.split(" ")[0]} ${p.score}`)
                      .join(" • ") || "Sem pilares no período"}
                  </div>
                </div>
                <CockpitMiniSparkline points={initialBiSummary.trend14d} />
              </Link>

              {/* Top 3 Proactive Alerts */}
              <div className="lg:col-span-5 p-3.5 rounded-xl bg-surface-soft border border-border-soft space-y-2 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-content-muted flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-warning" />
                    <span>Top Alertas Proativos</span>
                  </span>
                  <Link
                    href="/insights"
                    className="text-[11px] font-bold text-brand hover:underline"
                  >
                    Ver todos →
                  </Link>
                </div>
                {initialBiSummary.topAlerts.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-success font-semibold py-1">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Nenhum alerta crítico ou composto ativo hoje.</span>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {initialBiSummary.topAlerts.slice(0, 3).map((alert) => (
                      <Link
                        key={alert.id}
                        href={alert.actionHref}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface border border-border-soft hover:border-brand transition-colors text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              alert.severity === "critical"
                                ? "bg-[#dc2626]"
                                : alert.severity === "warning"
                                ? "bg-[#d97706]"
                                : "bg-[#2563eb]"
                            }`}
                          />
                          <span className="font-bold text-content truncate">
                            {alert.title}
                          </span>
                        </div>
                        {alert.metricBadge && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-surface-soft border border-border text-content-muted shrink-0 tabular-nums">
                            {alert.metricBadge}
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Data Health Semaphore */}
              <Link
                href="/insights"
                className="lg:col-span-3 p-3.5 rounded-xl bg-surface-soft border border-border-soft hover:border-brand transition-colors flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-content-muted flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-brand" />
                    <span>Saúde dos Dados</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border tabular-nums ${
                      initialBiSummary.dataHealthSeverity === "critical"
                        ? "bg-danger-soft text-danger border-danger-border"
                        : initialBiSummary.dataHealthSeverity === "warning"
                        ? "bg-warning-soft text-warning border-warning-border"
                        : "bg-success-soft text-success border-success-border"
                    }`}
                  >
                    {initialBiSummary.dataHealthScore}%
                  </span>
                </div>
                <div className="text-[11px] text-content-muted space-y-0.5">
                  <div>
                    Samsung Health:{" "}
                    <strong className="text-content">
                      {initialBiSummary.healthSyncHoursAgo != null
                        ? `há ${initialBiSummary.healthSyncHoursAgo}h`
                        : "sem sync"}
                    </strong>
                  </div>
                  <div>
                    MacroDroid pendentes:{" "}
                    <strong className="text-content">
                      {initialBiSummary.pendingNotificationsCount}
                    </strong>
                  </div>
                </div>
                <div className="text-[11px] font-bold text-brand flex items-center gap-1">
                  <span>Abrir Central BI 360°</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>
            </div>
          )}
        </FadeSection>

        {/* Spacious Bento Grid (3 cols top row + 3 cols bottom row on XL) */}
        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-5">
          {/* MODULE 1: BULLET JOURNAL */}
          <motion.section
            variants={FADE_UP_VARIANTS}
            whileHover={{ y: -2 }}
            transition={SPRING_SNAPPY}
            className="xl:col-span-2 bg-surface rounded-2xl border border-border p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-success-soft border border-success-border text-success flex items-center justify-center shrink-0">
                    <BookOpenCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-content">
                      Bullet Journal
                    </h2>
                    <p className="text-xs text-content-muted">
                      Diário, Hábitos, Log Anual & Heatmap
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-surface-soft border border-border-soft text-xs sm:text-sm space-y-1.5">
                <div className="text-xs font-semibold text-content-muted">
                  Considerações de Hoje:
                </div>
                <div className="text-content line-clamp-3 font-medium leading-relaxed break-words">
                  {initialTodayBujo.todayNote.trim() ||
                    "Nada escrito para hoje ainda — clique para escrever."}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5 pt-3 border-t border-border-soft">
              <Link
                href="/bujo"
                className="h-9 px-1.5 sm:px-2.5 rounded-xl bg-brand-bg hover:bg-brand-strong-bg text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 min-w-0 transition-colors"
              >
                <span className="truncate">Diário</span>
              </Link>
              <Link
                href="/bujo/semana"
                className="h-9 px-1.5 sm:px-2.5 rounded-xl border border-border bg-surface-soft hover:bg-surface-raised text-content text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors"
              >
                <span className="truncate">Semana</span>
              </Link>
              <Link
                href="/bujo/mes"
                className="h-9 px-1.5 sm:px-2.5 rounded-xl border border-border bg-surface-soft hover:bg-surface-raised text-content text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors"
              >
                <CalendarRange className="hidden xl:block w-3.5 h-3.5 text-brand shrink-0" />
                <span className="truncate">Mês</span>
              </Link>
              <Link
                href="/bujo/anual"
                className="h-9 px-1.5 sm:px-2.5 rounded-xl border border-border bg-surface-soft hover:bg-surface-raised text-content text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 min-w-0 transition-colors"
              >
                <Sparkles className="hidden xl:block w-3.5 h-3.5 text-brand shrink-0" />
                <span className="truncate">Anual</span>
              </Link>
            </div>
          </motion.section>

          {/* MODULE 2: FINANCEIRO */}
          <motion.section
            variants={FADE_UP_VARIANTS}
            whileHover={{ y: -2 }}
            transition={SPRING_SNAPPY}
            className="xl:col-span-2 bg-surface rounded-2xl border border-border p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-success-soft border border-success-border text-success flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-content">
                      Financeiro (CashFlow)
                    </h2>
                    <p className="text-xs text-content-muted">
                      Fluxo trimestral & MacroDroid
                    </p>
                  </div>
                </div>
                {pendingNotificationsCount > 0 && (
                  <Link
                    href="/financeiro/notificacoes"
                    className="px-2.5 py-1 rounded-full bg-brand-strong-bg text-white text-xs font-bold tabular-nums shrink-0"
                  >
                    {pendingNotificationsCount} pendente(s)
                  </Link>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <div className="p-2.5 sm:p-3.5 min-w-0 rounded-xl bg-surface-soft border border-border-soft space-y-1">
                  <div className="text-xs font-medium text-content-muted truncate">
                    Saldo Hoje
                  </div>
                  <div className="text-sm sm:text-lg font-extrabold text-content tabular-nums truncate">
                    {formatBRL(currentBalance)}
                  </div>
                </div>
                <div className="p-2.5 sm:p-3.5 min-w-0 rounded-xl bg-surface-soft border border-border-soft space-y-1">
                  <div className="text-xs font-medium text-content-muted truncate">
                    Fim do Mês
                  </div>
                  <div className="text-sm sm:text-lg font-extrabold text-content tabular-nums truncate">
                    {formatBRL(projectedEndOfMonth)}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-3 border-t border-border-soft">
              <Link
                href="/financeiro"
                className="h-9 px-1.5 sm:px-3 rounded-xl bg-brand-bg hover:bg-brand-strong-bg text-white text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Table2 className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">Fluxo</span>
              </Link>
              <Link
                href="/financeiro/insights"
                className="h-9 px-1.5 sm:px-3 rounded-xl border border-border bg-surface-soft hover:bg-surface-raised text-content text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <BarChart3 className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand shrink-0" />
                <span className="truncate">Metas</span>
              </Link>
              <Link
                href="/financeiro/notificacoes"
                className="h-9 px-1.5 sm:px-3 rounded-xl border border-border bg-surface-soft hover:bg-surface-raised text-content text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Bell className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand shrink-0" />
                <span className="truncate">Notif.</span>
              </Link>
            </div>
          </motion.section>

          {/* MODULE 3: CONHECIMENTO & CHAMADOS */}
          <motion.section
            variants={FADE_UP_VARIANTS}
            whileHover={{ y: -2 }}
            transition={SPRING_SNAPPY}
            className="xl:col-span-2 bg-surface rounded-2xl border border-border p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 flex items-center justify-center shrink-0">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-content">
                      Conhecimento & Chamados
                    </h2>
                    <p className="text-xs text-content-muted">
                      {initialKnowledgeStats
                        ? `${initialKnowledgeStats.totalNotes} notas • ${initialKnowledgeStats.systemsCount} sistemas • ${initialKnowledgeStats.openTicketsCount} chamados abertos`
                        : "Base pessoal, Life Manager & Grafo"}
                    </p>
                  </div>
                </div>
              </div>

              {initialOpenTickets.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-content-muted flex items-center justify-between gap-2">
                    <span>Chamados em Andamento</span>
                    <Link
                      href="/notas?view=tickets"
                      className="text-brand hover:underline shrink-0"
                    >
                      Gerenciar →
                    </Link>
                  </div>
                  <div className="space-y-1.5">
                    {initialOpenTickets.slice(0, 3).map((t) => (
                      <Link
                        key={t.id}
                        href={`/notas/${t.slug}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-surface-soft border border-border-soft hover:border-brand text-xs transition-colors min-w-0"
                      >
                        <div className="min-w-0 flex-1 flex items-center gap-2">
                          <span className="font-extrabold text-content truncate">
                            {t.title}
                          </span>
                          <span className="hidden sm:inline text-content-muted truncate max-w-[40%]">
                            {t.systemLabel}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-warning-soft border border-warning-border text-[11px] font-bold text-warning shrink-0">
                          {t.status}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-surface-soft border border-border-soft text-xs sm:text-sm text-content-muted">
                  Base pessoal conectada ao BuJo, busca FTS5 e Grafo do Hub.
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-3 border-t border-border-soft">
              <Link
                href="/notas"
                className="h-9 px-1.5 sm:px-3 rounded-xl bg-brand-bg hover:bg-brand-strong-bg text-white text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Layers className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">Notas</span>
              </Link>
              <Link
                href="/notas?view=tickets"
                className="h-9 px-1.5 sm:px-3 rounded-xl border border-border bg-surface-soft hover:bg-surface-raised text-content text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Ticket className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 text-warning shrink-0" />
                <span className="truncate">Chamados</span>
              </Link>
              <Link
                href="/notas?view=graph"
                className="h-9 px-1.5 sm:px-3 rounded-xl border border-border bg-surface-soft hover:bg-surface-raised text-content text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Network className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand shrink-0" />
                <span className="truncate">Grafo</span>
              </Link>
            </div>
          </motion.section>

          {/* MODULE 4: SAMSUNG HEALTH */}
          <motion.section
            variants={FADE_UP_VARIANTS}
            whileHover={{ y: -2 }}
            transition={SPRING_SNAPPY}
            className="xl:col-span-2 bg-surface rounded-2xl border border-border p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-success-soft border border-success-border text-success flex items-center justify-center shrink-0">
                    <HeartPulse className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-content">
                      Samsung Health
                    </h2>
                    <p className="text-xs text-content-muted">
                      Sono & Exercícios (S24 Ultra)
                    </p>
                  </div>
                </div>
                {latestSleep && (
                  <span className="px-2.5 py-1 rounded-full bg-surface-soft border border-border-soft text-xs font-semibold text-content-muted shrink-0">
                    Último registro: {formatShortDate(latestSleep.date)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-surface-soft border border-border-soft space-y-1">
                  <div className="text-xs font-medium text-content-muted">
                    Último Sono
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-content tabular-nums">
                    {latestSleep
                      ? formatDurationHoursMinutes(latestSleep.durationMinutes)
                      : "Sem sync"}
                  </div>
                  {latestSleep?.sleepScore != null && (
                    <div className="text-xs font-semibold text-brand">
                      Score {latestSleep.sleepScore}
                    </div>
                  )}
                </div>
                <div className="p-3.5 rounded-xl bg-surface-soft border border-border-soft space-y-1">
                  <div className="text-xs font-medium text-content-muted">
                    Treinos Sincronizados
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-content tabular-nums">
                    {totalExercises > 0
                      ? `${totalExercises} (${formatDurationHoursMinutes(
                          totalExerciseMinutes
                        )})`
                      : "0 treinos"}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-surface-soft border border-border-soft space-y-1">
                  <div className="text-xs font-medium text-content-muted">
                    Calorias Totais
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-content tabular-nums">
                    {totalCalories > 0 ? `${totalCalories} kcal` : "—"}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-border-soft">
              <Link
                href="/saude"
                className="flex-1 h-9 px-4 rounded-xl bg-brand-bg hover:bg-brand-strong-bg text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <span>Abrir Painel de Saúde</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </motion.section>

          {/* MODULE 5: BIBLIOTECA */}
          <motion.section
            variants={FADE_UP_VARIANTS}
            whileHover={{ y: -2 }}
            transition={SPRING_SNAPPY}
            className="xl:col-span-2 bg-surface rounded-2xl border border-border p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-warning-soft border border-warning-border text-warning flex items-center justify-center shrink-0">
                    <Library className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-content">
                      Biblioteca
                    </h2>
                    <p className="text-xs text-content-muted">
                      Livros, Progresso & Resumos
                    </p>
                  </div>
                </div>
              </div>

              {initialLibrarySummary ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-surface-soft border border-border-soft space-y-1 min-w-0">
                    <div className="text-xs font-medium text-content-muted">
                      Acervo / Lidos
                    </div>
                    <div className="text-base sm:text-lg font-extrabold text-content tabular-nums">
                      {initialLibrarySummary.totalBooks} /{" "}
                      {initialLibrarySummary.finishedCount}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface-soft border border-border-soft space-y-1 min-w-0">
                    <div className="text-xs font-medium text-content-muted">
                      Páginas no Ano
                    </div>
                    <div className="text-base sm:text-lg font-extrabold text-content tabular-nums">
                      {initialLibrarySummary.pagesReadCurrentYear}
                    </div>
                  </div>
                  {initialReadingBooks[0] ? (
                    <Link
                      href={`/biblioteca/${initialReadingBooks[0].id}`}
                      className="p-3.5 rounded-xl bg-surface-soft border border-border-soft hover:border-brand space-y-1.5 transition-colors min-w-0"
                    >
                      <div className="text-xs font-bold text-content truncate">
                        Lendo: {initialReadingBooks[0].title}
                      </div>
                      <div className="text-xs text-content-muted tabular-nums">
                        {initialReadingBooks[0].currentPage}
                        {initialReadingBooks[0].totalPages
                          ? ` / ${initialReadingBooks[0].totalPages} pág.`
                          : " pág."}{" "}
                        ({initialReadingBooks[0].progressPct}%)
                      </div>
                    </Link>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-surface-soft border border-border-soft text-xs text-content-muted flex items-center min-w-0">
                      Nenhum livro em leitura ativa
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-surface-soft border border-border-soft text-xs sm:text-sm text-content-muted">
                  Estante e logs de leitura conectados ao BuJo.
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-border-soft">
              <Link
                href="/biblioteca"
                className="flex-1 h-9 px-4 rounded-xl bg-brand-bg hover:bg-brand-strong-bg text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <span>Abrir Biblioteca</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </motion.section>

          {/* MODULE 6: MÚSICA (1001 ALBUMS GENERATOR) */}
          <motion.section
            variants={FADE_UP_VARIANTS}
            whileHover={{ y: -2 }}
            transition={SPRING_SNAPPY}
            className="md:col-span-2 xl:col-span-2 bg-surface rounded-2xl border border-border p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-success-soft border border-success-border text-[#1db954] flex items-center justify-center shrink-0">
                    <Disc3 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-content">
                      1001 Albums
                    </h2>
                    <p className="text-xs text-content-muted tabular-nums">
                      {initialMusicSnapshot
                        ? `${initialMusicSnapshot.totalAlbums}/${initialMusicSnapshot.totalCatalogSize} álbuns${
                            initialMusicSnapshot.avgPersonalRating != null
                              ? ` • Média ${initialMusicSnapshot.avgPersonalRating.toFixed(2)}★`
                              : ""
                          }`
                        : "Álbum do dia & histórico"}
                    </p>
                  </div>
                </div>
                {initialMusicSnapshot &&
                  initialMusicSnapshot.pendingCount > 0 && (
                    <Link
                      href="/musica"
                      className="px-2 py-0.5 rounded-full bg-warning-soft border border-warning-border text-[11px] font-bold text-warning shrink-0 tabular-nums"
                    >
                      {initialMusicSnapshot.pendingCount} pendente
                      {initialMusicSnapshot.pendingCount > 1 ? "s" : ""}
                    </Link>
                  )}
              </div>

              {initialMusicSnapshot?.todayAlbum ? (
                <DailyAlbumCard
                  album={initialMusicSnapshot.todayAlbum}
                  variant="hub"
                  showBujoLink
                />
              ) : (
                <div className="p-4 rounded-xl bg-surface-soft border border-border-soft text-xs sm:text-sm text-content-muted">
                  Sincronize em <strong>Música</strong> para exibir o álbum do
                  dia de{" "}
                  <strong>
                    {initialMusicSnapshot?.config.projectSlug ?? "bernamusic"}
                  </strong>
                  .
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-border-soft">
              <Link
                href="/musica"
                className="flex-1 h-9 px-4 rounded-xl bg-brand-bg hover:bg-brand-strong-bg text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <span>Abrir 1001 Albums</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </motion.section>
        </StaggerGrid>
      </main>
    </div>
  );
}
