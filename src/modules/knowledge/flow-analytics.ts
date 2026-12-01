/**
 * Flow & Métricas 2.0 + Radar de Aging WIP, SLA & Anatomia de Retrabalho (RN-29).
 * Funções puras determinísticas — sem dependências de banco ou React.
 */

import {
  DEFAULT_TICKET_SLA,
  type TicketSlaConfig,
} from "@/core/bi/config";
import {
  addDays,
  addMonths,
  diffCalendarDays,
  elapsedDays,
  inRange,
  resolvePeriod,
  type DayMode,
  type PeriodPreset,
  type PeriodRange,
} from "@/core/bi/period";
import { mean, median, percentile, round } from "@/core/bi/statistics";
import {
  TICKET_STAGES,
  type EnrichedTicket,
  type TicketStage,
} from "./ticket-lifecycle";

export type FlowPeriodPreset = Extract<
  PeriodPreset,
  "30D" | "90D" | "MONTH" | "QUARTER" | "YTD" | "ALL" | "CUSTOM"
>;

export interface TicketFlowOptions {
  todayIso: string;
  dayMode?: DayMode;
  period?: FlowPeriodPreset;
  customRange?: { from: string; to: string };
  slaConfig?: TicketSlaConfig;
}

export interface PercentileSummary {
  medianP50: number | null;
  p85: number | null;
  avg: number | null;
  sampleCount: number;
}

export interface StageFlowMetric {
  stage: Exclude<TicketStage, "done">;
  label: string;
  color: string;
  medianP50: number | null;
  p85: number | null;
  avg: number | null;
  totalDays: number;
  ticketCount: number;
  slaLimitDays: number;
}

export interface MonthlyThroughputPoint {
  month: string; // YYYY-MM
  label: string; // e.g. "Ago/26"
  entries: number;
  throughput: number;
  netFlow: number; // entries - throughput (>0 backlog grew, <0 backlog shrank)
  cumulativeNetFlow: number;
}

export interface FlowEfficiencySummary {
  /** Weighted efficiency: sum(devDays) / sum(leadDays) * 100 */
  pct: number | null;
  /** Median of per-ticket efficiencies */
  medianPct: number | null;
  totalDevDays: number;
  totalLeadDays: number;
  /** Completed tickets that have # History (used for Flow Efficiency & Cycle Time) */
  coveredCompletedCount: number;
  totalCompletedCount: number;
  /** All tickets in period that have # History */
  coveredAllCount: number;
  totalAllCount: number;
  coverageLabel: string;
  hasLegacyWithoutHistory: boolean;
}

export interface ComparativeGroupRanking {
  key: string;
  label: string;
  totalCount: number;
  openCount: number;
  completedCount: number;
  leadTimeP50: number | null;
  leadTimeP85: number | null;
  leadTimeAvg: number | null;
  homTimeP50: number | null;
  homTimeAvg: number | null;
  reworkEventsCount: number;
  reworkTicketsCount: number;
  reworkRatePct: number;
  postProdRegressionsCount: number;
}

export interface BgHierarchyChildSummary {
  id: string;
  slug: string;
  title: string;
  stage: TicketStage;
  currentStageDays: number;
}

export interface BgHierarchyProgressItem {
  bgId: string;
  bgSlug: string;
  bgTitle: string;
  bgStage: TicketStage;
  systemLabel: string;
  bgStageDays: number;
  bgSlaLimitDays: number;
  bgSlaBreached: boolean;
  totalChildren: number;
  doneChildren: number;
  openChildren: number;
  unresolvedChildRefs: string[];
  progressPct: number;
  /** BG is still open/hom/dev and has at least one pending child TK */
  isBlockedByOpenTk: boolean;
  /** BG marked done while child TK is still open */
  doneWithOpenTk: boolean;
  children: BgHierarchyChildSummary[];
}

export type SlaHealthStatus = "ok" | "warning" | "breached";

export interface AgingWipItem {
  ticketId: string;
  slug: string;
  title: string;
  kind: EnrichedTicket["kind"];
  systemLabel: string;
  stage: Exclude<TicketStage, "done">;
  isBgParent: boolean;
  stageEnteredDate: string;
  ageDays: number;
  ageBusinessDays: number;
  ageCalendarDays: number;
  slaLimitDays: number;
  excessDays: number;
  slaStatus: SlaHealthStatus;
  daysSinceLastHistoryCalendar: number;
  daysSinceUpdatedCalendar: number;
  isForgotten: boolean;
  hasHistory: boolean;
}

export type ReworkEventType = "common_hom_dev" | "post_prod_regression";

