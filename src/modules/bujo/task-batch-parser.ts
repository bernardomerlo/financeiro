import {
  getDaysCountInMonth,
  getWeekdayForIsoDate,
  isValidIsoDate,
} from "./bujo-utils";
import type { BujoTaskDTO, BujoTaskSource } from "./types";

export interface ParsedBatchTaskSpec {
  date: string | null;
  year: number;
  month: number | null;
  title: string;
  source: BujoTaskSource;
}

const MONTH_TOKEN_MAP: Record<string, number> = {
  jan: 1,
  janeiro: 1,
  fev: 2,
  fevereiro: 2,
  mar: 3,
  marco: 3,
  abr: 4,
  abril: 4,
  mai: 5,
  maio: 5,
  jun: 6,
  junho: 6,
  jul: 7,
  julho: 7,
  ago: 8,
  agosto: 8,
  set: 9,
  setembro: 9,
  out: 10,
  outubro: 10,
  nov: 11,
  novembro: 11,
  dez: 12,
  dezembro: 12,
};

function stripTaskBulletPrefix(line: string): string {
  return line
    .trim()
    .replace(/^[-*•]\s*(?:\[[ xX]\]\s*)?/, "")
    .trim();
}

function normalizeToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatSafeDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12) return null;
  const maxDay = getDaysCountInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  const iso = `${year}-${pad2(month)}-${pad2(day)}`;
  return isValidIsoDate(iso) ? iso : null;
}

/**
 * Parses multi-line quick task entries inside a Month view (`/bujo/mes/YYYY-MM`).
 * Supports:
 * - `YYYY-MM-DD Título`
 * - `DD/MM Título` or `DD/MM/YYYY Título`
 * - `DD Título` or `DD - Título` or `dia 15: Título`
 * - Plain `Título` (uses defaultDay if selected, otherwise creates month-level `annual_log`)
 */
export function parseMonthTaskLines(
  rawText: string,
  yearMonth: string,
  options: {
    defaultDay: number | null;
    defaultSource?: BujoTaskSource;
  }
): ParsedBatchTaskSpec[] {
  const [ymYear, ymMonth] = yearMonth.split("-").map(Number);
  const fallbackSource: BujoTaskSource = options.defaultSource ?? "daily";
  const maxDaysInCurrentMonth = getDaysCountInMonth(ymYear, ymMonth);
  const results: ParsedBatchTaskSpec[] = [];

  for (const rawLine of rawText.split(/\r?\n/)) {
    const cleaned = stripTaskBulletPrefix(rawLine);
    if (!cleaned) continue;

    // 1. ISO date prefix: 2026-12-15 - Title
    const isoMatch = /^(\d{4}-\d{2}-\d{2})\s*[:\-–]?\s+(.+)$/.exec(cleaned);
    if (isoMatch && isValidIsoDate(isoMatch[1])) {
      const dateStr = isoMatch[1];
      results.push({
        date: dateStr,
        year: Number(dateStr.slice(0, 4)),
        month: Number(dateStr.slice(5, 7)),
        title: isoMatch[2].trim(),
        source: fallbackSource,
      });
      continue;
    }

    // 2. DD/MM(/YYYY)? prefix: 15/12 - Title
    const dmMatch =
      /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*[:\-–]?\s+(.+)$/.exec(cleaned);
    if (dmMatch) {
      const d = Number(dmMatch[1]);
      const m = Number(dmMatch[2]);
      const yRaw = dmMatch[3] ? Number(dmMatch[3]) : ymYear;
      const y = yRaw < 100 ? 2000 + yRaw : yRaw;
      const iso = formatSafeDate(y, m, d);
      if (iso) {
        results.push({
          date: iso,
          year: y,
          month: m,
          title: dmMatch[4].trim(),
          source: fallbackSource,
        });
        continue;
      }
    }

    // 3. Explicit day prefix: `15 Pagar boleto`, `15: Pagar boleto`, `dia 15 - Pagar boleto`
    const dayMatch =
      /^(?:dia\s+)?(\d{1,2})(?:\s*[:\-–]\s*|\s+)(.+)$/i.exec(cleaned);
    if (dayMatch) {
      const d = Number(dayMatch[1]);
      if (d >= 1 && d <= maxDaysInCurrentMonth && dayMatch[2].trim()) {
        const iso = `${yearMonth}-${pad2(d)}`;
        results.push({
          date: iso,
          year: ymYear,
          month: ymMonth,
          title: dayMatch[2].trim(),
          source: fallbackSource,
        });
        continue;
      }
    }

    // 4. Plain title -> defaultDay or whole-month annual_log
    if (options.defaultDay != null) {
      const clampedDay = Math.min(
        Math.max(1, options.defaultDay),
        maxDaysInCurrentMonth
      );
      results.push({
        date: `${yearMonth}-${pad2(clampedDay)}`,
        year: ymYear,
        month: ymMonth,
        title: cleaned,
        source: fallbackSource,
      });
    } else {
      results.push({
        date: null,
        year: ymYear,
        month: ymMonth,
        title: cleaned,
        source: "annual_log",
      });
    }
  }

  return results;
}

