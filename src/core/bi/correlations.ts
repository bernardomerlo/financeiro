/**
 * Lagged multimodal correlations with statistical guardrails (RN-26).
 */

import { BI_THRESHOLDS, type HealthGoals } from "./config";
import {
  compareGroups,
  guardedSpearman,
  median,
  type GroupComparison,
  type Reliability,
} from "./statistics";
import type { UnifiedDay } from "./unified-dataset";

export interface CorrelationInsight {
  id: string;
  title: string;
  /** e.g. "Treino em D → Sleep Score em D+1" */
  lagLabel: string;
  unit: "score" | "minutes" | "brl" | "pct" | "count";
  reliability: Reliability;
  n: number;
  rho: number | null;
  comparison?: GroupComparison;
  /** Human sentence with practical magnitude, or a "collecting data" message */
  summary: string;
  tone: "positive" | "warning" | "info";
}

const fmtBrl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

function collecting(n: number): string {
  const missing = Math.max(0, BI_THRESHOLDS.minSampleSignal - n);
  return `Coletando dados — faltam ${missing} dia(s) pareado(s).`;
}

function signalPrefix(r: Reliability): string {
  return r === "initial" ? "Sinal inicial (baixa amostra) • " : "";
}

function isActive(d: UnifiedDay): boolean {
  return d.didGym || d.didCardio || d.exerciseCount > 0;
}

function goodSleep(d: UnifiedDay, goals: HealthGoals): boolean | null {
  if (d.sleepScore != null) return d.sleepScore >= goals.sleepScore;
  if (d.sleepMinutes != null) return d.sleepMinutes >= goals.sleepMinutes - 30;
  return null;
}

function pairedStats(
  pairs: Array<[number, number]>
): { n: number; rho: number | null; reliability: Reliability } {
  const g = guardedSpearman(
    pairs.map((p) => p[0]),
    pairs.map((p) => p[1])
  );
  return { n: g.n, rho: g.rho, reliability: g.reliability };
}

