import { BI_THRESHOLDS, DEFAULT_HEALTH_GOALS, type HealthGoals } from "@/core/bi/config";
import {
  addDays,
  diffCalendarDays,
  endOfIsoWeek,
  endOfMonth,
  enumerateDates,
  isoWeekKey,
  startOfIsoWeek,
  weekdayIndex,
} from "@/core/bi/period";
import { mean, pct, round } from "@/core/bi/statistics";
import { computeHeatmapColorAndIntensity } from "./bujo-utils";
import type { BujoTaskSource, BujoTaskStatus } from "./types";

export interface BujoAnalyticsTask {
  id: string;
  date: string | null;
  year: number;
  month: number | null;
  parentId: string | null;
  title: string;
  url?: string | null;
  status: BujoTaskStatus;
  source: BujoTaskSource;
  completedAt: string | null;
  originalDate?: string | null;
  migrationCount?: number;
  createdAt: string;
}

export interface BujoAnalyticsDay {
  date: string;
  sleepMinutes: number | null;
  sleepScore: number | null;
  didGym: boolean;
  didCardio: boolean;
  didVitamin: boolean;
  didReading: boolean;
  hasNote: boolean;
  noteWordCount?: number;
  completedTasksCount?: number;
  albumRating?: number | null;
  albumTitle?: string | null;
  albumArtist?: string | null;
}

export interface BujoEntityLinkInput {
  sourceType: string;
  sourceId: string;
  targetRaw: string;
  targetSlug: string;
  resolvedLabel?: string;
  href?: string;
}

export interface TaskBucketKpi {
  total: number;
  done: number;
  open: number;
  cancelled: number;
  /** done / (done + open) * 100 — NEVER includes cancelled in denominator (RN-28) */
  executionPct: number | null;
  /** cancelled / total * 100 (RN-28) */
  cancelRatePct: number | null;
  /** true when cancelRatePct > 25% (RN-28 / RN-31) */
  cancelRateAlert: boolean;
}

export interface TaskExecutionSummary {
  root: TaskBucketKpi;
  subtasks: TaskBucketKpi;
  /** Combined cancellations across root + subtasks for quick summary */
  totalCancelled: number;
  totalCreated: number;
  overallCancelRatePct: number | null;
  overallCancelRateAlert: boolean;
}

export type ZombieReason = "age" | "migrations";

export interface ZombieTaskItem {
  taskId: string;
  title: string;
  date: string | null;
  originalDate: string | null;
  plannedDate: string | null;
  source: BujoTaskSource;
  ageDays: number;
  migrationCount: number;
  reasons: ZombieReason[];
  subtasksTotal: number;
  subtasksDone: number;
}

export interface HabitWeeklyProgress {
  key: "gym" | "cardio" | "vitamin" | "reading";
  label: string;
  count: number;
  target: number;
  pctOfTarget: number | null;
  prevCount: number;
  deltaCount: number;
}

export interface WeeklyDaySummary {
  date: string;
  weekdayShort: string;
  sleepMinutes: number | null;
  sleepScore: number | null;
  didGym: boolean;
  didCardio: boolean;
  didVitamin: boolean;
  didReading: boolean;
  habitsCount: number;
  hasNote: boolean;
  rootTasksDone: number;
  rootTasksOpen: number;
  rootTasksCancelled: number;
}

export interface WeeklyReviewAnalytics {
  weekStart: string;
  weekEnd: string;
  weekKey: string;
  prevWeekStart: string;
  nextWeekStart: string;
  nextWeekEnd: string;
  elapsedDays: number;
  tasks: TaskExecutionSummary;
  prevTasks: TaskExecutionSummary;
  deltas: {
    rootExecutionPct: number | null;
    subtasksExecutionPct: number | null;
    cancelledCount: number;
    avgSleepMinutes: number | null;
    avgSleepScore: number | null;
    journalDays: number;
  };
  habits: HabitWeeklyProgress[];
  sleep: {
    avgMinutes: number | null;
    avgScore: number | null;
    daysWithSleep: number;
    targetMinutes: number;
    targetScore: number;
  };
  journal: {
    daysWithNote: number;
    elapsedDays: number;
    pct: number | null;
  };
  days: WeeklyDaySummary[];
  zombies: ZombieTaskItem[];
  nextWeekCommitments: BujoAnalyticsTask[];
}

export interface HabitMonthKpi {
  key: "gym" | "cardio" | "vitamin" | "reading";
  label: string;
  daysDone: number;
  elapsedDays: number;
  pct: number | null;
  prevPct: number | null;
  deltaPct: number | null;
  weeklyAvg: number;
  weeklyTarget: number;
  currentStreak: number;
  bestStreak: number;
}

export interface DayQualityDistribution {
  elapsedDays: number;
  perfectDays: number; // 4/4
  goodDays: number; // 2-3/4
  lowDays: number; // 1/4
  zeroDays: number; // 0/4
  perfectPct: number | null;
  goodPct: number | null;
  lowPct: number | null;
  zeroPct: number | null;
}

export interface WeekdayProfileEntry {
  weekdayIndex: number; // 1 (Seg) .. 6 (Sáb), 0 (Dom)
  label: string;
  daysCount: number;
  avgHabits: number | null;
  avgSleepMinutes: number | null;
  avgSleepScore: number | null;
  gymPct: number | null;
  cardioPct: number | null;
  vitaminPct: number | null;
  readingPct: number | null;
  rootTasksDone: number;
  rootTasksOpen: number;
  taskExecutionPct: number | null;
}

export interface AnnualLogFulfillmentSummary {
  total: number;
  done: number;
  open: number;
  cancelled: number;
  fulfillmentPct: number | null;
  onTimeCount: number;
  lateCount: number;
  overdueOpenCount: number;
  upcomingOpenCount: number;
  punctualityPct: number | null;
}

export interface TopEntitySummary {
  slug: string;
  label: string;
  count: number;
  href?: string;
}