export interface ReworkEventDetail {
  ticketId: string;
  slug: string;
  title: string;
  systemLabel: string;
  kind: EnrichedTicket["kind"];
  type: ReworkEventType;
  fromStage: TicketStage;
  toStage: TicketStage;
  fromDate: string;
  reopenDate: string;
  resolvedDate: string;
  isStillOpen: boolean;
  lostDays: number;
}

export interface ReworkAnatomyReport {
  commonReworkCount: number;
  postProdRegressionCount: number;
  sameDayCorrectionsIgnored: number;
  ticketsWithCommonRework: number;
  ticketsWithPostProdRegression: number;
  ticketsWithAnyRework: number;
  reworkRatePct: number;
  postProdRegressionRatePct: number;
  totalLostDays: number;
  commonReworkLostDays: number;
  regressionLostDays: number;
  events: ReworkEventDetail[];
}

export interface DevWipReport {
  currentDevWip: number;
  currentTodoWip: number;
  currentHomWip: number;
  totalOpenWip: number;
  maxConcurrentDevWip: number;
  avgConcurrentDevWip: number;
  devWipHighAlert: boolean;
  currentDevTickets: Array<{
    id: string;
    slug: string;
    title: string;
    systemLabel: string;
    kind: EnrichedTicket["kind"];
    ageDays: number;
    slaLimitDays: number;
    slaBreached: boolean;
  }>;
}

export interface TicketFlowReportV2 {
  dayMode: DayMode;
  period: PeriodRange;
  slaConfig: TicketSlaConfig;
  summary: {
    totalTickets: number;
    openTickets: number;
    completedTickets: number;
    withHistoryCount: number;
    withoutHistoryCount: number;
    slaBreachedCount: number;
    forgottenCount: number;
  };
  leadTime: PercentileSummary;
  cycleTime: PercentileSummary;
  stageMetrics: StageFlowMetric[];
  flowEfficiency: FlowEfficiencySummary;
  monthlyFlow: MonthlyThroughputPoint[];
  bySystem: ComparativeGroupRanking[];
  byKind: ComparativeGroupRanking[];
  bgProgress: BgHierarchyProgressItem[];
  agingWip: AgingWipItem[];
  forgottenTickets: AgingWipItem[];
  reworkAnatomy: ReworkAnatomyReport;
  devWip: DevWipReport;
}

const MONTH_PT_SHORT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

const KIND_LABELS: Record<EnrichedTicket["kind"], string> = {
  bg: "BG (História/Bug Pai)",
  tk: "TK (Subtarefa)",
  css: "CSS (Chamado Sefaz)",
  pbi: "PBI (Item Backlog)",
};

function formatMonthLabel(ym: string): string {
  const m = Number(ym.slice(5, 7));
  const yy = ym.slice(2, 4);
  return `${MONTH_PT_SHORT[Math.max(0, Math.min(11, m - 1))]}/${yy}`;
}

function summarizePercentiles(values: number[]): PercentileSummary {
  if (values.length === 0) {
    return { medianP50: null, p85: null, avg: null, sampleCount: 0 };
  }
  const p50 = median(values);
  const p85 = percentile(values, 85);
  const avg = mean(values);
  return {
    medianP50: p50 != null ? round(p50, 1) : null,
    p85: p85 != null ? round(p85, 1) : null,
    avg: avg != null ? round(avg, 1) : null,
    sampleCount: values.length,
  };
}

interface ComputedSegment {
  stage: TicketStage;
  startDate: string;
  endDate: string;
  durationDays: number;
  isCurrent: boolean;
}

function computeHistorySegments(
  ticket: EnrichedTicket,
  todayIso: string,
  dayMode: DayMode
): ComputedSegment[] {
  const history = ticket.history;
  if (history.length === 0) return [];

  const out: ComputedSegment[] = [];
  for (let i = 0; i < history.length; i++) {
    const entry = history[i];
    const next = history[i + 1];
    const segStart =
      i === 0 && entry.stage === "todo" && ticket.startDate < entry.date
        ? ticket.startDate
        : entry.date;

    let segEnd: string;
    if (next) {
      segEnd = next.date < segStart ? segStart : next.date;
    } else if (ticket.stage === "done") {
      const doneEnd = ticket.endDate || entry.date;
      segEnd = doneEnd < segStart ? segStart : doneEnd;
    } else {
      segEnd = todayIso < segStart ? segStart : todayIso;
    }

    out.push({
      stage: entry.stage,
      startDate: segStart,
      endDate: segEnd,
      durationDays: elapsedDays(segStart, segEnd, dayMode),
      isCurrent: i === history.length - 1,
    });
  }
  return out;
}

interface TicketReworkAnalysis {
  events: ReworkEventDetail[];
  sameDayCorrectionsIgnored: number;
}

