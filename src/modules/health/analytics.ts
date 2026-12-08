/**
 * Pure BI analytics engine for the Health module (/saude) — Phase 1 (Bloco 1.4).
 * Implements RN-25 (main sleep consolidation, fragmented nights, naps),
 * RN-26 (sleep wake-up date convention), RN-31 (fixed alert thresholds),
 * and single-source-of-truth unification with `bujo_days`.
 *
 * Pure TypeScript: safe to import from server and client components.
 */

import {
  BI_THRESHOLDS,
  DEFAULT_HEALTH_GOALS,
  type HealthGoals,
} from "@/core/bi/config";
import {
  addDays,
  countDaysInclusive,
  diffCalendarDays,
  endOfIsoWeek,
  enumerateDates,
  isWeekend,
  previousPeriod,
  resolvePeriod,
  startOfIsoWeek,
  weekdayIndex,
  type PeriodRange,
} from "@/core/bi/period";
import { mean, median, pct, round, stdDev } from "@/core/bi/statistics";
import { resolveHabitBoolean } from "@/modules/bujo/bujo-utils";
import {
  classifyExerciseCategory,
  formatExerciseTypeLabel,
} from "./health-sync";

export const DEFAULT_HEALTH_TIMEZONE = "America/Sao_Paulo";

export type HealthPeriodPreset = "7D" | "30D" | "90D" | "MONTH" | "YTD";

export const HEALTH_PERIOD_OPTIONS: Array<{
  preset: HealthPeriodPreset;
  shortLabel: string;
  label: string;
}> = [
  { preset: "7D", shortLabel: "7D", label: "Últimos 7 dias" },
  { preset: "30D", shortLabel: "30D", label: "Últimos 30 dias" },
  { preset: "90D", shortLabel: "90D", label: "Últimos 90 dias" },
  { preset: "MONTH", shortLabel: "Mês", label: "Mês atual" },
  { preset: "YTD", shortLabel: "YTD", label: "Ano até hoje" },
];

export interface HealthAnalyticsSleepRow {
  uid: string;
  date: string; // 'YYYY-MM-DD' wake-up date in America/Sao_Paulo
  startTime: string;
  endTime: string;
  durationMinutes: number;
  sleepScore: number | null;
  isManualOverride: boolean | number;
  notes?: string | null;
}

export interface HealthAnalyticsExerciseRow {
  uid: string;
  date: string; // 'YYYY-MM-DD' start date in America/Sao_Paulo
  exerciseType: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  caloriesKcal: number | null;
  distanceMeters: number | null;
  isManualOverride: boolean | number;
  notes?: string | null;
}

export interface HealthAnalyticsBujoDayRow {
  date: string;
  gymOverride: number | null;
  cardioOverride: number | null;
  vitamin: number | boolean;
  sleepMinutesOverride: number | null;
  sleepScoreOverride: number | null;
}

export interface HealthAnalyticsSyncLogRow {
  id: string;
  device: string;
  syncedAt: string;
  sleepsReceived: number;
  sleepsUpserted: number;
  exercisesReceived: number;
  exercisesUpserted: number;
  createdAt: string;
}

export interface HealthAnalyticsDataset {
  todayIso: string;
  nowIso: string;
  goals: HealthGoals;
  sleeps: HealthAnalyticsSleepRow[];
  exercises: HealthAnalyticsExerciseRow[];
  bujoDays: HealthAnalyticsBujoDayRow[];
  syncLogs: HealthAnalyticsSyncLogRow[];
}

export interface HealthAnalyticsInput {
  preset: HealthPeriodPreset;
  todayIso: string;
  nowIso: string;
  goals?: HealthGoals;
  sleeps: HealthAnalyticsSleepRow[];
  exercises: HealthAnalyticsExerciseRow[];
  bujoDays: HealthAnalyticsBujoDayRow[];
  syncLogs: HealthAnalyticsSyncLogRow[];
  timeZone?: string;
}

export interface LocalClock {
  hour: number;
  minute: number;
  minutesOfDay: number;
}

const MINUTES_PER_DAY = 1440;
const FRAGMENT_MAX_GAP_MINUTES = 90;
const FALLBACK_MIN_MAIN_SLEEP_MINUTES = 180;

/** Extracts local hour/minute/minutesOfDay in America/Sao_Paulo (or provided tz). */
export function getLocalClockMinutes(
  iso: string,
  timeZone: string = DEFAULT_HEALTH_TIMEZONE
): LocalClock | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const hourRaw = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
    const hour = ((hourRaw % 24) + 24) % 24;
    return { hour, minute, minutesOfDay: hour * 60 + minute };
  } catch {
    const hour = d.getUTCHours();
    const minute = d.getUTCMinutes();
    return { hour, minute, minutesOfDay: hour * 60 + minute };
  }
}

