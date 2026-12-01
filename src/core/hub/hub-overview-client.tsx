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
  Dumbbell,
  Footprints,
  HeartPulse,
  Layers,
  LayoutGrid,
  Library,
  Moon,
  Network,
  Pill,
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
    <div className="min-h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17]">
      <TopNavbar
        currentBalance={currentBalance}
        projectedEndOfMonth={projectedEndOfMonth}
        projectedQuarterEnd={projection.quarterEndRow?.projectedBalance}
        simulationImpact={projection.totalSimulationImpactOnCurrentMonth}
      />

      <main className="flex-1 max-w-[1640px] w-full mx-auto px-3 sm:px-6 lg:px-8 py-6 pb-16 space-y-6">
        {/* Hub Banner + Today Cockpit */}
        <FadeSection className="bg-white rounded-2xl border border-[#cfd8d2] p-4 sm:p-6 min-w-0 shadow-2xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[#2d6a3e] text-white flex items-center justify-center shrink-0 shadow-xs">
                <LayoutGrid className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-extrabold text-[#141f17] tracking-tight break-words">
                  Personal Hub • Cockpit de Hoje
                </h1>
                <p className="text-sm text-[#526657] capitalize">
                  {formatFullDate(initialTodayBujo.date)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <Link
                href="/bujo"
                className="h-10 px-4 rounded-xl bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-2xs transition-colors"
              >
                <BookOpenCheck className="w-4 h-4" />
                <span>Abrir BuJo de Hoje</span>
              </Link>
              <Link
                href="/notas?view=tickets"
                className="h-10 px-4 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-xs sm:text-sm font-semibold text-[#141f17] flex items-center gap-2 transition-colors"
              >
                <Ticket className="w-4 h-4 text-[#d97706]" />
                <span>Chamados</span>
              </Link>
              <Link
                href="/notas?view=graph"
                className="h-10 px-4 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-xs sm:text-sm font-semibold text-[#141f17] flex items-center gap-2 transition-colors"
              >
                <Network className="w-4 h-4 text-[#2d6a3e]" />
                <span>Grafo Hub</span>
              </Link>
              <Link
                href="/financeiro"
                className="h-10 px-4 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-xs sm:text-sm font-semibold text-[#141f17] flex items-center gap-2 transition-colors"
              >
                <Wallet className="w-4 h-4 text-[#2d6a3e]" />
                <span>Planilha Financeira</span>
              </Link>
            </div>
          </div>

          {/* Unified Today Strip */}
          <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#e4ebe6]">
            <StaggerItem whileHover={{ y: -2 }} transition={SPRING_SNAPPY} className="flex">
              <Link
                href="/bujo"
                className="w-full p-4 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] hover:border-[#2d6a3e] hover:shadow-xs transition-colors space-y-1.5"
              >
                <div className="text-xs text-[#526657] font-semibold flex items-center gap-1.5">
                  <CalendarCheck className="w-4 h-4 text-[#2d6a3e]" />
                  <span>Tarefas Hoje</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-[#141f17] tabular-nums">
                  {todayPendingCount} pendente(s) • {todayDoneCount} feita(s)
                </div>
                {initialTodayBujo.rolledOverTasks.length > 0 && (
                  <div className="text-xs font-semibold text-[#7c5800]">
                    +{initialTodayBujo.rolledOverTasks.length} rolada(s) de ontem
                  </div>
                )}
              </Link>
            </StaggerItem>

            <StaggerItem whileHover={{ y: -2 }} transition={SPRING_SNAPPY} className="flex">
              <Link
                href="/saude"
                className="w-full p-4 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] hover:border-[#2d6a3e] hover:shadow-xs transition-colors space-y-1.5"
              >
                <div className="text-xs text-[#526657] font-semibold flex items-center gap-1.5">
                  <Moon className="w-4 h-4 text-[#0284c7]" />
                  <span>Sono Hoje</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-[#141f17] tabular-nums">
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
                className="w-full p-4 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] hover:border-[#2d6a3e] hover:shadow-xs transition-colors space-y-2"
              >
                <div className="text-xs text-[#526657] font-semibold">
                  Hábitos de Hoje
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      initialTodayBujo.gym.value
                        ? "text-[#1b5e20]"
                        : "text-[#8a9a8f]"
                    }`}
                  >
                    <Dumbbell className="w-4 h-4" />
                    <span>Academia</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      initialTodayBujo.cardio.value
                        ? "text-[#0369a1]"
                        : "text-[#8a9a8f]"
                    }`}
                  >
                    <Footprints className="w-4 h-4" />
                    <span>Cardio</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      initialTodayBujo.vitamin
                        ? "text-[#6b21a8]"
                        : "text-[#8a9a8f]"
                    }`}
                  >
                    <Pill className="w-4 h-4" />
                    <span>Vitamina</span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      initialTodayBujo.reading.value
                        ? "text-[#7c5800]"
                        : "text-[#8a9a8f]"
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
                className="w-full p-4 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] hover:border-[#2d6a3e] hover:shadow-xs transition-colors space-y-1.5"
              >
                <div className="text-xs text-[#526657] font-semibold flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-[#2d6a3e]" />
                  <span>Diário Hoje / Saldo</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-[#141f17] tabular-nums">
                  {formatBRL(initialTodayBujo.financeSummary.dailySpent)} /{" "}
                  {formatBRL(currentBalance)}
                </div>
              </Link>
            </StaggerItem>
          </StaggerGrid>
        </FadeSection>

        {/* Spacious Bento Grid (3 cols top row, 2 wide cols bottom row on XL) */}
        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-5">
          {/* MODULE 1: BULLET JOURNAL */}
          <motion.section
            variants={FADE_UP_VARIANTS}
            whileHover={{ y: -2 }}
            transition={SPRING_SNAPPY}
            className="xl:col-span-2 bg-white rounded-2xl border border-[#cfd8d2] p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] flex items-center justify-center shrink-0">
                    <BookOpenCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-[#141f17]">
                      Bullet Journal
                    </h2>
                    <p className="text-xs text-[#526657]">
                      Diário, Hábitos, Log Anual & Heatmap
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] text-xs sm:text-sm space-y-1.5">
                <div className="text-xs font-semibold text-[#526657]">
                  Considerações de Hoje:
                </div>
                <div className="text-[#141f17] line-clamp-3 font-medium leading-relaxed break-words">
                  {initialTodayBujo.todayNote.trim() ||
                    "Nada escrito para hoje ainda — clique para escrever."}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-3 border-t border-[#e4ebe6]">
              <Link
                href="/bujo"
                className="h-9 px-1.5 sm:px-3 rounded-xl bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <span className="truncate">Diário</span>
              </Link>
              <Link
                href="/bujo/mes"
                className="h-9 px-1.5 sm:px-3 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-[#141f17] text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <CalendarRange className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#2d6a3e] shrink-0" />
                <span className="truncate">Mês</span>
              </Link>
              <Link
                href="/bujo/anual"
                className="h-9 px-1.5 sm:px-3 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-[#141f17] text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Sparkles className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#2d6a3e] shrink-0" />
                <span className="truncate">Anual</span>
              </Link>
            </div>
          </motion.section>

          {/* MODULE 2: FINANCEIRO */}
          <motion.section
            variants={FADE_UP_VARIANTS}
            whileHover={{ y: -2 }}
            transition={SPRING_SNAPPY}
            className="xl:col-span-2 bg-white rounded-2xl border border-[#cfd8d2] p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-[#141f17]">
                      Financeiro (CashFlow)
                    </h2>
                    <p className="text-xs text-[#526657]">
                      Fluxo trimestral & MacroDroid
                    </p>
                  </div>
                </div>
                {pendingNotificationsCount > 0 && (
                  <Link
                    href="/financeiro/notificacoes"
                    className="px-2.5 py-1 rounded-full bg-[#1b5e20] text-white text-xs font-bold tabular-nums shrink-0"
                  >
                    {pendingNotificationsCount} pendente(s)
                  </Link>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <div className="p-2.5 sm:p-3.5 min-w-0 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1">
                  <div className="text-xs font-medium text-[#526657] truncate">
                    Saldo Hoje
                  </div>
                  <div className="text-sm sm:text-lg font-extrabold text-[#141f17] tabular-nums truncate">
                    {formatBRL(currentBalance)}
                  </div>
                </div>
                <div className="p-2.5 sm:p-3.5 min-w-0 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1">
                  <div className="text-xs font-medium text-[#526657] truncate">
                    Fim do Mês
                  </div>
                  <div className="text-sm sm:text-lg font-extrabold text-[#141f17] tabular-nums truncate">
                    {formatBRL(projectedEndOfMonth)}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-3 border-t border-[#e4ebe6]">
              <Link
                href="/financeiro"
                className="h-9 px-1.5 sm:px-3 rounded-xl bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Table2 className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">Fluxo</span>
              </Link>
              <Link
                href="/financeiro/insights"
                className="h-9 px-1.5 sm:px-3 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-[#141f17] text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <BarChart3 className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#2d6a3e] shrink-0" />
                <span className="truncate">Metas</span>
              </Link>
              <Link
                href="/financeiro/notificacoes"
                className="h-9 px-1.5 sm:px-3 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-[#141f17] text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Bell className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#2d6a3e] shrink-0" />
                <span className="truncate">Notif.</span>
              </Link>
            </div>
          </motion.section>

          {/* MODULE 3: CONHECIMENTO & CHAMADOS */}
          <motion.section
            variants={FADE_UP_VARIANTS}
            whileHover={{ y: -2 }}
            transition={SPRING_SNAPPY}
            className="xl:col-span-2 bg-white rounded-2xl border border-[#cfd8d2] p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 flex items-center justify-center shrink-0">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-[#141f17]">
                      Conhecimento & Chamados
                    </h2>
                    <p className="text-xs text-[#526657]">
                      {initialKnowledgeStats
                        ? `${initialKnowledgeStats.totalNotes} notas • ${initialKnowledgeStats.systemsCount} sistemas • ${initialKnowledgeStats.openTicketsCount} chamados abertos`
                        : "Base pessoal, Life Manager & Grafo"}
                    </p>
                  </div>
                </div>
              </div>

              {initialOpenTickets.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#526657] flex items-center justify-between gap-2">
                    <span>Chamados em Andamento</span>
                    <Link
                      href="/notas?view=tickets"
                      className="text-[#2d6a3e] hover:underline shrink-0"
                    >
                      Gerenciar →
                    </Link>
                  </div>
                  <div className="space-y-1.5">
                    {initialOpenTickets.slice(0, 3).map((t) => (
                      <Link
                        key={t.id}
                        href={`/notas/${t.slug}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] hover:border-[#2d6a3e] text-xs transition-colors min-w-0"
                      >
                        <div className="min-w-0 flex-1 flex items-center gap-2">
                          <span className="font-extrabold text-[#141f17] truncate">
                            {t.title}
                          </span>
                          <span className="hidden sm:inline text-[#526657] truncate max-w-[40%]">
                            {t.systemLabel}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#fff3cd] border border-[#ffe69c] text-[11px] font-bold text-[#7c5800] shrink-0">
                          {t.status}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] text-xs sm:text-sm text-[#526657]">
                  Base pessoal conectada ao BuJo, busca FTS5 e Grafo do Hub.
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-3 border-t border-[#e4ebe6]">
              <Link
                href="/notas"
                className="h-9 px-1.5 sm:px-3 rounded-xl bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Layers className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">Notas</span>
              </Link>
              <Link
                href="/notas?view=tickets"
                className="h-9 px-1.5 sm:px-3 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-[#141f17] text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Ticket className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#d97706] shrink-0" />
                <span className="truncate">Chamados</span>
              </Link>
              <Link
                href="/notas?view=graph"
                className="h-9 px-1.5 sm:px-3 rounded-xl border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-[#141f17] text-[11px] sm:text-sm font-semibold flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 transition-colors"
              >
                <Network className="hidden min-[375px]:block w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#2d6a3e] shrink-0" />
                <span className="truncate">Grafo</span>
              </Link>
            </div>
          </motion.section>

          {/* MODULE 4: SAMSUNG HEALTH */}
          <motion.section
            variants={FADE_UP_VARIANTS}
            whileHover={{ y: -2 }}
            transition={SPRING_SNAPPY}
            className="xl:col-span-3 bg-white rounded-2xl border border-[#cfd8d2] p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5 min-w-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#e8f5e9] border border-[#a5d6a7] text-[#1b5e20] flex items-center justify-center shrink-0">
                    <HeartPulse className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-[#141f17]">
                      Samsung Health
                    </h2>
                    <p className="text-xs text-[#526657]">
                      Sono & Exercícios (S24 Ultra)
                    </p>
                  </div>
                </div>
                {latestSleep && (
                  <span className="px-2.5 py-1 rounded-full bg-[#f8faf8] border border-[#e4ebe6] text-xs font-semibold text-[#526657] shrink-0">
                    Último registro: {formatShortDate(latestSleep.date)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1">
                  <div className="text-xs font-medium text-[#526657]">
                    Último Sono
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-[#141f17] tabular-nums">
                    {latestSleep
                      ? formatDurationHoursMinutes(latestSleep.durationMinutes)
                      : "Sem sync"}
                  </div>
                  {latestSleep?.sleepScore != null && (
                    <div className="text-xs font-semibold text-[#2d6a3e]">
                      Score {latestSleep.sleepScore}
                    </div>
                  )}
                </div>
                <div className="p-3.5 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1">
                  <div className="text-xs font-medium text-[#526657]">
                    Treinos Sincronizados
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-[#141f17] tabular-nums">
                    {totalExercises > 0
                      ? `${totalExercises} (${formatDurationHoursMinutes(
                          totalExerciseMinutes
                        )})`
                      : "0 treinos"}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1">
                  <div className="text-xs font-medium text-[#526657]">
                    Calorias Totais
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-[#141f17] tabular-nums">
                    {totalCalories > 0 ? `${totalCalories} kcal` : "—"}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-[#e4ebe6]">
              <Link
                href="/saude"
                className="flex-1 h-9 px-4 rounded-xl bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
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
            className="md:col-span-2 xl:col-span-3 bg-white rounded-2xl border border-[#cfd8d2] p-4 sm:p-6 min-w-0 shadow-2xs hover:shadow-sm transition-shadow flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#fff3cd] border border-[#ffe69c] text-[#7c5800] flex items-center justify-center shrink-0">
                    <Library className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-[#141f17]">
                      Biblioteca
                    </h2>
                    <p className="text-xs text-[#526657]">
                      Livros, Progresso & Resumos
                    </p>
                  </div>
                </div>
              </div>

              {initialLibrarySummary ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1 min-w-0">
                    <div className="text-xs font-medium text-[#526657]">
                      Acervo / Lidos
                    </div>
                    <div className="text-base sm:text-lg font-extrabold text-[#141f17] tabular-nums">
                      {initialLibrarySummary.totalBooks} /{" "}
                      {initialLibrarySummary.finishedCount}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1 min-w-0">
                    <div className="text-xs font-medium text-[#526657]">
                      Páginas no Ano
                    </div>
                    <div className="text-base sm:text-lg font-extrabold text-[#141f17] tabular-nums">
                      {initialLibrarySummary.pagesReadCurrentYear}
                    </div>
                  </div>
                  {initialReadingBooks[0] ? (
                    <Link
                      href={`/biblioteca/${initialReadingBooks[0].id}`}
                      className="p-3.5 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] hover:border-[#2d6a3e] space-y-1.5 transition-colors min-w-0"
                    >
                      <div className="text-xs font-bold text-[#141f17] truncate">
                        Lendo: {initialReadingBooks[0].title}
                      </div>
                      <div className="text-xs text-[#526657] tabular-nums">
                        {initialReadingBooks[0].currentPage}
                        {initialReadingBooks[0].totalPages
                          ? ` / ${initialReadingBooks[0].totalPages} pág.`
                          : " pág."}{" "}
                        ({initialReadingBooks[0].progressPct}%)
                      </div>
                    </Link>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] text-xs text-[#526657] flex items-center min-w-0">
                      Nenhum livro em leitura ativa
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] text-xs sm:text-sm text-[#526657]">
                  Estante e logs de leitura conectados ao BuJo.
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-[#e4ebe6]">
              <Link
                href="/biblioteca"
                className="flex-1 h-9 px-4 rounded-xl bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <span>Abrir Biblioteca</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </motion.section>
        </StaggerGrid>
      </main>
    </div>
  );
}
