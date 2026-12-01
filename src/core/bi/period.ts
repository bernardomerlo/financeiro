/**
 * Period windows, date arithmetic and business-day helpers for BI.
 * Pure & timezone-agnostic: works on 'YYYY-MM-DD' strings (UTC math).
 */

export type PeriodPreset =
  | "7D"
  | "30D"
  | "90D"
  | "MONTH"
  | "QUARTER"
  | "YTD"
  | "ALL"
  | "CUSTOM";

export interface PeriodRange {
  preset: PeriodPreset;
  from: string; // inclusive
  to: string; // inclusive
  label: string;
}

const DAY_MS = 86_400_000;

function toUtc(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

export function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return fromUtc(toUtc(iso) + days * DAY_MS);
}

/** Number of days between two dates (b - a). */
export function diffCalendarDays(a: string, b: string): number {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

/** Inclusive count of calendar days in [from, to]. */
export function countDaysInclusive(from: string, to: string): number {
  return Math.max(0, diffCalendarDays(from, to) + 1);
}

/** 0 = Sunday .. 6 = Saturday */
export function weekdayIndex(iso: string): number {
  return new Date(toUtc(iso)).getUTCDay();
}

export function isWeekend(iso: string): boolean {
  const d = weekdayIndex(iso);
  return d === 0 || d === 6;
}

/** Monday-based ISO week start (YYYY-MM-DD). */
export function startOfIsoWeek(iso: string): string {
  const d = weekdayIndex(iso);
  const offset = d === 0 ? 6 : d - 1;
  return addDays(iso, -offset);
}

export function endOfIsoWeek(iso: string): string {
  return addDays(startOfIsoWeek(iso), 6);
}

/** ISO week key like '2026-W48'. */
export function isoWeekKey(iso: string): string {
  const monday = startOfIsoWeek(iso);
  const thursday = addDays(monday, 3);
  const year = Number(thursday.slice(0, 4));
  const jan4 = `${year}-01-04`;
  const week1Monday = startOfIsoWeek(jan4);
  const week = Math.floor(diffCalendarDays(week1Monday, monday) / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function startOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function endOfMonth(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${iso.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

export function addMonths(yearMonth: string, delta: number): string {
  const y = Number(yearMonth.slice(0, 4));
  const m = Number(yearMonth.slice(5, 7)) - 1 + delta;
  const ny = y + Math.floor(m / 12);
  const nm = ((m % 12) + 12) % 12;
  return `${ny}-${String(nm + 1).padStart(2, "0")}`;
}

export function startOfQuarter(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const qStart = Math.floor((m - 1) / 3) * 3 + 1;
  return `${iso.slice(0, 4)}-${String(qStart).padStart(2, "0")}-01`;
}

export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  "7D": "Últimos 7 dias",
  "30D": "Últimos 30 dias",
  "90D": "Últimos 90 dias",
  MONTH: "Mês atual",
  QUARTER: "Trimestre atual",
  YTD: "Ano até hoje",
  ALL: "Todo o histórico",
  CUSTOM: "Personalizado",
};

export function resolvePeriod(
  preset: PeriodPreset,
  today: string,
  custom?: { from: string; to: string },
  earliest?: string
): PeriodRange {
  let from = today;
  let to = today;
  switch (preset) {
    case "7D":
      from = addDays(today, -6);
      break;
    case "30D":
      from = addDays(today, -29);
      break;
    case "90D":
      from = addDays(today, -89);
      break;
    case "MONTH":
      from = startOfMonth(today);
      break;
    case "QUARTER":
      from = startOfQuarter(today);
      break;
    case "YTD":
      from = `${today.slice(0, 4)}-01-01`;
      break;
    case "ALL":
      from = earliest ?? `${today.slice(0, 4)}-01-01`;
      break;
    case "CUSTOM":
      from = custom?.from ?? addDays(today, -29);
      to = custom?.to ?? today;
      break;
  }
  if (from > to) from = to;
  return { preset, from, to, label: PERIOD_LABELS[preset] };
}

/** Previous period with the same length, immediately before `range` (for PoP). */
export function previousPeriod(range: PeriodRange): PeriodRange {
  const len = countDaysInclusive(range.from, range.to);
  const to = addDays(range.from, -1);
  const from = addDays(to, -(len - 1));
  return { preset: "CUSTOM", from, to, label: "Período anterior" };
}

export function inRange(date: string, range: { from: string; to: string }): boolean {
  return date >= range.from && date <= range.to;
}

/** Enumerates every date in [from, to] inclusive. */
export function enumerateDates(from: string, to: string): string[] {
  const out: string[] = [];
  const n = countDaysInclusive(from, to);
  for (let i = 0; i < n; i++) out.push(addDays(from, i));
  return out;
}

/**
 * Business days elapsed between two dates (Mon–Fri), counting `start` exclusive
 * and `end` inclusive when end > start. Returns 0 when end <= start.
 * Used for SLA / aging in "dias úteis" mode (RN-29).
 */
export function businessDaysBetween(start: string, end: string): number {
  if (end <= start) return 0;
  let count = 0;
  let cursor = addDays(start, 1);
  while (cursor <= end) {
    if (!isWeekend(cursor)) count++;
    cursor = addDays(cursor, 1);
  }
  return count;
}

export type DayMode = "business" | "calendar";

export function elapsedDays(start: string, end: string, mode: DayMode): number {
  return mode === "business"
    ? businessDaysBetween(start, end)
    : Math.max(0, diffCalendarDays(start, end));
}