export interface BujoMonthExecutiveSummary {
  yearMonth: string;
  elapsedDays: number;
  totalDaysInMonth: number;
  tasks: TaskExecutionSummary;
  habits: HabitMonthKpi[];
  dayQuality: DayQualityDistribution;
  weekdayProfile: WeekdayProfileEntry[];
  annualLogFulfillment: AnnualLogFulfillmentSummary;
  topEntities: TopEntitySummary[];
  journalDays: number;
  journalPct: number | null;
}

export type AnnualHeatmapLens =
  | "sleep"
  | "habits_index"
  | "gym"
  | "cardio"
  | "vitamin"
  | "reading"
  | "journal"
  | "tasks_done"
  | "music";

export interface HeatmapLensOption {
  id: AnnualHeatmapLens;
  label: string;
  shortLabel: string;
  description: string;
}

export const ANNUAL_HEATMAP_LENSES: HeatmapLensOption[] = [
  {
    id: "sleep",
    label: "Sono",
    shortLabel: "Sono",
    description: "Verde = Nota Sono ≥ 75 • Vermelho = Nota Sono < 75",
  },
  {
    id: "habits_index",
    label: "Índice de Hábitos (0–4)",
    shortLabel: "Hábitos 0–4",
    description: "Intensidade pelo total de hábitos cumpridos no dia (0 a 4)",
  },
  {
    id: "gym",
    label: "Academia",
    shortLabel: "Academia",
    description: "Dias com treino de força/academia (Samsung Health + override)",
  },
  {
    id: "cardio",
    label: "Cardio",
    shortLabel: "Cardio",
    description: "Dias com atividade aeróbica/cardio (Samsung Health + override)",
  },
  {
    id: "vitamin",
    label: "Vitamina",
    shortLabel: "Vitamina",
    description: "Dias com vitamina marcada no Bullet Journal",
  },
  {
    id: "reading",
    label: "Leitura",
    shortLabel: "Leitura",
    description: "Dias com sessão na Biblioteca ou override manual no BuJo",
  },
  {
    id: "journal",
    label: "Escrita no diário",
    shortLabel: "Diário",
    description: "Dias com anotações escritas no diário (intensidade por volume)",
  },
  {
    id: "tasks_done",
    label: "Tarefas concluídas",
    shortLabel: "Tarefas",
    description: "Quantidade de tarefas concluídas no dia (0, 1, 2–3, 4–5, 6+)",
  },
  {
    id: "music",
    label: "1001 Albums",
    shortLabel: "Música",
    description: "Álbum do dia (1001 Albums) colorido pela sua nota (1★ a 5★)",
  },
];

export interface HeatmapLensCell {
  bg: string;
  level: number; // 0..4 (or negative for bad sleep)
  active: boolean;
  valueLabel: string;
}

export interface AnnualLensSummary {
  lens: AnnualHeatmapLens;
  activeDays: number;
  elapsedDays: number;
  activePct: number | null;
  bestStreak: number;
  currentStreak: number;
  totalValue: number;
  avgActiveValue: number | null;
}

export interface AnnualQuarterGoals {
  quarter: "Q1" | "Q2" | "Q3" | "Q4";
  label: string;
  completedCount: number;
  titles: string[];
}

export interface AnnualGoalsRhythm {
  total: number;
  done: number;
  open: number;
  cancelled: number;
  completionPct: number | null;
  byQuarter: AnnualQuarterGoals[];
  daysSinceLastCompleted: number | null;
  lastCompletedDate: string | null;
  lastCompletedTitle: string | null;
}

export interface BujoAnnualAnalytics {
  year: number;
  elapsedDays: number;
  goalsRhythm: AnnualGoalsRhythm;
  annualLogPunctuality: AnnualLogFulfillmentSummary;
  lensSummaries: Record<AnnualHeatmapLens, AnnualLensSummary>;
}

const WEEKDAY_ORDER_MON_SUN: Array<{ index: number; label: string }> = [
  { index: 1, label: "Seg" },
  { index: 2, label: "Ter" },
  { index: 3, label: "Qua" },
  { index: 4, label: "Qui" },
  { index: 5, label: "Sex" },
  { index: 6, label: "Sáb" },
  { index: 0, label: "Dom" },
];

const WEEKDAY_LABELS_BY_INDEX = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

export function countHabitScore(day: Pick<BujoAnalyticsDay, "didGym" | "didCardio" | "didVitamin" | "didReading">): number {
  return (
    (day.didGym ? 1 : 0) +
    (day.didCardio ? 1 : 0) +
    (day.didVitamin ? 1 : 0) +
    (day.didReading ? 1 : 0)
  );
}

