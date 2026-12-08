"use client";

import React from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  BookOpen,
  BookOpenCheck,
  CalendarCheck,
  CheckCircle2,
  Dumbbell,
  Flame,
  Footprints,
  HeartPulse,
  Library,
  Moon,
  Pill,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type {
  CrossDomainInsightItem,
  CrossDomainName,
  CrossInsightsReport,
} from "@/core/hub/cross-insights";
import { formatBRL, formatShortDate } from "@/lib/format";
import { formatDurationHoursMinutes } from "@/modules/health/health-sync";
import { NavLink } from "@/core/components/nav-link";

const DOMAIN_BADGE_CLASS: Record<CrossDomainName, string> = {
  Finanças: "bg-success-soft text-success border-success-border",
  Sono: "bg-info-soft text-info border-info-border",
  Treinos: "bg-warning-soft text-warning border-warning-border",
  BuJo: "bg-purple-soft text-purple border-purple-border",
  Biblioteca: "bg-warning-soft text-warning border-warning-border",
  Conhecimento: "bg-teal-50 text-teal-800 border-teal-200",
  Notificações: "bg-warning-soft text-warning border-warning-border",
};

function toneContainerClass(tone: CrossDomainInsightItem["tone"]): string {
  switch (tone) {
    case "positive":
      return "bg-surface-soft border-success-border";
    case "warning":
      return "bg-warning-soft border-warning-border";
    case "opportunity":
      return "bg-indigo-soft border-indigo-border";
    default:
      return "bg-surface-soft border-border";
  }
}

function ToneIcon({ tone }: { tone: CrossDomainInsightItem["tone"] }) {
  switch (tone) {
    case "positive":
      return <CheckCircle2 className="w-4 h-4 text-brand shrink-0" />;
    case "warning":
      return <AlertTriangle className="w-4 h-4 text-warning shrink-0" />;
    case "opportunity":
      return <Sparkles className="w-4 h-4 text-[#4f46e5] shrink-0" />;
    default:
      return <TrendingUp className="w-4 h-4 text-info shrink-0" />;
  }
}

function CrossInsightCard({ item }: { item: CrossDomainInsightItem }) {
  return (
    <div
      className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 ${toneContainerClass(
        item.tone
      )}`}
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {item.domains.map((dom) => (
              <span
                key={dom}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${DOMAIN_BADGE_CLASS[dom]}`}
              >
                {dom}
              </span>
            ))}
          </div>
          {item.metricLabel && (
            <span className="text-[10px] font-extrabold text-content bg-surface px-2 py-0.5 rounded-full border border-border tabular-nums">
              {item.metricLabel}
            </span>
          )}
        </div>

        <div className="flex items-start gap-2 pt-0.5">
          <div className="mt-0.5">
            <ToneIcon tone={item.tone} />
          </div>
          <div className="space-y-1 min-w-0">
            <h4 className="text-xs font-extrabold text-content leading-snug">
              {item.title}
            </h4>
            <p className="text-[11px] text-content-muted leading-relaxed">
              {item.summary}
            </p>
          </div>
        </div>
      </div>

      {item.actionHref && item.actionLabel && (
        <div className="pt-1 flex justify-end">
          <NavLink
            href={item.actionHref}
            spinnerClassName="w-3 h-3 animate-spin text-brand"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface hover:bg-surface-raised border border-border text-[11px] font-bold text-brand"
          >
            <span>{item.actionLabel} →</span>
          </NavLink>
        </div>
      )}
    </div>
  );
}