/**
 * Parses multi-line task/commitment entries inside the Annual Log view (`/bujo/anual/YYYY`).
 * Supports:
 * - `YYYY-MM-DD Título`
 * - `DD/MM Título` or `DD/MM/YYYY Título`
 * - `Mês [Dia]: Título` (e.g. `Março: Trocar óleo`, `Outubro 15 - Viagem`, `dez: Férias`)
 * - Plain `Título` (uses defaultMonth / defaultDay)
 */
export function parseAnnualTaskLines(
  rawText: string,
  year: number,
  options: {
    defaultMonth: number | null;
    defaultDay?: number | null;
    defaultSource?: BujoTaskSource;
  }
): ParsedBatchTaskSpec[] {
  const fallbackSource: BujoTaskSource = options.defaultSource ?? "annual_log";
  const results: ParsedBatchTaskSpec[] = [];

  for (const rawLine of rawText.split(/\r?\n/)) {
    const cleaned = stripTaskBulletPrefix(rawLine);
    if (!cleaned) continue;

    // 1. ISO date prefix
    const isoMatch = /^(\d{4}-\d{2}-\d{2})\s*[:\-–]?\s+(.+)$/.exec(cleaned);
    if (isoMatch && isValidIsoDate(isoMatch[1])) {
      const dateStr = isoMatch[1];
      results.push({
        date: dateStr,
        year: Number(dateStr.slice(0, 4)),
        month: Number(dateStr.slice(5, 7)),
        title: isoMatch[2].trim(),
        source: fallbackSource,
      });
      continue;
    }

    // 2. DD/MM(/YYYY)? prefix
    const dmMatch =
      /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*[:\-–]?\s+(.+)$/.exec(cleaned);
    if (dmMatch) {
      const d = Number(dmMatch[1]);
      const m = Number(dmMatch[2]);
      const yRaw = dmMatch[3] ? Number(dmMatch[3]) : year;
      const y = yRaw < 100 ? 2000 + yRaw : yRaw;
      const iso = formatSafeDate(y, m, d);
      if (iso) {
        results.push({
          date: iso,
          year: y,
          month: m,
          title: dmMatch[4].trim(),
          source: fallbackSource,
        });
        continue;
      }
    }

    // 3. Portuguese month name prefix: `Março: ...`, `Outubro 15 - ...`, `jan/10 ...`
    const ptMonthMatch =
      /^([A-Za-zÀ-ÿ]+)(?:\s*[/\s]\s*(\d{1,2}))?\s*[:\-–]\s*(.+)$/.exec(
        cleaned
      ) ?? /^([A-Za-zÀ-ÿ]+)\s+(\d{1,2})\s+(.+)$/.exec(cleaned);
    if (ptMonthMatch) {
      const mNum = MONTH_TOKEN_MAP[normalizeToken(ptMonthMatch[1])];
      if (mNum) {
        const dNum = ptMonthMatch[2] ? Number(ptMonthMatch[2]) : null;
        const iso = dNum != null ? formatSafeDate(year, mNum, dNum) : null;
        const title = ptMonthMatch[3].trim();
        if (title) {
          results.push({
            date: iso,
            year,
            month: mNum,
            title,
            source: iso ? fallbackSource : "annual_log",
          });
          continue;
        }
      }
    }

    // 4. Fallback to selected defaultMonth / defaultDay
    const targetMonth = options.defaultMonth ?? 1;
    const targetDay = options.defaultDay ?? null;
    const iso =
      targetDay != null ? formatSafeDate(year, targetMonth, targetDay) : null;
    results.push({
      date: iso,
      year,
      month: targetMonth,
      title: cleaned,
      source: iso ? fallbackSource : "annual_log",
    });
  }

  return results;
}

export function selectMonthDatesByPreset(
  yearMonth: string,
  mode: "all" | "weekdays" | "weekends"
): string[] {
  const [y, m] = yearMonth.split("-").map(Number);
  const total = getDaysCountInMonth(y, m);
  const dates: string[] = [];
  for (let d = 1; d <= total; d++) {
    const iso = `${yearMonth}-${pad2(d)}`;
    const wd = getWeekdayForIsoDate(iso);
    if (mode === "all") dates.push(iso);
    else if (mode === "weekdays" && wd >= 1 && wd <= 5) dates.push(iso);
    else if (mode === "weekends" && (wd === 0 || wd === 6)) dates.push(iso);
  }
  return dates;
}

export function buildOptimisticBujoTask(
  spec: ParsedBatchTaskSpec,
  sortOrder: number
): BujoTaskDTO {
  const nowIso = new Date().toISOString();
  return {
    id: `btask_${crypto.randomUUID()}`,
    date: spec.date,
    year: spec.year,
    month: spec.month,
    parentId: null,
    title: spec.title,
    url: null,
    status: "todo",
    source: spec.source,
    sortOrder,
    completedAt: null,
    originalDate: spec.date,
    migrationCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
    subtasks: [],
  };
}