export function countMarkdownWords(text: string | null | undefined): number {
  if (!text) return 0;
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function buildTaskBucketKpi(tasks: BujoAnalyticsTask[]): TaskBucketKpi {
  let done = 0;
  let open = 0;
  let cancelled = 0;

  for (const t of tasks) {
    if (t.status === "done") done++;
    else if (t.status === "cancelled") cancelled++;
    else open++;
  }

  const total = done + open + cancelled;
  const executionDenominator = done + open;
  const executionPct = pct(done, executionDenominator);
  const cancelRatePct = pct(cancelled, total);

  return {
    total,
    done,
    open,
    cancelled,
    executionPct,
    cancelRatePct,
    cancelRateAlert:
      cancelRatePct !== null && cancelRatePct > BI_THRESHOLDS.cancelRateWarnPct,
  };
}

/**
 * Computes root vs subtask execution KPIs separately, keeping `cancelled` out of the
 * execution denominator and tracking cancellation rate separately (RN-28).
 */
export function computeTaskExecutionKpis(
  tasks: BujoAnalyticsTask[]
): TaskExecutionSummary {
  const rootTasks = tasks.filter((t) => t.parentId === null);
  const subtasks = tasks.filter((t) => t.parentId !== null);

  const root = buildTaskBucketKpi(rootTasks);
  const sub = buildTaskBucketKpi(subtasks);

  const totalCancelled = root.cancelled + sub.cancelled;
  const totalCreated = root.total + sub.total;
  const overallCancelRatePct = pct(totalCancelled, totalCreated);

  return {
    root,
    subtasks: sub,
    totalCancelled,
    totalCreated,
    overallCancelRatePct,
    overallCancelRateAlert:
      overallCancelRatePct !== null &&
      overallCancelRatePct > BI_THRESHOLDS.cancelRateWarnPct,
  };
}

/**
 * Planned date used for aging/overdue calculations: prefers `originalDate`,
 * falls back to `date`, and only uses `createdAt` if task has no scheduled date.
 */
export function getTaskPlannedDate(task: Pick<BujoAnalyticsTask, "originalDate" | "date" | "createdAt">): string | null {
  if (task.originalDate && /^\d{4}-\d{2}-\d{2}/.test(task.originalDate)) {
    return task.originalDate.slice(0, 10);
  }
  if (task.date && /^\d{4}-\d{2}-\d{2}/.test(task.date)) {
    return task.date.slice(0, 10);
  }
  if (task.createdAt && /^\d{4}-\d{2}-\d{2}/.test(task.createdAt)) {
    return task.createdAt.slice(0, 10);
  }
  return null;
}

/**
 * RN-28: Detects whether a task was planned ahead (`plannedDate > createdDate`).
 * Planned-ahead tasks must NOT be treated as delayed/aged while before their planned date.
 */
export function isTaskPlannedAhead(
  task: Pick<BujoAnalyticsTask, "originalDate" | "date" | "createdAt">
): boolean {
  const planned = task.originalDate?.slice(0, 10) ?? task.date?.slice(0, 10) ?? null;
  const created = task.createdAt ? task.createdAt.slice(0, 10) : null;
  if (!planned || !created) return false;
  return planned > created;
}

/**
 * Days an open task has been overdue/open since its planned date (`originalDate ?? date`).
 * Returns 0 when planned for today or a future date (never confuses planning ahead with delay).
 */
export function computeTaskOpenAgeDays(
  task: Pick<BujoAnalyticsTask, "originalDate" | "date" | "createdAt">,
  referenceDate: string
): number {
  const plannedDate = getTaskPlannedDate(task);
  if (!plannedDate) return 0;
  if (plannedDate >= referenceDate) return 0;
  return Math.max(0, diffCalendarDays(plannedDate, referenceDate));
}

/**
 * RN-28: Zombie task = open root task (excluding annual goals) with
 * open age > 7 days OR migrationCount >= 3.
 */
export function detectZombieTasks(
  tasks: BujoAnalyticsTask[],
  referenceDate: string
): ZombieTaskItem[] {
  const subtaskStats = new Map<string, { total: number; done: number }>();
  for (const t of tasks) {
    if (!t.parentId || t.status === "cancelled") continue;
    const cur = subtaskStats.get(t.parentId) ?? { total: 0, done: 0 };
    cur.total += 1;
    if (t.status === "done") cur.done += 1;
    subtaskStats.set(t.parentId, cur);
  }

  const zombies: ZombieTaskItem[] = [];
  for (const t of tasks) {
    if (t.status !== "todo") continue;
    if (t.parentId !== null) continue;
    if (t.source === "goal") continue;

    const plannedDate = getTaskPlannedDate(t);
    const ageDays = computeTaskOpenAgeDays(t, referenceDate);
    const migrationCount = Math.max(0, t.migrationCount ?? 0);

    const reasons: ZombieReason[] = [];
    if (ageDays > BI_THRESHOLDS.zombieTaskAgeDays) {
      reasons.push("age");
    }
    if (migrationCount >= BI_THRESHOLDS.zombieTaskMigrations) {
      reasons.push("migrations");
    }

    if (reasons.length === 0) continue;

    const subs = subtaskStats.get(t.id) ?? { total: 0, done: 0 };
    zombies.push({
      taskId: t.id,
      title: t.title,
      date: t.date,
      originalDate: t.originalDate ?? null,
      plannedDate,
      source: t.source,
      ageDays,
      migrationCount,
      reasons,
      subtasksTotal: subs.total,
      subtasksDone: subs.done,
    });
  }

  zombies.sort((a, b) => {
    if (b.reasons.length !== a.reasons.length) {
      return b.reasons.length - a.reasons.length;
    }
    if (b.migrationCount !== a.migrationCount) {
      return b.migrationCount - a.migrationCount;
    }
    if (b.ageDays !== a.ageDays) {
      return b.ageDays - a.ageDays;
    }
    return a.title.localeCompare(b.title, "pt-BR");
  });

  return zombies;
}

/**
 * Computes current and best consecutive calendar-day streaks for a boolean predicate.
 * When `allowTodayGrace` is true and `referenceDate` itself is false, checks if a streak
 * is still active through yesterday (`referenceDate - 1`).
 */
export function computeHabitStreak(
  days: BujoAnalyticsDay[],
  predicate: (day: BujoAnalyticsDay) => boolean,
  referenceDate: string,
  allowTodayGrace = false
): { currentStreak: number; bestStreak: number } {
  const activeDates = days
    .filter((d) => d.date <= referenceDate && predicate(d))
    .map((d) => d.date)
    .sort();

  if (activeDates.length === 0) {
    return { currentStreak: 0, bestStreak: 0 };
  }

  const uniqueDates = Array.from(new Set(activeDates));
  let bestStreak = 1;
  let run = 1;
  for (let i = 1; i < uniqueDates.length; i++) {
    if (diffCalendarDays(uniqueDates[i - 1], uniqueDates[i]) === 1) {
      run++;
      if (run > bestStreak) bestStreak = run;
    } else {
      run = 1;
    }
  }

  const activeSet = new Set(uniqueDates);
  let cursor = referenceDate;
  if (!activeSet.has(cursor)) {
    if (allowTodayGrace) {
      const yesterday = addDays(referenceDate, -1);
      if (activeSet.has(yesterday)) {
        cursor = yesterday;
      } else {
        return { currentStreak: 0, bestStreak };
      }
    } else {
      return { currentStreak: 0, bestStreak };
    }
  }

  let currentStreak = 0;
  while (activeSet.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  return { currentStreak, bestStreak };
}

/**
 * Computes weekday profile ordered Monday..Sunday (Seg–Dom).
 */
export function computeWeekdayProfile(
  days: BujoAnalyticsDay[],
  tasks: BujoAnalyticsTask[],
  referenceDate: string
): WeekdayProfileEntry[] {
  const elapsedDays = days.filter((d) => d.date <= referenceDate);
  const rootTasksByDate = new Map<string, BujoAnalyticsTask[]>();
  for (const t of tasks) {
    if (t.parentId !== null || !t.date || t.source === "goal") continue;
    const arr = rootTasksByDate.get(t.date) ?? [];
    arr.push(t);
    rootTasksByDate.set(t.date, arr);
  }

  return WEEKDAY_ORDER_MON_SUN.map(({ index, label }) => {
    const bucket = elapsedDays.filter((d) => weekdayIndex(d.date) === index);
    const daysCount = bucket.length;

    const habitScores = bucket.map((d) => countHabitScore(d));
    const sleepMins = bucket
      .map((d) => d.sleepMinutes)
      .filter((v): v is number => v != null && v > 0);
    const sleepScores = bucket
      .map((d) => d.sleepScore)
      .filter((v): v is number => v != null && v > 0);

    const gymCount = bucket.filter((d) => d.didGym).length;
    const cardioCount = bucket.filter((d) => d.didCardio).length;
    const vitaminCount = bucket.filter((d) => d.didVitamin).length;
    const readingCount = bucket.filter((d) => d.didReading).length;

    let rootTasksDone = 0;
    let rootTasksOpen = 0;
    for (const d of bucket) {
      const dayTasks = rootTasksByDate.get(d.date) ?? [];
      for (const t of dayTasks) {
        if (t.status === "done") rootTasksDone++;
        else if (t.status === "todo") rootTasksOpen++;
      }
    }

    const avgHab = mean(habitScores);
    const avgMin = mean(sleepMins);
    const avgScore = mean(sleepScores);

    return {
      weekdayIndex: index,
      label,
      daysCount,
      avgHabits: avgHab != null ? round(avgHab, 2) : null,
      avgSleepMinutes: avgMin != null ? Math.round(avgMin) : null,
      avgSleepScore: avgScore != null ? Math.round(avgScore) : null,
      gymPct: pct(gymCount, daysCount),
      cardioPct: pct(cardioCount, daysCount),
      vitaminPct: pct(vitaminCount, daysCount),
      readingPct: pct(readingCount, daysCount),
      rootTasksDone,
      rootTasksOpen,
      taskExecutionPct: pct(rootTasksDone, rootTasksDone + rootTasksOpen),
    };
  });
}

/**
 * Strips any `[[...]]`, aliases, and section fragments to render a clean label (RN-14).
 */
export function cleanEntityDisplayLabel(raw: string): string {
  const strippedBrackets = raw.replace(/\[\[|\]\]/g, "").trim();
  if (!strippedBrackets) return "";
  const pipeIdx = strippedBrackets.indexOf("|");
  if (pipeIdx !== -1) {
    const alias = strippedBrackets.slice(pipeIdx + 1).trim();
    if (alias) return alias.replace(/\s+/g, " ");
  }
  const beforePipe = pipeIdx !== -1 ? strippedBrackets.slice(0, pipeIdx) : strippedBrackets;
  const beforeHash = beforePipe.split("#")[0] ?? beforePipe;
  return beforeHash.trim().replace(/\s+/g, " ");
}

/**
 * Aggregates top mentioned entities from `bujo_entity_links` with clean labels (never `[[...]]`).
 * Excludes pure ISO date links (`YYYY-MM-DD`).
 */
export function computeTopEntities(
  links: BujoEntityLinkInput[],
  limit = 8
): TopEntitySummary[] {
  const bySlug = new Map<
    string,
    { slug: string; label: string; sources: Set<string>; href?: string }
  >();

  for (const link of links) {
    const slug = link.targetSlug.trim().toLowerCase();
    if (!slug || /^\d{4}-\d{2}-\d{2}$/.test(slug)) continue;

    const label = cleanEntityDisplayLabel(link.resolvedLabel || link.targetRaw);
    if (!label) continue;

    const existing = bySlug.get(slug);
    const sourceKey = `${link.sourceType}:${link.sourceId}`;
    if (existing) {
      existing.sources.add(sourceKey);
      if (!existing.href && link.href) existing.href = link.href;
    } else {
      bySlug.set(slug, {
        slug,
        label,
        sources: new Set([sourceKey]),
        href: link.href,
      });
    }
  }

  return Array.from(bySlug.values())
    .map((e) => ({
      slug: e.slug,
      label: e.label,
      count: e.sources.size,
      href: e.href,
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label, "pt-BR");
    })
    .slice(0, limit);
}

/**
 * Evaluates fulfillment & punctuality of `annual_log` commitments (root tasks only).
 */
export function computeAnnualLogFulfillment(
  commitments: BujoAnalyticsTask[],
  referenceDate: string
): AnnualLogFulfillmentSummary {
  const roots = commitments.filter(
    (t) => t.source === "annual_log" && t.parentId === null
  );

  let done = 0;
  let open = 0;
  let cancelled = 0;
  let onTimeCount = 0;
  let lateCount = 0;
  let overdueOpenCount = 0;
  let upcomingOpenCount = 0;

  for (const t of roots) {
    if (t.status === "done") {
      done++;
      const completedDate = t.completedAt ? t.completedAt.slice(0, 10) : null;
      if (t.date && completedDate) {
        if (completedDate <= t.date) onTimeCount++;
        else lateCount++;
      }
    } else if (t.status === "cancelled") {
      cancelled++;
    } else {
      open++;
      if (t.date && t.date < referenceDate) overdueOpenCount++;
      else upcomingOpenCount++;
    }
  }

  return {
    total: roots.length,
    done,
    open,
    cancelled,
    fulfillmentPct: pct(done, done + open),
    onTimeCount,
    lateCount,
    overdueOpenCount,
    upcomingOpenCount,
    punctualityPct: pct(onTimeCount, onTimeCount + lateCount),
  };
}

/**
 * Computes the complete Weekly Review payload (ISO week Mon..Sun) with deltas vs previous week,
 * zombie task queue, and next week's `annual_log` commitments.
 */
export function computeWeeklyReview(input: {
  weekStart: string;
  todayIso: string;
  currentWeekDays: BujoAnalyticsDay[];
  prevWeekDays: BujoAnalyticsDay[];
  currentWeekTasks: BujoAnalyticsTask[];
  prevWeekTasks: BujoAnalyticsTask[];
  allOpenCandidateTasks: BujoAnalyticsTask[];
  nextWeekCommitments: BujoAnalyticsTask[];
  healthGoals?: HealthGoals;
  readingTargetPerWeek?: number;
}): WeeklyReviewAnalytics {
  const weekStart = startOfIsoWeek(input.weekStart);
  const weekEnd = endOfIsoWeek(weekStart);
  const prevWeekStart = addDays(weekStart, -7);
  const nextWeekStart = addDays(weekStart, 7);
  const nextWeekEnd = addDays(weekStart, 13);
  const goals = input.healthGoals ?? DEFAULT_HEALTH_GOALS;
  const readingTarget = input.readingTargetPerWeek ?? 7;

  const weekDates = enumerateDates(weekStart, weekEnd);
  const currentDayMap = new Map(input.currentWeekDays.map((d) => [d.date, d]));

  const currentNonGoalTasks = input.currentWeekTasks.filter(
    (t) => t.source !== "goal"
  );
  const prevNonGoalTasks = input.prevWeekTasks.filter(
    (t) => t.source !== "goal"
  );

  const tasks = computeTaskExecutionKpis(currentNonGoalTasks);
  const prevTasks = computeTaskExecutionKpis(prevNonGoalTasks);

  const elapsedDays = weekDates.filter((d) => d <= input.todayIso).length;

  const countHabits = (days: BujoAnalyticsDay[]) => ({
    gym: days.filter((d) => d.didGym).length,
    cardio: days.filter((d) => d.didCardio).length,
    vitamin: days.filter((d) => d.didVitamin).length,
    reading: days.filter((d) => d.didReading).length,
    journal: days.filter((d) => d.hasNote).length,
  });

  const curCounts = countHabits(input.currentWeekDays);
  const prevCounts = countHabits(input.prevWeekDays);

  const habits: HabitWeeklyProgress[] = [
    {
      key: "gym",
      label: "Academia",
      count: curCounts.gym,
      target: goals.gymPerWeek,
      pctOfTarget: pct(curCounts.gym, goals.gymPerWeek),
      prevCount: prevCounts.gym,
      deltaCount: curCounts.gym - prevCounts.gym,
    },
    {
      key: "cardio",
      label: "Cardio",
      count: curCounts.cardio,
      target: goals.cardioPerWeek,
      pctOfTarget: pct(curCounts.cardio, goals.cardioPerWeek),
      prevCount: prevCounts.cardio,
      deltaCount: curCounts.cardio - prevCounts.cardio,
    },
    {
      key: "vitamin",
      label: "Vitamina",
      count: curCounts.vitamin,
      target: goals.vitaminPerWeek,
      pctOfTarget: pct(curCounts.vitamin, goals.vitaminPerWeek),
      prevCount: prevCounts.vitamin,
      deltaCount: curCounts.vitamin - prevCounts.vitamin,
    },
    {
      key: "reading",
      label: "Leitura",
      count: curCounts.reading,
      target: readingTarget,
      pctOfTarget: pct(curCounts.reading, readingTarget),
      prevCount: prevCounts.reading,
      deltaCount: curCounts.reading - prevCounts.reading,
    },
  ];

  const avgSleep = (days: BujoAnalyticsDay[]) => {
    const mins = days
      .map((d) => d.sleepMinutes)
      .filter((v): v is number => v != null && v > 0);
    const scores = days
      .map((d) => d.sleepScore)
      .filter((v): v is number => v != null && v > 0);
    const m = mean(mins);
    const s = mean(scores);
    return {
      avgMinutes: m != null ? Math.round(m) : null,
      avgScore: s != null ? Math.round(s) : null,
      daysWithSleep: mins.length,
    };
  };

  const curSleep = avgSleep(input.currentWeekDays);
  const prevSleep = avgSleep(input.prevWeekDays);

  const rootTasksByDate = new Map<string, BujoAnalyticsTask[]>();
  for (const t of currentNonGoalTasks) {
    if (t.parentId !== null || !t.date) continue;
    const arr = rootTasksByDate.get(t.date) ?? [];
    arr.push(t);
    rootTasksByDate.set(t.date, arr);
  }

  const days: WeeklyDaySummary[] = weekDates.map((date) => {
    const d = currentDayMap.get(date);
    const didGym = d?.didGym ?? false;
    const didCardio = d?.didCardio ?? false;
    const didVitamin = d?.didVitamin ?? false;
    const didReading = d?.didReading ?? false;
    const dayTasks = rootTasksByDate.get(date) ?? [];
    return {
      date,
      weekdayShort: WEEKDAY_LABELS_BY_INDEX[weekdayIndex(date)] ?? "",
      sleepMinutes: d?.sleepMinutes ?? null,
      sleepScore: d?.sleepScore ?? null,
      didGym,
      didCardio,
      didVitamin,
      didReading,
      habitsCount:
        (didGym ? 1 : 0) +
        (didCardio ? 1 : 0) +
        (didVitamin ? 1 : 0) +
        (didReading ? 1 : 0),
      hasNote: d?.hasNote ?? false,
      rootTasksDone: dayTasks.filter((t) => t.status === "done").length,
      rootTasksOpen: dayTasks.filter((t) => t.status === "todo").length,
      rootTasksCancelled: dayTasks.filter((t) => t.status === "cancelled").length,
    };
  });

  const zombies = detectZombieTasks(input.allOpenCandidateTasks, input.todayIso);

  const nextWeekCommitments = input.nextWeekCommitments
    .filter(
      (t) =>
        t.source === "annual_log" &&
        t.parentId === null &&
        t.date != null &&
        t.date >= nextWeekStart &&
        t.date <= nextWeekEnd
    )
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));

  return {
    weekStart,
    weekEnd,
    weekKey: isoWeekKey(weekStart),
    prevWeekStart,
    nextWeekStart,
    nextWeekEnd,
    elapsedDays,
    tasks,
    prevTasks,
    deltas: {
      rootExecutionPct:
        tasks.root.executionPct != null && prevTasks.root.executionPct != null
          ? tasks.root.executionPct - prevTasks.root.executionPct
          : null,
      subtasksExecutionPct:
        tasks.subtasks.executionPct != null &&
        prevTasks.subtasks.executionPct != null
          ? tasks.subtasks.executionPct - prevTasks.subtasks.executionPct
          : null,
      cancelledCount: tasks.totalCancelled - prevTasks.totalCancelled,
      avgSleepMinutes:
        curSleep.avgMinutes != null && prevSleep.avgMinutes != null
          ? curSleep.avgMinutes - prevSleep.avgMinutes
          : null,
      avgSleepScore:
        curSleep.avgScore != null && prevSleep.avgScore != null
          ? curSleep.avgScore - prevSleep.avgScore
          : null,
      journalDays: curCounts.journal - prevCounts.journal,
    },
    habits,
    sleep: {
      avgMinutes: curSleep.avgMinutes,
      avgScore: curSleep.avgScore,
      daysWithSleep: curSleep.daysWithSleep,
      targetMinutes: goals.sleepMinutes,
      targetScore: goals.sleepScore,
    },
    journal: {
      daysWithNote: curCounts.journal,
      elapsedDays,
      pct: pct(curCounts.journal, elapsedDays),
    },
    days,
    zombies,
    nextWeekCommitments,
  };
}

