/**
 * Biblioteca & Leitura — analytics puras (BI Fase 1, bloco 1.6, RN-16 / RN-30).
 *
 * Tudo aqui é determinístico e sem I/O: recebe livros/logs/metas/“hoje” e devolve
 * DTOs serializáveis. Datas são strings `YYYY-MM-DD`.
 *
 * Definições:
 * - **Dia ativo** = dia com ao menos 1 log com `pagesReadDelta > 0`.
 * - **Páginas/dia corrido** = páginas ÷ dias corridos da janela;
 *   **páginas/dia ativo** = páginas ÷ dias ativos da janela.
 */

import {
  BI_THRESHOLDS,
  DEFAULT_LIBRARY_GOALS,
  type LibraryGoals,
} from "../../core/bi/config";
import {
  addDays,
  addMonths,
  diffCalendarDays,
  endOfIsoWeek,
  endOfMonth,
  enumerateDates,
  startOfIsoWeek,
  weekdayIndex,
} from "../../core/bi/period";
import { mean, percentile, round } from "../../core/bi/statistics";

// ───────────────────────────── Tipos de entrada ─────────────────────────────

export type AnalyticsBookStatus = "reading" | "finished" | "abandoned" | "to_read";

export interface AnalyticsBook {
  id: string;
  title: string;
  status: AnalyticsBookStatus;
  tags: string[];
  totalPages: number | null;
  currentPage: number;
  startedAt: string | null;
  /** Data de conclusão já resolvida (finishedAt ?? último log). */
  finishedDate: string | null;
}

export interface AnalyticsLog {
  bookId: string;
  date: string;
  pagesReadDelta: number;
}

// ───────────────────────────── Tipos de saída ──────────────────────────────

export interface PaceWindow {
  days: 7 | 30 | 90;
  pages: number;
  activeDays: number;
  /** páginas ÷ dias corridos */
  perCalendarDay: number;
  /** páginas ÷ dias ativos (null sem dias ativos) */
  perActiveDay: number | null;
}

export interface MonthlyPoint {
  month: string; // YYYY-MM
  pages: number;
  activeDays: number;
  booksFinished: number;
}

export interface AnnualProjection {
  year: number;
  daysElapsed: number;
  daysInYear: number;
  /** projeção só é confiável após `BI_THRESHOLDS.minSampleFull` dias do ano */
  reliable: boolean;
  booksFinished: number;
  booksProjected: number;
  booksGoal: number;
  booksExpectedToDate: number;
  booksNeededPerMonth: number | null;
  pagesYtd: number;
  pagesProjected: number;
  pagesGoal: number;
  pagesExpectedToDate: number;
  booksOnTrack: boolean;
  pagesOnTrack: boolean;
}

export interface StreakInfo {
  current: number;
  best: number;
  activeToday: boolean;
  lastActiveDate: string | null;
}

export interface HeatmapCell {
  date: string;
  pages: number;
  /** 0 = sem leitura; 1..4 = intensidade por quartis dos dias ativos */
  level: 0 | 1 | 2 | 3 | 4;
  future: boolean;
}

export interface Heatmap {
  /** colunas = semanas (segunda → domingo) */
  weeks: HeatmapCell[][];
  from: string;
  to: string;
  maxPages: number;
  activeDays: number;
}

export interface WeekdayProfilePoint {
  /** 0 = segunda … 6 = domingo */
  index: number;
  label: string;
  pages: number;
  activeDays: number;
  occurrences: number;
  avgPages: number;
  activeRatePct: number;
}

export type EtaState = "ok" | "stagnant" | "no_total" | "no_pace" | "completed";
export type EtaSource = "book" | "tag" | "global";

export interface BookEta {
  bookId: string;
  state: EtaState;
  daysSinceLastLog: number | null;
  remainingPages: number | null;
  pacePerDay: number | null;
  source: EtaSource | null;
  tag: string | null;
  etaDays: number | null;
  etaDate: string | null;
}