export function HubRadarStrip({
  report,
  onOpenHubTab,
}: {
  report: CrossInsightsReport;
  onOpenHubTab: () => void;
}) {
  const { coverage } = report;

  return (
    <div className="bg-surface p-4 rounded-2xl border border-border shadow-2xs space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand" />
            <h2 className="text-xs font-extrabold text-content uppercase tracking-wider">
              Radar Cruzado do Hub • Finanças × Saúde × BuJo × Conhecimento
            </h2>
          </div>
          <p className="text-[11px] text-content-muted mt-0.5">
            Correlações automáticas combinando todos os registros cadastrados até agora no sistema
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenHubTab}
          className="h-8 px-3 rounded-lg bg-success-soft hover:bg-success-soft border border-success-border text-[11px] font-bold text-success cursor-pointer transition-colors"
        >
          Ver Painel Hub 360° →
        </button>
      </div>

      {/* Live Inventory Strip across all active modules */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
        <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft min-w-0">
          <div className="text-[11px] text-content-muted font-semibold flex items-center gap-1 min-w-0">
            <Wallet className="w-3.5 h-3.5 text-brand shrink-0" />
            <span className="truncate">Finanças & Notificações</span>
          </div>
          <div className="text-sm font-extrabold text-content mt-0.5 tabular-nums break-words">
            {coverage.realFinanceTransactionsCount} lançamento(s)
          </div>
          <div className="text-[10px] text-content-muted mt-0.5">
            MacroDroid: {coverage.notificationsApproved} aprov. •{" "}
            <strong
              className={
                coverage.notificationsPending > 0
                  ? "text-warning"
                  : "text-success"
              }
            >
              {coverage.notificationsPending} pendente(s)
            </strong>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft min-w-0">
          <div className="text-[11px] text-content-muted font-semibold flex items-center gap-1 min-w-0">
            <Moon className="w-3.5 h-3.5 text-info shrink-0" />
            <span className="truncate">Sono (Samsung Health)</span>
          </div>
          <div className="text-sm font-extrabold text-content mt-0.5 tabular-nums break-words">
            {coverage.sleepsCount} noite(s) •{" "}
            {coverage.avgSleepMinutes != null
              ? formatDurationHoursMinutes(coverage.avgSleepMinutes)
              : "--"}
          </div>
          <div className="text-[10px] text-content-muted mt-0.5">
            Nota média:{" "}
            <strong>
              {coverage.avgSleepScore != null ? `${coverage.avgSleepScore}/100` : "--"}
            </strong>{" "}
            ({coverage.goodSleepDaysCount} bom / {coverage.poorSleepDaysCount} baixo)
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft min-w-0">
          <div className="text-[11px] text-content-muted font-semibold flex items-center gap-1 min-w-0">
            <Dumbbell className="w-3.5 h-3.5 text-warning shrink-0" />
            <span className="truncate">Treinos & Exercícios</span>
          </div>
          <div className="text-sm font-extrabold text-content mt-0.5 tabular-nums break-words">
            {coverage.exercisesCount} sessão(ões)
          </div>
          <div className="text-[10px] text-content-muted mt-0.5">
            {coverage.totalExerciseMinutes} min • {coverage.totalExerciseCalories} kcal •{" "}
            {coverage.totalDistanceKm} km
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft min-w-0">
          <div className="text-[11px] text-content-muted font-semibold flex items-center gap-1 min-w-0">
            <BookOpenCheck className="w-3.5 h-3.5 text-purple shrink-0" />
            <span className="truncate">Bullet Journal</span>
          </div>
          <div className="text-sm font-extrabold text-content mt-0.5 tabular-nums break-words">
            {coverage.bujoDaysCount} dia(s) • {coverage.bujoNotesCount} nota(s)
          </div>
          <div className="text-[10px] text-content-muted mt-0.5">
            Tarefas: {coverage.bujoTasksDone}/{coverage.bujoTasksTotal} • Metas:{" "}
            {coverage.bujoGoalsDone}/{coverage.bujoGoalsTotal}
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 p-2.5 rounded-xl bg-surface-soft border border-border-soft min-w-0">
          <div className="text-[11px] text-content-muted font-semibold flex items-center gap-1 min-w-0">
            <Library className="w-3.5 h-3.5 text-warning shrink-0" />
            <span className="truncate">Biblioteca</span>
          </div>
          <div className="text-sm font-extrabold text-content mt-0.5 tabular-nums break-words">
            {coverage.booksTotal} livro(s) • {coverage.booksFinished} lido(s)
          </div>
          <div className="text-[10px] text-content-muted mt-0.5">
            {coverage.readingPagesTotal} pág. em {coverage.readingLogsCount} sessões •{" "}
            {coverage.notesTotal} notas ({coverage.notesOpenTicketsCount} chamados)
          </div>
        </div>
      </div>

      {/* Top Cross-Domain Insight Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {report.insights.slice(0, 3).map((item) => (
          <CrossInsightCard key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}

export function CrossModuleDashboardTab({
  report,
  dailyTarget,
  onSelectFinanceDate,
}: {
  report: CrossInsightsReport;
  dailyTarget: number;
  onSelectFinanceDate: (date: string) => void;
}) {
  const { coverage, correlations, weekdayProfile, timeline, insights } = report;

  const habitBars = [
    {
      label: "Academia",
      pct: correlations.gymRatePct,
      icon: Dumbbell,
      color: "bg-brand-bg",
    },
    {
      label: "Cardio",
      pct: correlations.cardioRatePct,
      icon: Footprints,
      color: "bg-[#0284c7]",
    },
    {
      label: "Vitamina",
      pct: correlations.vitaminRatePct,
      icon: Pill,
      color: "bg-[#7c3aed]",
    },
    {
      label: "Leitura",
      pct: correlations.readingRatePct,
      icon: BookOpen,
      color: "bg-[#d97706]",
    },
    {
      label: "Tarefas BuJo",
      pct: correlations.tasksCompletionPct,
      icon: CalendarCheck,
      color: "bg-brand-strong-bg",
    },
    {
      label: "Objetivos Anuais",
      pct: correlations.goalsCompletionPct,
      icon: Sparkles,
      color: "bg-[#0d9488]",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Row 1: Complete Registered Data Inventory across 4 Modules */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface p-3.5 rounded-2xl border border-border shadow-2xs space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-bold text-content">
            <span className="flex items-center gap-1.5 min-w-0">
              <Wallet className="w-4 h-4 text-brand shrink-0" />
              <span className="truncate">Financeiro Real</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-success-soft text-success text-[10px] shrink-0">
              {coverage.activeRecurringCount} fixo(s)
            </span>
          </div>
          <div className="text-xl font-extrabold text-content tabular-nums">
            {coverage.realFinanceTransactionsCount} transações
          </div>
          <div className="text-[11px] text-content-muted break-words">
            {coverage.topFinanceTag ? (
              <>
                Top Tag: <strong>{coverage.topFinanceTag}</strong> (
                {coverage.topFinanceTagSharePct}% •{" "}
                {formatBRL(coverage.topFinanceTagAmount)})
              </>
            ) : (
              "Nenhuma despesa categorizada ainda."
            )}
          </div>
        </div>

        <div className="bg-surface p-3.5 rounded-2xl border border-border shadow-2xs space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-bold text-content">
            <span className="flex items-center gap-1.5 min-w-0">
              <Bell className="w-4 h-4 text-warning shrink-0" />
              <span className="truncate">Automação MacroDroid</span>
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                coverage.notificationsPending > 0
                  ? "bg-warning-soft text-warning"
                  : "bg-surface-raised text-content-muted"
              }`}
            >
              {coverage.notificationsPending} pendente(s)
            </span>
          </div>
          <div className="text-xl font-extrabold text-content tabular-nums">
            {coverage.notificationsApproved}/{coverage.notificationsTotal} aprovadas
          </div>
          <div className="text-[11px] text-content-muted break-words">
            Automático: <strong>{formatBRL(coverage.notificationsApprovedAmount)}</strong>{" "}
            • Pendente: <strong>{formatBRL(coverage.notificationsPendingAmount)}</strong>
          </div>
        </div>

        <div className="bg-surface p-3.5 rounded-2xl border border-border shadow-2xs space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-bold text-content">
            <span className="flex items-center gap-1.5 min-w-0">
              <HeartPulse className="w-4 h-4 text-info shrink-0" />
              <span className="truncate">Samsung Health</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-info-soft text-info text-[10px] shrink-0">
              Score {coverage.avgSleepScore ?? "--"}
            </span>
          </div>
          <div className="text-xl font-extrabold text-content tabular-nums">
            {coverage.sleepsCount} sono(s) • {coverage.exercisesCount} treino(s)
          </div>
          <div className="text-[11px] text-content-muted break-words">
            Média de sono:{" "}
            <strong>
              {coverage.avgSleepMinutes != null
                ? formatDurationHoursMinutes(coverage.avgSleepMinutes)
                : "--"}
            </strong>{" "}
            • {coverage.totalExerciseMinutes} min exercícios
          </div>
        </div>

        <div className="bg-surface p-3.5 rounded-2xl border border-border shadow-2xs space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-bold text-content">
            <span className="flex items-center gap-1.5 min-w-0">
              <BookOpenCheck className="w-4 h-4 text-purple shrink-0" />
              <span className="truncate">BuJo & Biblioteca</span>
            </span>
            <span className="px-2 py-0.5 rounded-full bg-purple-soft text-purple text-[10px] shrink-0">
              {coverage.booksTotal} livros
            </span>
          </div>
          <div className="text-xl font-extrabold text-content tabular-nums">
            {coverage.bujoDaysCount} dia(s) • {coverage.readingPagesTotal} pág.
          </div>
          <div className="text-[11px] text-content-muted break-words">
            Tarefas: <strong>{coverage.bujoTasksDone}/{coverage.bujoTasksTotal}</strong>{" "}
            • Lidos: <strong>{coverage.booksFinished}</strong> ({coverage.booksReading} lendo)
            {coverage.notesTotal > 0
              ? ` • ${coverage.notesTotal} notas (${coverage.notesOpenTicketsCount} chamados)`
              : ""}
          </div>
        </div>
      </div>

      {/* Row 2: All Cross-Module Generated Insights */}
      <div className="bg-surface p-4 rounded-2xl border border-border shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-brand" />
              <span>Insights Integrados do Sistema ({insights.length})</span>
            </h3>
            <p className="text-[11px] text-content-muted">
              Descobertas geradas diretamente a partir das suas transações, sono, treinos, notificações e BuJo
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {insights.map((item) => (
            <CrossInsightCard key={item.id} item={item} />
          ))}
        </div>
      </div>

      {/* Row 3: Correlation Matrices (Sono x Gasto, Atividade x Descanso, Hábitos) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* Matrix 1: Sleep vs Spending */}
        <div className="lg:col-span-4 bg-surface p-4 rounded-2xl border border-border shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 text-info" />
                <span>Sono × Gasto Diário</span>
              </h3>
              <p className="text-[11px] text-content-muted">
                {correlations.sleepPairedDays} dia(s) com sono pareados até hoje
              </p>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="p-2.5 rounded-xl bg-success-soft/60 border border-success-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-success">
                  Sono Bom (Score ≥ 75 ou ≥ 7h)
                </div>
                <div className="text-[11px] text-content-muted">
                  {coverage.goodSleepDaysCount} noite(s) • média{" "}
                  {correlations.goodSleepAvgSleepMinutes != null
                    ? formatDurationHoursMinutes(correlations.goodSleepAvgSleepMinutes)
                    : "--"}
                </div>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <div className="text-sm font-extrabold text-content">
                  {correlations.goodSleepAvgDailySpent != null
                    ? formatBRL(correlations.goodSleepAvgDailySpent)
                    : "--"}
                </div>
                <div className="text-[10px] text-content-muted">gasto/dia</div>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-danger-soft/60 border border-danger-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-danger">
                  Sono Baixo (Score &lt; 75 ou &lt; 7h)
                </div>
                <div className="text-[11px] text-content-muted">
                  {coverage.poorSleepDaysCount} noite(s) • média{" "}
                  {correlations.poorSleepAvgSleepMinutes != null
                    ? formatDurationHoursMinutes(correlations.poorSleepAvgSleepMinutes)
                    : "--"}
                </div>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <div className="text-sm font-extrabold text-content">
                  {correlations.poorSleepAvgDailySpent != null
                    ? formatBRL(correlations.poorSleepAvgDailySpent)
                    : "--"}
                </div>
                <div className="text-[10px] text-content-muted">gasto/dia</div>
              </div>
            </div>

            <div className="pt-1.5 border-t border-border-soft flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="text-content-muted">Diferença (Sono Baixo - Bom):</span>
              <span className="font-extrabold text-content tabular-nums">
                {correlations.spendingDeltaPoorMinusGood != null
                  ? formatBRL(correlations.spendingDeltaPoorMinusGood, true)
                  : "Aguardando os 2 perfis de sono"}
              </span>
            </div>
          </div>
        </div>

        {/* Matrix 2: Physical Activity vs Rest */}
        <div className="lg:col-span-4 bg-surface p-4 rounded-2xl border border-border shadow-2xs space-y-3">
          <div>
            <h3 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-warning" />
              <span>Treino × Descanso & Finanças</span>
            </h3>
            <p className="text-[11px] text-content-muted">
              Dias com academia/cardio vs dias sem atividade registrada
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <div className="p-2.5 rounded-xl bg-surface-soft border border-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-content">
                  Dias Ativos ({correlations.activeDaysCount})
                </div>
                <div className="text-[11px] text-content-muted">
                  Score Sono:{" "}
                  <strong>{correlations.activeDaysAvgSleepScore ?? "--"}</strong>
                </div>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <div className="text-sm font-extrabold text-brand">
                  {correlations.activeDaysAvgDailySpent != null
                    ? formatBRL(correlations.activeDaysAvgDailySpent)
                    : "--"}
                </div>
                <div className="text-[10px] text-content-muted">gasto/dia</div>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-surface-soft border border-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-content">
                  Dias Sem Treino ({correlations.restDaysCount})
                </div>
                <div className="text-[11px] text-content-muted">
                  Score Sono:{" "}
                  <strong>{correlations.restDaysAvgSleepScore ?? "--"}</strong>
                </div>
              </div>
              <div className="text-right tabular-nums shrink-0">
                <div className="text-sm font-extrabold text-content">
                  {correlations.restDaysAvgDailySpent != null
                    ? formatBRL(correlations.restDaysAvgDailySpent)
                    : "--"}
                </div>
                <div className="text-[10px] text-content-muted">gasto/dia</div>
              </div>
            </div>

            <div className="pt-1.5 border-t border-border-soft text-[11px] text-content-muted">
              {coverage.exercisesCount === 0
                ? "Marque Academia/Cardio no BuJo ou sincronize treinos pelo app HealthSync."
                : `Total movimentado: ${coverage.totalExerciseMinutes} min (${coverage.totalExerciseCalories} kcal).`}
            </div>
          </div>
        </div>

        {/* Matrix 3: Habit & Execution Consistency */}
        <div className="lg:col-span-4 bg-surface p-4 rounded-2xl border border-border shadow-2xs space-y-2.5">
          <div>
            <h3 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-brand" />
              <span>Consistência de Hábitos & Metas</span>
            </h3>
            <p className="text-[11px] text-content-muted">
              Taxa de execução nos dias registrados no BuJo e Saúde
            </p>
          </div>

          <div className="space-y-2 text-[11px]">
            {habitBars.map((bar) => {
              const Icon = bar.icon;
              return (
                <div key={bar.label}>
                  <div className="flex items-center justify-between font-semibold">
                    <span className="flex items-center gap-1 text-content-muted">
                      <Icon className="w-3 h-3 text-brand" />
                      <span>{bar.label}</span>
                    </span>
                    <span className="font-bold text-content tabular-nums">
                      {bar.pct != null ? `${bar.pct}%` : "Sem base"}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-raised overflow-hidden mt-0.5">
                    <div
                      className={`h-full rounded-full ${bar.color}`}
                      style={{ width: `${bar.pct ?? 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Row 4: Weekday Profile (Dom..Sab) unifying Finance + Sleep + Activity + Tasks */}
      <div className="bg-surface p-4 rounded-2xl border border-border shadow-2xs space-y-3">
        <div>
          <h3 className="text-xs font-extrabold text-content uppercase tracking-wider">
            Perfil Cruzado por Dia da Semana (Dom–Sáb)
          </h3>
          <p className="text-[11px] text-content-muted">
            Compara ritmo de gasto diário (Meta {formatBRL(dailyTarget)}), qualidade de sono e execução por dia da semana
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-border text-[11px] text-content-muted">
                <th className="py-2 pr-3 font-bold whitespace-nowrap">Dia</th>
                <th className="py-2 px-3 font-bold text-right whitespace-nowrap">Dias c/ Mov.</th>
                <th className="py-2 px-3 font-bold text-right whitespace-nowrap">Média Diário</th>
                <th className="py-2 px-3 font-bold text-right whitespace-nowrap">Estouros Meta</th>
                <th className="py-2 px-3 font-bold text-right whitespace-nowrap">Sono Médio</th>
                <th className="py-2 px-3 font-bold text-right whitespace-nowrap">Nota Sono</th>
                <th className="py-2 pl-3 font-bold text-right whitespace-nowrap">Treinos / Tarefas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff3f0] tabular-nums">
              {weekdayProfile.map((w) => (
                <tr key={w.weekdayIndex} className="hover:bg-surface-soft">
                  <td className="py-2 pr-3 font-extrabold text-content">
                    {w.label}
                  </td>
                  <td className="py-2 px-3 text-right text-content-muted">
                    {w.financeDaysCount}
                  </td>
                  <td
                    className={`py-2 px-3 text-right font-bold ${
                      w.avgDailySpent > dailyTarget
                        ? "text-danger"
                        : "text-success"
                    }`}
                  >
                    {formatBRL(w.avgDailySpent)}
                  </td>
                  <td className="py-2 px-3 text-right text-content-muted">
                    {w.overTargetDays}
                  </td>
                  <td className="py-2 px-3 text-right text-content">
                    {w.avgSleepMinutes != null
                      ? formatDurationHoursMinutes(w.avgSleepMinutes)
                      : "--"}
                  </td>
                  <td className="py-2 px-3 text-right font-bold">
                    {w.avgSleepScore != null ? (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] ${
                          w.avgSleepScore >= 75
                            ? "bg-success-soft text-success"
                            : "bg-danger-soft text-danger"
                        }`}
                      >
                        {w.avgSleepScore}
                      </span>
                    ) : (
                      <span className="text-content-muted">--</span>
                    )}
                  </td>
                  <td className="py-2 pl-3 text-right text-content-muted">
                    {w.activeWorkoutsCount} treino(s) • {w.bujoDoneTasksCount} tarefa(s)
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Row 5: Recent Unified Multi-Module Timeline */}
      <div className="bg-surface p-4 rounded-2xl border border-border shadow-2xs space-y-3">
        <div>
          <h3 className="text-xs font-extrabold text-content uppercase tracking-wider">
            Linha do Tempo Unificada (Últimos Dias com Registros)
          </h3>
          <p className="text-[11px] text-content-muted">
            Clique na data para abrir o detalhamento financeiro ou vá direto para o BuJo do dia
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-border text-[11px] text-content-muted">
                <th className="py-2 pr-3 font-bold whitespace-nowrap">Data</th>
                <th className="py-2 px-3 font-bold text-right whitespace-nowrap">Diário</th>
                <th className="py-2 px-3 font-bold text-right whitespace-nowrap">Saídas / Entr.</th>
                <th className="py-2 px-3 font-bold whitespace-nowrap">Top Tag</th>
                <th className="py-2 px-3 font-bold text-right whitespace-nowrap">Sono</th>
                <th className="py-2 px-3 font-bold whitespace-nowrap">Hábitos & BuJo</th>
                <th className="py-2 pl-3 font-bold text-right whitespace-nowrap">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eff3f0] tabular-nums">
              {timeline.map((d) => (
                <tr key={d.date} className="hover:bg-surface-soft">
                  <td className="py-2 pr-3 font-bold text-content whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectFinanceDate(d.date)}
                      className="hover:text-brand hover:underline cursor-pointer"
                    >
                      {formatShortDate(d.date)}
                    </button>
                  </td>
                  <td
                    className={`py-2 px-3 text-right font-bold whitespace-nowrap ${
                      d.dailySpent > dailyTarget
                        ? "text-danger"
                        : "text-content"
                    }`}
                  >
                    {formatBRL(d.dailySpent)}
                  </td>
                  <td className="py-2 px-3 text-right text-[11px] text-content-muted whitespace-nowrap">
                    -{formatBRL(d.fixedOut)} / +{formatBRL(d.income)}
                  </td>
                  <td className="py-2 px-3 text-[11px]">
                    {d.topTag ? (
                      <span className="px-1.5 py-0.5 rounded bg-surface-raised border border-border font-semibold text-content">
                        {d.topTag}
                      </span>
                    ) : (
                      <span className="text-content-subtle">—</span>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right whitespace-nowrap">
                    {d.sleepMinutes != null ? (
                      <span className="font-semibold text-content">
                        {formatDurationHoursMinutes(d.sleepMinutes)}
                        {d.sleepScore != null ? ` (${d.sleepScore})` : ""}
                      </span>
                    ) : (
                      <span className="text-content-subtle">—</span>
                    )}
                  </td>
                  <td className="py-2 px-3">
                    <div className="flex flex-wrap items-center gap-1 text-[10px]">
                      {d.didGym && (
                        <span className="px-1.5 py-0.5 rounded bg-success-soft text-success font-bold">
                          Academia
                        </span>
                      )}
                      {d.didCardio && (
                        <span className="px-1.5 py-0.5 rounded bg-info-soft text-info font-bold">
                          Cardio
                        </span>
                      )}
                      {d.vitamin && (
                        <span className="px-1.5 py-0.5 rounded bg-purple-soft text-purple font-bold">
                          Vitamina
                        </span>
                      )}
                      {d.reading && (
                        <span className="px-1.5 py-0.5 rounded bg-warning-soft text-warning font-bold">
                          Leitura
                        </span>
                      )}
                      {d.hasNote && (
                        <span className="px-1.5 py-0.5 rounded bg-surface-raised text-content font-semibold">
                          Nota
                        </span>
                      )}
                      {d.tasksTotal > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-surface-raised text-content-muted font-semibold">
                          {d.tasksDone}/{d.tasksTotal} tar.
                        </span>
                      )}
                      {!d.didGym &&
                        !d.didCardio &&
                        !d.vitamin &&
                        !d.reading &&
                        !d.hasNote &&
                        d.tasksTotal === 0 && (
                          <span className="text-content-subtle">—</span>
                        )}
                    </div>
                  </td>
                  <td className="py-2 pl-3 text-right whitespace-nowrap">
                    <NavLink
                      href={`/bujo/${d.date}`}
                      spinnerClassName="w-3 h-3 animate-spin text-brand"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-border bg-surface hover:bg-surface-raised text-[11px] font-bold text-brand"
                    >
                      <span>BuJo →</span>
                    </NavLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