/** Formats minutes-of-day (0..1439, wrapping modulo 1440) as "HH:MM". */
export function formatClockMinutes(minutesOfDay: number | null): string {
  if (minutesOfDay == null || !Number.isFinite(minutesOfDay)) return "--:--";
  const wrapped =
    ((Math.round(minutesOfDay) % MINUTES_PER_DAY) + MINUTES_PER_DAY) %
    MINUTES_PER_DAY;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Parses "HH:MM" string into minutes of day (0..1439). */
export function parseClockMinutes(clockStr: string | null | undefined): number | null {
  if (!clockStr) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(clockStr.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

/**
 * Signed shortest circular difference (target - reference) in (-720, +720] minutes.
 * Positive means `target` is later on the clock than `reference` (handling midnight wrap).
 */
export function signedCircularDiffMinutes(
  target: number,
  reference: number
): number {
  const diff =
    (((target - reference) % MINUTES_PER_DAY) + MINUTES_PER_DAY) %
    MINUTES_PER_DAY;
  return diff > MINUTES_PER_DAY / 2 ? diff - MINUTES_PER_DAY : diff;
}

/** Circular mean of clock times in minutes-of-day [0, 1440). */
export function circularMeanMinutes(values: number[]): number | null {
  if (values.length === 0) return null;
  let sumSin = 0;
  let sumCos = 0;
  for (const m of values) {
    const rad = (m / MINUTES_PER_DAY) * 2 * Math.PI;
    sumSin += Math.sin(rad);
    sumCos += Math.cos(rad);
  }
  const mag = Math.hypot(sumSin, sumCos);
  if (mag < 1e-9) return null;
  let angle = Math.atan2(sumSin, sumCos);
  if (angle < 0) angle += 2 * Math.PI;
  return (angle / (2 * Math.PI)) * MINUTES_PER_DAY;
}

/**
 * Sample standard deviation of clock times in minutes, unwrapping around the
 * circular mean so midnight wrap-around (e.g., 23:30 and 00:30) yields ~42 min
 * instead of ~700 min.
 */
export function circularStdDevMinutes(values: number[]): number | null {
  if (values.length < 2) return null;
  const center = circularMeanMinutes(values);
  if (center == null) return null;
  const unwrapped = values.map((m) => signedCircularDiffMinutes(m, center));
  return stdDev(unwrapped);
}

/** RN-25: Night start window is 19:00 through 06:00 inclusive. */
export function isNightSleepStart(
  iso: string,
  timeZone: string = DEFAULT_HEALTH_TIMEZONE
): boolean {
  const clock = getLocalClockMinutes(iso, timeZone);
  if (!clock) return false;
  return clock.hour >= 19 || clock.hour < 6 || (clock.hour === 6 && clock.minute === 0);
}

/** RN-25: Nap is started between 06:01 and 18:59 local time AND < 180 minutes. */
export function isDaytimeNap(
  row: Pick<HealthAnalyticsSleepRow, "startTime" | "durationMinutes">,
  timeZone: string = DEFAULT_HEALTH_TIMEZONE
): boolean {
  if (row.durationMinutes >= FALLBACK_MIN_MAIN_SLEEP_MINUTES) return false;
  const clock = getLocalClockMinutes(row.startTime, timeZone);
  if (!clock) return false;
  const after0600 = clock.hour > 6 || (clock.hour === 6 && clock.minute >= 1);
  return after0600 && clock.hour < 19;
}

export interface ConsolidatedMainSleep {
  durationMinutes: number;
  sleepScore: number | null;
  startTime: string;
  endTime: string;
  windowMinutes: number;
  efficiencyPct: number | null;
  fragmentsCount: number;
  isManualOverride: boolean;
  bedtimeMinutes: number | null;
  waketimeMinutes: number | null;
  midpointMinutes: number | null;
  usedFallback: boolean;
  uids: string[];
}

export interface ConsolidatedDaySleep {
  date: string;
  mainSleep: ConsolidatedMainSleep | null;
  naps: HealthAnalyticsSleepRow[];
  napCount: number;
  napMinutes: number;
  total24hMinutes: number;
}

/**
 * RN-25 sleep consolidation for a single wake-up date:
 * 1. Night blocks (start 19:00–06:00) separated by gap <= 90 min merge into a single cluster.
 * 2. Largest night cluster becomes Main Sleep (sum durationMinutes, first startTime, last endTime).
 * 3. Fallback if no night blocks exist: largest record with durationMinutes >= 180 min.
 * 4. Daytime records (06:01–18:59 and < 180 min) are separated as Naps.
 * 5. Sleep efficiency = durationMinutes / (endTime - startTime).
 */
export function consolidateDaySleeps(
  rows: HealthAnalyticsSleepRow[],
  timeZone: string = DEFAULT_HEALTH_TIMEZONE
): ConsolidatedDaySleep | null {
  if (rows.length === 0) return null;

  const sorted = [...rows].sort((a, b) => {
    const diff = Date.parse(a.startTime) - Date.parse(b.startTime);
    return diff !== 0 ? diff : a.uid.localeCompare(b.uid);
  });

  const nightBlocks = sorted.filter((r) => isNightSleepStart(r.startTime, timeZone));

  interface Cluster {
    rows: HealthAnalyticsSleepRow[];
    durationMinutes: number;
    maxEndMs: number;
    maxEndTime: string;
  }

  const clusters: Cluster[] = [];
  for (const row of nightBlocks) {
    const startMs = Date.parse(row.startTime);
    const endMs = Date.parse(row.endTime);
    const safeDuration = Math.max(0, row.durationMinutes);
    const prev = clusters[clusters.length - 1];

    if (prev && Number.isFinite(startMs) && Number.isFinite(prev.maxEndMs)) {
      const gapMinutes = (startMs - prev.maxEndMs) / 60_000;
      if (gapMinutes <= FRAGMENT_MAX_GAP_MINUTES) {
        prev.rows.push(row);
        prev.durationMinutes += safeDuration;
        if (Number.isFinite(endMs) && endMs > prev.maxEndMs) {
          prev.maxEndMs = endMs;
          prev.maxEndTime = row.endTime;
        }
        continue;
      }
    }

    clusters.push({
      rows: [row],
      durationMinutes: safeDuration,
      maxEndMs: Number.isFinite(endMs) ? endMs : startMs,
      maxEndTime: row.endTime,
    });
  }

  let mainRows: HealthAnalyticsSleepRow[] = [];
  let usedFallback = false;

  if (clusters.length > 0) {
    let best = clusters[0];
    for (let i = 1; i < clusters.length; i++) {
      if (clusters[i].durationMinutes > best.durationMinutes) {
        best = clusters[i];
      }
    }
    mainRows = best.rows;
  } else {
    const eligible = sorted.filter(
      (r) => r.durationMinutes >= FALLBACK_MIN_MAIN_SLEEP_MINUTES
    );
    if (eligible.length > 0) {
      let best = eligible[0];
      for (let i = 1; i < eligible.length; i++) {
        if (eligible[i].durationMinutes > best.durationMinutes) {
          best = eligible[i];
        }
      }
      mainRows = [best];
      usedFallback = true;
    }
  }

  const mainUids = new Set(mainRows.map((r) => r.uid));
  const rest = sorted.filter((r) => !mainUids.has(r.uid));
  const naps = rest.filter((r) => isDaytimeNap(r, timeZone));
  const napMinutes = naps.reduce((acc, r) => acc + Math.max(0, r.durationMinutes), 0);

  let mainSleep: ConsolidatedMainSleep | null = null;
  if (mainRows.length > 0) {
    const startTime = mainRows[0].startTime;
    let endTime = mainRows[0].endTime;
    let maxEndMs = Date.parse(endTime);
    for (const r of mainRows) {
      const ms = Date.parse(r.endTime);
      if (Number.isFinite(ms) && (!Number.isFinite(maxEndMs) || ms > maxEndMs)) {
        maxEndMs = ms;
        endTime = r.endTime;
      }
    }
    const durationMinutes = mainRows.reduce(
      (acc, r) => acc + Math.max(0, r.durationMinutes),
      0
    );
    const startMs = Date.parse(startTime);
    const windowMinutes =
      Number.isFinite(startMs) && Number.isFinite(maxEndMs) && maxEndMs > startMs
        ? Math.round((maxEndMs - startMs) / 60_000)
        : 0;
    const efficiencyPct =
      windowMinutes > 0
        ? round(Math.min(100, (durationMinutes / windowMinutes) * 100), 1)
        : null;

    const scores = mainRows
      .map((r) => r.sleepScore)
      .filter((s): s is number => s != null && Number.isFinite(s));
    const sleepScore = scores.length > 0 ? Math.max(...scores) : null;

    const bedtimeMinutes =
      getLocalClockMinutes(startTime, timeZone)?.minutesOfDay ?? null;
    const waketimeMinutes =
      getLocalClockMinutes(endTime, timeZone)?.minutesOfDay ?? null;

    let midpointMinutes: number | null = null;
    if (Number.isFinite(startMs) && Number.isFinite(maxEndMs) && maxEndMs >= startMs) {
      const midIso = new Date(startMs + (maxEndMs - startMs) / 2).toISOString();
      midpointMinutes = getLocalClockMinutes(midIso, timeZone)?.minutesOfDay ?? null;
    }

    mainSleep = {
      durationMinutes,
      sleepScore,
      startTime,
      endTime,
      windowMinutes,
      efficiencyPct,
      fragmentsCount: mainRows.length,
      isManualOverride: mainRows.some((r) => Boolean(r.isManualOverride)),
      bedtimeMinutes,
      waketimeMinutes,
      midpointMinutes,
      usedFallback,
      uids: mainRows.map((r) => r.uid),
    };
  }

  const restMinutes = rest.reduce((acc, r) => acc + Math.max(0, r.durationMinutes), 0);
  const total24hMinutes = (mainSleep?.durationMinutes ?? 0) + restMinutes;

  return {
    date: sorted[0].date,
    mainSleep,
    naps,
    napCount: naps.length,
    napMinutes,
    total24hMinutes,
  };
}

export interface UnifiedHealthDay {
  date: string;
  weekdayIndex: number;
  isWeekend: boolean;
  // Sleep (resolved with bujo_days override)
  mainSleepMinutes: number | null;
  total24hSleepMinutes: number | null;
  napMinutes: number;
  napCount: number;
  sleepScore: number | null;
  efficiencyPct: number | null;
  fragmentsCount: number;
  bedtimeMinutes: number | null;
  waketimeMinutes: number | null;
  midpointMinutes: number | null;
  sleepSource: "sensor" | "manual" | "none";
  hasBujoSleepOverride: boolean;
  sleepOnGoal: boolean;
  scoreOnGoal: boolean;
  // Exercises & Habits (resolved with bujo_days override)
  didGym: boolean;
  gymSource: "auto" | "manual";
  didCardio: boolean;
  cardioSource: "auto" | "manual";
  vitamin: boolean;
  isActiveDay: boolean;
  exerciseCount: number;
  exerciseMinutes: number;
  caloriesKcal: number;
  distanceMeters: number;
  manualExerciseCount: number;
  habitsCount: number; // 0..4: sleepOnGoal + didGym + didCardio + vitamin
}

export interface ModalitySummary {
  type: string;
  label: string;
  category: "gym" | "cardio" | "other";
  count: number;
  totalMinutes: number;
  totalCalories: number;
  totalDistanceKm: number;
}

export interface HealthPeriodMetrics {
  range: PeriodRange;
  totalDays: number;
  // Sleep
  nightsWithSleep: number;
  avgSleepMinutes: number | null;
  medianSleepMinutes: number | null;
  avgSleepScore: number | null;
  medianSleepScore: number | null;
  avgTotal24hMinutes: number | null;
  totalNapMinutes: number;
  napCount: number;
  nightsOnDurationGoal: number;
  nightsOnScoreGoal: number;
  durationGoalPct: number | null;
  scoreGoalPct: number | null;
  // Habits & Workouts (unified)
  gymDays: number;
  cardioDays: number;
  vitaminDays: number;
  activeDays: number;
  gymPerWeek: number;
  cardioPerWeek: number;
  vitaminPerWeek: number;
  activeDaysPerWeek: number;
  // Raw exercise volume in window
  workoutCount: number;
  totalExerciseMinutes: number;
  totalCaloriesKcal: number;
  totalDistanceKm: number;
  modalities: ModalitySummary[];
}

export interface GoalProgressItem {
  id:
    | "sleepMinutes"
    | "sleepScore"
    | "gymPerWeek"
    | "cardioPerWeek"
    | "vitaminPerWeek"
    | "activeDaysPerWeek";
  label: string;
  unit: string;
  actual: number | null;
  target: number;
  pct: number;
  status: "met" | "close" | "behind" | "empty";
  formattedActual: string;
  formattedTarget: string;
}

export interface HealthPoPDeltas {
  avgSleepMinutes: number | null;
  avgSleepScore: number | null;
  gymPerWeek: number;
  cardioPerWeek: number;
  vitaminPerWeek: number;
  activeDaysPerWeek: number;
  workoutCount: number;
  exerciseMinutes: number;
  caloriesKcal: number;
  distanceKm: number;
}

export interface SleepSeriesPoint {
  date: string;
  mainMinutes: number | null;
  total24hMinutes: number | null;
  napMinutes: number;
  sleepScore: number | null;
  efficiencyPct: number | null;
  fragmentsCount: number;
  bedtimeMinutes: number | null;
  waketimeMinutes: number | null;
  sleepSource: "sensor" | "manual" | "none";
  ma7Minutes: number | null;
  ma30Minutes: number | null;
  ma7Score: number | null;
  ma30Score: number | null;
}

export interface BedtimeCutoffBucket {
  key: "before_23" | "23_to_00" | "after_00";
  label: string;
  nights: number;
  avgScore: number | null;
  medianScore: number | null;
  avgDurationMinutes: number | null;
}

export interface SleepCircadianAnalytics {
  series: SleepSeriesPoint[];
  weeklySleepDebt: {
    nightsEvaluated: number;
    netDebtMinutes: number; // positive = deficit, negative = surplus
    grossDebtMinutes: number; // sum of shortfalls only
    avgDailyDiffMinutes: number | null; // actual - goal
    severity: "ok" | "warning" | "critical" | "insufficient";
  };
  regularity: {
    sampleSize: number;
    avgBedtimeMinutes: number | null;
    avgBedtimeLabel: string;
    bedtimeStdDevMinutes: number | null;
    avgWaketimeMinutes: number | null;
    avgWaketimeLabel: string;
    waketimeStdDevMinutes: number | null;
    status: "ok" | "warning" | "critical" | "insufficient";
  };
  socialJetlag: {
    weekdayNights: number;
    weekendNights: number;
    weekdayMidpointMinutes: number | null;
    weekdayMidpointLabel: string;
    weekendMidpointMinutes: number | null;
    weekendMidpointLabel: string;
    deltaMinutes: number | null;
    signedDeltaMinutes: number | null;
    severity: "ok" | "warning" | "critical" | "insufficient";
  };
  efficiency: {
    sampleSize: number;
    avgEfficiencyPct: number | null;
    minEfficiencyPct: number | null;
    maxEfficiencyPct: number | null;
    fragmentedNightsCount: number;
  };
  bedtimeCutoffs: BedtimeCutoffBucket[];
  bedtimeTargetImpact: {
    targetLabel: string;
    beforeNights: number;
    beforeAvgScore: number | null;
    afterNights: number;
    afterAvgScore: number | null;
    scoreDelta: number | null; // beforeAvgScore - afterAvgScore
  };
}

export interface StreakStat {
  current: number;
  best: number;
}

export interface WeekdayHealthStat {
  weekdayIndex: number; // 0=Dom..6=Sáb
  label: string;
  days: number;
  avgSleepMinutes: number | null;
  avgSleepScore: number | null;
  activeRatePct: number | null;
  gymRatePct: number | null;
  cardioRatePct: number | null;
  vitaminRatePct: number | null;
}

export interface ConsistencyAnalytics {
  heatmapDays: UnifiedHealthDay[];
  streaks: {
    sleepOnGoal: StreakStat;
    gym: StreakStat;
    cardio: StreakStat;
    vitamin: StreakStat;
    activeDay: StreakStat;
  };
  perfectDaysCount: number;
  weekdayProfile: WeekdayHealthStat[];
}

export interface SyncReliabilityAnalytics {
  coverage: {
    totalDays: number;
    daysWithSleep: number;
    sleepCoveragePct: number;
    sensorSleepDays: number;
    manualSleepDays: number;
    blankSleepDays: number;
    blankDates: string[];
    sensorExerciseCount: number;
    manualExerciseCount: number;
    bujoGymOverrideDays: number;
    bujoCardioOverrideDays: number;
    bujoSleepOverrideDays: number;
  };
  syncHealth: {
    lastSyncAt: string | null;
    lastSyncDevice: string | null;
    hoursSinceLastSync: number | null;
    status: "ok" | "warning" | "critical";
    totalSyncs: number;
    emptySyncsCount: number;
    emptySyncsPct: number;
    consecutiveEmptySyncs: number;
    recentLogs: HealthAnalyticsSyncLogRow[];
  };
}

export interface HealthAlert {
  id: string;
  severity: "info" | "warning" | "critical";
  category: "sync" | "recovery" | "circadian" | "goals" | "debt" | "workload";
  title: string;
  detail: string;
  metric?: string;
}

export interface AcwrMetrics {
  available: boolean;
  historyDays: number;
  minHistoryDays: number;
  acuteLoad7d: number;
  chronicWeeklyLoad28d: number;
  ratio: number | null;
  status: "insufficient" | "underload" | "optimal" | "warning" | "risk";
  label: string;
}

export interface HealthAnalyticsReport {
  preset: HealthPeriodPreset;
  range: PeriodRange;
  previousRange: PeriodRange;
  goals: HealthGoals;
  current: HealthPeriodMetrics;
  previous: HealthPeriodMetrics;
  pop: HealthPoPDeltas;
  goalProgress: GoalProgressItem[];
  circadian: SleepCircadianAnalytics;
  consistency: ConsistencyAnalytics;
  reliability: SyncReliabilityAnalytics;
  acwr: AcwrMetrics;
  alerts: HealthAlert[];
}

const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

function formatMinutesCompact(min: number): string {
  const safe = Math.max(0, Math.round(min));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h <= 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h${String(m).padStart(2, "0")}`;
}

/** Computes current and best consecutive-day streaks up to `todayIso`. */
export function computeStreak(
  daysAsc: UnifiedHealthDay[],
  todayIso: string,
  predicate: (day: UnifiedHealthDay) => boolean
): StreakStat {
  const byDate = new Map(daysAsc.map((d) => [d.date, d]));
  let best = 0;
  let running = 0;

  for (const d of daysAsc) {
    if (d.date > todayIso) break;
    if (predicate(d)) {
      running += 1;
      if (running > best) best = running;
    } else {
      running = 0;
    }
  }

  // Current streak: start from today if completed, otherwise allow yesterday
  // so an unfinished current day does not prematurely reset an active streak.
  let current = 0;
  const todayDay = byDate.get(todayIso);
  let cursor =
    todayDay && predicate(todayDay) ? todayIso : addDays(todayIso, -1);

  while (true) {
    const rec = byDate.get(cursor);
    if (!rec || !predicate(rec)) break;
    current += 1;
    cursor = addDays(cursor, -1);
  }

  return { current, best };
}

function buildUnifiedDays(
  from: string,
  to: string,
  sleeps: HealthAnalyticsSleepRow[],
  exercises: HealthAnalyticsExerciseRow[],
  bujoDays: HealthAnalyticsBujoDayRow[],
  goals: HealthGoals,
  timeZone: string
): UnifiedHealthDay[] {
  const dates = enumerateDates(from, to);

  const sleepsByDate = new Map<string, HealthAnalyticsSleepRow[]>();
  for (const s of sleeps) {
    if (s.date < from || s.date > to) continue;
    const list = sleepsByDate.get(s.date) ?? [];
    list.push(s);
    sleepsByDate.set(s.date, list);
  }

  const exercisesByDate = new Map<string, HealthAnalyticsExerciseRow[]>();
  for (const ex of exercises) {
    if (ex.date < from || ex.date > to) continue;
    const list = exercisesByDate.get(ex.date) ?? [];
    list.push(ex);
    exercisesByDate.set(ex.date, list);
  }

  const bujoByDate = new Map<string, HealthAnalyticsBujoDayRow>();
  for (const b of bujoDays) {
    if (b.date < from || b.date > to) continue;
    bujoByDate.set(b.date, b);
  }

  return dates.map((date) => {
    const daySleeps = sleepsByDate.get(date) ?? [];
    const dayExercises = exercisesByDate.get(date) ?? [];
    const bujo = bujoByDate.get(date);

    const consolidated = consolidateDaySleeps(daySleeps, timeZone);
    const main = consolidated?.mainSleep ?? null;
    const hasBujoSleepOverride =
      bujo?.sleepMinutesOverride != null || bujo?.sleepScoreOverride != null;

    let mainSleepMinutes: number | null = main ? main.durationMinutes : null;
    let sleepScore: number | null = main ? main.sleepScore : null;
    let sleepSource: "sensor" | "manual" | "none" = main
      ? main.isManualOverride
        ? "manual"
        : "sensor"
      : "none";

    if (hasBujoSleepOverride && bujo) {
      if (bujo.sleepMinutesOverride != null) {
        mainSleepMinutes = Math.max(0, bujo.sleepMinutesOverride);
      }
      if (bujo.sleepScoreOverride != null) {
        sleepScore = bujo.sleepScoreOverride;
      }
      sleepSource = "manual";
    }

    const napMinutes = consolidated?.napMinutes ?? 0;
    const napCount = consolidated?.napCount ?? 0;
    const total24hSleepMinutes =
      mainSleepMinutes != null || napMinutes > 0
        ? (mainSleepMinutes ?? 0) +
          (hasBujoSleepOverride && bujo?.sleepMinutesOverride != null
            ? napMinutes
            : consolidated
              ? Math.max(0, consolidated.total24hMinutes - (main?.durationMinutes ?? 0))
              : 0)
        : null;

    let autoGym = false;
    let autoCardio = false;
    let exerciseMinutes = 0;
    let caloriesKcal = 0;
    let distanceMeters = 0;
    let manualExerciseCount = 0;

    for (const ex of dayExercises) {
      const cat = classifyExerciseCategory(ex.exerciseType);
      if (cat === "gym") autoGym = true;
      if (cat === "cardio") autoCardio = true;
      exerciseMinutes += Math.max(0, ex.durationMinutes);
      caloriesKcal += ex.caloriesKcal ?? 0;
      distanceMeters += ex.distanceMeters ?? 0;
      if (ex.isManualOverride) manualExerciseCount += 1;
    }

    const gymResolved = resolveHabitBoolean(bujo?.gymOverride, autoGym);
    const cardioResolved = resolveHabitBoolean(bujo?.cardioOverride, autoCardio);
    const vitamin = Boolean(bujo?.vitamin);
    const isActiveDay =
      gymResolved.value || cardioResolved.value || dayExercises.length > 0;

    const sleepOnGoal =
      mainSleepMinutes != null && mainSleepMinutes >= goals.sleepMinutes;
    const scoreOnGoal =
      sleepScore != null && sleepScore >= goals.sleepScore;

    const habitsCount =
      (sleepOnGoal ? 1 : 0) +
      (gymResolved.value ? 1 : 0) +
      (cardioResolved.value ? 1 : 0) +
      (vitamin ? 1 : 0);

    return {
      date,
      weekdayIndex: weekdayIndex(date),
      isWeekend: isWeekend(date),
      mainSleepMinutes,
      total24hSleepMinutes,
      napMinutes,
      napCount,
      sleepScore,
      efficiencyPct: main?.efficiencyPct ?? null,
      fragmentsCount: main?.fragmentsCount ?? 0,
      bedtimeMinutes: main?.bedtimeMinutes ?? null,
      waketimeMinutes: main?.waketimeMinutes ?? null,
      midpointMinutes: main?.midpointMinutes ?? null,
      sleepSource,
      hasBujoSleepOverride,
      sleepOnGoal,
      scoreOnGoal,
      didGym: gymResolved.value,
      gymSource: gymResolved.source,
      didCardio: cardioResolved.value,
      cardioSource: cardioResolved.source,
      vitamin,
      isActiveDay,
      exerciseCount: dayExercises.length,
      exerciseMinutes,
      caloriesKcal: round(caloriesKcal, 1),
      distanceMeters: round(distanceMeters, 1),
      manualExerciseCount,
      habitsCount,
    };
  });
}

function summarizePeriod(
  range: PeriodRange,
  days: UnifiedHealthDay[],
  exercises: HealthAnalyticsExerciseRow[]
): HealthPeriodMetrics {
  const totalDays = Math.max(1, countDaysInclusive(range.from, range.to));
  const weeks = totalDays / 7;

  const sleepDurations = days
    .map((d) => d.mainSleepMinutes)
    .filter((v): v is number => v != null);
  const sleepScores = days
    .map((d) => d.sleepScore)
    .filter((v): v is number => v != null);
  const total24hValues = days
    .map((d) => d.total24hSleepMinutes)
    .filter((v): v is number => v != null);

  const nightsOnDurationGoal = days.filter((d) => d.sleepOnGoal).length;
  const nightsOnScoreGoal = days.filter((d) => d.scoreOnGoal).length;
  const totalNapMinutes = days.reduce((acc, d) => acc + d.napMinutes, 0);
  const napCount = days.reduce((acc, d) => acc + d.napCount, 0);

  const gymDays = days.filter((d) => d.didGym).length;
  const cardioDays = days.filter((d) => d.didCardio).length;
  const vitaminDays = days.filter((d) => d.vitamin).length;
  const activeDays = days.filter((d) => d.isActiveDay).length;

  const windowExercises = exercises.filter(
    (ex) => ex.date >= range.from && ex.date <= range.to
  );

  const modalityMap = new Map<string, ModalitySummary>();
  let totalExerciseMinutes = 0;
  let totalCaloriesKcal = 0;
  let totalDistanceMeters = 0;

  for (const ex of windowExercises) {
    const key = (ex.exerciseType || "OTHER").trim().toUpperCase();
    const existing = modalityMap.get(key) ?? {
      type: key,
      label: formatExerciseTypeLabel(key),
      category: classifyExerciseCategory(key),
      count: 0,
      totalMinutes: 0,
      totalCalories: 0,
      totalDistanceKm: 0,
    };
    const mins = Math.max(0, ex.durationMinutes);
    const kcal = ex.caloriesKcal ?? 0;
    const dist = ex.distanceMeters ?? 0;

    existing.count += 1;
    existing.totalMinutes += mins;
    existing.totalCalories += kcal;
    existing.totalDistanceKm += dist / 1000;
    modalityMap.set(key, existing);

    totalExerciseMinutes += mins;
    totalCaloriesKcal += kcal;
    totalDistanceMeters += dist;
  }

  const modalities = Array.from(modalityMap.values())
    .map((m) => ({
      ...m,
      totalCalories: Math.round(m.totalCalories),
      totalDistanceKm: round(m.totalDistanceKm, 2),
    }))
    .sort((a, b) => b.totalMinutes - a.totalMinutes);

  const avgSleep = mean(sleepDurations);
  const medSleep = median(sleepDurations);
  const avgScore = mean(sleepScores);
  const medScore = median(sleepScores);
  const avg24h = mean(total24hValues);

  return {
    range,
    totalDays,
    nightsWithSleep: sleepDurations.length,
    avgSleepMinutes: avgSleep != null ? Math.round(avgSleep) : null,
    medianSleepMinutes: medSleep != null ? Math.round(medSleep) : null,
    avgSleepScore: avgScore != null ? round(avgScore, 1) : null,
    medianSleepScore: medScore != null ? round(medScore, 1) : null,
    avgTotal24hMinutes: avg24h != null ? Math.round(avg24h) : null,
    totalNapMinutes,
    napCount,
    nightsOnDurationGoal,
    nightsOnScoreGoal,
    durationGoalPct: pct(nightsOnDurationGoal, sleepDurations.length),
    scoreGoalPct: pct(nightsOnScoreGoal, sleepScores.length),
    gymDays,
    cardioDays,
    vitaminDays,
    activeDays,
    gymPerWeek: round(gymDays / weeks, 1),
    cardioPerWeek: round(cardioDays / weeks, 1),
    vitaminPerWeek: round(vitaminDays / weeks, 1),
    activeDaysPerWeek: round(activeDays / weeks, 1),
    workoutCount: windowExercises.length,
    totalExerciseMinutes,
    totalCaloriesKcal: Math.round(totalCaloriesKcal),
    totalDistanceKm: round(totalDistanceMeters / 1000, 2),
    modalities,
  };
}

function buildGoalProgress(
  metrics: HealthPeriodMetrics,
  goals: HealthGoals
): GoalProgressItem[] {
  const classify = (actual: number | null, target: number): {
    pctVal: number;
    status: "met" | "close" | "behind" | "empty";
  } => {
    if (actual == null) return { pctVal: 0, status: "empty" };
    if (target <= 0) return { pctVal: 100, status: "met" };
    const ratio = Math.round((actual / target) * 100);
    if (ratio >= 100) return { pctVal: Math.min(130, ratio), status: "met" };
    if (ratio >= 80) return { pctVal: ratio, status: "close" };
    return { pctVal: ratio, status: "behind" };
  };

  const items: GoalProgressItem[] = [];

  const sleepStatus = classify(metrics.avgSleepMinutes, goals.sleepMinutes);
  items.push({
    id: "sleepMinutes",
    label: "Sono Principal",
    unit: "min/noite",
    actual: metrics.avgSleepMinutes,
    target: goals.sleepMinutes,
    pct: sleepStatus.pctVal,
    status: sleepStatus.status,
    formattedActual:
      metrics.avgSleepMinutes != null
        ? formatMinutesCompact(metrics.avgSleepMinutes)
        : "--",
    formattedTarget: formatMinutesCompact(goals.sleepMinutes),
  });

  const scoreStatus = classify(metrics.avgSleepScore, goals.sleepScore);
  items.push({
    id: "sleepScore",
    label: "Sleep Score",
    unit: "pts",
    actual: metrics.avgSleepScore,
    target: goals.sleepScore,
    pct: scoreStatus.pctVal,
    status: scoreStatus.status,
    formattedActual:
      metrics.avgSleepScore != null ? `${metrics.avgSleepScore}` : "--",
    formattedTarget: `≥ ${goals.sleepScore}`,
  });

  const gymStatus = classify(metrics.gymPerWeek, goals.gymPerWeek);
  items.push({
    id: "gymPerWeek",
    label: "Musculação",
    unit: "x/sem",
    actual: metrics.gymPerWeek,
    target: goals.gymPerWeek,
    pct: gymStatus.pctVal,
    status: gymStatus.status,
    formattedActual: `${metrics.gymPerWeek.toFixed(1)}x/sem`,
    formattedTarget: `${goals.gymPerWeek}x/sem`,
  });

  const cardioStatus = classify(metrics.cardioPerWeek, goals.cardioPerWeek);
  items.push({
    id: "cardioPerWeek",
    label: "Cardio",
    unit: "x/sem",
    actual: metrics.cardioPerWeek,
    target: goals.cardioPerWeek,
    pct: cardioStatus.pctVal,
    status: cardioStatus.status,
    formattedActual: `${metrics.cardioPerWeek.toFixed(1)}x/sem`,
    formattedTarget: `${goals.cardioPerWeek}x/sem`,
  });

  const vitStatus = classify(metrics.vitaminPerWeek, goals.vitaminPerWeek);
  items.push({
    id: "vitaminPerWeek",
    label: "Vitamina",
    unit: "x/sem",
    actual: metrics.vitaminPerWeek,
    target: goals.vitaminPerWeek,
    pct: vitStatus.pctVal,
    status: vitStatus.status,
    formattedActual: `${metrics.vitaminPerWeek.toFixed(1)}x/sem`,
    formattedTarget: `${goals.vitaminPerWeek}x/sem`,
  });

  const activeStatus = classify(
    metrics.activeDaysPerWeek,
    goals.activeDaysPerWeek
  );
  items.push({
    id: "activeDaysPerWeek",
    label: "Dias Ativos",
    unit: "d/sem",
    actual: metrics.activeDaysPerWeek,
    target: goals.activeDaysPerWeek,
    pct: activeStatus.pctVal,
    status: activeStatus.status,
    formattedActual: `${metrics.activeDaysPerWeek.toFixed(1)}d/sem`,
    formattedTarget: `${goals.activeDaysPerWeek}d/sem`,
  });

  return items;
}

function computeCircadianAnalytics(
  allDaysAsc: UnifiedHealthDay[],
  windowDays: UnifiedHealthDay[],
  goals: HealthGoals
): SleepCircadianAnalytics {
  const indexByDate = new Map(allDaysAsc.map((d, idx) => [d.date, idx]));

  const trailingAvg = (
    endIdx: number,
    span: number,
    pick: (d: UnifiedHealthDay) => number | null
  ): number | null => {
    const startIdx = Math.max(0, endIdx - span + 1);
    const vals: number[] = [];
    for (let i = startIdx; i <= endIdx; i++) {
      const v = pick(allDaysAsc[i]);
      if (v != null) vals.push(v);
    }
    if (vals.length === 0) return null;
    return round((mean(vals) as number), 1);
  };

  const series: SleepSeriesPoint[] = windowDays.map((d) => {
    const idx = indexByDate.get(d.date) ?? -1;
    const ma7Min = idx >= 0 ? trailingAvg(idx, 7, (x) => x.mainSleepMinutes) : null;
    const ma30Min = idx >= 0 ? trailingAvg(idx, 30, (x) => x.mainSleepMinutes) : null;
    const ma7Sc = idx >= 0 ? trailingAvg(idx, 7, (x) => x.sleepScore) : null;
    const ma30Sc = idx >= 0 ? trailingAvg(idx, 30, (x) => x.sleepScore) : null;
    return {
      date: d.date,
      mainMinutes: d.mainSleepMinutes,
      total24hMinutes: d.total24hSleepMinutes,
      napMinutes: d.napMinutes,
      sleepScore: d.sleepScore,
      efficiencyPct: d.efficiencyPct,
      fragmentsCount: d.fragmentsCount,
      bedtimeMinutes: d.bedtimeMinutes,
      waketimeMinutes: d.waketimeMinutes,
      sleepSource: d.sleepSource,
      ma7Minutes: ma7Min != null ? Math.round(ma7Min) : null,
      ma30Minutes: ma30Min != null ? Math.round(ma30Min) : null,
      ma7Score: ma7Sc,
      ma30Score: ma30Sc,
    };
  });

  // Weekly sleep debt: trailing 7 days ending on the window's last day
  const lastDate = windowDays[windowDays.length - 1]?.date;
  const lastIdx = lastDate != null ? (indexByDate.get(lastDate) ?? -1) : -1;
  const trailing7 =
    lastIdx >= 0
      ? allDaysAsc.slice(Math.max(0, lastIdx - 6), lastIdx + 1)
      : windowDays.slice(-7);
  const sleepNights7 = trailing7.filter((d) => d.mainSleepMinutes != null);
  let netDebtMinutes = 0;
  let grossDebtMinutes = 0;
  for (const d of sleepNights7) {
    const diff = goals.sleepMinutes - (d.mainSleepMinutes as number);
    netDebtMinutes += diff;
    if (diff > 0) grossDebtMinutes += diff;
  }
  const avgDailyDiffMinutes =
    sleepNights7.length > 0
      ? Math.round(-netDebtMinutes / sleepNights7.length)
      : null;

  let debtSeverity: "ok" | "warning" | "critical" | "insufficient" = "ok";
  if (sleepNights7.length === 0) debtSeverity = "insufficient";
  else if (netDebtMinutes >= 240) debtSeverity = "critical";
  else if (netDebtMinutes >= 120) debtSeverity = "warning";

  // Circadian regularity (main sleep timestamps only)
  const bedtimes = windowDays
    .map((d) => d.bedtimeMinutes)
    .filter((v): v is number => v != null);
  const waketimes = windowDays
    .map((d) => d.waketimeMinutes)
    .filter((v): v is number => v != null);

  const avgBed = circularMeanMinutes(bedtimes);
  const sdBed = circularStdDevMinutes(bedtimes);
  const avgWake = circularMeanMinutes(waketimes);
  const sdWake = circularStdDevMinutes(waketimes);

  let regStatus: "ok" | "warning" | "critical" | "insufficient" = "insufficient";
  if (sdBed != null || sdWake != null) {
    const worstSd = Math.max(sdBed ?? 0, sdWake ?? 0);
    if (worstSd > 60) regStatus = "critical";
    else if (worstSd > 30) regStatus = "warning";
    else regStatus = "ok";
  }

  // Social Jetlag (weekday wake-up Mon-Fri vs weekend wake-up Sat-Sun)
  const weekdayMids = windowDays
    .filter((d) => !d.isWeekend && d.midpointMinutes != null)
    .map((d) => d.midpointMinutes as number);
  const weekendMids = windowDays
    .filter((d) => d.isWeekend && d.midpointMinutes != null)
    .map((d) => d.midpointMinutes as number);

  const wdMid = circularMeanMinutes(weekdayMids);
  const weMid = circularMeanMinutes(weekendMids);

  let jetlagSigned: number | null = null;
  let jetlagAbs: number | null = null;
  let jetlagSeverity: "ok" | "warning" | "critical" | "insufficient" = "insufficient";

  if (wdMid != null && weMid != null) {
    jetlagSigned = Math.round(signedCircularDiffMinutes(weMid, wdMid));
    jetlagAbs = Math.abs(jetlagSigned);
    if (jetlagAbs > BI_THRESHOLDS.socialJetlagAlertMin) {
      jetlagSeverity = "critical";
    } else if (jetlagAbs > BI_THRESHOLDS.socialJetlagWarnMin) {
      jetlagSeverity = "warning";
    } else {
      jetlagSeverity = "ok";
    }
  }

  // Sleep Efficiency
  const effValues = windowDays
    .map((d) => d.efficiencyPct)
    .filter((v): v is number => v != null);
  const fragmentedNightsCount = windowDays.filter(
    (d) => d.fragmentsCount > 1
  ).length;

  // Bedtime Cutoffs (<23h, 23h-00h, >00h)
  const bucketMap: Record<
    "before_23" | "23_to_00" | "after_00",
    { scores: number[]; durations: number[]; count: number }
  > = {
    before_23: { scores: [], durations: [], count: 0 },
    "23_to_00": { scores: [], durations: [], count: 0 },
    after_00: { scores: [], durations: [], count: 0 },
  };

  const targetClockMin = parseClockMinutes(goals.bedtimeTarget) ?? 23 * 60;
  // Center bedtime around 18:00 (1080) so 19:00..23:59 -> 1140..1439, 00:00..11:59 -> 1440..2159
  const unwrapBedtime = (m: number) => (m < 720 ? m + MINUTES_PER_DAY : m);
  const unwrappedTarget = unwrapBedtime(targetClockMin);

  const beforeTargetScores: number[] = [];
  const afterTargetScores: number[] = [];
  let beforeTargetCount = 0;
  let afterTargetCount = 0;

  for (const d of windowDays) {
    if (d.bedtimeMinutes == null) continue;
    const h = Math.floor(d.bedtimeMinutes / 60);
    let key: "before_23" | "23_to_00" | "after_00";
    if (h >= 19 && h < 23) key = "before_23";
    else if (h === 23) key = "23_to_00";
    else key = "after_00";

    bucketMap[key].count += 1;
    if (d.sleepScore != null) bucketMap[key].scores.push(d.sleepScore);
    if (d.mainSleepMinutes != null) {
      bucketMap[key].durations.push(d.mainSleepMinutes);
    }

    const unwrapped = unwrapBedtime(d.bedtimeMinutes);
    if (unwrapped <= unwrappedTarget) {
      beforeTargetCount += 1;
      if (d.sleepScore != null) beforeTargetScores.push(d.sleepScore);
    } else {
      afterTargetCount += 1;
      if (d.sleepScore != null) afterTargetScores.push(d.sleepScore);
    }
  }

  const bedtimeCutoffs: BedtimeCutoffBucket[] = (
    [
      { key: "before_23", label: "Antes das 23h" },
      { key: "23_to_00", label: "23h – 00h" },
      { key: "after_00", label: "Após 00h" },
    ] as const
  ).map(({ key, label }) => {
    const b = bucketMap[key];
    const avgSc = mean(b.scores);
    const medSc = median(b.scores);
    const avgDur = mean(b.durations);
    return {
      key,
      label,
      nights: b.count,
      avgScore: avgSc != null ? round(avgSc, 1) : null,
      medianScore: medSc != null ? round(medSc, 1) : null,
      avgDurationMinutes: avgDur != null ? Math.round(avgDur) : null,
    };
  });

  const beforeAvg = mean(beforeTargetScores);
  const afterAvg = mean(afterTargetScores);

  return {
    series,
    weeklySleepDebt: {
      nightsEvaluated: sleepNights7.length,
      netDebtMinutes: Math.round(netDebtMinutes),
      grossDebtMinutes: Math.round(grossDebtMinutes),
      avgDailyDiffMinutes,
      severity: debtSeverity,
    },
    regularity: {
      sampleSize: Math.max(bedtimes.length, waketimes.length),
      avgBedtimeMinutes: avgBed != null ? Math.round(avgBed) : null,
      avgBedtimeLabel: formatClockMinutes(avgBed),
      bedtimeStdDevMinutes: sdBed != null ? Math.round(sdBed) : null,
      avgWaketimeMinutes: avgWake != null ? Math.round(avgWake) : null,
      avgWaketimeLabel: formatClockMinutes(avgWake),
      waketimeStdDevMinutes: sdWake != null ? Math.round(sdWake) : null,
      status: regStatus,
    },
    socialJetlag: {
      weekdayNights: weekdayMids.length,
      weekendNights: weekendMids.length,
      weekdayMidpointMinutes: wdMid != null ? Math.round(wdMid) : null,
      weekdayMidpointLabel: formatClockMinutes(wdMid),
      weekendMidpointMinutes: weMid != null ? Math.round(weMid) : null,
      weekendMidpointLabel: formatClockMinutes(weMid),
      deltaMinutes: jetlagAbs,
      signedDeltaMinutes: jetlagSigned,
      severity: jetlagSeverity,
    },
    efficiency: {
      sampleSize: effValues.length,
      avgEfficiencyPct: effValues.length > 0 ? round(mean(effValues) as number, 1) : null,
      minEfficiencyPct: effValues.length > 0 ? Math.min(...effValues) : null,
      maxEfficiencyPct: effValues.length > 0 ? Math.max(...effValues) : null,
      fragmentedNightsCount,
    },
    bedtimeCutoffs,
    bedtimeTargetImpact: {
      targetLabel: goals.bedtimeTarget,
      beforeNights: beforeTargetCount,
      beforeAvgScore: beforeAvg != null ? round(beforeAvg, 1) : null,
      afterNights: afterTargetCount,
      afterAvgScore: afterAvg != null ? round(afterAvg, 1) : null,
      scoreDelta:
        beforeAvg != null && afterAvg != null
          ? round(beforeAvg - afterAvg, 1)
          : null,
    },
  };
}

function computeConsistencyAnalytics(
  allDaysAsc: UnifiedHealthDay[],
  windowDays: UnifiedHealthDay[],
  todayIso: string
): ConsistencyAnalytics {
  const streaks = {
    sleepOnGoal: computeStreak(allDaysAsc, todayIso, (d) => d.sleepOnGoal),
    gym: computeStreak(allDaysAsc, todayIso, (d) => d.didGym),
    cardio: computeStreak(allDaysAsc, todayIso, (d) => d.didCardio),
    vitamin: computeStreak(allDaysAsc, todayIso, (d) => d.vitamin),
    activeDay: computeStreak(allDaysAsc, todayIso, (d) => d.isActiveDay),
  };

  const perfectDaysCount = windowDays.filter(
    (d) => d.sleepOnGoal && d.vitamin && d.isActiveDay
  ).length;

  const weekdayBuckets = Array.from({ length: 7 }, (_, i) => ({
    weekdayIndex: i,
    days: [] as UnifiedHealthDay[],
  }));
  for (const d of windowDays) {
    weekdayBuckets[d.weekdayIndex]?.days.push(d);
  }

  // Order Mon..Sun for ergonomic display
  const orderedIndices = [1, 2, 3, 4, 5, 6, 0];
  const weekdayProfile: WeekdayHealthStat[] = orderedIndices.map((idx) => {
    const bucket = weekdayBuckets[idx].days;
    const sleepVals = bucket
      .map((d) => d.mainSleepMinutes)
      .filter((v): v is number => v != null);
    const scoreVals = bucket
      .map((d) => d.sleepScore)
      .filter((v): v is number => v != null);
    const avgDur = mean(sleepVals);
    const avgSc = mean(scoreVals);
    return {
      weekdayIndex: idx,
      label: WEEKDAY_LABELS[idx],
      days: bucket.length,
      avgSleepMinutes: avgDur != null ? Math.round(avgDur) : null,
      avgSleepScore: avgSc != null ? round(avgSc, 1) : null,
      activeRatePct: pct(bucket.filter((d) => d.isActiveDay).length, bucket.length),
      gymRatePct: pct(bucket.filter((d) => d.didGym).length, bucket.length),
      cardioRatePct: pct(bucket.filter((d) => d.didCardio).length, bucket.length),
      vitaminRatePct: pct(bucket.filter((d) => d.vitamin).length, bucket.length),
    };
  });

  return {
    heatmapDays: windowDays,
    streaks,
    perfectDaysCount,
    weekdayProfile,
  };
}

function computeSyncReliability(
  windowDays: UnifiedHealthDay[],
  windowExercises: HealthAnalyticsExerciseRow[],
  bujoDaysInWindow: HealthAnalyticsBujoDayRow[],
  syncLogs: HealthAnalyticsSyncLogRow[],
  nowIso: string
): SyncReliabilityAnalytics {
  const totalDays = windowDays.length;
  const sensorSleepDays = windowDays.filter((d) => d.sleepSource === "sensor").length;
  const manualSleepDays = windowDays.filter((d) => d.sleepSource === "manual").length;
  const blankDays = windowDays.filter((d) => d.sleepSource === "none");
  const daysWithSleep = sensorSleepDays + manualSleepDays;

  const manualExerciseCount = windowExercises.filter((e) =>
    Boolean(e.isManualOverride)
  ).length;
  const sensorExerciseCount = windowExercises.length - manualExerciseCount;

  const bujoGymOverrideDays = bujoDaysInWindow.filter(
    (b) => b.gymOverride != null
  ).length;
  const bujoCardioOverrideDays = bujoDaysInWindow.filter(
    (b) => b.cardioOverride != null
  ).length;
  const bujoSleepOverrideDays = bujoDaysInWindow.filter(
    (b) => b.sleepMinutesOverride != null || b.sleepScoreOverride != null
  ).length;

  // Sort sync logs newest first by syncedAt (fallback createdAt)
  const sortedLogs = [...syncLogs].sort((a, b) => {
    const da = Date.parse(a.syncedAt || a.createdAt);
    const db = Date.parse(b.syncedAt || b.createdAt);
    return (Number.isFinite(db) ? db : 0) - (Number.isFinite(da) ? da : 0);
  });

  const latest = sortedLogs[0] ?? null;
  let hoursSinceLastSync: number | null = null;
  if (latest) {
    const syncMs = Date.parse(latest.syncedAt || latest.createdAt);
    const nowMs = Date.parse(nowIso);
    if (Number.isFinite(syncMs) && Number.isFinite(nowMs)) {
      hoursSinceLastSync = Math.max(0, round((nowMs - syncMs) / 3_600_000, 1));
    }
  }

  let status: "ok" | "warning" | "critical" = "ok";
  if (
    hoursSinceLastSync == null ||
    hoursSinceLastSync > BI_THRESHOLDS.syncCriticalHours
  ) {
    status = "critical";
  } else if (hoursSinceLastSync > BI_THRESHOLDS.syncWarnHours) {
    status = "warning";
  }

  const isEmptyLog = (l: HealthAnalyticsSyncLogRow) =>
    l.sleepsReceived === 0 && l.exercisesReceived === 0;

  const emptySyncsCount = sortedLogs.filter(isEmptyLog).length;
  let consecutiveEmptySyncs = 0;
  for (const log of sortedLogs) {
    if (isEmptyLog(log)) consecutiveEmptySyncs += 1;
    else break;
  }

  return {
    coverage: {
      totalDays,
      daysWithSleep,
      sleepCoveragePct: pct(daysWithSleep, totalDays) ?? 0,
      sensorSleepDays,
      manualSleepDays,
      blankSleepDays: blankDays.length,
      blankDates: blankDays.map((d) => d.date).reverse(),
      sensorExerciseCount,
      manualExerciseCount,
      bujoGymOverrideDays,
      bujoCardioOverrideDays,
      bujoSleepOverrideDays,
    },
    syncHealth: {
      lastSyncAt: latest?.syncedAt ?? null,
      lastSyncDevice: latest?.device ?? null,
      hoursSinceLastSync,
      status,
      totalSyncs: sortedLogs.length,
      emptySyncsCount,
      emptySyncsPct: pct(emptySyncsCount, sortedLogs.length) ?? 0,
      consecutiveEmptySyncs,
      recentLogs: sortedLogs.slice(0, 15),
    },
  };
}

/**
 * RN-31 Exercise intensity weight for ACWR:
 * 1.4x high intensity (running/HIIT/cycling/swimming/sports),
 * 1.0x moderate/strength (gym/weight training/functional/other),
 * 0.5x light (walking/yoga/stretching/hiking).
 */
export function getExerciseIntensityWeight(exerciseType: string): number {
  const norm = (exerciseType || "").trim().toUpperCase();
  if (
    norm.includes("WALK") ||
    norm.includes("CAMINH") ||
    norm.includes("YOGA") ||
    norm.includes("STRETCH") ||
    norm.includes("ALONG") ||
    norm.includes("HIKE") ||
    norm.includes("HIKING") ||
    norm.includes("TRILHA")
  ) {
    return 0.5;
  }
  if (
    norm.includes("RUN") ||
    norm.includes("CORR") ||
    norm.includes("HIIT") ||
    norm.includes("CROSS") ||
    norm.includes("CYCL") ||
    norm.includes("BIKING") ||
    norm.includes("BIKE") ||
    norm.includes("SPIN") ||
    norm.includes("SWIM") ||
    norm.includes("NATA") ||
    norm.includes("SOCCER") ||
    norm.includes("FUTEB") ||
    norm.includes("TENNIS") ||
    norm.includes("BASKET") ||
    norm.includes("JUMP")
  ) {
    return 1.4;
  }
  return 1.0;
}

/**
 * RN-31 ACWR (Acute:Chronic Workload Ratio):
 * Requires >= 21 days of observed exercise history.
 * Acute = trailing 7d weighted minutes; Chronic = trailing 28d weekly avg.
 * Thresholds: > 1.3 attention (warning), > 1.5 injury/fatigue risk (risk).
 */
export function computeAcwr(
  exercises: HealthAnalyticsExerciseRow[],
  todayIso: string
): AcwrMetrics {
  const valid = exercises.filter(
    (e) => e.date <= todayIso && e.durationMinutes > 0
  );
  const minHistoryDays = BI_THRESHOLDS.acwrMinHistoryDays;

  if (valid.length === 0) {
    return {
      available: false,
      historyDays: 0,
      minHistoryDays,
      acuteLoad7d: 0,
      chronicWeeklyLoad28d: 0,
      ratio: null,
      status: "insufficient",
      label: `Requer ≥ ${minHistoryDays}d de histórico`,
    };
  }

  let earliest = valid[0].date;
  for (const e of valid) {
    if (e.date < earliest) earliest = e.date;
  }
  const historyDays = Math.max(1, diffCalendarDays(earliest, todayIso) + 1);

  const acuteFrom = addDays(todayIso, -6);
  const chronicFrom = addDays(todayIso, -27);
  let acuteLoad = 0;
  let chronicTotal = 0;

  for (const e of valid) {
    if (e.date < chronicFrom || e.date > todayIso) continue;
    const weighted = e.durationMinutes * getExerciseIntensityWeight(e.exerciseType);
    chronicTotal += weighted;
    if (e.date >= acuteFrom) acuteLoad += weighted;
  }

  const chronicSpanWeeks = Math.min(28, Math.max(7, historyDays)) / 7;
  const chronicWeekly = chronicTotal / chronicSpanWeeks;

  if (historyDays < minHistoryDays || chronicWeekly <= 0) {
    return {
      available: false,
      historyDays,
      minHistoryDays,
      acuteLoad7d: round(acuteLoad, 1),
      chronicWeeklyLoad28d: round(chronicWeekly, 1),
      ratio: null,
      status: "insufficient",
      label:
        historyDays < minHistoryDays
          ? `Coletando (${historyDays}/${minHistoryDays}d de histórico)`
          : "Sem carga crônica nos últimos 28d",
    };
  }

  const ratio = round(acuteLoad / chronicWeekly, 2);
  let status: AcwrMetrics["status"] = "optimal";
  let label = "Zona ótima (0,8–1,3)";
  if (ratio > BI_THRESHOLDS.acwrRisk) {
    status = "risk";
    label = "Risco de sobrecarga (> 1,5)";
  } else if (ratio > BI_THRESHOLDS.acwrWarn) {
    status = "warning";
    label = "Atenção: pico de carga (> 1,3)";
  } else if (ratio < 0.8) {
    status = "underload";
    label = "Destreino / recuperação (< 0,8)";
  }

  return {
    available: true,
    historyDays,
    minHistoryDays,
    acuteLoad7d: round(acuteLoad, 1),
    chronicWeeklyLoad28d: round(chronicWeekly, 1),
    ratio,
    status,
    label,
  };
}

function computePreventiveAlerts(
  allDaysAsc: UnifiedHealthDay[],
  circadian: SleepCircadianAnalytics,
  reliability: SyncReliabilityAnalytics,
  acwr: AcwrMetrics,
  goals: HealthGoals,
  todayIso: string
): HealthAlert[] {
  const alerts: HealthAlert[] = [];

  // 1. Sync observability alerts (RN-31: >24h warn, >36h critical)
  const { hoursSinceLastSync, status, consecutiveEmptySyncs } =
    reliability.syncHealth;
  if (hoursSinceLastSync == null) {
    alerts.push({
      id: "sync-missing",
      severity: "critical",
      category: "sync",
      title: "Nenhuma sincronização do Samsung Health registrada",
      detail:
        "Configure o app HealthSync no celular para manter os indicadores de sono e treinos atualizados.",
    });
  } else if (status === "critical") {
    alerts.push({
      id: "sync-critical",
      severity: "critical",
      category: "sync",
      title: `Sync Samsung Health atrasado (${hoursSinceLastSync}h)`,
      detail: `Último envio há mais de ${BI_THRESHOLDS.syncCriticalHours}h. Verifique bateria irrestrita e WorkManager no celular.`,
      metric: `${hoursSinceLastSync}h`,
    });
  } else if (status === "warning") {
    alerts.push({
      id: "sync-warning",
      severity: "warning",
      category: "sync",
      title: `Sync Samsung Health sem envio há ${hoursSinceLastSync}h`,
      detail: `Acima do limiar de ${BI_THRESHOLDS.syncWarnHours}h. Abra o app HealthSync para confirmar a coleta.`,
      metric: `${hoursSinceLastSync}h`,
    });
  }

  if (consecutiveEmptySyncs >= 3) {
    alerts.push({
      id: "sync-empty-streak",
      severity: "warning",
      category: "sync",
      title: `${consecutiveEmptySyncs} syncs consecutivos vieram vazios`,
      detail:
        "O app está comunicando com o servidor, mas sem novos registros de sono ou exercício. Confira permissões no Samsung Health.",
      metric: `${consecutiveEmptySyncs}x`,
    });
  }

  // 2. Recovery drop alert (RN-31: >10 pts below 30d mean for 3+ nights)
  const baseline30Start = addDays(todayIso, -29);
  const recent7Start = addDays(todayIso, -6);
  const baselineScores = allDaysAsc
    .filter(
      (d) =>
        d.date >= baseline30Start &&
        d.date <= todayIso &&
        d.sleepScore != null
    )
    .map((d) => d.sleepScore as number);

  if (baselineScores.length >= BI_THRESHOLDS.minSampleSignal) {
    const baselineMean = mean(baselineScores) as number;
    const threshold = baselineMean - BI_THRESHOLDS.sleepDropPoints;
    const droppedNights = allDaysAsc.filter(
      (d) =>
        d.date >= recent7Start &&
        d.date <= todayIso &&
        d.sleepScore != null &&
        d.sleepScore < threshold
    );
    if (droppedNights.length >= 3) {
      const avgRecentDrop = mean(
        droppedNights.map((d) => d.sleepScore as number)
      ) as number;
      const dropDelta = round(baselineMean - avgRecentDrop, 1);
      alerts.push({
        id: "recovery-drop",
        severity: droppedNights.length >= 4 || dropDelta >= 15 ? "critical" : "warning",
        category: "recovery",
        title: `Queda de recuperação em ${droppedNights.length} noites recentes`,
        detail: `Sleep Score ficou > ${BI_THRESHOLDS.sleepDropPoints} pts abaixo da sua média 30d (${round(baselineMean, 1)} pts; média dessas noites: ${round(avgRecentDrop, 1)} pts).`,
        metric: `-${dropDelta} pts`,
      });
    }
  }

  // 3. Social Jetlag alert (RN-31: >60m warning, >90m critical)
  if (
    circadian.socialJetlag.deltaMinutes != null &&
    (circadian.socialJetlag.severity === "warning" ||
      circadian.socialJetlag.severity === "critical")
  ) {
    const mins = circadian.socialJetlag.deltaMinutes;
    alerts.push({
      id: "social-jetlag",
      severity: circadian.socialJetlag.severity,
      category: "circadian",
      title: `Social Jetlag elevado (${formatMinutesCompact(mins)})`,
      detail: `Ponto médio do sono deslocou ${formatMinutesCompact(mins)} entre dias úteis (${circadian.socialJetlag.weekdayMidpointLabel}) e fim de semana (${circadian.socialJetlag.weekendMidpointLabel}).`,
      metric: formatMinutesCompact(mins),
    });
  }

  // 4. Weekly Sleep Debt alert
  if (
    circadian.weeklySleepDebt.nightsEvaluated >= 3 &&
    circadian.weeklySleepDebt.netDebtMinutes >= 180
  ) {
    alerts.push({
      id: "sleep-debt-high",
      severity:
        circadian.weeklySleepDebt.netDebtMinutes >= 300 ? "critical" : "warning",
      category: "debt",
      title: `Dívida de sono acumulada de ${formatMinutesCompact(circadian.weeklySleepDebt.netDebtMinutes)} na semana`,
      detail: `Nas últimas ${circadian.weeklySleepDebt.nightsEvaluated} noites registradas você dormiu abaixo da meta de ${formatMinutesCompact(goals.sleepMinutes)}/noite.`,
      metric: `-${formatMinutesCompact(circadian.weeklySleepDebt.netDebtMinutes)}`,
    });
  }

  // 5. Current ISO week goals at risk
  const weekStart = startOfIsoWeek(todayIso);
  const weekEnd = endOfIsoWeek(todayIso);
  const currentWeekDays = allDaysAsc.filter(
    (d) => d.date >= weekStart && d.date <= todayIso
  );
  const daysRemainingAfterToday = Math.max(
    0,
    diffCalendarDays(todayIso, weekEnd)
  );
  const todayRec = allDaysAsc.find((d) => d.date === todayIso);

  const checkWeeklyGoal = (
    id: string,
    label: string,
    doneCount: number,
    doneToday: boolean,
    target: number
  ) => {
    if (target <= 0 || doneCount >= target) return;
    const remainingOpportunities =
      daysRemainingAfterToday + (doneToday ? 0 : 1);
    const needed = target - doneCount;
    if (needed > remainingOpportunities) {
      alerts.push({
        id: `weekly-goal-miss-${id}`,
        severity: "critical",
        category: "goals",
        title: `Meta semanal de ${label} comprometida (${doneCount}/${target})`,
        detail: `Restam ${remainingOpportunities} dia(s) nesta semana e faltam ${needed} sessão(ões) para atingir a meta.`,
        metric: `${doneCount}/${target}`,
      });
    } else if (
      needed === remainingOpportunities &&
      daysRemainingAfterToday <= 3
    ) {
      alerts.push({
        id: `weekly-goal-risk-${id}`,
        severity: "warning",
        category: "goals",
        title: `Meta semanal de ${label} em risco (${doneCount}/${target})`,
        detail: `Faltam ${needed} de ${remainingOpportunities} dia(s) restantes na semana — sem margem para falhar.`,
        metric: `${doneCount}/${target}`,
      });
    }
  };

  checkWeeklyGoal(
    "gym",
    "Musculação",
    currentWeekDays.filter((d) => d.didGym).length,
    Boolean(todayRec?.didGym),
    goals.gymPerWeek
  );
  checkWeeklyGoal(
    "cardio",
    "Cardio",
    currentWeekDays.filter((d) => d.didCardio).length,
    Boolean(todayRec?.didCardio),
    goals.cardioPerWeek
  );
  checkWeeklyGoal(
    "active",
    "Dias Ativos",
    currentWeekDays.filter((d) => d.isActiveDay).length,
    Boolean(todayRec?.isActiveDay),
    goals.activeDaysPerWeek
  );

  // 6. ACWR overload alert (RN-31: >1.3 warning, >1.5 critical risk)
  if (acwr.available && acwr.ratio != null) {
    if (acwr.status === "risk") {
      alerts.push({
        id: "acwr-overload-risk",
        severity: "critical",
        category: "workload",
        title: `Sobrecarga de treino (ACWR ${acwr.ratio.toFixed(2)})`,
        detail: `Carga aguda 7d (${acwr.acuteLoad7d} u.p.) está > 1,5x acima da média crônica semanal (${acwr.chronicWeeklyLoad28d} u.p.). Considere deload/recuperação.`,
        metric: `ACWR ${acwr.ratio.toFixed(2)}`,
      });
    } else if (acwr.status === "warning") {
      alerts.push({
        id: "acwr-overload-warning",
        severity: "warning",
        category: "workload",
        title: `Pico de carga de treino (ACWR ${acwr.ratio.toFixed(2)})`,
        detail: `Razão agudo/crônico acima de 1,30 — monitore qualidade do sono e dor articular nos próximos dias.`,
        metric: `ACWR ${acwr.ratio.toFixed(2)}`,
      });
    }
  }

  // Sort critical first, then warning, then info
  const order = { critical: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => order[a.severity] - order[b.severity]);
  return alerts;
}

/** Main pure entry point computing the full Phase 1 Health BI report. */
export function computeHealthAnalytics(
  input: HealthAnalyticsInput
): HealthAnalyticsReport {
  const timeZone = input.timeZone ?? DEFAULT_HEALTH_TIMEZONE;
  const goals: HealthGoals = input.goals ?? DEFAULT_HEALTH_GOALS;

  const range = resolvePeriod(input.preset, input.todayIso);
  const prevRange = previousPeriod(range);

  // Determine full build span so MA30, streaks, PoP, and 30d recovery baseline all work seamlessly
  let earliestNeeded = addDays(prevRange.from, -30);
  const baselineFloor = addDays(input.todayIso, -35);
  if (baselineFloor < earliestNeeded) earliestNeeded = baselineFloor;

  for (const s of input.sleeps) {
    if (s.date < earliestNeeded) earliestNeeded = s.date;
  }
  for (const ex of input.exercises) {
    if (ex.date < earliestNeeded) earliestNeeded = ex.date;
  }
  for (const b of input.bujoDays) {
    if (b.date < earliestNeeded) earliestNeeded = b.date;
  }
  // Guard against absurdly distant dates (> 4 years)
  const minGuard = addDays(input.todayIso, -1460);
  if (earliestNeeded < minGuard) earliestNeeded = minGuard;

  const allDaysAsc = buildUnifiedDays(
    earliestNeeded,
    input.todayIso,
    input.sleeps,
    input.exercises,
    input.bujoDays,
    goals,
    timeZone
  );

  const currentDays = allDaysAsc.filter(
    (d) => d.date >= range.from && d.date <= range.to
  );
  const previousDays = allDaysAsc.filter(
    (d) => d.date >= prevRange.from && d.date <= prevRange.to
  );

  const current = summarizePeriod(range, currentDays, input.exercises);
  const previous = summarizePeriod(prevRange, previousDays, input.exercises);

  const pop: HealthPoPDeltas = {
    avgSleepMinutes:
      current.avgSleepMinutes != null && previous.avgSleepMinutes != null
        ? current.avgSleepMinutes - previous.avgSleepMinutes
        : null,
    avgSleepScore:
      current.avgSleepScore != null && previous.avgSleepScore != null
        ? round(current.avgSleepScore - previous.avgSleepScore, 1)
        : null,
    gymPerWeek: round(current.gymPerWeek - previous.gymPerWeek, 1),
    cardioPerWeek: round(current.cardioPerWeek - previous.cardioPerWeek, 1),
    vitaminPerWeek: round(current.vitaminPerWeek - previous.vitaminPerWeek, 1),
    activeDaysPerWeek: round(
      current.activeDaysPerWeek - previous.activeDaysPerWeek,
      1
    ),
    workoutCount: current.workoutCount - previous.workoutCount,
    exerciseMinutes: current.totalExerciseMinutes - previous.totalExerciseMinutes,
    caloriesKcal: current.totalCaloriesKcal - previous.totalCaloriesKcal,
    distanceKm: round(current.totalDistanceKm - previous.totalDistanceKm, 2),
  };

  const goalProgress = buildGoalProgress(current, goals);
  const circadian = computeCircadianAnalytics(allDaysAsc, currentDays, goals);
  const consistency = computeConsistencyAnalytics(
    allDaysAsc,
    currentDays,
    input.todayIso
  );

  const windowExercises = input.exercises.filter(
    (ex) => ex.date >= range.from && ex.date <= range.to
  );
  const windowBujo = input.bujoDays.filter(
    (b) => b.date >= range.from && b.date <= range.to
  );
  const reliability = computeSyncReliability(
    currentDays,
    windowExercises,
    windowBujo,
    input.syncLogs,
    input.nowIso
  );

  const acwr = computeAcwr(input.exercises, input.todayIso);

  const alerts = computePreventiveAlerts(
    allDaysAsc,
    circadian,
    reliability,
    acwr,
    goals,
    input.todayIso
  );

  return {
    preset: input.preset,
    range,
    previousRange: prevRange,
    goals,
    current,
    previous,
    pop,
    goalProgress,
    circadian,
    consistency,
    reliability,
    acwr,
    alerts,
  };
}