function analyzeTicketRework(
  ticket: EnrichedTicket,
  todayIso: string,
  dayMode: DayMode
): TicketReworkAnalysis {
  const history = ticket.history;
  if (history.length < 2) {
    return { events: [], sameDayCorrectionsIgnored: 0 };
  }

  type RawEvent = {
    index: number;
    type: ReworkEventType;
    fromStage: TicketStage;
    toStage: TicketStage;
    fromDate: string;
    reopenDate: string;
  };

  const rawEvents: RawEvent[] = [];
  let sameDayCorrectionsIgnored = 0;

  for (let i = 1; i < history.length; i++) {
    const prev = history[i - 1];
    const curr = history[i];

    // Reopening from done
    if (prev.stage === "done" && curr.stage !== "done") {
      if (curr.date > prev.date) {
        rawEvents.push({
          index: i,
          type: "post_prod_regression",
          fromStage: prev.stage,
          toStage: curr.stage,
          fromDate: prev.date,
          reopenDate: curr.date,
        });
      } else {
        // Same-day reopen after done => click correction, ignored (RN-29)
        sameDayCorrectionsIgnored++;
      }
      continue;
    }

    // Common validation rework: hom -> dev (or hom -> todo)
    if (prev.stage === "hom" && (curr.stage === "dev" || curr.stage === "todo")) {
      rawEvents.push({
        index: i,
        type: "common_hom_dev",
        fromStage: prev.stage,
        toStage: curr.stage,
        fromDate: prev.date,
        reopenDate: curr.date,
      });
    }
  }

  const events: ReworkEventDetail[] = rawEvents.map((ev, idx) => {
    const nextReworkIndex = rawEvents[idx + 1]?.index ?? history.length;
    let resolvedDate: string | null = null;

    for (let j = ev.index + 1; j < nextReworkIndex; j++) {
      if (history[j].stage === "done") {
        resolvedDate = history[j].date;
        break;
      }
    }

    let isStillOpen = false;
    if (!resolvedDate) {
      if (nextReworkIndex < history.length) {
        // Stop counting at the next rework event to avoid double-counting days
        resolvedDate = history[nextReworkIndex].date;
      } else if (ticket.stage === "done") {
        resolvedDate = ticket.endDate >= ev.reopenDate ? ticket.endDate : ev.reopenDate;
      } else {
        resolvedDate = todayIso >= ev.reopenDate ? todayIso : ev.reopenDate;
        isStillOpen = true;
      }
    }

    const lostDays = elapsedDays(ev.reopenDate, resolvedDate, dayMode);

    return {
      ticketId: ticket.note.id,
      slug: ticket.note.slug,
      title: ticket.note.title,
      systemLabel: ticket.systemLabel,
      kind: ticket.kind,
      type: ev.type,
      fromStage: ev.fromStage,
      toStage: ev.toStage,
      fromDate: ev.fromDate,
      reopenDate: ev.reopenDate,
      resolvedDate,
      isStillOpen,
      lostDays,
    };
  });

  return { events, sameDayCorrectionsIgnored };
}

function ticketMatchesPeriod(ticket: EnrichedTicket, range: PeriodRange): boolean {
  if (range.preset === "ALL") return true;
  if (inRange(ticket.startDate, range)) return true;
  if (ticket.stage === "done" && inRange(ticket.endDate, range)) return true;
  if (ticket.history.some((h) => inRange(h.date, range))) return true;
  // Open tickets started on or before range.to are active WIP in the period
  if (ticket.stage !== "done" && ticket.startDate <= range.to) return true;
  return false;
}