/**
 * Computes the Monthly Executive Summary for `/bujo/mes`.
 */
export function computeMonthlyExecutiveSummary(input: {
  yearMonth: string;
  todayIso: string;
  days: BujoAnalyticsDay[];
  prevMonthDays: BujoAnalyticsDay[];
  tasks: BujoAnalyticsTask[];
  entityLinks: BujoEntityLinkInput[];
  healthGoals?: HealthGoals;
  readingTargetPerWeek?: number;
}): BujoMonthExecutiveSummary {
  const goals = input.healthGoals ?? DEFAULT_HEALTH_GOALS;
  const readingTarget = input.readingTargetPerWeek ?? 7;
  const monthStart = `${input.yearMonth}-01`;
  const monthEnd = endOfMonth(monthStart);
  const totalDaysInMonth = Number(monthEnd.slice(8, 10));

  const referenceDate =
    input.todayIso < monthStart
      ? addDays(monthStart, -1)
      : input.todayIso > monthEnd
        ? monthEnd
        : input.todayIso;
  const isCurrentMonth = input.yearMonth === input.todayIso.slice(0, 7);

  const elapsedDaysList = input.days.filter((d) => d.date <= referenceDate);
  const elapsedDays = elapsedDaysList.length;

  const nonGoalTasks = input.tasks.filter((t) => t.source !== "goal");
  const tasks = computeTaskExecutionKpis(nonGoalTasks);

  const prevTotal = input.prevMonthDays.length;

  const habitDefs: Array<{
    key: "gym" | "cardio" | "vitamin" | "reading";
    label: string;
    predicate: (d: BujoAnalyticsDay) => boolean;
    weeklyTarget: number;
  }> = [
    { key: "gym", label: "Academia", predicate: (d) => d.didGym, weeklyTarget: goals.gymPerWeek },
    { key: "cardio", label: "Cardio", predicate: (d) => d.didCardio, weeklyTarget: goals.cardioPerWeek },
    { key: "vitamin", label: "Vitamina", predicate: (d) => d.didVitamin, weeklyTarget: goals.vitaminPerWeek },
    { key: "reading", label: "Leitura", predicate: (d) => d.didReading, weeklyTarget: readingTarget },
  ];

  const habits: HabitMonthKpi[] = habitDefs.map((def) => {
    const daysDone = elapsedDaysList.filter(def.predicate).length;
    const prevDone = input.prevMonthDays.filter(def.predicate).length;
    const curPct = pct(daysDone, elapsedDays);
    const prevPct = pct(prevDone, prevTotal);
    const streaks = computeHabitStreak(
      input.days,
      def.predicate,
      referenceDate,
      isCurrentMonth
    );

    return {
      key: def.key,
      label: def.label,
      daysDone,
      elapsedDays,
      pct: curPct,
      prevPct,
      deltaPct: curPct != null && prevPct != null ? curPct - prevPct : null,
      weeklyAvg: elapsedDays > 0 ? round((daysDone / elapsedDays) * 7, 1) : 0,
      weeklyTarget: def.weeklyTarget,
      currentStreak: streaks.currentStreak,
      bestStreak: streaks.bestStreak,
    };
  });

  let perfectDays = 0;
  let goodDays = 0;
  let lowDays = 0;
  let zeroDays = 0;
  let journalDays = 0;

  for (const d of elapsedDaysList) {
    const score = countHabitScore(d);
    if (score === 4) perfectDays++;
    else if (score >= 2) goodDays++;
    else if (score === 1) lowDays++;
    else zeroDays++;
    if (d.hasNote) journalDays++;
  }

  const dayQuality: DayQualityDistribution = {
    elapsedDays,
    perfectDays,
    goodDays,
    lowDays,
    zeroDays,
    perfectPct: pct(perfectDays, elapsedDays),
    goodPct: pct(goodDays, elapsedDays),
    lowPct: pct(lowDays, elapsedDays),
    zeroPct: pct(zeroDays, elapsedDays),
  };

  const weekdayProfile = computeWeekdayProfile(
    input.days,
    nonGoalTasks,
    referenceDate
  );

  const annualLogFulfillment = computeAnnualLogFulfillment(
    input.tasks,
    input.todayIso
  );

  const topEntities = computeTopEntities(input.entityLinks, 8);

  return {
    yearMonth: input.yearMonth,
    elapsedDays,
    totalDaysInMonth,
    tasks,
    habits,
    dayQuality,
    weekdayProfile,
    annualLogFulfillment,
    topEntities,
    journalDays,
    journalPct: pct(journalDays, elapsedDays),
  };
}

