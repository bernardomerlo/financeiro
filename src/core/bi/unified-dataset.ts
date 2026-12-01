/**
 * Unified daily fact table for the Personal BI 360° (RN-23, RN-25, RN-26).
 * Pure: takes raw rows, returns one record per calendar day with every module aligned.
 *
 * Key conventions:
 *  - `health_sleeps.date` is the WAKE-UP date. Sleep(D) is the night BEFORE day D.
 *    Therefore "did the workout on D improve sleep" must read sleep of D+1 (`sleepNext*`).
 *  - Finance basis: "cash" uses `date`; "competence" uses `purchaseDate ?? date` and books
 *    a whole installment group on its purchase day.
 */

import { addDays, enumerateDates } from "./period";
import { round } from "./statistics";

export type FinanceBasis = "cash" | "competence";

export interface RawTransaction {
  id: string;
  date: string;
  purchaseDate: string | null;
  type: string; // income | expense_fixed | expense_daily
  amount: number;
  category: string | null;
  paymentMethod: string;
  isSimulation: number;
  isReconciled: number;
  installmentGroupId: string | null;
}

export interface RawSleep {
  uid: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  sleepScore: number | null;
  isManualOverride: number;
}

export interface RawExercise {
  uid: string;
  date: string;
  exerciseType: string;
  startTime: string;
  durationMinutes: number;
  caloriesKcal: number | null;
  isManualOverride: number;
}

export interface RawBujoDay {
  date: string;
  gymOverride: number | null;
  cardioOverride: number | null;
  vitamin: number;
  readingOverride: number | null;
  sleepMinutesOverride: number | null;
  sleepScoreOverride: number | null;
  todayNote: string;
}

export interface RawBujoTask {
  id: string;
  date: string | null;
  status: string;
  source: string;
  parentId: string | null;
  createdAt: string;
  completedAt: string | null;
  migrationCount: number;
}

export interface RawNotification {
  id: string;
  status: string;
  parsedAmount: number | null;
  eventDate: string | null;
  createdAt: string;
  transactionId: string | null;
}

export interface RawReadingLog {
  bookId: string;
  date: string;
  pagesReadDelta: number;
}

export interface RawTicketNote {
  id: string;
  title: string;
  status: string | null; // normalized stage or raw status
  isOpen: boolean;
  updatedAt: string;
  createdAt: string;
}

export interface UnifiedDay {
  date: string;
  weekdayIndex: number;
  // finance
  income: number;
  fixedOut: number;
  dailySpent: number;
  totalOut: number;
  txCount: number;
  unreconciledCount: number;
  pendingNotifs: number;
  // sleep (night that ENDED on this date)
  sleepMinutes: number | null;
  sleepScore: number | null;
  napMinutes: number;
  sleepIsManual: boolean;
  sleepStart: string | null;
  sleepEnd: string | null;
  // exercise
  exerciseCount: number;
  exerciseMinutes: number;
  exerciseManual: boolean;
  didGym: boolean;
  didCardio: boolean;
  lateWorkout: boolean; // started at/after 20:00 local
  // habits & bujo
  vitamin: boolean;
  reading: boolean;
  pagesRead: number;
  hasBujoDay: boolean;
  hasNote: boolean;
  rootDone: number;
  rootOpen: number;
  cancelled: number;
  // knowledge
  ticketsTouched: number;
  // lag-aligned fields
  sleepNextMinutes: number | null;
  sleepNextScore: number | null;
}

export interface UnifiedDatasetInput {
  from: string;
  to: string;
  basis: FinanceBasis;
  includeSimulations: boolean;
  transactions: RawTransaction[];
  sleeps: RawSleep[];
  exercises: RawExercise[];
  bujoDays: RawBujoDay[];
  bujoTasks: RawBujoTask[];
  notifications: RawNotification[];
  readingLogs: RawReadingLog[];
  ticketNotes: RawTicketNote[];
  classifyExercise: (type: string) => "gym" | "cardio" | "other";
  timeZone?: string;
}

export function defaultTimeZone(): string {
  return (typeof process !== "undefined" && process.env?.APP_TIMEZONE) || "America/Sao_Paulo";
}

/** Local hour (0-23) + minutes of an ISO timestamp in the given tz. */
export function localClock(iso: string, timeZone: string): { hour: number; minute: number } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
    return { hour, minute };
  } catch {
    return { hour: d.getUTCHours(), minute: d.getUTCMinutes() };
  }
}

export interface ConsolidatedSleep {
  mainMinutes: number;
  mainScore: number | null;
  napMinutes: number;
  start: string;
  end: string;
  isManual: boolean;
}

/**
 * RN-25: consolidates all sleep rows of one wake-up date into a Main Sleep + naps.
 * - Night blocks start 19:00–05:59 local. Blocks separated by <= 90 min merge.
 * - Fallback when no night block exists: largest record >= 180 min.
 * - Everything outside the main sleep is nap time.
 */