export interface LibraryFunnel {
  started: number;
  finished: number;
  abandoned: number;
  reading: number;
  completionRatePct: number | null;
  abandonRatePct: number | null;
  inProgressPct: number | null;
  /** média de current_page/total_pages (%) dos abandonados com total conhecido */
  abandonMidpointPct: number | null;
  abandonMidpointMedianPct: number | null;
  abandonMidpointSample: number;
}

export interface WipInfo {
  total: number;
  active: number;
  stagnant: number;
}

export interface QueueInfo {
  toRead: number;
  /** livros concluídos/ano (janela de 365d, anualizada se histórico curto) */
  finishedPerYear: number | null;
  yearsToClear: number | null;
  monthsToClear: number | null;
}

export interface LibraryAnalytics {
  today: string;
  goals: LibraryGoals;
  pace: PaceWindow[];
  monthly: MonthlyPoint[];
  projection: AnnualProjection;
  streak: StreakInfo;
  heatmap: Heatmap;
  weekdays: WeekdayProfilePoint[];
  etas: Record<string, BookEta>;
  funnel: LibraryFunnel;
  wip: WipInfo;
  queue: QueueInfo;
}

// ───────────────────────────── Utilitários ─────────────────────────────────

export const WEEKDAY_LABELS_PT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

/** Mínimo de sessões e de dias de histórico para confiar no ritmo próprio (RN-30). */
export const ETA_MIN_SESSIONS = 3;
export const ETA_MIN_HISTORY_DAYS = 7;
export const ETA_OWN_WINDOW_DAYS = 30;

function daysInYear(year: number): number {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
}

/** Soma páginas por data (apenas delta > 0). */
export function dailyPages(logs: AnalyticsLog[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const l of logs) {
    const d = Math.max(0, l.pagesReadDelta || 0);
    if (d <= 0) continue;
    map.set(l.date, (map.get(l.date) ?? 0) + d);
  }
  return map;
}

// ───────────────────────────── Ritmo ───────────────────────────────────────

export function computePace(
  daily: Map<string, number>,
  today: string,
  windows: Array<7 | 30 | 90> = [7, 30, 90]
): PaceWindow[] {
  return windows.map((days) => {
    const from = addDays(today, -(days - 1));
    let pages = 0;
    let activeDays = 0;
    for (const [date, p] of daily) {
      if (date >= from && date <= today) {
        pages += p;
        activeDays += 1;
      }
    }
    return {
      days,
      pages,
      activeDays,
      perCalendarDay: round(pages / days, 1),
      perActiveDay: activeDays > 0 ? round(pages / activeDays, 1) : null,
    };
  });
}

// ───────────────────────────── Série mensal ────────────────────────────────

export function computeMonthlySeries(
  daily: Map<string, number>,
  books: AnalyticsBook[],
  today: string,
  months = 12
): MonthlyPoint[] {
  const currentMonth = today.slice(0, 7);
  const list: MonthlyPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    list.push({
      month: addMonths(currentMonth, -i),
      pages: 0,
      activeDays: 0,
      booksFinished: 0,
    });
  }
  const idx = new Map(list.map((m, i) => [m.month, i]));
  for (const [date, p] of daily) {
    if (date > today) continue;
    const i = idx.get(date.slice(0, 7));
    if (i == null) continue;
    list[i].pages += p;
    list[i].activeDays += 1;
  }
  for (const b of books) {
    if (b.status !== "finished" || !b.finishedDate || b.finishedDate > today) continue;
    const i = idx.get(b.finishedDate.slice(0, 7));
    if (i != null) list[i].booksFinished += 1;
  }
  return list;
}

// ───────────────────────────── Projeção anual ──────────────────────────────