function computeDevConcurrency(
  tickets: EnrichedTicket[],
  segmentsByTicket: Map<string, ComputedSegment[]>,
  todayIso: string,
  period: PeriodRange
): { maxConcurrent: number; avgConcurrent: number } {
  const intervals: Array<{ start: string; endInclusive: string }> = [];

  for (const t of tickets) {
    const segs = segmentsByTicket.get(t.note.id) ?? [];
    if (segs.length > 0) {
      for (const seg of segs) {
        if (seg.stage !== "dev") continue;
        const endIncl = seg.isCurrent && t.stage === "dev"
          ? todayIso
          : seg.endDate > seg.startDate
          ? addDays(seg.endDate, -1)
          : seg.startDate;
        if (endIncl >= seg.startDate) {
          intervals.push({ start: seg.startDate, endInclusive: endIncl });
        }
      }
    } else if (t.stage === "dev") {
      // Legacy ticket currently in dev without # History
      const endIncl = todayIso >= t.startDate ? todayIso : t.startDate;
      intervals.push({ start: t.startDate, endInclusive: endIncl });
    }
  }

  if (intervals.length === 0) {
    return { maxConcurrent: 0, avgConcurrent: 0 };
  }

  // Clip to period window when not ALL
  const clipped =
    period.preset === "ALL"
      ? intervals
      : intervals
          .map((iv) => ({
            start: iv.start < period.from ? period.from : iv.start,
            endInclusive: iv.endInclusive > period.to ? period.to : iv.endInclusive,
          }))
          .filter((iv) => iv.endInclusive >= iv.start);

  if (clipped.length === 0) {
    return { maxConcurrent: 0, avgConcurrent: 0 };
  }

  // Sweep-line on calendar dates: +1 at start, -1 at addDays(endInclusive, 1)
  const deltaByDate = new Map<string, number>();
  for (const iv of clipped) {
    deltaByDate.set(iv.start, (deltaByDate.get(iv.start) ?? 0) + 1);
    const afterEnd = addDays(iv.endInclusive, 1);
    deltaByDate.set(afterEnd, (deltaByDate.get(afterEnd) ?? 0) - 1);
  }

  const dates = Array.from(deltaByDate.keys()).sort();
  let running = 0;
  let maxConcurrent = 0;
  let weightedSum = 0;
  let activeDays = 0;

  for (let i = 0; i < dates.length; i++) {
    running += deltaByDate.get(dates[i]) ?? 0;
    if (running > maxConcurrent) maxConcurrent = running;
    if (running > 0 && i + 1 < dates.length) {
      const span = Math.max(0, diffCalendarDays(dates[i], dates[i + 1]));
      weightedSum += running * span;
      activeDays += span;
    }
  }

  return {
    maxConcurrent,
    avgConcurrent: activeDays > 0 ? round(weightedSum / activeDays, 1) : 0,
  };
}