export function consolidateDaySleep(
  rows: RawSleep[],
  timeZone: string = defaultTimeZone()
): ConsolidatedSleep | null {
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const isNight = (r: RawSleep) => {
    const c = localClock(r.startTime, timeZone);
    return c != null && (c.hour >= 19 || c.hour < 6);
  };

  const nightBlocks = sorted.filter(isNight);
  type Group = { rows: RawSleep[]; minutes: number };
  const groups: Group[] = [];
  for (const r of nightBlocks) {
    const last = groups[groups.length - 1];
    if (last) {
      const prev = last.rows[last.rows.length - 1];
      const gapMin = (Date.parse(r.startTime) - Date.parse(prev.endTime)) / 60_000;
      if (gapMin <= 90) {
        last.rows.push(r);
        last.minutes += Math.max(0, r.durationMinutes);
        continue;
      }
    }
    groups.push({ rows: [r], minutes: Math.max(0, r.durationMinutes) });
  }

  let main: Group | null = null;
  for (const g of groups) if (!main || g.minutes > main.minutes) main = g;

  if (!main) {
    const big = sorted.filter((r) => r.durationMinutes >= 180);
    if (big.length === 0) {
      const napOnly = sorted.reduce((a, r) => a + Math.max(0, r.durationMinutes), 0);
      return {
        mainMinutes: 0,
        mainScore: null,
        napMinutes: napOnly,
        start: sorted[0].startTime,
        end: sorted[sorted.length - 1].endTime,
        isManual: sorted.some((r) => r.isManualOverride === 1),
      };
    }
    const best = big.reduce((a, b) => (b.durationMinutes > a.durationMinutes ? b : a));
    main = { rows: [best], minutes: Math.max(0, best.durationMinutes) };
  }

  const mainSet = new Set(main.rows.map((r) => r.uid));
  const napMinutes = sorted
    .filter((r) => !mainSet.has(r.uid))
    .reduce((a, r) => a + Math.max(0, r.durationMinutes), 0);
  const scores = main.rows.map((r) => r.sleepScore).filter((s): s is number => s != null);

  return {
    mainMinutes: main.minutes,
    mainScore: scores.length ? Math.max(...scores) : null,
    napMinutes,
    start: main.rows[0].startTime,
    end: main.rows[main.rows.length - 1].endTime,
    isManual: main.rows.some((r) => r.isManualOverride === 1),
  };
}