/**
 * Pure cell color/level evaluator for each of the 8 annual heatmap lenses.
 */
export function evaluateHeatmapLens(
  day: BujoAnalyticsDay,
  lens: AnnualHeatmapLens
): HeatmapLensCell {
  switch (lens) {
    case "sleep": {
      const { color, intensity } = computeHeatmapColorAndIntensity(day.sleepScore);
      if (color === "green") {
        const bg =
          intensity >= 92
            ? "#196127"
            : intensity >= 85
              ? "#2e8840"
              : intensity >= 80
                ? "#49af5d"
                : "#7bc96f";
        return {
          bg,
          level: intensity >= 92 ? 4 : intensity >= 85 ? 3 : intensity >= 80 ? 2 : 1,
          active: true,
          valueLabel: `Score ${day.sleepScore}`,
        };
      }
      if (color === "red") {
        const bg =
          intensity >= 40
            ? "#bd2a00"
            : intensity >= 30
              ? "#e73400"
              : intensity >= 20
                ? "#ff4d1a"
                : "#ff9e82";
        return {
          bg,
          level: -1,
          active: true,
          valueLabel: `Score ${day.sleepScore}`,
        };
      }
      return { bg: "#ebedf0", level: 0, active: false, valueLabel: "Sem sono" };
    }

    case "habits_index": {
      const score = countHabitScore(day);
      const colors = ["#ebedf0", "#c6e48b", "#7bc96f", "#2e8840", "#196127"];
      return {
        bg: colors[score] ?? "#ebedf0",
        level: score,
        active: score > 0,
        valueLabel: `${score}/4 hábitos`,
      };
    }

    case "gym":
      return day.didGym
        ? { bg: "#2d6a3e", level: 4, active: true, valueLabel: "Academia feita" }
        : { bg: "#ebedf0", level: 0, active: false, valueLabel: "Sem academia" };

    case "cardio":
      return day.didCardio
        ? { bg: "#2d6a3e", level: 4, active: true, valueLabel: "Cardio feito" }
        : { bg: "#ebedf0", level: 0, active: false, valueLabel: "Sem cardio" };

    case "vitamin":
      return day.didVitamin
        ? { bg: "#2d6a3e", level: 4, active: true, valueLabel: "Vitamina tomada" }
        : { bg: "#ebedf0", level: 0, active: false, valueLabel: "Sem vitamina" };

    case "reading":
      return day.didReading
        ? { bg: "#2d6a3e", level: 4, active: true, valueLabel: "Leitura feita" }
        : { bg: "#ebedf0", level: 0, active: false, valueLabel: "Sem leitura" };

    case "journal": {
      if (!day.hasNote) {
        return { bg: "#ebedf0", level: 0, active: false, valueLabel: "Sem diário" };
      }
      const words = day.noteWordCount ?? 0;
      if (words >= 120) {
        return { bg: "#196127", level: 4, active: true, valueLabel: `${words} palavras` };
      }
      if (words >= 50) {
        return { bg: "#2e8840", level: 3, active: true, valueLabel: `${words} palavras` };
      }
      if (words >= 15) {
        return { bg: "#49af5d", level: 2, active: true, valueLabel: `${words} palavras` };
      }
      return {
        bg: "#7bc96f",
        level: 1,
        active: true,
        valueLabel: words > 0 ? `${words} palavras` : "Diário escrito",
      };
    }

    case "tasks_done": {
      const count = day.completedTasksCount ?? 0;
      if (count <= 0) {
        return { bg: "#ebedf0", level: 0, active: false, valueLabel: "0 tarefas" };
      }
      if (count === 1) {
        return { bg: "#c6e48b", level: 1, active: true, valueLabel: "1 tarefa" };
      }
      if (count <= 3) {
        return { bg: "#7bc96f", level: 2, active: true, valueLabel: `${count} tarefas` };
      }
      if (count <= 5) {
        return { bg: "#2e8840", level: 3, active: true, valueLabel: `${count} tarefas` };
      }
      return { bg: "#196127", level: 4, active: true, valueLabel: `${count} tarefas` };
    }

    case "music": {
      if (!day.albumTitle) {
        return { bg: "#ebedf0", level: 0, active: false, valueLabel: "Sem álbum" };
      }
      const rating = day.albumRating ?? null;
      const labelBase = `${day.albumTitle}${day.albumArtist ? ` — ${day.albumArtist}` : ""}`;
      if (rating == null) {
        return {
          bg: "#bae6fd",
          level: 1,
          active: true,
          valueLabel: `${labelBase} (sem nota)`,
        };
      }
      const colors: Record<number, string> = {
        1: "#ef4444",
        2: "#f59e0b",
        3: "#84cc16",
        4: "#2e8840",
        5: "#196127",
      };
      return {
        bg: colors[rating] ?? "#7bc96f",
        level: rating,
        active: true,
        valueLabel: `${labelBase} (${rating}★)`,
      };
    }
  }
}

