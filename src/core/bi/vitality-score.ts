/**
 * Hub Vitality Score (RN-27): 0–100, auditable, with confidence seal.
 * Absent data redistributes weight and lowers confidence; observed behavioral zero counts.
 */

import {
  type HealthGoals,
  type LibraryGoals,
  type VitalityWeights,
} from "./config";
import { countDaysInclusive } from "./period";
import type { UnifiedDay } from "./unified-dataset";

export type PillarKey = keyof VitalityWeights;

export interface PillarResult {
  key: PillarKey;
  label: string;
  /** null when the pillar has no data in the window (absent ≠ zero) */
  score: number | null;
  /** 0..1 — how complete the underlying data is */
  coverage: number;
  baseWeight: number;
  effectiveWeight: number;
  drivers: string[];
}

export interface VitalityResult {
  score: number | null;
  confidencePct: number;
  pillars: PillarResult[];
  explanation: string;
}

export interface KnowledgeSnapshot {
  openTickets: number;
  forgottenTickets: number;
  totalTickets: number;
}

export interface LibrarySnapshot {
  booksTotal: number;
  booksReading: number;
}

export interface VitalityInput {
  days: UnifiedDay[]; // already restricted to the evaluation window
  today: string;
  dailyTarget: number;
  weights: VitalityWeights;
  health: HealthGoals;
  library: LibraryGoals;
  knowledge: KnowledgeSnapshot;
  librarySnapshot: LibrarySnapshot;
  pendingNotifications: number;
}

const LABELS: Record<PillarKey, string> = {
  finance: "Finanças",
  health: "Saúde & Sono",
  bujo: "Execução & Hábitos",
  library: "Leitura & Estudos",
  knowledge: "Carga Operacional",
};

/** Share of days with data needed to consider coverage "complete". */
const FULL_COVERAGE: Record<PillarKey, number> = {
  finance: 0.5,
  health: 0.8,
  bujo: 0.7,
  library: 0.25,
  knowledge: 1,
};

const clamp = (v: number, min = 0, max = 100) => Math.max(min, Math.min(max, v));

function coverageOf(daysWithData: number, totalDays: number, key: PillarKey): number {
  if (totalDays <= 0) return 0;
  return clamp((daysWithData / totalDays) / FULL_COVERAGE[key], 0, 1) ;
}

