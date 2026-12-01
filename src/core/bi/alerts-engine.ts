/**
 * Proactive Alerts & Multimodal Anomaly Engine (RN-22, RN-26, RN-28, RN-31).
 * Pure function based on the user's own 30-day moving baseline + compound rules.
 */

import { BI_THRESHOLDS, type HealthGoals } from "./config";
import type { DataHealthReport } from "./data-health";
import { mean, median, zScore } from "./statistics";
import type { UnifiedDay } from "./unified-dataset";

export type AlertSeverity = "critical" | "warning" | "opportunity";

export interface ProactiveAlert {
  id: string;
  severity: AlertSeverity;
  domains: string[];
  title: string;
  summary: string;
  metricBadge?: string;
  actionHref: string;
  actionLabel: string;
  /** Higher priority surfaces first in the Cockpit `/` Top 3 strip */
  priority: number;
}

export interface AlertsInput {
  days30: UnifiedDay[];
  today: string;
  dailyTarget: number;
  healthGoals: HealthGoals;
  dataHealth: DataHealthReport;
  zombieTasksCount: number;
  openTicketsCount: number;
  forgottenTicketsCount: number;
  stagnantBooksCount: number;
}

export function computeProactiveAlerts(input: AlertsInput): ProactiveAlert[] {
  const alerts: ProactiveAlert[] = [];
  const elapsed = [...input.days30]
    .filter((d) => d.date <= input.today)
    .sort((a, b) => a.date.localeCompare(b.date));

  const last3 = elapsed.slice(-3);
  const last7 = elapsed.slice(-7);

  // 1) Compound predictive trigger: >=3 poor sleep nights + high ticket WIP
  const recentSleeps = elapsed.filter((d) => d.sleepMinutes != null).slice(-3);
  const poorSleepStreak =
    recentSleeps.length === 3 &&
    recentSleeps.every((d) => (d.sleepMinutes as number) < input.healthGoals.sleepMinutes - 30);

  if (poorSleepStreak && input.openTicketsCount >= 4) {
    alerts.push({
      id: "compound-sleep-wip",
      severity: "critical",
      domains: ["Saúde", "Chamados", "Finanças"],
      title: "Risco composto: 3 noites curtas + fila alta de chamados",
      summary: `Você acumula 3 noites seguidas abaixo de ${Math.floor((input.healthGoals.sleepMinutes - 30) / 60)}h${String((input.healthGoals.sleepMinutes - 30) % 60).padStart(2, "0")} com ${input.openTicketsCount} chamados abertos — cenário típico de estouro em delivery e falha na academia.`,
      metricBadge: `${input.openTicketsCount} chamados + 3 noites`,
      actionHref: "/insights",
      actionLabel: "Ver BI 360°",
      priority: 100,
    });
  } else if (poorSleepStreak) {
    alerts.push({
      id: "sleep-debt-3-nights",
      severity: "warning",
      domains: ["Saúde"],
      title: "Dívida de sono: 3 noites seguidas abaixo da meta",
      summary: `Suas últimas 3 noites registradas ficaram abaixo da meta de ${Math.floor(input.healthGoals.sleepMinutes / 60)}h${String(input.healthGoals.sleepMinutes % 60).padStart(2, "0")}. Priorize recuperação hoje.`,
      metricBadge: "3 noites seguidas",
      actionHref: "/saude",
      actionLabel: "Abrir Saúde",
      priority: 82,
    });
  }

  // 2) Recovery drop: 3+ recent nights >10 pts below 30d mean
  const allScores = elapsed.map((d) => d.sleepScore).filter((s): s is number => s != null);
  const recentScores = allScores.slice(-3);
  const mean30 = mean(allScores);
  const meanRecent = mean(recentScores);
  if (
    allScores.length >= 7 &&
    recentScores.length === 3 &&
    mean30 != null &&
    meanRecent != null &&
    mean30 - meanRecent >= BI_THRESHOLDS.sleepDropPoints
  ) {
    alerts.push({
      id: "sleep-score-drop",
      severity: "warning",
      domains: ["Saúde"],
      title: "Queda de recuperação no Sleep Score",
      summary: `Média das últimas 3 noites (${Math.round(meanRecent)}) está ${Math.round(mean30 - meanRecent)} pts abaixo da sua linha de base de 30d (${Math.round(mean30)}).`,
      metricBadge: `−${Math.round(mean30 - meanRecent)} pts`,
      actionHref: "/saude",
      actionLabel: "Ver sono",
      priority: 85,
    });
  }

  // 3) Health sync silent failure (>24h / >36h)
  const syncStatus = input.dataHealth.freshness.find((f) => f.source === "samsung_health");
  if (syncStatus && syncStatus.severity !== "ok") {
    alerts.push({
      id: "health-sync-stale",
      severity: syncStatus.severity === "critical" ? "critical" : "warning",
      domains: ["Data Health", "Saúde"],
      title:
        syncStatus.hoursAgo == null
          ? "Samsung Health ainda sem sincronização"
          : `Samsung Health sem sincronizar há ${syncStatus.hoursAgo}h`,
      summary: syncStatus.detail,
      metricBadge: syncStatus.hoursAgo != null ? `${syncStatus.hoursAgo}h sem sync` : "Sem sync",
      actionHref: "/saude",
      actionLabel: "Verificar Saúde",
      priority: syncStatus.severity === "critical" ? 95 : 70,
    });
  }

  // 4) Pending MacroDroid notifications ("Caixa Fantasma")
  const rec = input.dataHealth.reconciliation;
  if (rec.pendingNotificationsCount > 0) {
    alerts.push({
      id: "macrodroid-pending",
      severity: rec.pendingNotificationsCount >= 5 ? "critical" : "warning",
      domains: ["Finanças", "Notificações"],
      title: `${rec.pendingNotificationsCount} compra(s) do MacroDroid aguardando aprovação`,
      summary: `R$ ${rec.pendingNotificationsAmount.toFixed(2)} ainda fora do fluxo de caixa${rec.oldestPendingDays != null && rec.oldestPendingDays > 0 ? ` (mais antiga há ${rec.oldestPendingDays}d)` : ""}.`,
      metricBadge: `R$ ${rec.pendingNotificationsAmount.toFixed(2)}`,
      actionHref: "/financeiro/notificacoes",
      actionLabel: "Revisar agora",
      priority: 90,
    });
  }

  // 5) Spending pace anomaly vs 30d baseline (Z-score or >+20% vs target)
  const finBaseline = elapsed.filter((d) => d.txCount > 0).map((d) => d.dailySpent);
  const recentSpend = last7.filter((d) => d.txCount > 0).map((d) => d.dailySpent);
  const medBase = median(finBaseline);
  const med7 = median(recentSpend);
  if (finBaseline.length >= 10 && recentSpend.length >= 3 && medBase != null && med7 != null) {
    const z = zScore(med7, finBaseline);
    const overTargetPct =
      input.dailyTarget > 0 ? ((med7 - input.dailyTarget) / input.dailyTarget) * 100 : 0;
    if ((z != null && z > 1.5) || overTargetPct > BI_THRESHOLDS.anomalyDriftPct) {
      alerts.push({
        id: "spend-pace-anomaly",
        severity: "warning",
        domains: ["Finanças"],
        title: "Ritmo de gasto diário acelerando nos últimos 7 dias",
        summary: `Mediana recente de R$ ${med7.toFixed(2)}/dia contra meta de R$ ${input.dailyTarget.toFixed(2)} e linha de base 30d de R$ ${medBase.toFixed(2)}/dia.`,
        metricBadge: `R$ ${med7.toFixed(2)}/dia`,
        actionHref: "/financeiro/insights",
        actionLabel: "Analisar gastos",
        priority: 80,
      });
    }
  }

  // 6) Zombie tasks in BuJo (>7d or >=3 migrations)
  if (input.zombieTasksCount > 0) {
    alerts.push({
      id: "bujo-zombie-tasks",
      severity: input.zombieTasksCount >= 4 ? "warning" : "opportunity",
      domains: ["BuJo"],
      title: `${input.zombieTasksCount} tarefa(s) zumbi(s) rolando no BuJo`,
      summary: "Tarefas abertas há mais de 7 dias ou migradas ≥ 3 vezes. Resolva, quebre em subtarefas ou cancele sem culpa na Revisão Semanal.",
      metricBadge: `${input.zombieTasksCount} zumbi(s)`,
      actionHref: "/bujo/semana",
      actionLabel: "Revisão Semanal",
      priority: 75,
    });
  }

  // 7) Forgotten open tickets (>7d without transition or edit)
  if (input.forgottenTicketsCount > 0) {
    alerts.push({
      id: "tickets-forgotten",
      severity: "warning",
      domains: ["Conhecimento", "Chamados"],
      title: `${input.forgottenTicketsCount} chamado(s) aberto(s) sem movimento há > 7 dias`,
      summary: "Chamados sem atualização no # History e sem edição recente podem estar estourando SLA silenciosamente.",
      metricBadge: `${input.forgottenTicketsCount} parado(s)`,
      actionHref: "/notas?view=tickets",
      actionLabel: "Ver Chamados",
      priority: 78,
    });
  }

  // 8) Stagnant books (>14d without reading_logs)
  if (input.stagnantBooksCount > 0) {
    alerts.push({
      id: "books-stagnant",
      severity: "opportunity",
      domains: ["Biblioteca"],
      title: `${input.stagnantBooksCount} livro(s) em leitura parado(s) há > 14 dias`,
      summary: "Livros sem sessão recente costumam virar abandono silencioso — retome 10 páginas hoje ou ajuste o status.",
      metricBadge: `${input.stagnantBooksCount} estagnado(s)`,
      actionHref: "/biblioteca",
      actionLabel: "Abrir Biblioteca",
      priority: 60,
    });
  }

  // 9) Workout drought (3+ consecutive days without gym/cardio)
  if (
    last3.length === 3 &&
    last3.every((d) => !d.didGym && !d.didCardio && d.exerciseCount === 0)
  ) {
    alerts.push({
      id: "workout-drought",
      severity: "opportunity",
      domains: ["Saúde", "BuJo"],
      title: "3 dias seguidos sem treino registrado",
      summary: "Uma sessão curta hoje evita quebrar sua consistência semanal de atividade física.",
      metricBadge: "3d sem treino",
      actionHref: "/saude",
      actionLabel: "Ver metas",
      priority: 55,
    });
  }

  return alerts.sort((a, b) => b.priority - a.priority);
}