export function projectAnnual(params: {
  today: string;
  goals: LibraryGoals;
  booksFinishedYtd: number;
  pagesYtd: number;
}): AnnualProjection {
  const { today, goals, booksFinishedYtd, pagesYtd } = params;
  const year = Number(today.slice(0, 4));
  const total = daysInYear(year);
  const elapsed = Math.max(1, diffCalendarDays(`${year}-01-01`, today) + 1);
  const remainingDays = Math.max(0, total - elapsed);

  const booksProjected = round((booksFinishedYtd / elapsed) * total, 1);
  const pagesProjected = Math.round((pagesYtd / elapsed) * total);
  const pagesGoal = Math.round(goals.pagesPerDay * total);
  const booksExpectedToDate = round((goals.booksPerYear * elapsed) / total, 1);
  const pagesExpectedToDate = Math.round((pagesGoal * elapsed) / total);
  const remainingBooks = Math.max(0, goals.booksPerYear - booksFinishedYtd);

  return {
    year,
    daysElapsed: elapsed,
    daysInYear: total,
    reliable: elapsed >= BI_THRESHOLDS.minSampleFull,
    booksFinished: booksFinishedYtd,
    booksProjected,
    booksGoal: goals.booksPerYear,
    booksExpectedToDate,
    booksNeededPerMonth:
      remainingDays > 0 ? round(remainingBooks / (remainingDays / 30.4375), 1) : null,
    pagesYtd,
    pagesProjected,
    pagesGoal,
    pagesExpectedToDate,
    booksOnTrack: booksProjected >= goals.booksPerYear,
    pagesOnTrack: pagesProjected >= pagesGoal,
  };
}

// ───────────────────────────── Streaks ─────────────────────────────────────

export function computeStreaks(activeDates: Iterable<string>, today: string): StreakInfo {
  const set = new Set<string>();
  for (const d of activeDates) {
    if (d <= today) set.add(d);
  }
  const sorted = [...set].sort();
  if (sorted.length === 0) {
    return { current: 0, best: 0, activeToday: false, lastActiveDate: null };
  }

  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    run = prev && diffCalendarDays(prev, d) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = d;
  }

  const activeToday = set.has(today);
  // A sequência continua “viva” se a leitura mais recente foi ontem.
  let cursor = activeToday ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  return {
    current,
    best,
    activeToday,
    lastActiveDate: sorted[sorted.length - 1],
  };
}

// ───────────────────────────── Heatmap ─────────────────────────────────────

/** Heatmap das últimas 53 semanas (segunda→domingo) terminando na semana de `today`. */
export function buildHeatmap(daily: Map<string, number>, today: string): Heatmap {
  const to = endOfIsoWeek(today);
  const from = startOfIsoWeek(addDays(today, -364));

  const values = [...daily.entries()]
    .filter(([d]) => d >= from && d <= today)
    .map(([, p]) => p);
  const q1 = percentile(values, 25) ?? 0;
  const q2 = percentile(values, 50) ?? 0;
  const q3 = percentile(values, 75) ?? 0;

  const levelOf = (pages: number): HeatmapCell["level"] => {
    if (pages <= 0) return 0;
    if (pages <= q1) return 1;
    if (pages <= q2) return 2;
    if (pages <= q3) return 3;
    return 4;
  };

  const dates = enumerateDates(from, to);
  const weeks: HeatmapCell[][] = [];
  let maxPages = 0;
  for (let i = 0; i < dates.length; i += 7) {
    weeks.push(
      dates.slice(i, i + 7).map((date) => {
        const future = date > today;
        const pages = future ? 0 : daily.get(date) ?? 0;
        if (pages > maxPages) maxPages = pages;
        return { date, pages, level: levelOf(pages), future };
      })
    );
  }
  return { weeks, from, to, maxPages, activeDays: values.length };
}

// ───────────────────────────── Dia da semana ───────────────────────────────

export function computeWeekdayProfile(
  daily: Map<string, number>,
  today: string,
  windowDays = 90
): WeekdayProfilePoint[] {
  const from = addDays(today, -(windowDays - 1));
  const occurrences = new Array<number>(7).fill(0);
  const pages = new Array<number>(7).fill(0);
  const active = new Array<number>(7).fill(0);
  const toIdx = (iso: string) => (weekdayIndex(iso) + 6) % 7; // segunda = 0

  for (const date of enumerateDates(from, today)) {
    const i = toIdx(date);
    occurrences[i] += 1;
    const p = daily.get(date) ?? 0;
    if (p > 0) {
      pages[i] += p;
      active[i] += 1;
    }
  }

  return WEEKDAY_LABELS_PT.map((label, index) => ({
    index,
    label,
    pages: pages[index],
    activeDays: active[index],
    occurrences: occurrences[index],
    avgPages: occurrences[index] > 0 ? round(pages[index] / occurrences[index], 1) : 0,
    activeRatePct:
      occurrences[index] > 0 ? Math.round((active[index] / occurrences[index]) * 100) : 0,
  }));
}