export function computeLensSummary(
  days: BujoAnalyticsDay[],
  lens: AnnualHeatmapLens,
  referenceDate: string,
  allowTodayGrace = false
): AnnualLensSummary {
  const elapsed = days.filter((d) => d.date <= referenceDate);
  const elapsedDays = elapsed.length;

  const isActive = (d: BujoAnalyticsDay): boolean => {
    switch (lens) {
      case "sleep":
        return d.sleepScore != null && d.sleepScore >= 75;
      case "habits_index":
        return countHabitScore(d) === 4;
      case "gym":
        return d.didGym;
      case "cardio":
        return d.didCardio;
      case "vitamin":
        return d.didVitamin;
      case "reading":
        return d.didReading;
      case "journal":
        return d.hasNote;
      case "tasks_done":
        return (d.completedTasksCount ?? 0) > 0;
      case "music":
        return Boolean(d.albumTitle);
    }
  };

  let activeDays = 0;
  let totalValue = 0;
  let valueSamples = 0;

  for (const d of elapsed) {
    if (isActive(d)) activeDays++;
    if (lens === "sleep" && d.sleepScore != null && d.sleepScore > 0) {
      totalValue += d.sleepScore;
      valueSamples++;
    } else if (lens === "habits_index") {
      const h = countHabitScore(d);
      totalValue += h;
      valueSamples++;
    } else if (lens === "journal" && d.hasNote) {
      totalValue += d.noteWordCount ?? 0;
      valueSamples++;
    } else if (lens === "tasks_done" && (d.completedTasksCount ?? 0) > 0) {
      totalValue += d.completedTasksCount ?? 0;
      valueSamples++;
    } else if (lens === "music" && d.albumRating != null) {
      totalValue += d.albumRating;
      valueSamples++;
    }
  }

  const streaks = computeHabitStreak(days, isActive, referenceDate, allowTodayGrace);

  return {
    lens,
    activeDays,
    elapsedDays,
    activePct: pct(activeDays, elapsedDays),
    bestStreak: streaks.bestStreak,
    currentStreak: streaks.currentStreak,
    totalValue,
    avgActiveValue:
      valueSamples > 0 ? round(totalValue / valueSamples, 1) : null,
  };
}