export function computeCorrelations(
  days: UnifiedDay[],
  goals: HealthGoals,
  today: string
): CorrelationInsight[] {
  const elapsed = days.filter((d) => d.date <= today);
  const out: CorrelationInsight[] = [];

  // 1) Workout(D) → Sleep score (D+1)  [fixes same-day misalignment]
  {
    const withNext = elapsed.filter((d) => d.sleepNextScore != null);
    const active = withNext.filter(isActive).map((d) => d.sleepNextScore as number);
    const rest = withNext.filter((d) => !isActive(d)).map((d) => d.sleepNextScore as number);
    const cmp = compareGroups(rest, active);
    const stats = pairedStats(
      withNext.map((d) => [d.exerciseMinutes, d.sleepNextScore as number])
    );
    out.push({
      id: "workout-to-next-sleep",
      title: "Treino melhora o sono da noite seguinte?",
      lagLabel: "Treino em D → Sleep Score em D+1",
      unit: "score",
      reliability: cmp.reliability,
      n: withNext.length,
      rho: stats.rho,
      comparison: cmp,
      tone:
        cmp.deltaMedian != null ? (cmp.deltaMedian >= 0 ? "positive" : "warning") : "info",
      summary:
        cmp.deltaMedian != null
          ? `${signalPrefix(cmp.reliability)}Mediana do score na noite após treino: ${cmp.medianB?.toFixed(0)} vs ${cmp.medianA?.toFixed(0)} sem treino (${cmp.deltaMedian >= 0 ? "+" : ""}${cmp.deltaMedian.toFixed(0)} pts) • n = ${cmp.nB} treino / ${cmp.nA} descanso${stats.rho != null ? ` • ρ = ${stats.rho.toFixed(2)}` : ""}`
          : collecting(Math.min(cmp.nA, cmp.nB) * 2),
    });
  }

  // 2) Late workout (>=20h) → Sleep score (D+1)
  {
    const withNext = elapsed.filter((d) => d.exerciseCount > 0 && d.sleepNextScore != null);
    const late = withNext.filter((d) => d.lateWorkout).map((d) => d.sleepNextScore as number);
    const early = withNext.filter((d) => !d.lateWorkout).map((d) => d.sleepNextScore as number);
    const cmp = compareGroups(early, late);
    out.push({
      id: "late-workout-to-next-sleep",
      title: "Treinar à noite (≥ 20h) derruba a recuperação?",
      lagLabel: "Treino tardio em D → Sleep Score em D+1",
      unit: "score",
      reliability: cmp.reliability,
      n: withNext.length,
      rho: null,
      comparison: cmp,
      tone:
        cmp.deltaMedian != null ? (cmp.deltaMedian >= -3 ? "positive" : "warning") : "info",
      summary:
        cmp.deltaMedian != null
          ? `${signalPrefix(cmp.reliability)}Score mediano após treino tardio: ${cmp.medianB?.toFixed(0)} vs ${cmp.medianA?.toFixed(0)} em treinos mais cedo (${cmp.deltaMedian >= 0 ? "+" : ""}${cmp.deltaMedian.toFixed(0)} pts) • n = ${cmp.nB} / ${cmp.nA}`
          : collecting(Math.min(cmp.nA, cmp.nB) * 2),
    });
  }

  // 3) Sleep(D) → discretionary spend (D)  [competence basis expected by caller]
  {
    const paired = elapsed.filter((d) => goodSleep(d, goals) != null && d.txCount > 0);
    const good = paired.filter((d) => goodSleep(d, goals)).map((d) => d.dailySpent);
    const poor = paired.filter((d) => !goodSleep(d, goals)).map((d) => d.dailySpent);
    const cmp = compareGroups(good, poor);
    const stats = pairedStats(
      paired
        .filter((d) => d.sleepMinutes != null)
        .map((d) => [d.sleepMinutes as number, d.dailySpent])
    );
    out.push({
      id: "sleep-to-spend",
      title: "Noites ruins aumentam o gasto diário?",
      lagLabel: "Sono em D (noite anterior) → Gasto diário em D",
      unit: "brl",
      reliability: cmp.reliability,
      n: paired.length,
      rho: stats.rho,
      comparison: cmp,
      tone:
        cmp.deltaMedian != null ? (cmp.deltaMedian > 10 ? "warning" : "positive") : "info",
      summary:
        cmp.deltaMedian != null
          ? `${signalPrefix(cmp.reliability)}Mediana ${cmp.deltaMedian >= 0 ? "+" : "−"}${fmtBrl(Math.abs(cmp.deltaMedian))}/dia${cmp.deltaPct != null ? ` (${cmp.deltaPct >= 0 ? "+" : ""}${cmp.deltaPct.toFixed(0)}%)` : ""} após noites abaixo da meta • n = ${cmp.nB} ruins / ${cmp.nA} boas${stats.rho != null ? ` • ρ = ${stats.rho.toFixed(2)}` : ""}`
          : collecting(Math.min(cmp.nA, cmp.nB) * 2),
    });
  }

  // 4) Sleep(D) → task completion (D)
  {
    const paired = elapsed.filter(
      (d) => goodSleep(d, goals) != null && d.rootDone + d.rootOpen >= 2
    );
    const rate = (d: UnifiedDay) => (d.rootDone / (d.rootDone + d.rootOpen)) * 100;
    const good = paired.filter((d) => goodSleep(d, goals)).map(rate);
    const poor = paired.filter((d) => !goodSleep(d, goals)).map(rate);
    const cmp = compareGroups(good, poor);
    out.push({
      id: "sleep-to-tasks",
      title: "Dormir mal derruba a execução de tarefas?",
      lagLabel: "Sono em D → Execução de tarefas em D",
      unit: "pct",
      reliability: cmp.reliability,
      n: paired.length,
      rho: null,
      comparison: cmp,
      tone:
        cmp.deltaMedian != null ? (cmp.deltaMedian < -10 ? "warning" : "positive") : "info",
      summary:
        cmp.deltaMedian != null
          ? `${signalPrefix(cmp.reliability)}Mediana de execução ${cmp.medianB?.toFixed(0)}% após noite ruim vs ${cmp.medianA?.toFixed(0)}% após noite boa • n = ${cmp.nB} / ${cmp.nA}`
          : collecting(Math.min(cmp.nA, cmp.nB) * 2),
    });
  }

  // 5) Reading(D) → Sleep (D+1)
  {
    const withNext = elapsed.filter((d) => d.sleepNextScore != null);
    const read = withNext.filter((d) => d.reading).map((d) => d.sleepNextScore as number);
    const noRead = withNext.filter((d) => !d.reading).map((d) => d.sleepNextScore as number);
    const cmp = compareGroups(noRead, read);
    out.push({
      id: "reading-to-next-sleep",
      title: "Ler no dia melhora o sono da noite?",
      lagLabel: "Leitura em D → Sleep Score em D+1",
      unit: "score",
      reliability: cmp.reliability,
      n: withNext.length,
      rho: null,
      comparison: cmp,
      tone:
        cmp.deltaMedian != null ? (cmp.deltaMedian >= 0 ? "positive" : "info") : "info",
      summary:
        cmp.deltaMedian != null
          ? `${signalPrefix(cmp.reliability)}Score mediano ${cmp.medianB?.toFixed(0)} após dias com leitura vs ${cmp.medianA?.toFixed(0)} sem leitura • n = ${cmp.nB} / ${cmp.nA}`
          : collecting(Math.min(cmp.nA, cmp.nB) * 2),
    });
  }

  // 6) Sleep debt (3 nights) → spend  [accumulated lag]
  {
    const sorted = [...elapsed].sort((a, b) => a.date.localeCompare(b.date));
    const pairs: Array<[number, number]> = [];
    for (let i = 2; i < sorted.length; i++) {
      const w = sorted.slice(i - 2, i + 1);
      if (w.some((d) => d.sleepMinutes == null)) continue;
      if (sorted[i].txCount === 0) continue;
      const debt = w.reduce(
        (acc, d) => acc + Math.max(0, goals.sleepMinutes - (d.sleepMinutes as number)),
        0
      );
      pairs.push([debt, sorted[i].dailySpent]);
    }
    const stats = pairedStats(pairs);
    out.push({
      id: "sleep-debt-to-spend",
      title: "Dívida de sono acumulada (3 noites) × gasto",
      lagLabel: "Dívida de sono D-2..D → Gasto diário em D",
      unit: "brl",
      reliability: stats.reliability,
      n: stats.n,
      rho: stats.rho,
      tone: stats.rho != null && stats.rho > 0.3 ? "warning" : "info",
      summary:
        stats.rho != null
          ? `${signalPrefix(stats.reliability)}ρ = ${stats.rho.toFixed(2)} entre dívida de sono acumulada e gasto do dia • n = ${stats.n}`
          : collecting(stats.n),
    });
  }

  return out;
}