// ───────────────────────────── ETA / estagnação ────────────────────────────

interface BookReadingStats {
  /** logs com delta > 0 */
  sessions: number;
  pages: number;
  firstDate: string | null;
  lastDate: string | null;
}

function groupLogsByBook(logs: AnalyticsLog[]): Map<string, AnalyticsLog[]> {
  const map = new Map<string, AnalyticsLog[]>();
  for (const l of logs) {
    const arr = map.get(l.bookId);
    if (arr) arr.push(l);
    else map.set(l.bookId, [l]);
  }
  return map;
}

function readingStats(logs: AnalyticsLog[], from?: string, to?: string): BookReadingStats {
  let sessions = 0;
  let pages = 0;
  let firstDate: string | null = null;
  let lastDate: string | null = null;
  for (const l of logs) {
    const d = Math.max(0, l.pagesReadDelta || 0);
    if (d <= 0) continue;
    if (from && l.date < from) continue;
    if (to && l.date > to) continue;
    sessions += 1;
    pages += d;
    if (!firstDate || l.date < firstDate) firstDate = l.date;
    if (!lastDate || l.date > lastDate) lastDate = l.date;
  }
  return { sessions, pages, firstDate, lastDate };
}

/** Ritmo histórico (pág/dia corrido) de um livro, se houver amostra mínima. */
export function bookHistoricalPace(logs: AnalyticsLog[], today?: string): number | null {
  const s = readingStats(logs, undefined, today);
  if (!s.firstDate || !s.lastDate) return null;
  const span = diffCalendarDays(s.firstDate, s.lastDate) + 1;
  if (s.sessions < ETA_MIN_SESSIONS || span < ETA_MIN_HISTORY_DAYS) return null;
  return s.pages / span;
}

export interface EtaContext {
  today: string;
  books: AnalyticsBook[];
  logsByBook: Map<string, AnalyticsLog[]>;
  /** ritmo geral de reserva quando não há livros com amostra suficiente */
  globalFallbackPace: number | null;
}

export function buildEtaContext(
  books: AnalyticsBook[],
  logs: AnalyticsLog[],
  today: string
): EtaContext {
  const logsByBook = groupLogsByBook(logs);
  const last30From = addDays(today, -(ETA_OWN_WINDOW_DAYS - 1));
  let pages30 = 0;
  for (const l of logs) {
    if (l.date >= last30From && l.date <= today) pages30 += Math.max(0, l.pagesReadDelta || 0);
  }
  return {
    today,
    books,
    logsByBook,
    globalFallbackPace: pages30 > 0 ? pages30 / ETA_OWN_WINDOW_DAYS : null,
  };
}

/**
 * ETA de um livro (RN-30). Ordem de decisão:
 * 1. não-`reading` → null (chamador filtra); página atual ≥ total → "completed";
 * 2. sem log há > 14 dias → "stagnant";
 * 3. sem `total_pages` → "no_total";
 * 4. ritmo 30d do livro (≥ 3 sessões e ≥ 7 dias de histórico) → senão média da
 *    tag principal → senão média geral → senão "no_pace".
 */
