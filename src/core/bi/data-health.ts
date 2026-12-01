/**
 * Data Health & Telemetry Auditor (RN-22, RN-24, RN-27, RN-31, RN-32).
 * Pure function: inspects freshness, reconciliation, coverage, overrides, and referential hygiene.
 */

import { BI_THRESHOLDS } from "./config";
import { diffCalendarDays, enumerateDates } from "./period";
import type { UnifiedDay } from "./unified-dataset";

export type HealthSeverity = "ok" | "warning" | "critical";

export interface FreshnessStatus {
  source: "samsung_health" | "macrodroid";
  label: string;
  lastTimestamp: string | null;
  hoursAgo: number | null;
  emptyRecentSyncs: number;
  severity: HealthSeverity;
  detail: string;
}

export interface ModuleCoverageRow {
  module: "Finanças" | "Sono" | "Exercícios" | "BuJo" | "Biblioteca";
  daysCovered: number;
  totalDays: number;
  pct: number;
  /** ordered by date ascending, matching `heatmapDates` */
  dailyFlags: boolean[];
}

export interface OverrideAuditItem {
  area: string;
  total: number;
  manual: number;
  manualPct: number;
}

export interface IntegrityIssue {
  id: string;
  severity: HealthSeverity;
  label: string;
  count: number;
  detail: string;
  href?: string;
}

export interface DataHealthReport {
  overallSeverity: HealthSeverity;
  overallScore: number; // 0..100
  freshness: FreshnessStatus[];
  reconciliation: {
    pendingNotificationsCount: number;
    pendingNotificationsAmount: number;
    oldestPendingDays: number | null;
    unreconciledTxCount: number;
    untaggedExpenseCount: number;
    totalExpenseCount: number;
    untaggedExpensePct: number;
    legacyDailyOverridesCount: number;
  };
  heatmapDates: string[];
  coverage: ModuleCoverageRow[];
  overrides: OverrideAuditItem[];
  integrity: IntegrityIssue[];
}

export interface DataHealthInput {
  nowIso: string;
  todayIso: string;
  days30: UnifiedDay[]; // last 30 days up to todayIso
  // Sync & notifications
  latestHealthSyncAt: string | null;
  emptyHealthSyncsCount: number;
  latestNotifAt: string | null;
  pendingNotifs: Array<{ amount: number | null; createdAt: string }>;
  processedWithoutTxCount: number;
  // Transactions & overrides
  unreconciledTxCount: number;
  totalExpenseCount: number;
  untaggedExpenseCount: number;
  legacyDailyOverridesCount: number;
  // Manual override counts (window)
  sleepsTotal: number;
  sleepsManual: number;
  exercisesTotal: number;
  exercisesManual: number;
  bujoDaysTotal: number;
  bujoManualOverrides: number;
  // Knowledge & Library hygiene
  brokenEntityLinksCount: number;
  orphanNotesCount: number;
  orphanAssetsCount: number;
  orphanAssetsBytes: number;
  stagnantBooksCount: number;
  ftsNotesDiffCount: number; // abs(notes_count - fts_count)
}

function hoursBetween(iso: string | null, nowIso: string): number | null {
  if (!iso) return null;
  const a = Date.parse(iso);
  const b = Date.parse(nowIso);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round(((b - a) / 3_600_000) * 10) / 10);
}