export function computeTicketFlowV2(
  allTickets: EnrichedTicket[],
  options: TicketFlowOptions
): TicketFlowReportV2 {
  const todayIso = options.todayIso;
  const dayMode: DayMode = options.dayMode ?? "business";
  const slaConfig: TicketSlaConfig = options.slaConfig ?? DEFAULT_TICKET_SLA;

  // Determine earliest ticket date for ALL period
  let earliest = todayIso;
  for (const t of allTickets) {
    if (t.startDate && t.startDate < earliest) earliest = t.startDate;
  }

  const period = resolvePeriod(
    options.period ?? "ALL",
    todayIso,
    options.customRange,
    earliest
  );

  // Map parent BG -> linked child tickets (using full ticket set so hierarchy is complete)
  const childrenByParentId = new Map<string, EnrichedTicket[]>();
  const ticketBySlug = new Map<string, EnrichedTicket>();
  const ticketByTitleLower = new Map<string, EnrichedTicket>();

  for (const t of allTickets) {
    ticketBySlug.set(t.note.slug, t);
    ticketByTitleLower.set(t.note.title.trim().toLowerCase(), t);
    if (t.parentBgId) {
      const arr = childrenByParentId.get(t.parentBgId) ?? [];
      arr.push(t);
      childrenByParentId.set(t.parentBgId, arr);
    }
  }

  const isBgParent = (t: EnrichedTicket): boolean =>
    t.kind === "bg" &&
    (t.childRefs.length > 0 || (childrenByParentId.get(t.note.id)?.length ?? 0) > 0);

  const tickets = allTickets.filter((t) => ticketMatchesPeriod(t, period));

  // Precompute segments & rework per ticket in period
  const segmentsByTicket = new Map<string, ComputedSegment[]>();
  const reworkByTicket = new Map<string, TicketReworkAnalysis>();
  const stageTotalsByTicket = new Map<
    string,
    { todo: number; dev: number; hom: number; touched: Set<TicketStage> }
  >();

  for (const t of tickets) {
    const segs = computeHistorySegments(t, todayIso, dayMode);
    segmentsByTicket.set(t.note.id, segs);
    reworkByTicket.set(t.note.id, analyzeTicketRework(t, todayIso, dayMode));

    const stAcc = {
      todo: 0,
      dev: 0,
      hom: 0,
      touched: new Set<TicketStage>(),
    };
    for (const seg of segs) {
      stAcc.touched.add(seg.stage);
      if (seg.stage === "todo") stAcc.todo += seg.durationDays;
      else if (seg.stage === "dev") stAcc.dev += seg.durationDays;
      else if (seg.stage === "hom") stAcc.hom += seg.durationDays;
    }
    stageTotalsByTicket.set(t.note.id, stAcc);
  }

  // 1) Lead Time (all completed tickets) & Cycle Time + Flow Efficiency (completed with # History)
  const leadValues: number[] = [];
  const cycleValues: number[] = [];
  const perTicketEff: number[] = [];
  let totalDevDaysCompleted = 0;
  let totalLeadDaysCompleted = 0;
  let completedTickets = 0;
  let completedWithHistory = 0;
  let openTickets = 0;
  let withHistoryCount = 0;

  const stageDurations: Record<Exclude<TicketStage, "done">, number[]> = {
    todo: [],
    dev: [],
    hom: [],
  };

  for (const t of tickets) {
    const hasHistory = t.history.length > 0;
    if (hasHistory) withHistoryCount++;

    const st = stageTotalsByTicket.get(t.note.id)!;
    if (hasHistory) {
      if (st.touched.has("todo")) stageDurations.todo.push(st.todo);
      if (st.touched.has("dev")) stageDurations.dev.push(st.dev);
      if (st.touched.has("hom")) stageDurations.hom.push(st.hom);
    }

    if (t.stage === "done") {
      completedTickets++;
      const lead = elapsedDays(t.startDate, t.endDate, dayMode);
      leadValues.push(lead);

      if (hasHistory) {
        completedWithHistory++;
        const activeCycle = st.dev + st.hom;
        cycleValues.push(activeCycle);

        totalDevDaysCompleted += st.dev;
        totalLeadDaysCompleted += lead;

        if (lead > 0) {
          perTicketEff.push(Math.min(100, (st.dev / lead) * 100));
        } else if (st.touched.has("dev")) {
          perTicketEff.push(100);
        }
      }
    } else {
      openTickets++;
    }
  }

  const leadTime = summarizePercentiles(leadValues);
  const cycleTime = summarizePercentiles(cycleValues);

  const stageMetrics: StageFlowMetric[] = (["todo", "dev", "hom"] as const).map(
    (stage) => {
      const vals = stageDurations[stage];
      const summary = summarizePercentiles(vals);
      const totalDays = vals.reduce((a, b) => a + b, 0);
      return {
        stage,
        label: TICKET_STAGES[stage].shortLabel,
        color: TICKET_STAGES[stage].color,
        medianP50: summary.medianP50,
        p85: summary.p85,
        avg: summary.avg,
        totalDays,
        ticketCount: vals.length,
        slaLimitDays: slaConfig[stage],
      };
    }
  );

  // Flow efficiency
  const weightedEffPct =
    completedWithHistory === 0
      ? null
      : totalLeadDaysCompleted > 0
      ? round(Math.min(100, (totalDevDaysCompleted / totalLeadDaysCompleted) * 100), 1)
      : perTicketEff.length > 0
      ? round(mean(perTicketEff) as number, 1)
      : null;
  const medianEffPct =
    perTicketEff.length > 0 ? round(median(perTicketEff) as number, 1) : null;

  const withoutHistoryCount = tickets.length - withHistoryCount;
  const coverageLabel =
    tickets.length === 0
      ? "Sem chamados no período"
      : `Calculado sobre ${withHistoryCount} de ${tickets.length} chamados com # History`;

  const flowEfficiency: FlowEfficiencySummary = {
    pct: weightedEffPct,
    medianPct: medianEffPct,
    totalDevDays: totalDevDaysCompleted,
    totalLeadDays: totalLeadDaysCompleted,
    coveredCompletedCount: completedWithHistory,
    totalCompletedCount: completedTickets,
    coveredAllCount: withHistoryCount,
    totalAllCount: tickets.length,
    coverageLabel,
    hasLegacyWithoutHistory: withoutHistoryCount > 0,
  };

  // 2) Monthly Throughput vs Entries
  const monthEntries = new Map<string, number>();
  const monthThroughput = new Map<string, number>();
  for (const t of tickets) {
    if (t.startDate && (period.preset === "ALL" || inRange(t.startDate, period))) {
      const ym = t.startDate.slice(0, 7);
      monthEntries.set(ym, (monthEntries.get(ym) ?? 0) + 1);
    }
    if (
      t.stage === "done" &&
      t.endDate &&
      (period.preset === "ALL" || inRange(t.endDate, period))
    ) {
      const ym = t.endDate.slice(0, 7);
      monthThroughput.set(ym, (monthThroughput.get(ym) ?? 0) + 1);
    }
  }

  const allMonthsFound = new Set<string>([
    ...monthEntries.keys(),
    ...monthThroughput.keys(),
  ]);

  let minMonth: string | null = null;
  let maxMonth: string | null = null;
  if (period.preset !== "ALL") {
    minMonth = period.from.slice(0, 7);
    maxMonth = period.to.slice(0, 7);
  } else if (allMonthsFound.size > 0) {
    const sorted = Array.from(allMonthsFound).sort();
    minMonth = sorted[0];
    maxMonth = sorted[sorted.length - 1];
  }

  const monthlyFlow: MonthlyThroughputPoint[] = [];
  if (minMonth && maxMonth) {
    let cursor = minMonth;
    let cumulative = 0;
    let guard = 0;
    while (cursor <= maxMonth && guard < 120) {
      const entries = monthEntries.get(cursor) ?? 0;
      const throughput = monthThroughput.get(cursor) ?? 0;
      const netFlow = entries - throughput;
      cumulative += netFlow;
      monthlyFlow.push({
        month: cursor,
        label: formatMonthLabel(cursor),
        entries,
        throughput,
        netFlow,
        cumulativeNetFlow: cumulative,
      });
      cursor = addMonths(cursor, 1);
      guard++;
    }
  }

  // 3) Aging WIP, SLA & Forgotten Tickets (only open tickets)
  const agingWip: AgingWipItem[] = [];
  for (const t of tickets) {
    if (t.stage === "done") continue;
    const stage = t.stage as Exclude<TicketStage, "done">;
    const bgParent = isBgParent(t);
    const slaLimitDays =
      stage === "dev" && bgParent ? slaConfig.bgParentDev : slaConfig[stage];

    const lastHistDate =
      t.history.length > 0 ? t.history[t.history.length - 1].date : t.startDate;
    const ageDays = elapsedDays(lastHistDate, todayIso, dayMode);
    const ageBusinessDays = elapsedDays(lastHistDate, todayIso, "business");
    const ageCalendarDays = Math.max(0, diffCalendarDays(lastHistDate, todayIso));

    const excessDays = Math.max(0, ageDays - slaLimitDays);
    const slaStatus: SlaHealthStatus =
      ageDays > slaLimitDays
        ? "breached"
        : ageDays >= Math.max(1, Math.ceil(slaLimitDays * 0.75))
        ? "warning"
        : "ok";

    const updatedIso = t.note.updatedAt ? t.note.updatedAt.slice(0, 10) : t.startDate;
    const daysSinceUpdatedCalendar = Math.max(0, diffCalendarDays(updatedIso, todayIso));
    const daysSinceLastHistoryCalendar = ageCalendarDays;

    // RN-29: forgotten = no transition in # History AND no updated_at for > forgottenCalendarDays calendar days
    const isForgotten =
      daysSinceLastHistoryCalendar > slaConfig.forgottenCalendarDays &&
      daysSinceUpdatedCalendar > slaConfig.forgottenCalendarDays;

    agingWip.push({
      ticketId: t.note.id,
      slug: t.note.slug,
      title: t.note.title,
      kind: t.kind,
      systemLabel: t.systemLabel,
      stage,
      isBgParent: bgParent,
      stageEnteredDate: lastHistDate,
      ageDays,
      ageBusinessDays,
      ageCalendarDays,
      slaLimitDays,
      excessDays,
      slaStatus,
      daysSinceLastHistoryCalendar,
      daysSinceUpdatedCalendar,
      isForgotten,
      hasHistory: t.history.length > 0,
    });
  }

  agingWip.sort(
    (a, b) =>
      Number(b.slaStatus === "breached") - Number(a.slaStatus === "breached") ||
      b.excessDays - a.excessDays ||
      b.ageDays - a.ageDays
  );

  const forgottenTickets = agingWip
    .filter((item) => item.isForgotten)
    .sort((a, b) => b.daysSinceUpdatedCalendar - a.daysSinceUpdatedCalendar);

  // 4) Rework Anatomy (RN-29)
  const allReworkEvents: ReworkEventDetail[] = [];
  let sameDayCorrectionsIgnored = 0;
  let commonReworkCount = 0;
  let postProdRegressionCount = 0;
  let commonReworkLostDays = 0;
  let regressionLostDays = 0;
  const ticketsWithCommon = new Set<string>();
  const ticketsWithRegression = new Set<string>();
  const ticketsWithAnyRework = new Set<string>();

  for (const t of tickets) {
    const analysis = reworkByTicket.get(t.note.id)!;
    sameDayCorrectionsIgnored += analysis.sameDayCorrectionsIgnored;
    for (const ev of analysis.events) {
      allReworkEvents.push(ev);
      ticketsWithAnyRework.add(t.note.id);
      if (ev.type === "post_prod_regression") {
        postProdRegressionCount++;
        regressionLostDays += ev.lostDays;
        ticketsWithRegression.add(t.note.id);
      } else {
        commonReworkCount++;
        commonReworkLostDays += ev.lostDays;
        ticketsWithCommon.add(t.note.id);
      }
    }
  }

  allReworkEvents.sort(
    (a, b) =>
      Number(b.type === "post_prod_regression") -
        Number(a.type === "post_prod_regression") ||
      b.reopenDate.localeCompare(a.reopenDate)
  );

  const reworkDenominator = withHistoryCount > 0 ? withHistoryCount : tickets.length;
  const reworkAnatomy: ReworkAnatomyReport = {
    commonReworkCount,
    postProdRegressionCount,
    sameDayCorrectionsIgnored,
    ticketsWithCommonRework: ticketsWithCommon.size,
    ticketsWithPostProdRegression: ticketsWithRegression.size,
    ticketsWithAnyRework: ticketsWithAnyRework.size,
    reworkRatePct:
      reworkDenominator > 0
        ? Math.round((ticketsWithAnyRework.size / reworkDenominator) * 100)
        : 0,
    postProdRegressionRatePct:
      completedTickets > 0
        ? Math.round((ticketsWithRegression.size / completedTickets) * 100)
        : 0,
    totalLostDays: commonReworkLostDays + regressionLostDays,
    commonReworkLostDays,
    regressionLostDays,
    events: allReworkEvents,
  };

  // 5) Comparative Ranking by System and by Kind
  const buildRanking = (
    keyFn: (t: EnrichedTicket) => { key: string; label: string }
  ): ComparativeGroupRanking[] => {
    const groups = new Map<
      string,
      {
        label: string;
        total: number;
        open: number;
        completed: number;
        leads: number[];
        homs: number[];
        reworkEvents: number;
        reworkTickets: number;
        postProdRegressions: number;
      }
    >();

    for (const t of tickets) {
      const { key, label } = keyFn(t);
      const grp = groups.get(key) ?? {
        label,
        total: 0,
        open: 0,
        completed: 0,
        leads: [],
        homs: [],
        reworkEvents: 0,
        reworkTickets: 0,
        postProdRegressions: 0,
      };
      grp.total++;
      if (t.stage === "done") {
        grp.completed++;
        grp.leads.push(elapsedDays(t.startDate, t.endDate, dayMode));
      } else {
        grp.open++;
      }

      const st = stageTotalsByTicket.get(t.note.id)!;
      if (t.history.length > 0 && st.touched.has("hom")) {
        grp.homs.push(st.hom);
      }

      const rw = reworkByTicket.get(t.note.id)!;
      if (rw.events.length > 0) {
        grp.reworkTickets++;
        grp.reworkEvents += rw.events.length;
        grp.postProdRegressions += rw.events.filter(
          (e) => e.type === "post_prod_regression"
        ).length;
      }
      groups.set(key, grp);
    }

    return Array.from(groups.entries())
      .map(([key, grp]) => {
        const leadSum = summarizePercentiles(grp.leads);
        const homSum = summarizePercentiles(grp.homs);
        return {
          key,
          label: grp.label,
          totalCount: grp.total,
          openCount: grp.open,
          completedCount: grp.completed,
          leadTimeP50: leadSum.medianP50,
          leadTimeP85: leadSum.p85,
          leadTimeAvg: leadSum.avg,
          homTimeP50: homSum.medianP50,
          homTimeAvg: homSum.avg,
          reworkEventsCount: grp.reworkEvents,
          reworkTicketsCount: grp.reworkTickets,
          reworkRatePct:
            grp.total > 0 ? Math.round((grp.reworkTickets / grp.total) * 100) : 0,
          postProdRegressionsCount: grp.postProdRegressions,
        };
      })
      .sort(
        (a, b) =>
          b.totalCount - a.totalCount ||
          (b.leadTimeP50 ?? -1) - (a.leadTimeP50 ?? -1) ||
          a.label.localeCompare(b.label, "pt-BR")
      );
  };

  const bySystem = buildRanking((t) => ({
    key: t.systemLabel || "Geral",
    label: t.systemLabel || "Geral",
  }));

  const byKind = buildRanking((t) => ({
    key: t.kind,
    label: KIND_LABELS[t.kind] ?? t.kind.toUpperCase(),
  }));

  // 6) BG -> TK Hierarchy Progress
  const bgTickets = tickets.filter(
    (t) =>
      t.kind === "bg" ||
      t.childRefs.length > 0 ||
      (childrenByParentId.get(t.note.id)?.length ?? 0) > 0
  );

  const bgProgress: BgHierarchyProgressItem[] = bgTickets
    .map((bg) => {
      const linkedSet = new Map<string, EnrichedTicket>();
      for (const ch of childrenByParentId.get(bg.note.id) ?? []) {
        linkedSet.set(ch.note.id, ch);
      }

      const unresolvedChildRefs: string[] = [];
      for (const ref of bg.note.properties.child ?? []) {
        const match =
          (ref.slug ? ticketBySlug.get(ref.slug) : undefined) ??
          ticketByTitleLower.get(ref.label.trim().toLowerCase());
        if (match && match.note.id !== bg.note.id) {
          linkedSet.set(match.note.id, match);
        } else if (ref.label.trim()) {
          unresolvedChildRefs.push(ref.label.trim());
        }
      }

      const childrenList = Array.from(linkedSet.values()).map((ch) => {
        const chLastDate =
          ch.history.length > 0
            ? ch.history[ch.history.length - 1].date
            : ch.startDate;
        return {
          id: ch.note.id,
          slug: ch.note.slug,
          title: ch.note.title,
          stage: ch.stage,
          currentStageDays:
            ch.stage === "done" ? 0 : elapsedDays(chLastDate, todayIso, dayMode),
        };
      });

      const totalChildren = childrenList.length;
      const doneChildren = childrenList.filter((c) => c.stage === "done").length;
      const openChildren = totalChildren - doneChildren;

      const bgLastDate =
        bg.history.length > 0
          ? bg.history[bg.history.length - 1].date
          : bg.startDate;
      const bgStageDays =
        bg.stage === "done" ? 0 : elapsedDays(bgLastDate, todayIso, dayMode);
      const bgSlaLimitDays =
        bg.stage === "dev"
          ? slaConfig.bgParentDev
          : bg.stage === "done"
          ? slaConfig.bgParentDev
          : slaConfig[bg.stage];

      const progressPct =
        totalChildren > 0
          ? Math.round((doneChildren / totalChildren) * 100)
          : bg.stage === "done"
          ? 100
          : 0;

      return {
        bgId: bg.note.id,
        bgSlug: bg.note.slug,
        bgTitle: bg.note.title,
        bgStage: bg.stage,
        systemLabel: bg.systemLabel,
        bgStageDays,
        bgSlaLimitDays,
        bgSlaBreached: bg.stage !== "done" && bgStageDays > bgSlaLimitDays,
        totalChildren,
        doneChildren,
        openChildren,
        unresolvedChildRefs,
        progressPct,
        isBlockedByOpenTk: bg.stage !== "done" && openChildren > 0,
        doneWithOpenTk: bg.stage === "done" && openChildren > 0,
        children: childrenList,
      };
    })
    .filter((item) => item.totalChildren > 0 || item.unresolvedChildRefs.length > 0 || item.bgStage !== "done")
    .sort(
      (a, b) =>
        Number(b.doneWithOpenTk) - Number(a.doneWithOpenTk) ||
        Number(b.isBlockedByOpenTk) - Number(a.isBlockedByOpenTk) ||
        Number(b.bgStage !== "done") - Number(a.bgStage !== "done") ||
        a.progressPct - b.progressPct
    );

  // 7) Dev WIP Report
  const currentDevItems = agingWip.filter((a) => a.stage === "dev");
  const currentTodoItems = agingWip.filter((a) => a.stage === "todo");
  const currentHomItems = agingWip.filter((a) => a.stage === "hom");
  const concurrency = computeDevConcurrency(
    tickets,
    segmentsByTicket,
    todayIso,
    period
  );

  const devWip: DevWipReport = {
    currentDevWip: currentDevItems.length,
    currentTodoWip: currentTodoItems.length,
    currentHomWip: currentHomItems.length,
    totalOpenWip: agingWip.length,
    maxConcurrentDevWip: Math.max(concurrency.maxConcurrent, currentDevItems.length),
    avgConcurrentDevWip: concurrency.avgConcurrent,
    devWipHighAlert: currentDevItems.length >= 3,
    currentDevTickets: currentDevItems.map((d) => ({
      id: d.ticketId,
      slug: d.slug,
      title: d.title,
      systemLabel: d.systemLabel,
      kind: d.kind,
      ageDays: d.ageDays,
      slaLimitDays: d.slaLimitDays,
      slaBreached: d.slaStatus === "breached",
    })),
  };

  return {
    dayMode,
    period,
    slaConfig,
    summary: {
      totalTickets: tickets.length,
      openTickets,
      completedTickets,
      withHistoryCount,
      withoutHistoryCount,
      slaBreachedCount: agingWip.filter((a) => a.slaStatus === "breached").length,
      forgottenCount: forgottenTickets.length,
    },
    leadTime,
    cycleTime,
    stageMetrics,
    flowEfficiency,
    monthlyFlow,
    bySystem,
    byKind,
    bgProgress,
    agingWip,
    forgottenTickets,
    reworkAnatomy,
    devWip,
  };
}