export function computeBookEta(book: AnalyticsBook, ctx: EtaContext): BookEta {
  const { today } = ctx;
  const bookLogs = ctx.logsByBook.get(book.id) ?? [];

  let lastLog: string | null = null;
  for (const l of bookLogs) {
    if (l.date <= today && (!lastLog || l.date > lastLog)) lastLog = l.date;
  }
  const reference = lastLog ?? (book.startedAt && book.startedAt <= today ? book.startedAt : null);
  const daysSinceLastLog = reference ? Math.max(0, diffCalendarDays(reference, today)) : null;

  const base: BookEta = {
    bookId: book.id,
    state: "no_pace",
    daysSinceLastLog,
    remainingPages: null,
    pacePerDay: null,
    source: null,
    tag: null,
    etaDays: null,
    etaDate: null,
  };

  const total = book.totalPages && book.totalPages > 0 ? book.totalPages : null;
  const remaining = total != null ? Math.max(0, total - book.currentPage) : null;
  if (total != null && remaining === 0) {
    return { ...base, state: "completed", remainingPages: 0, etaDays: 0, etaDate: today };
  }

  if (daysSinceLastLog != null && daysSinceLastLog > BI_THRESHOLDS.bookStagnantDays) {
    return { ...base, state: "stagnant", remainingPages: remaining };
  }
  if (total == null || remaining == null) {
    return { ...base, state: "no_total" };
  }

  // 1) ritmo próprio, 30d
  const own = readingStats(bookLogs, addDays(today, -(ETA_OWN_WINDOW_DAYS - 1)), today);
  const all = readingStats(bookLogs, undefined, today);
  const historyDays = all.firstDate
    ? Math.min(ETA_OWN_WINDOW_DAYS, diffCalendarDays(all.firstDate, today) + 1)
    : 0;
  let pace: number | null = null;
  let source: EtaSource | null = null;
  let tag: string | null = null;
  if (own.sessions >= ETA_MIN_SESSIONS && historyDays >= ETA_MIN_HISTORY_DAYS && own.pages > 0) {
    pace = own.pages / historyDays;
    source = "book";
  }

  // 2) tag principal
  if (pace == null && book.tags.length > 0) {
    const mainTag = book.tags[0];
    const mainTagLower = mainTag.toLowerCase();
    const paces: number[] = [];
    for (const other of ctx.books) {
      if (
        other.id === book.id ||
        !other.tags.some((t) => t.toLowerCase() === mainTagLower)
      ) {
        continue;
      }
      const p = bookHistoricalPace(ctx.logsByBook.get(other.id) ?? [], today);
      if (p != null && p > 0) paces.push(p);
    }
    const m = mean(paces);
    if (m != null && m > 0) {
      pace = m;
      source = "tag";
      tag = mainTag;
    }
  }

  // 3) média geral
  if (pace == null) {
    const paces: number[] = [];
    for (const other of ctx.books) {
      if (other.id === book.id) continue;
      const p = bookHistoricalPace(ctx.logsByBook.get(other.id) ?? [], today);
      if (p != null && p > 0) paces.push(p);
    }
    const m = mean(paces) ?? ctx.globalFallbackPace;
    if (m != null && m > 0) {
      pace = m;
      source = "global";
    }
  }

  if (pace == null || pace <= 0) {
    return { ...base, remainingPages: remaining };
  }

  const etaDays = Math.ceil(remaining / pace);
  return {
    ...base,
    state: "ok",
    remainingPages: remaining,
    pacePerDay: round(pace, 1),
    source,
    tag,
    etaDays,
    etaDate: addDays(today, etaDays),
  };
}

export function computeEtas(
  books: AnalyticsBook[],
  logs: AnalyticsLog[],
  today: string
): Record<string, BookEta> {
  const ctx = buildEtaContext(books, logs, today);
  const out: Record<string, BookEta> = {};
  for (const b of books) {
    if (b.status === "reading") out[b.id] = computeBookEta(b, ctx);
  }
  return out;
}

// ───────────────────────────── Funil / WIP / Fila ──────────────────────────