export function computeVitalityScore(input: VitalityInput): VitalityResult {
  const { days, today, weights } = input;
  const elapsed = days.filter((d) => d.date <= today);
  const total = elapsed.length;
  const weeks = Math.max(total / 7, 1 / 7);

  // ---------- Finance ----------
  const finDays = elapsed.filter((d) => d.txCount > 0);
  let finance: number | null = null;
  const financeDrivers: string[] = [];
  if (finDays.length > 0) {
    const within = finDays.filter((d) => d.dailySpent <= input.dailyTarget).length;
    const adherence = (within / finDays.length) * 100;
    const pendingPenalty = clamp(100 - input.pendingNotifications * 10);
    const unreconciled = elapsed.reduce((a, d) => a + d.unreconciledCount, 0);
    const totalTx = elapsed.reduce((a, d) => a + d.txCount, 0);
    const reconRate = totalTx > 0 ? (1 - unreconciled / totalTx) * 100 : 100;
    finance = clamp(adherence * 0.6 + pendingPenalty * 0.2 + reconRate * 0.2);
    financeDrivers.push(
      `${within}/${finDays.length} dias dentro da meta diária`,
      `${input.pendingNotifications} notificação(ões) pendente(s)`
    );
  }

  // ---------- Health ----------
  const sleepDays = elapsed.filter((d) => d.sleepMinutes != null);
  let health: number | null = null;
  const healthDrivers: string[] = [];
  if (sleepDays.length > 0) {
    const durScores = sleepDays.map((d) =>
      clamp(((d.sleepMinutes as number) / input.health.sleepMinutes) * 100)
    );
    const durAvg = durScores.reduce((a, b) => a + b, 0) / durScores.length;
    const scored = sleepDays.filter((d) => d.sleepScore != null);
    const scoreAvg =
      scored.length > 0
        ? clamp(
            (scored.reduce((a, d) => a + (d.sleepScore as number), 0) / scored.length /
              input.health.sleepScore) *
              100
          )
        : durAvg;
    const activeDays = elapsed.filter(
      (d) => d.didGym || d.didCardio || d.exerciseCount > 0
    ).length;
    const activeTarget = input.health.activeDaysPerWeek * weeks;
    const activity = clamp((activeDays / Math.max(activeTarget, 1)) * 100);
    health = clamp(durAvg * 0.35 + scoreAvg * 0.35 + activity * 0.3);
    healthDrivers.push(
      `Sono médio ${Math.round(
        sleepDays.reduce((a, d) => a + (d.sleepMinutes as number), 0) / sleepDays.length
      )} min vs meta ${input.health.sleepMinutes}`,
      `${activeDays} dia(s) ativos (meta ${Math.round(activeTarget)})`
    );
  }

  // ---------- BuJo ----------
  const bujoDays = elapsed.filter((d) => d.hasBujoDay);
  let bujo: number | null = null;
  const bujoDrivers: string[] = [];
  if (bujoDays.length > 0) {
    const vitaminRate = bujoDays.filter((d) => d.vitamin).length / bujoDays.length;
    const gymRate = Math.min(
      1,
      bujoDays.filter((d) => d.didGym).length / Math.max(input.health.gymPerWeek * weeks, 1)
    );
    const journalRate = bujoDays.filter((d) => d.hasNote).length / bujoDays.length;
    const done = bujoDays.reduce((a, d) => a + d.rootDone, 0);
    const open = bujoDays.reduce((a, d) => a + d.rootOpen, 0);
    const execRate = done + open > 0 ? done / (done + open) : null;
    const parts = [vitaminRate, gymRate, journalRate];
    if (execRate != null) parts.push(execRate, execRate); // execution counts double
    bujo = clamp((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
    bujoDrivers.push(
      `Vitamina ${Math.round(vitaminRate * 100)}% • Diário ${Math.round(journalRate * 100)}%`,
      execRate != null
        ? `Execução de tarefas ${Math.round(execRate * 100)}% (cancelamentos fora)`
        : "Sem tarefas no período"
    );
  }

  // ---------- Library ----------
  let library: number | null = null;
  const libraryDrivers: string[] = [];
  const pages = elapsed.reduce((a, d) => a + d.pagesRead, 0);
  const readingDays = elapsed.filter((d) => d.pagesRead > 0 || d.reading).length;
  const hasLibrary = input.librarySnapshot.booksReading > 0 || pages > 0;
  if (hasLibrary) {
    const perDay = pages / Math.max(total, 1);
    const pace = clamp((perDay / Math.max(input.library.pagesPerDay, 1)) * 100);
    const regularity = clamp((readingDays / Math.max(total * 0.5, 1)) * 100);
    library = clamp(pace * 0.6 + regularity * 0.4);
    libraryDrivers.push(
      `${perDay.toFixed(1)} pág./dia vs meta ${input.library.pagesPerDay}`,
      `${readingDays} dia(s) de leitura`
    );
  }

  // ---------- Knowledge / tickets ----------
  let knowledge: number | null = null;
  const knowledgeDrivers: string[] = [];
  if (input.knowledge.totalTickets > 0) {
    const { openTickets, forgottenTickets } = input.knowledge;
    if (openTickets === 0) {
      knowledge = 100;
    } else {
      const fresh = (1 - forgottenTickets / openTickets) * 70;
      const wip = openTickets <= 5 ? 30 : Math.max(0, 30 - (openTickets - 5) * 6);
      knowledge = clamp(fresh + wip);
    }
    knowledgeDrivers.push(
      `${openTickets} chamado(s) em aberto`,
      `${forgottenTickets} esquecido(s) (> 7 dias sem movimento)`
    );
  }

  const scores: Record<PillarKey, number | null> = { finance, health, bujo, library, knowledge };
  const drivers: Record<PillarKey, string[]> = {
    finance: financeDrivers,
    health: healthDrivers,
    bujo: bujoDrivers,
    library: libraryDrivers,
    knowledge: knowledgeDrivers,
  };
  const coverage: Record<PillarKey, number> = {
    finance: finance != null ? coverageOf(finDays.length, total, "finance") : 0,
    health: health != null ? coverageOf(sleepDays.length, total, "health") : 0,
    bujo: bujo != null ? coverageOf(bujoDays.length, total, "bujo") : 0,
    library: library != null ? coverageOf(readingDays, total, "library") || 0.5 : 0,
    knowledge: knowledge != null ? 1 : 0,
  };

  const keys = Object.keys(weights) as PillarKey[];
  const availableWeight = keys.reduce(
    (acc, k) => acc + (scores[k] != null ? weights[k] : 0),
    0
  );

  const pillars: PillarResult[] = keys.map((k) => ({
    key: k,
    label: LABELS[k],
    score: scores[k] != null ? Math.round(scores[k] as number) : null,
    coverage: Number(coverage[k].toFixed(2)),
    baseWeight: Number(weights[k].toFixed(1)),
    effectiveWeight:
      scores[k] != null && availableWeight > 0
        ? Number(((weights[k] / availableWeight) * 100).toFixed(1))
        : 0,
    drivers: drivers[k],
  }));

  const score =
    availableWeight > 0
      ? Math.round(
          keys.reduce(
            (acc, k) =>
              acc + (scores[k] != null ? (scores[k] as number) * weights[k] : 0),
            0
          ) / availableWeight
        )
      : null;

  // Confidence = Σ weight × coverage (absent pillars contribute 0)
  const confidencePct = Math.round(
    keys.reduce((acc, k) => acc + weights[k] * coverage[k], 0)
  );

  const absent = pillars.filter((p) => p.score == null).map((p) => p.label);
  const explanation =
    absent.length > 0
      ? `Sem dados em: ${absent.join(", ")}. O peso foi redistribuído entre os pilares disponíveis e a confiança foi reduzida (nada foi tratado como zero).`
      : "Todos os pilares possuem dados no período.";

  return { score, confidencePct: clamp(confidencePct), pillars, explanation };
}

/** Rolling 7-day score over the last `points` days (for the sparkline). */
export function computeScoreTrend(
  allDays: UnifiedDay[],
  base: Omit<VitalityInput, "days" | "today">,
  today: string,
  points = 30
): Array<{ date: string; score: number | null }> {
  const sorted = [...allDays].sort((a, b) => a.date.localeCompare(b.date));
  const trend: Array<{ date: string; score: number | null }> = [];
  const idxToday = sorted.findIndex((d) => d.date === today);
  const last = idxToday >= 0 ? idxToday : sorted.length - 1;
  for (let i = Math.max(6, last - points + 1); i <= last; i++) {
    const window = sorted.slice(i - 6, i + 1);
    const res = computeVitalityScore({ ...base, days: window, today: window[window.length - 1].date });
    trend.push({ date: sorted[i].date, score: res.score });
  }
  return trend;
}

export { countDaysInclusive };