/** Normalizes "Mercado (2/6)" → "mercado" for consolidating merchants. */
export function normalizeMerchant(raw: string | null | undefined): string {
  return (raw ?? "")
    .replace(/\(\s*\d+\s*\/\s*\d+\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function buildUnifiedDataset(input: UnifiedDatasetInput): UnifiedDay[] {
  const tz = input.timeZone ?? defaultTimeZone();
  // Include one extra day after `to` so sleepNext of the last day can resolve.
  const extendedTo = addDays(input.to, 1);
  const dates = enumerateDates(input.from, extendedTo);
  const map = new Map<string, UnifiedDay>();

  const blank = (date: string): UnifiedDay => ({
    date,
    weekdayIndex: new Date(`${date}T00:00:00Z`).getUTCDay(),
    income: 0,
    fixedOut: 0,
    dailySpent: 0,
    totalOut: 0,
    txCount: 0,
    unreconciledCount: 0,
    pendingNotifs: 0,
    sleepMinutes: null,
    sleepScore: null,
    napMinutes: 0,
    sleepIsManual: false,
    sleepStart: null,
    sleepEnd: null,
    exerciseCount: 0,
    exerciseMinutes: 0,
    exerciseManual: false,
    didGym: false,
    didCardio: false,
    lateWorkout: false,
    vitamin: false,
    reading: false,
    pagesRead: 0,
    hasBujoDay: false,
    hasNote: false,
    rootDone: 0,
    rootOpen: 0,
    cancelled: 0,
    ticketsTouched: 0,
    sleepNextMinutes: null,
    sleepNextScore: null,
  });
  for (const d of dates) map.set(d, blank(d));
  const get = (d: string) => map.get(d);

  // ---- Finance ----
  const txs = input.transactions.filter((t) => input.includeSimulations || !t.isSimulation);
  const groupSeen = new Set<string>();
  const groupTotals = new Map<string, number>();
  if (input.basis === "competence") {
    for (const t of txs) {
      if (t.installmentGroupId) {
        groupTotals.set(
          t.installmentGroupId,
          (groupTotals.get(t.installmentGroupId) ?? 0) + t.amount
        );
      }
    }
  }
  const sortedTxs = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  for (const t of sortedTxs) {
    let day = t.date;
    let amount = t.amount;
    if (input.basis === "competence") {
      if (t.installmentGroupId) {
        if (groupSeen.has(t.installmentGroupId)) continue;
        groupSeen.add(t.installmentGroupId);
        amount = groupTotals.get(t.installmentGroupId) ?? t.amount;
      }
      day = t.purchaseDate ?? t.date;
    }
    const rec = get(day);
    if (!rec) continue;
    if (amount > 0) rec.txCount += 1;
    if (!t.isReconciled) rec.unreconciledCount += 1;
    if (t.type === "income") rec.income = round(rec.income + amount);
    else if (t.type === "expense_fixed") {
      rec.fixedOut = round(rec.fixedOut + amount);
      rec.totalOut = round(rec.totalOut + amount);
    } else if (t.type === "expense_daily") {
      rec.dailySpent = round(rec.dailySpent + amount);
      rec.totalOut = round(rec.totalOut + amount);
    }
  }
  for (const n of input.notifications) {
    if (n.status === "pending" && n.eventDate) {
      const rec = get(n.eventDate);
      if (rec) rec.pendingNotifs += 1;
    }
  }

  // ---- Sleep (RN-25) ----
  const sleepByDate = new Map<string, RawSleep[]>();
  for (const s of input.sleeps) {
    const arr = sleepByDate.get(s.date) ?? [];
    arr.push(s);
    sleepByDate.set(s.date, arr);
  }
  for (const [date, rows] of sleepByDate) {
    const rec = get(date);
    if (!rec) continue;
    const c = consolidateDaySleep(rows, tz);
    if (!c) continue;
    rec.sleepMinutes = c.mainMinutes;
    rec.sleepScore = c.mainScore;
    rec.napMinutes = c.napMinutes;
    rec.sleepIsManual = c.isManual;
    rec.sleepStart = c.start;
    rec.sleepEnd = c.end;
  }

  // ---- Exercises ----
  const autoWorkout = new Map<string, { gym: boolean; cardio: boolean }>();
  for (const ex of input.exercises) {
    const rec = get(ex.date);
    if (!rec) continue;
    const kind = input.classifyExercise(ex.exerciseType);
    const flags = autoWorkout.get(ex.date) ?? { gym: false, cardio: false };
    if (kind === "gym") flags.gym = true;
    if (kind === "cardio") flags.cardio = true;
    autoWorkout.set(ex.date, flags);
    rec.exerciseCount += 1;
    rec.exerciseMinutes += Math.max(0, ex.durationMinutes);
    if (ex.isManualOverride === 1) rec.exerciseManual = true;
    const clock = localClock(ex.startTime, tz);
    if (clock && clock.hour >= 20) rec.lateWorkout = true;
  }

  // ---- Reading ----
  for (const log of input.readingLogs) {
    const rec = get(log.date);
    if (!rec) continue;
    rec.reading = true;
    rec.pagesRead += Math.max(0, log.pagesReadDelta);
  }

  // ---- BuJo days: manual overrides win over automatic signals (resolveHabitBoolean semantics) ----
  const resolve = (override: number | null | undefined, auto: boolean) =>
    override === 1 ? true : override === 0 ? false : auto;
  for (const b of input.bujoDays) {
    const rec = get(b.date);
    if (!rec) continue;
    rec.hasBujoDay = true;
    rec.hasNote = b.todayNote.trim().length > 0;
    rec.vitamin = Boolean(b.vitamin);
    if (rec.sleepMinutes == null && b.sleepMinutesOverride != null) {
      rec.sleepMinutes = Math.max(0, b.sleepMinutesOverride);
      rec.sleepIsManual = true;
    }
    if (rec.sleepScore == null && b.sleepScoreOverride != null) {
      rec.sleepScore = b.sleepScoreOverride;
      rec.sleepIsManual = true;
    }
  }
  const bujoByDate = new Map(input.bujoDays.map((b) => [b.date, b]));
  for (const rec of map.values()) {
    const auto = autoWorkout.get(rec.date) ?? { gym: false, cardio: false };
    const b = bujoByDate.get(rec.date);
    rec.didGym = resolve(b?.gymOverride, auto.gym);
    rec.didCardio = resolve(b?.cardioOverride, auto.cardio);
    rec.reading = resolve(b?.readingOverride, rec.reading);
  }

  // ---- Tasks (RN-28): root tasks only; cancelled counted separately ----
  for (const t of input.bujoTasks) {
    if (!t.date || t.source === "goal" || t.parentId) continue;
    const rec = get(t.date);
    if (!rec) continue;
    if (t.status === "done") rec.rootDone += 1;
    else if (t.status === "cancelled") rec.cancelled += 1;
    else rec.rootOpen += 1;
  }

  // ---- Knowledge activity ----
  for (const n of input.ticketNotes) {
    const rec = get(n.updatedAt.slice(0, 10));
    if (rec) rec.ticketsTouched += 1;
  }

  // ---- Lag alignment: sleep(D+1) belongs to the night after day D ----
  for (const d of dates) {
    const rec = map.get(d)!;
    const next = map.get(addDays(d, 1));
    rec.sleepNextMinutes = next?.sleepMinutes ?? null;
    rec.sleepNextScore = next?.sleepScore ?? null;
  }

  return dates.filter((d) => d <= input.to).map((d) => map.get(d)!);
}