export function computeFunnel(books: AnalyticsBook[]): LibraryFunnel {
  const finished = books.filter((b) => b.status === "finished").length;
  const abandonedBooks = books.filter((b) => b.status === "abandoned");
  const reading = books.filter((b) => b.status === "reading").length;
  const abandoned = abandonedBooks.length;
  const started = finished + abandoned + reading;

  const ratios = abandonedBooks
    .filter((b) => b.totalPages != null && b.totalPages > 0)
    .map((b) =>
      Math.min(100, Math.max(0, (b.currentPage / (b.totalPages as number)) * 100))
    );
  const avg = mean(ratios);
  const med = percentile(ratios, 50);
  const share = (n: number) => (started > 0 ? Math.round((n / started) * 100) : null);

  return {
    started,
    finished,
    abandoned,
    reading,
    completionRatePct: share(finished),
    abandonRatePct: share(abandoned),
    inProgressPct: share(reading),
    abandonMidpointPct: avg != null ? Math.round(avg) : null,
    abandonMidpointMedianPct: med != null ? Math.round(med) : null,
    abandonMidpointSample: ratios.length,
  };
}

export function computeWip(etas: Record<string, BookEta>, readingCount?: number): WipInfo {
  const list = Object.values(etas);
  const stagnant = list.filter((e) => e.state === "stagnant").length;
  const total = readingCount ?? list.length;
  return { total, active: Math.max(0, total - stagnant), stagnant };
}

export function computeQueue(books: AnalyticsBook[], today: string): QueueInfo {
  const toRead = books.filter((b) => b.status === "to_read").length;
  const from = addDays(today, -364);

  const finishedDates = books
    .filter((b) => b.status === "finished" && b.finishedDate && b.finishedDate <= today)
    .map((b) => b.finishedDate as string);
  const inWindow = finishedDates.filter((d) => d >= from && d <= today).length;

  // Histórico curto → anualiza pelo período observado (mín. 30 dias).
  const earliest = finishedDates.length > 0 ? [...finishedDates].sort()[0] : null;
  const observedDays = earliest
    ? Math.min(365, Math.max(30, diffCalendarDays(earliest, today) + 1))
    : 365;
  const finishedPerYear = inWindow > 0 ? round((inWindow / observedDays) * 365, 1) : null;

  const yearsToClear =
    finishedPerYear != null && finishedPerYear > 0 ? round(toRead / finishedPerYear, 2) : null;
  return {
    toRead,
    finishedPerYear,
    yearsToClear,
    monthsToClear: yearsToClear != null ? round(yearsToClear * 12, 1) : null,
  };
}

// ───────────────────────────── Agregador ───────────────────────────────────

export function buildLibraryAnalytics(input: {
  books: AnalyticsBook[];
  logs: AnalyticsLog[];
  goals?: LibraryGoals;
  today: string;
}): LibraryAnalytics {
  const { books, logs, today } = input;
  const goals = input.goals ?? DEFAULT_LIBRARY_GOALS;
  const daily = dailyPages(logs);

  const year = today.slice(0, 4);
  let pagesYtd = 0;
  for (const [d, p] of daily) if (d.startsWith(year) && d <= today) pagesYtd += p;
  const booksFinishedYtd = books.filter(
    (b) =>
      b.status === "finished" &&
      b.finishedDate != null &&
      b.finishedDate.startsWith(year) &&
      b.finishedDate <= today
  ).length;

  const etas = computeEtas(books, logs, today);

  return {
    today,
    goals,
    pace: computePace(daily, today),
    monthly: computeMonthlySeries(daily, books, today),
    projection: projectAnnual({ today, goals, booksFinishedYtd, pagesYtd }),
    streak: computeStreaks(daily.keys(), today),
    heatmap: buildHeatmap(daily, today),
    weekdays: computeWeekdayProfile(daily, today),
    etas,
    funnel: computeFunnel(books),
    wip: computeWip(etas),
    queue: computeQueue(books, today),
  };
}

// ───────────────────────────── Formatação ──────────────────────────────────

/** "~12 dias", "~3 meses", "> 1 ano". */
export function formatEtaDuration(days: number): string {
  if (days <= 0) return "agora";
  if (days === 1) return "~1 dia";
  if (days <= 60) return `~${days} dias`;
  if (days <= 365) return `~${Math.round(days / 30.4375)} meses`;
  return "> 1 ano";
}

export function monthEndIso(month: string): string {
  return endOfMonth(`${month}-01`);
}
