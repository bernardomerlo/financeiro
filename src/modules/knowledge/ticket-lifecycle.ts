import { getNoteContextLabel } from "./knowledge-spaces";
import type { NoteProperties, NoteSummaryDTO } from "./types";

export type TicketStage = "todo" | "dev" | "hom" | "done";

export interface TicketStageMeta {
  id: TicketStage;
  label: string;
  shortLabel: string;
  color: string;
  badgeClass: string;
  dotClass: string;
}

export const TICKET_STAGE_ORDER: TicketStage[] = ["todo", "dev", "hom", "done"];

export const TICKET_STAGES: Record<TicketStage, TicketStageMeta> = {
  todo: {
    id: "todo",
    label: "A Fazer (Todo)",
    shortLabel: "Todo",
    color: "#64748b",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
    dotClass: "bg-slate-500",
  },
  dev: {
    id: "dev",
    label: "Em Dev",
    shortLabel: "Dev",
    color: "#2563eb",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
    dotClass: "bg-blue-600",
  },
  hom: {
    id: "hom",
    label: "Homologação",
    shortLabel: "Hom",
    color: "#d97706",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  done: {
    id: "done",
    label: "Concluído",
    shortLabel: "Done",
    color: "#16a34a",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dotClass: "bg-emerald-600",
  },
};

export interface TicketHistoryEntry {
  date: string; // YYYY-MM-DD
  rawStatus: string;
  stage: TicketStage;
}

export interface TicketSegment {
  stage: TicketStage;
  rawStatus: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  durationDays: number;
  color: string;
  isCurrent: boolean;
  isRework: boolean;
}

export interface EnrichedTicket {
  note: NoteSummaryDTO;
  kind: "bg" | "tk" | "css" | "pbi";
  stage: TicketStage;
  rawStatus: string;
  startDate: string;
  endDate: string;
  systemLabel: string;
  systemSlug: string | null;
  childRefs: string[];
  parentBgId: string | null;
  history: TicketHistoryEntry[];
  segments: TicketSegment[];
  reworkCount: number;
  totalLeadTimeDays: number;
  currentStatusDays: number;
}

export interface TicketAnalyticsReport {
  totalTickets: number;
  openTickets: number;
  completedTickets: number;
  avgLeadTimeDays: number;
  avgCycleTimeDays: number;
  totalReworks: number;
  reworkRatePercent: number;
  stageStats: Array<{
    stage: TicketStage;
    label: string;
    color: string;
    totalDays: number;
    avgDays: number;
    ticketCount: number;
  }>;
  reworkTickets: EnrichedTicket[];
  recentTransitions: Array<{
    ticketId: string;
    ticketSlug: string;
    ticketTitle: string;
    date: string;
    fromStage?: TicketStage;
    toStage: TicketStage;
    rawStatus: string;
  }>;
}

export function normalizeTicketStage(rawStatus?: string | null): TicketStage {
  const clean = (rawStatus ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[-_\s]/g, "");

  if (
    clean === "done" ||
    clean === "prod" ||
    clean === "producao" ||
    clean === "concluido" ||
    clean === "completed" ||
    clean === "closed" ||
    clean === "finalizado" ||
    clean === "fechado" ||
    clean === "pronto"
  ) {
    return "done";
  }

  if (
    clean === "hom" ||
    clean === "homolog" ||
    clean === "homologacao" ||
    clean === "qa" ||
    clean === "staging" ||
    clean === "review" ||
    clean === "teste" ||
    clean === "test"
  ) {
    return "hom";
  }

  if (
    clean === "dev" ||
    clean === "development" ||
    clean === "desenvolvimento" ||
    clean === "emdesenvolvimento" ||
    clean === "inprogress" ||
    clean === "emandamento" ||
    clean === "wip"
  ) {
    return "dev";
  }

  return "todo";
}

export function parseIsoDateFlexible(raw: string): string | null {
  const s = raw.trim();
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  const br = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (br) {
    const d = Number(br[1]);
    const m = Number(br[2]);
    const y = Number(br[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  return null;
}

export function diffDaysInclusive(startIso: string, endIso: string): number {
  const s = Date.parse(`${startIso}T00:00:00Z`);
  const e = Date.parse(`${endIso}T00:00:00Z`);
  if (Number.isNaN(s) || Number.isNaN(e)) return 1;
  return Math.max(1, Math.round((e - s) / 86_400_000) + 1);
}

export function diffDaysExclusive(startIso: string, endIso: string): number {
  const s = Date.parse(`${startIso}T00:00:00Z`);
  const e = Date.parse(`${endIso}T00:00:00Z`);
  if (Number.isNaN(s) || Number.isNaN(e)) return 1;
  return Math.max(1, Math.round((e - s) / 86_400_000));
}

export function parseTicketHistory(contentMarkdown: string): TicketHistoryEntry[] {
  if (!contentMarkdown) return [];
  const normalized = contentMarkdown.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");

  const entries: TicketHistoryEntry[] = [];
  let inHistory = false;
  let historyHeadingLevel = 1;

  for (const line of lines) {
    const trimmed = line.trim();
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      if (headingMatch[2].trim().toLowerCase() === "history") {
        inHistory = true;
        historyHeadingLevel = headingMatch[1].length;
        continue;
      }
      if (inHistory && headingMatch[1].length <= historyHeadingLevel) {
        break;
      }
    }

    if (!inHistory || !trimmed) continue;

    // Matches:
    // - [2026-08-19](/bujo/2026-08-19) - dev
    // - [[ 2026-09-02]] - done
    // - 2026-08-19 - dev
    const m = trimmed.match(
      /^[-*+]\s+(?:\[\s*([^\]\s]+)\s*\]\([^)]+\)|\[\[\s*([^\]]+?)\s*\]\]|([0-9/.-]+))\s*[-:]\s*(.+)$/
    );
    if (!m) continue;

    const rawDate = (m[1] || m[2] || m[3] || "").trim();
    const rawStatus = (m[4] || "").trim();
    const date = parseIsoDateFlexible(rawDate);
    if (!date || !rawStatus) continue;

    entries.push({
      date,
      rawStatus,
      stage: normalizeTicketStage(rawStatus),
    });
  }

  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

export function appendHistoryTransitionToMarkdown(
  contentMarkdown: string,
  nextStage: TicketStage,
  dateIso: string
): string {
  const normalized = contentMarkdown.replace(/\r\n/g, "\n");
  const newLine = `- [${dateIso}](/bujo/${dateIso}) - ${nextStage}`;
  const historyHeaderRegex = /^(#{1,6})\s+History\s*$/im;
  const match = historyHeaderRegex.exec(normalized);

  if (!match || match.index === undefined) {
    const trimmedEnd = normalized.trimEnd();
    return trimmedEnd
      ? `${trimmedEnd}\n\n# History\n\n${newLine}\n`
      : `# History\n\n${newLine}\n`;
  }

  const headerEnd = match.index + match[0].length;
  const beforeHeader = normalized.slice(0, headerEnd);
  const afterHeader = normalized.slice(headerEnd);
  const afterLines = afterHeader.split("\n");
  const level = match[1].length;
  const nextHeadingRe = new RegExp(`^#{1,${level}}\\s+`);

  let splitIdx = afterLines.length;
  for (let i = 1; i < afterLines.length; i++) {
    if (nextHeadingRe.test((afterLines[i] ?? "").trim())) {
      splitIdx = i;
      break;
    }
  }

  const sectionLines = afterLines.slice(0, splitIdx);
  const tailLines = afterLines.slice(splitIdx);

  // Avoid consecutive identical same-day same-stage duplicate lines
  const nonEmptySection = sectionLines.filter((l) => l.trim().length > 0);
  const lastLine = nonEmptySection[nonEmptySection.length - 1]?.trim();
  if (lastLine === newLine) {
    return normalized;
  }

  const bodyPart = sectionLines.join("\n").trimEnd();
  const updatedSection = bodyPart ? `${bodyPart}\n${newLine}` : `\n\n${newLine}`;
  const tailPart =
    tailLines.length > 0 ? `\n\n${tailLines.join("\n").trimStart()}` : "\n";

  return `${beforeHeader}${updatedSection}${tailPart}`;
}

export function applyTicketStatusTransition(input: {
  properties: NoteProperties;
  contentMarkdown: string;
  nextStatus: string;
  dateIso: string;
}): {
  properties: NoteProperties;
  contentMarkdown: string;
  nextStage: TicketStage;
} {
  const nextStage = normalizeTicketStage(input.nextStatus);
  const nextProps: NoteProperties = {
    ...input.properties,
    status: nextStage,
  };

  if (!nextProps.start) {
    nextProps.start = input.dateIso;
  }

  if (nextStage === "done") {
    nextProps.end = nextProps.end || input.dateIso;
  } else {
    nextProps.end = null;
  }

  const nextMarkdown = appendHistoryTransitionToMarkdown(
    input.contentMarkdown,
    nextStage,
    input.dateIso
  );

  return {
    properties: nextProps,
    contentMarkdown: nextMarkdown,
    nextStage,
  };
}

export function buildTicketTimeline(
  note: NoteSummaryDTO,
  contentMarkdown: string,
  todayIso: string
): EnrichedTicket {
  const history = parseTicketHistory(contentMarkdown);
  const rawStatus =
    note.properties.status?.trim() ||
    history[history.length - 1]?.rawStatus ||
    "todo";
  const stage = normalizeTicketStage(rawStatus);

  const parsedStart = note.properties.start
    ? parseIsoDateFlexible(note.properties.start)
    : null;
  const parsedEnd = note.properties.end
    ? parseIsoDateFlexible(note.properties.end)
    : null;

  const startDate =
    parsedStart ||
    history[0]?.date ||
    note.updatedAt.slice(0, 10) ||
    todayIso;

  let endDate =
    parsedEnd ||
    (stage === "done"
      ? history[history.length - 1]?.date || startDate
      : todayIso);

  if (endDate < startDate) {
    endDate = startDate;
  }

  const segments: TicketSegment[] = [];
  let reworkCount = 0;

  if (history.length === 0) {
    segments.push({
      stage,
      rawStatus,
      startDate,
      endDate,
      durationDays: diffDaysInclusive(startDate, endDate),
      color: TICKET_STAGES[stage].color,
      isCurrent: true,
      isRework: false,
    });
  } else {
    const seenStages = new Set<TicketStage>();
    for (let i = 0; i < history.length; i++) {
      const entry = history[i];
      const next = history[i + 1];
      const segStart = i === 0 ? startDate : entry.date;
      const segEnd = next
        ? next.date < segStart
          ? segStart
          : next.date
        : endDate < segStart
        ? segStart
        : endDate;

      const isRework = seenStages.has(entry.stage) && entry.stage !== "done";
      if (isRework) reworkCount++;
      seenStages.add(entry.stage);

      segments.push({
        stage: entry.stage,
        rawStatus: entry.rawStatus,
        startDate: segStart,
        endDate: segEnd,
        durationDays: next
          ? diffDaysExclusive(segStart, segEnd)
          : diffDaysInclusive(segStart, segEnd),
        color: TICKET_STAGES[entry.stage].color,
        isCurrent: i === history.length - 1,
        isRework,
      });
    }
  }

  const lastHistDate = history[history.length - 1]?.date || startDate;
  const currentStatusDays =
    stage === "done" ? 0 : diffDaysInclusive(lastHistDate, todayIso);

  const upperTitle = note.title.trim().toUpperCase();
  const childRefs = (note.properties.child ?? []).map((c) => c.label);
  const kind: EnrichedTicket["kind"] =
    upperTitle.startsWith("BG-") || childRefs.length > 0
      ? "bg"
      : upperTitle.startsWith("CSS-") ||
        (note.properties.externalUrl ?? "").includes("css.sefaz")
      ? "css"
      : upperTitle.startsWith("TK-")
      ? "tk"
      : "pbi";

  const systemLabel =
    note.properties.systemRef?.[0]?.label ??
    getNoteContextLabel({
      category: note.category,
      folderPath: note.folderPath,
      noteType: note.noteType,
      properties: note.properties,
    });
  const systemSlug = note.properties.systemRef?.[0]?.slug ?? null;

  return {
    note,
    kind,
    stage,
    rawStatus,
    startDate,
    endDate,
    systemLabel,
    systemSlug,
    childRefs,
    parentBgId: null,
    history,
    segments,
    reworkCount,
    totalLeadTimeDays: diffDaysInclusive(startDate, endDate),
    currentStatusDays,
  };
}

export function linkTicketHierarchy(tickets: EnrichedTicket[]): EnrichedTicket[] {
  const byTitle = new Map<string, EnrichedTicket>();
  const bySlug = new Map<string, EnrichedTicket>();
  for (const t of tickets) {
    byTitle.set(t.note.title.trim().toLowerCase(), t);
    bySlug.set(t.note.slug, t);
  }

  for (const parent of tickets) {
    for (const ref of parent.note.properties.child ?? []) {
      const child =
        (ref.slug ? bySlug.get(ref.slug) : undefined) ??
        byTitle.get(ref.label.trim().toLowerCase());
      if (child && child.note.id !== parent.note.id) {
        child.parentBgId = parent.note.id;
      }
    }
  }
  return tickets;
}

export function computeTicketAnalytics(
  tickets: EnrichedTicket[]
): TicketAnalyticsReport {
  const totalTickets = tickets.length;
  let completedTickets = 0;
  let openTickets = 0;
  let doneLeadSum = 0;
  let totalReworks = 0;

  const stageAcc = new Map<TicketStage, { totalDays: number; ticketCount: number }>();
  for (const st of TICKET_STAGE_ORDER) {
    stageAcc.set(st, { totalDays: 0, ticketCount: 0 });
  }

  const reworkTickets: EnrichedTicket[] = [];
  const recentTransitions: TicketAnalyticsReport["recentTransitions"] = [];

  for (const t of tickets) {
    if (t.stage === "done") {
      completedTickets++;
      doneLeadSum += t.totalLeadTimeDays;
    } else {
      openTickets++;
    }

    if (t.reworkCount > 0) {
      totalReworks += t.reworkCount;
      reworkTickets.push(t);
    }

    for (const seg of t.segments) {
      const acc = stageAcc.get(seg.stage);
      if (acc) {
        acc.totalDays += seg.durationDays;
        acc.ticketCount += 1;
      }
    }

    for (let i = 0; i < t.history.length; i++) {
      const cur = t.history[i];
      const prev = i > 0 ? t.history[i - 1] : undefined;
      recentTransitions.push({
        ticketId: t.note.id,
        ticketSlug: t.note.slug,
        ticketTitle: t.note.title,
        date: cur.date,
        fromStage: prev?.stage,
        toStage: cur.stage,
        rawStatus: cur.rawStatus,
      });
    }
  }

  recentTransitions.sort((a, b) => b.date.localeCompare(a.date));
  reworkTickets.sort((a, b) => b.reworkCount - a.reworkCount);

  const stageStats = TICKET_STAGE_ORDER.map((stage) => {
    const acc = stageAcc.get(stage)!;
    const avgDays =
      acc.ticketCount > 0
        ? Math.round((acc.totalDays / acc.ticketCount) * 10) / 10
        : 0;
    return {
      stage,
      label: TICKET_STAGES[stage].shortLabel,
      color: TICKET_STAGES[stage].color,
      totalDays: acc.totalDays,
      avgDays,
      ticketCount: acc.ticketCount,
    };
  });

  const avgLeadTimeDays =
    completedTickets > 0
      ? Math.round((doneLeadSum / completedTickets) * 10) / 10
      : 0;
  const avgCycleTimeDays =
    Math.round(stageStats.reduce((sum, s) => sum + s.avgDays, 0) * 10) / 10;
  const reworkRatePercent =
    totalTickets > 0 ? Math.round((reworkTickets.length / totalTickets) * 100) : 0;

  return {
    totalTickets,
    openTickets,
    completedTickets,
    avgLeadTimeDays,
    avgCycleTimeDays,
    totalReworks,
    reworkRatePercent,
    stageStats,
    reworkTickets,
    recentTransitions: recentTransitions.slice(0, 25),
  };
}