export function computeDataHealth(input: DataHealthInput): DataHealthReport {
  const healthHours = hoursBetween(input.latestHealthSyncAt, input.nowIso);
  let healthSeverity: HealthSeverity = "ok";
  if (healthHours == null || healthHours > BI_THRESHOLDS.syncCriticalHours) {
    healthSeverity = "critical";
  } else if (healthHours > BI_THRESHOLDS.syncWarnHours) {
    healthSeverity = "warning";
  }

  const notifHours = hoursBetween(input.latestNotifAt, input.nowIso);
  let notifSeverity: HealthSeverity = "ok";
  if (notifHours == null) {
    notifSeverity = "warning";
  } else if (notifHours > 168) {
    notifSeverity = "warning"; // >7 days without any bank notif
  }

  const freshness: FreshnessStatus[] = [
    {
      source: "samsung_health",
      label: "Samsung Health (S24 Ultra)",
      lastTimestamp: input.latestHealthSyncAt,
      hoursAgo: healthHours,
      emptyRecentSyncs: input.emptyHealthSyncsCount,
      severity: healthSeverity,
      detail:
        healthHours == null
          ? "Nenhum sync registrado ainda."
          : healthHours > BI_THRESHOLDS.syncCriticalHours
          ? `Último sync há ${healthHours}h (limite crítico: ${BI_THRESHOLDS.syncCriticalHours}h). Verifique o HealthSync no celular.`
          : healthHours > BI_THRESHOLDS.syncWarnHours
          ? `Último sync há ${healthHours}h (atenção > ${BI_THRESHOLDS.syncWarnHours}h).`
          : `Sincronizado há ${healthHours}h${input.emptyHealthSyncsCount > 0 ? ` (${input.emptyHealthSyncsCount} envio(s) vazios recentes)` : ""}.`,
    },
    {
      source: "macrodroid",
      label: "Notificações Bancárias (MacroDroid)",
      lastTimestamp: input.latestNotifAt,
      hoursAgo: notifHours,
      emptyRecentSyncs: 0,
      severity: notifSeverity,
      detail:
        notifHours == null
          ? "Nenhuma notificação bancária recebida ainda."
          : notifHours > 168
          ? `Última notificação há ${Math.round(notifHours / 24)} dias — confirme se a macro está ativa.`
          : `Última captura há ${notifHours < 48 ? `${notifHours}h` : `${Math.round(notifHours / 24)}d`}.`,
    },
  ];

  // Reconciliation
  const pendingAmount = Number(
    input.pendingNotifs
      .reduce((acc, n) => acc + (n.amount ?? 0), 0)
      .toFixed(2)
  );
  let oldestPendingDays: number | null = null;
  for (const n of input.pendingNotifs) {
    const d = Math.max(0, diffCalendarDays(n.createdAt.slice(0, 10), input.todayIso));
    if (oldestPendingDays == null || d > oldestPendingDays) oldestPendingDays = d;
  }
  const untaggedPct =
    input.totalExpenseCount > 0
      ? Number(((input.untaggedExpenseCount / input.totalExpenseCount) * 100).toFixed(1))
      : 0;

  // 30-day coverage heatmap
  const sortedDays = [...input.days30].sort((a, b) => a.date.localeCompare(b.date));
  const heatmapDates =
    sortedDays.length > 0
      ? sortedDays.map((d) => d.date)
      : enumerateDates(input.todayIso, input.todayIso);
  const totalDays = heatmapDates.length;

  const buildCov = (
    module: ModuleCoverageRow["module"],
    pred: (d: UnifiedDay) => boolean
  ): ModuleCoverageRow => {
    const flags = sortedDays.map(pred);
    const covered = flags.filter(Boolean).length;
    return {
      module,
      daysCovered: covered,
      totalDays,
      pct: totalDays > 0 ? Math.round((covered / totalDays) * 100) : 0,
      dailyFlags: flags,
    };
  };

  const coverage: ModuleCoverageRow[] = [
    buildCov("Finanças", (d) => d.txCount > 0),
    buildCov("Sono", (d) => d.sleepMinutes != null),
    buildCov("Exercícios", (d) => d.didGym || d.didCardio || d.exerciseCount > 0),
    buildCov("BuJo", (d) => d.hasBujoDay || d.rootDone + d.rootOpen > 0),
    buildCov("Biblioteca", (d) => d.pagesRead > 0 || d.reading),
  ];

  const pctSafe = (m: number, t: number) => (t > 0 ? Math.round((m / t) * 100) : 0);
  const overrides: OverrideAuditItem[] = [
    {
      area: "Sono (Health manual)",
      total: input.sleepsTotal,
      manual: input.sleepsManual,
      manualPct: pctSafe(input.sleepsManual, input.sleepsTotal),
    },
    {
      area: "Exercícios (Health manual)",
      total: input.exercisesTotal,
      manual: input.exercisesManual,
      manualPct: pctSafe(input.exercisesManual, input.exercisesTotal),
    },
    {
      area: "BuJo (Overrides de hábitos/sono)",
      total: input.bujoDaysTotal,
      manual: input.bujoManualOverrides,
      manualPct: pctSafe(input.bujoManualOverrides, input.bujoDaysTotal),
    },
  ];

  const integrity: IntegrityIssue[] = [
    {
      id: "pending-notifs",
      severity:
        input.pendingNotifs.length >= 5
          ? "critical"
          : input.pendingNotifs.length > 0
          ? "warning"
          : "ok",
      label: "Caixa Fantasma (Notificações Pendentes)",
      count: input.pendingNotifs.length,
      detail:
        input.pendingNotifs.length > 0
          ? `R$ ${pendingAmount.toFixed(2)} aguardando revisão${oldestPendingDays != null ? ` (mais antiga há ${oldestPendingDays}d)` : ""}.`
          : "Fila de notificações bancárias limpa.",
      href: "/financeiro/notificacoes",
    },
    {
      id: "untagged-expenses",
      severity: untaggedPct > BI_THRESHOLDS.untaggedWarnPct ? "warning" : "ok",
      label: "Despesas sem Categoria (Tag)",
      count: input.untaggedExpenseCount,
      detail: `${untaggedPct}% das despesas do período estão sem tag (limite: ${BI_THRESHOLDS.untaggedWarnPct}%).`,
      href: "/financeiro/insights",
    },
    {
      id: "broken-links",
      severity: input.brokenEntityLinksCount > 0 ? "warning" : "ok",
      label: "Links Quebrados (bujo_entity_links)",
      count: input.brokenEntityLinksCount,
      detail:
        input.brokenEntityLinksCount > 0
          ? `${input.brokenEntityLinksCount} vínculo(s) apontando para slugs sem nota/entidade correspondente.`
          : "Todos os vínculos resolvem corretamente.",
      href: "/notas",
    },
    {
      id: "orphan-notes",
      severity: input.orphanNotesCount > 10 ? "warning" : "ok",
      label: "Notas Órfãs (> 7 dias)",
      count: input.orphanNotesCount,
      detail: `${input.orphanNotesCount} nota(s) ativa(s) sem links estruturais no grafo.`,
      href: "/notas?view=health",
    },
    {
      id: "orphan-assets",
      severity: input.orphanAssetsCount > 0 ? "warning" : "ok",
      label: "Assets Órfãos (knowledge_assets)",
      count: input.orphanAssetsCount,
      detail:
        input.orphanAssetsCount > 0
          ? `${input.orphanAssetsCount} arquivo(s) (${(input.orphanAssetsBytes / 1_048_576).toFixed(2)} MB) não referenciados em notas ativas.`
          : "Nenhum arquivo órfão detectado.",
      href: "/notas?view=health",
    },
    {
      id: "stagnant-books",
      severity: input.stagnantBooksCount > 0 ? "warning" : "ok",
      label: "Livros em Andamento Estagnados (> 14d)",
      count: input.stagnantBooksCount,
      detail:
        input.stagnantBooksCount > 0
          ? `${input.stagnantBooksCount} livro(s) marcado(s) como "lendo" sem registro há mais de 14 dias.`
          : "Todas as leituras em andamento estão ativas.",
      href: "/biblioteca",
    },
    {
      id: "processed-without-tx",
      severity: input.processedWithoutTxCount > 0 ? "warning" : "ok",
      label: "Notificações Aprovadas sem Transação Vinculada",
      count: input.processedWithoutTxCount,
      detail:
        input.processedWithoutTxCount > 0
          ? `${input.processedWithoutTxCount} notificação(ões) processadas apontando para transação inexistente.`
          : "Integridade notificações ↔ transações OK.",
      href: "/financeiro/notificacoes",
    },
    {
      id: "fts-sync",
      severity: input.ftsNotesDiffCount > 0 ? "warning" : "ok",
      label: "Sincronia do Índice FTS5 (notes_fts)",
      count: input.ftsNotesDiffCount,
      detail:
        input.ftsNotesDiffCount > 0
          ? `Diferença de ${input.ftsNotesDiffCount} registro(s) entre notes e notes_fts.`
          : "Índice de busca textual sincronizado.",
      href: "/notas",
    },
  ];

  if (input.legacyDailyOverridesCount > 0) {
    integrity.push({
      id: "legacy-overrides",
      severity: "warning",
      label: "Linhas Residuais em daily_overrides (Legado)",
      count: input.legacyDailyOverridesCount,
      detail: `${input.legacyDailyOverridesCount} registro(s) legados ainda presentes em daily_overrides.`,
      href: "/financeiro",
    });
  }

  // Overall score & severity
  let penalty = 0;
  for (const f of freshness) {
    if (f.severity === "critical") penalty += 20;
    else if (f.severity === "warning") penalty += 8;
  }
  for (const issue of integrity) {
    if (issue.severity === "critical") penalty += 15;
    else if (issue.severity === "warning") penalty += 6;
  }
  const overallScore = Math.max(0, 100 - penalty);
  const hasCritical =
    freshness.some((f) => f.severity === "critical") ||
    integrity.some((i) => i.severity === "critical");
  const hasWarning =
    freshness.some((f) => f.severity === "warning") ||
    integrity.some((i) => i.severity === "warning");

  return {
    overallSeverity: hasCritical ? "critical" : hasWarning ? "warning" : "ok",
    overallScore,
    freshness,
    reconciliation: {
      pendingNotificationsCount: input.pendingNotifs.length,
      pendingNotificationsAmount: pendingAmount,
      oldestPendingDays,
      unreconciledTxCount: input.unreconciledTxCount,
      untaggedExpenseCount: input.untaggedExpenseCount,
      totalExpenseCount: input.totalExpenseCount,
      untaggedExpensePct: untaggedPct,
      legacyDailyOverridesCount: input.legacyDailyOverridesCount,
    },
    heatmapDates,
    coverage,
    overrides,
    integrity,
  };
}