/**
 * Computes Annual Goals (`source='goal'`) rhythm by quarter Q1–Q4 and time since last completion.
 */
export function computeAnnualGoalsRhythm(
  goals: BujoAnalyticsTask[],
  year: number,
  referenceDate: string
): AnnualGoalsRhythm {
  const rootGoals = goals.filter((g) => g.source === "goal" && g.parentId === null);

  let done = 0;
  let open = 0;
  let cancelled = 0;

  const quarters: AnnualQuarterGoals[] = [
    { quarter: "Q1", label: "Jan–Mar", completedCount: 0, titles: [] },
    { quarter: "Q2", label: "Abr–Jun", completedCount: 0, titles: [] },
    { quarter: "Q3", label: "Jul–Set", completedCount: 0, titles: [] },
    { quarter: "Q4", label: "Out–Dez", completedCount: 0, titles: [] },
  ];

  let lastCompletedDate: string | null = null;
  let lastCompletedTitle: string | null = null;

  for (const g of rootGoals) {
    if (g.status === "done") {
      done++;
      const completedDate = g.completedAt ? g.completedAt.slice(0, 10) : null;
      if (completedDate && /^\d{4}-\d{2}-\d{2}$/.test(completedDate)) {
        const compYear = Number(completedDate.slice(0, 4));
        const compMonth = Number(completedDate.slice(5, 7));
        if (compYear === year && compMonth >= 1 && compMonth <= 12) {
          const qIdx = Math.floor((compMonth - 1) / 3);
          quarters[qIdx].completedCount += 1;
          quarters[qIdx].titles.push(g.title);
        }
        if (!lastCompletedDate || completedDate > lastCompletedDate) {
          lastCompletedDate = completedDate;
          lastCompletedTitle = g.title;
        }
      }
    } else if (g.status === "cancelled") {
      cancelled++;
    } else {
      open++;
    }
  }

  const yearEnd = `${year}-12-31`;
  const effectiveRef = referenceDate > yearEnd ? yearEnd : referenceDate;
  const daysSinceLastCompleted =
    lastCompletedDate != null
      ? Math.max(0, diffCalendarDays(lastCompletedDate, effectiveRef))
      : null;

  return {
    total: rootGoals.length,
    done,
    open,
    cancelled,
    completionPct: pct(done, done + open),
    byQuarter: quarters,
    daysSinceLastCompleted,
    lastCompletedDate,
    lastCompletedTitle,
  };
}