export interface KeystoneHabit {
  habit: string;
  nWith: number;
  nWithout: number;
  reliability: Reliability;
  /** Lift in tasks execution (percentage points) and next-night score */
  taskLiftPts: number | null;
  nextSleepLiftPts: number | null;
}

/** Ranks habits by how much the day after/around them improves execution & sleep. */
export function computeKeystoneHabits(days: UnifiedDay[], today: string): KeystoneHabit[] {
  const elapsed = days.filter((d) => d.date <= today && d.hasBujoDay);
  const rate = (d: UnifiedDay) =>
    d.rootDone + d.rootOpen >= 2 ? (d.rootDone / (d.rootDone + d.rootOpen)) * 100 : null;

  const habits: Array<[string, (d: UnifiedDay) => boolean]> = [
    ["Academia", (d) => d.didGym],
    ["Cardio", (d) => d.didCardio],
    ["Vitamina", (d) => d.vitamin],
    ["Leitura", (d) => d.reading],
    ["Diário escrito", (d) => d.hasNote],
  ];

  const result: KeystoneHabit[] = habits.map(([habit, pred]) => {
    const withH = elapsed.filter(pred);
    const without = elapsed.filter((d) => !pred(d));
    const medRate = (arr: UnifiedDay[]) =>
      median(arr.map(rate).filter((v): v is number => v != null));
    const medNext = (arr: UnifiedDay[]) =>
      median(arr.map((d) => d.sleepNextScore).filter((v): v is number => v != null));
    const cmp = compareGroups(without.map((d) => d.rootDone), withH.map((d) => d.rootDone));
    const r1 = medRate(withH);
    const r0 = medRate(without);
    const s1 = medNext(withH);
    const s0 = medNext(without);
    return {
      habit,
      nWith: withH.length,
      nWithout: without.length,
      reliability: cmp.reliability,
      taskLiftPts: r1 != null && r0 != null && cmp.reliability !== "insufficient" ? r1 - r0 : null,
      nextSleepLiftPts:
        s1 != null && s0 != null && cmp.reliability !== "insufficient" ? s1 - s0 : null,
    };
  });

  return result.sort(
    (a, b) =>
      (b.taskLiftPts ?? -Infinity) + (b.nextSleepLiftPts ?? 0) -
      ((a.taskLiftPts ?? -Infinity) + (a.nextSleepLiftPts ?? 0))
  );
}