/**
 * Computes full annual analytics (multi-lens summaries, goals Q1–Q4 rhythm, annual_log punctuality).
 */
export function computeAnnualAnalytics(input: {
  year: number;
  todayIso: string;
  days: BujoAnalyticsDay[];
  goals: BujoAnalyticsTask[];
  annualCommitments: BujoAnalyticsTask[];
}): BujoAnnualAnalytics {
  const yearStart = `${input.year}-01-01`;
  const yearEnd = `${input.year}-12-31`;
  const isCurrentYear = input.todayIso.startsWith(`${input.year}-`);

  const referenceDate =
    input.todayIso < yearStart
      ? addDays(yearStart, -1)
      : input.todayIso > yearEnd
        ? yearEnd
        : input.todayIso;

  const elapsedDays = input.days.filter((d) => d.date <= referenceDate).length;

  const lensSummaries = {} as Record<AnnualHeatmapLens, AnnualLensSummary>;
  for (const option of ANNUAL_HEATMAP_LENSES) {
    lensSummaries[option.id] = computeLensSummary(
      input.days,
      option.id,
      referenceDate,
      isCurrentYear
    );
  }

  return {
    year: input.year,
    elapsedDays,
    goalsRhythm: computeAnnualGoalsRhythm(
      input.goals,
      input.year,
      input.todayIso
    ),
    annualLogPunctuality: computeAnnualLogFulfillment(
      input.annualCommitments,
      input.todayIso
    ),
    lensSummaries,
  };
}
