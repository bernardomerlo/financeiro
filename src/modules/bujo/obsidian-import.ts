import { createHash } from "node:crypto";
import {
  extractWikilinks,
  isValidIsoDate,
  MONTH_NAMES_PT,
} from "./bujo-utils";
import type { BujoTaskSource, BujoTaskStatus } from "./types";

export interface ParsedImportedTask {
  id: string;
  date: string | null;
  year: number;
  month: number | null;
  parentId: string | null;
  title: string;
  url: string | null;
  status: BujoTaskStatus;
  source: BujoTaskSource;
  sortOrder: number;
  links: Array<{ targetRaw: string; targetSlug: string }>;
}

export interface ParsedImportedDay {
  date: string;
  todayNote: string;
  yesterdayNote: string | null;
  gymOverride: number | null;
  cardioOverride: number | null;
  vitamin: number;
  readingOverride: number | null;
  sleepMinutesOverride: number | null;
  sleepScoreOverride: number | null;
  tasks: ParsedImportedTask[];
  noteLinks: Array<{ targetRaw: string; targetSlug: string }>;
}

export interface ParsedImportedMonth {
  yearMonth: string;
  considerationsMarkdown: string;
}

export interface ParsedAnnualLogResult {
  goals: ParsedImportedTask[];
  commitments: ParsedImportedTask[];
}

function deterministicImportId(prefix: string, seed: string): string {
  const digest = createHash("sha1").update(seed).digest("hex").slice(0, 16);
  return `${prefix}_${digest}`;
}

export function cleanObsidianWikilinksToPlainText(text: string): string {
  return text
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function stripTrailingMonthBacklinks(markdown: string): string {
  const monthPattern = new RegExp(
    `^\\[\\[(?:${MONTH_NAMES_PT.join("|")}|Marco)\\]\\]\\s*$`,
    "i"
  );
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  while (lines.length > 0) {
    const last = lines[lines.length - 1].trim();
    if (!last || monthPattern.test(last)) {
      lines.pop();
    } else {
      break;
    }
  }
  // Trim leading empty lines too
  while (lines.length > 0 && !lines[0].trim()) {
    lines.shift();
  }
  return lines.join("\n").trim();
}

export function parseObsidianSleepDuration(
  raw: string | undefined | null
): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned === "none" || cleaned === "null" || cleaned === "-") {
    return null;
  }

  // Handles "7h 34m" as well as occasional typos like "7h 34h"
  const hmMatch = cleaned.match(
    /^(\d+(?:[.,]\d+)?)\s*h(?:\s*(\d+)\s*[mh]?)?$/i
  );
  if (hmMatch) {
    const hours = Number(hmMatch[1].replace(",", "."));
    const mins = hmMatch[2] ? Number(hmMatch[2]) : 0;
    if (!Number.isFinite(hours) || !Number.isFinite(mins)) return null;
    const total = Math.round(hours * 60 + mins);
    return total > 0 ? total : null;
  }

  const mMatch = cleaned.match(/^(\d+)\s*m$/i);
  if (mMatch) {
    const mins = Number(mMatch[1]);
    return Number.isFinite(mins) && mins > 0 ? mins : null;
  }

  return null;
}

export function parseObsidianSleepScore(
  raw: string | undefined | null
): number | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.max(1, Math.min(100, Math.round(num)));
}

export function parseObsidianBoolean(
  raw: string | undefined | null
): boolean | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (v === "true" || v === "sim" || v === "1" || v === "yes") return true;
  if (v === "false" || v === "nao" || v === "não" || v === "0" || v === "no") {
    return false;
  }
  return null;
}

function parseTaskLineDetails(
  rawBody: string,
  checkboxChar: string
): {
  title: string;
  url: string | null;
  status: BujoTaskStatus;
  extractedDate: string | null;
  links: Array<{ targetRaw: string; targetSlug: string }>;
} {
  let working = rawBody.trim();
  let isCancelled = false;

  if (working.startsWith("~~") && working.endsWith("~~") && working.length > 4) {
    working = working.slice(2, -2).trim();
    isCancelled = true;
  }

  if (checkboxChar === "-" || /\bCancelado\b/i.test(working)) {
    isCancelled = true;
  }

  // Extract inline date if task starts with [[YYYY-MM-DD]] or YYYY-MM-DD
  let extractedDate: string | null = null;
  const datePrefixMatch = working.match(
    /^(?:\[\[(\d{4}-\d{2}-\d{2})(?:\|[^\]]*)?\]\]|(\d{4}-\d{2}-\d{2}))(?:\s*[-–—]\s*(.*))?$/
  );
  if (datePrefixMatch) {
    const candidate = datePrefixMatch[1] || datePrefixMatch[2];
    if (candidate && isValidIsoDate(candidate)) {
      extractedDate = candidate;
      working = (datePrefixMatch[3] ?? "").trim();
    }
  }

  const links = extractWikilinks(working);

  // Extract standalone URL if present
  const urlMatch = working.match(/https?:\/\/[^\s)]+/);
  const url = urlMatch ? urlMatch[0] : null;
  if (url) {
    working = working
      .replace(url, "")
      .replace(/\s{2,}/g, " ")
      .replace(/^[-–—:\s]+|[-–—:\s]+$/g, "")
      .trim();
    if (!working) {
      working = url;
    }
  }

  const cleanTitle = cleanObsidianWikilinksToPlainText(working);
  const status: BujoTaskStatus = isCancelled
    ? "cancelled"
    : checkboxChar.toLowerCase() === "x"
      ? "done"
      : "todo";

  return {
    title: cleanTitle,
    url,
    status,
    extractedDate,
    links,
  };
}

export function parseObsidianDayMarkdown(
  date: string,
  rawContent: string
): ParsedImportedDay {
  const normalized = rawContent.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");

  const fm: Record<string, string> = {};
  let bodyStartLine = 0;

  if (lines[0]?.trim() === "---") {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === "---") {
        bodyStartLine = i + 1;
        break;
      }
      const kv = lines[i].match(/^([^:]+):\s*(.*)$/);
      if (kv) {
        fm[kv[1].trim().toLowerCase()] = kv[2].trim();
      }
    }
  }

  const sleepMinutesOverride = parseObsidianSleepDuration(fm["sono"]);
  const sleepScoreOverride = parseObsidianSleepScore(fm["nota sono"]);
  const gymBool = parseObsidianBoolean(fm["academia"]);
  const cardioBool = parseObsidianBoolean(fm["cardio"]);
  const vitaminBool = parseObsidianBoolean(fm["vitamina"]);
  const readingBool = parseObsidianBoolean(fm["leitura"]);

  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));

  const tasks: ParsedImportedTask[] = [];
  let lastTopLevelTaskId: string | null = null;
  let sortCounter = 0;

  // Walk body for tasks & consideration blocks
  let inFence = false;
  let considerationMode: "none" | "direct" | "ontem" | "hoje" = "none";
  const directLines: string[] = [];
  const ontemLines: string[] = [];
  const hojeLines: string[] = [];

  for (let i = bodyStartLine; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    if (/^###\s+Considera[çc][õo]es do dia\s*:?\s*$/i.test(trimmed)) {
      considerationMode = "direct";
      continue;
    }
    if (considerationMode !== "none" && /^####\s+Ontem\s*:?\s*$/i.test(trimmed)) {
      considerationMode = "ontem";
      continue;
    }
    if (considerationMode !== "none" && /^####\s+Hoje\s*:?\s*$/i.test(trimmed)) {
      considerationMode = "hoje";
      continue;
    }

    if (considerationMode === "direct") {
      directLines.push(line);
      continue;
    }
    if (considerationMode === "ontem") {
      ontemLines.push(line);
      continue;
    }
    if (considerationMode === "hoje") {
      hojeLines.push(line);
      continue;
    }

    // Outside consideration section: parse markdown checkboxes cleanly
    const subMatch = line.match(/^[\t ]+-\s+\[([ xX\-])\]\s*(.*)$/);
    if (subMatch && lastTopLevelTaskId) {
      const details = parseTaskLineDetails(subMatch[2], subMatch[1]);
      if (details.title) {
        sortCounter += 1;
        tasks.push({
          id: deterministicImportId(
            "imp_task",
            `${date}|sub|${lastTopLevelTaskId}|${sortCounter}|${details.title}`
          ),
          date,
          year,
          month,
          parentId: lastTopLevelTaskId,
          title: details.title,
          url: details.url,
          status: details.status,
          source: "daily",
          sortOrder: sortCounter * 10,
          links: details.links,
        });
      }
      continue;
    }

    const topMatch = line.match(/^-\s+\[([ xX\-])\]\s*(.*)$/);
    if (topMatch) {
      const details = parseTaskLineDetails(topMatch[2], topMatch[1]);
      if (details.title) {
        sortCounter += 1;
        const taskId = deterministicImportId(
          "imp_task",
          `${date}|top|${sortCounter}|${details.title}`
        );
        lastTopLevelTaskId = taskId;
        tasks.push({
          id: taskId,
          date,
          year,
          month,
          parentId: null,
          title: details.title,
          url: details.url,
          status: details.status,
          source: "daily",
          sortOrder: sortCounter * 10,
          links: details.links,
        });
      }
    }
  }

  const hojeText = stripTrailingMonthBacklinks(hojeLines.join("\n"));
  const directText = stripTrailingMonthBacklinks(directLines.join("\n"));
  const ontemText = stripTrailingMonthBacklinks(ontemLines.join("\n"));

  const todayNote = hojeText || directText;
  const yesterdayNote =
    ontemText && ontemText !== todayNote ? ontemText : null;
  const noteLinks = extractWikilinks(todayNote);

  return {
    date,
    todayNote,
    yesterdayNote,
    gymOverride: gymBool === true ? 1 : null,
    cardioOverride: cardioBool === true ? 1 : null,
    vitamin: vitaminBool === true ? 1 : 0,
    readingOverride: readingBool === true ? 1 : null,
    sleepMinutesOverride,
    sleepScoreOverride,
    tasks,
    noteLinks,
  };
}

export function parseObsidianMonthMarkdown(
  yearMonth: string,
  rawContent: string
): ParsedImportedMonth {
  const lines = rawContent.replace(/\r\n/g, "\n").split("\n");
  let inConsiderations = false;
  let inFence = false;
  const collected: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      if (inConsiderations) continue;
    }
    if (inFence) continue;

    if (/^##\s+Considera[çc][õo]es\s*$/i.test(trimmed)) {
      inConsiderations = true;
      continue;
    }
    if (inConsiderations && /^#{1,2}\s+/.test(trimmed)) {
      break;
    }
    if (inConsiderations) {
      collected.push(line);
    }
  }

  return {
    yearMonth,
    considerationsMarkdown: collected.join("\n").trim(),
  };
}

function resolveMonthNumberFromHeading(heading: string): number | null {
  const clean = heading
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
  const index = MONTH_NAMES_PT.findIndex((m) => {
    const norm = m
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "");
    return norm === clean;
  });
  return index >= 0 ? index + 1 : null;
}

export function parseObsidianAnnualLog(
  year: number,
  rawContent: string
): ParsedAnnualLogResult {
  const lines = rawContent.replace(/\r\n/g, "\n").split("\n");
  const goals: ParsedImportedTask[] = [];
  const commitments: ParsedImportedTask[] = [];

  let section: "none" | "goals" | "monthly" = "none";
  let currentMonth: number | null = null;
  let inFence = false;
  let goalOrder = 0;
  let commitOrder = 0;

  let activeParentDate: string | null = null;
  let activeParentTaskId: string | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    if (/^##\s+Objetivos Anuais/i.test(trimmed)) {
      section = "goals";
      activeParentDate = null;
      activeParentTaskId = null;
      continue;
    }
    if (/^#\s+Log Mensal/i.test(trimmed)) {
      section = "monthly";
      activeParentDate = null;
      activeParentTaskId = null;
      continue;
    }
    if (section === "goals" && (/^---+$/.test(trimmed) || /^##\s+/.test(trimmed))) {
      section = "none";
      continue;
    }

    if (section === "monthly") {
      const mHeading = trimmed.match(/^##\s+(.+)$/);
      if (mHeading) {
        currentMonth = resolveMonthNumberFromHeading(mHeading[1]);
        activeParentDate = null;
        activeParentTaskId = null;
        continue;
      }
    }

    if (section === "goals") {
      const gm = line.match(/^-\s+\[([ xX\-])\]\s*(.*)$/);
      if (gm) {
        const details = parseTaskLineDetails(gm[2], gm[1]);
        if (details.title) {
          goalOrder += 1;
          goals.push({
            id: deterministicImportId(
              "imp_goal",
              `${year}|${goalOrder}|${details.title}`
            ),
            date: null,
            year,
            month: null,
            parentId: null,
            title: details.title,
            url: details.url,
            status: details.status,
            source: "goal",
            sortOrder: goalOrder * 10,
            links: details.links,
          });
        }
      }
      continue;
    }

    if (section === "monthly" && currentMonth != null) {
      const subMatch = line.match(/^[\t ]+-\s+\[([ xX\-])\]\s*(.*)$/);
      if (subMatch) {
        const details = parseTaskLineDetails(subMatch[2], subMatch[1]);
        if (details.title) {
          commitOrder += 1;
          const dateToUse = details.extractedDate ?? activeParentDate;
          const monthToUse = dateToUse
            ? Number(dateToUse.slice(5, 7))
            : currentMonth;
          commitments.push({
            id: deterministicImportId(
              "imp_ann",
              `${year}|m${monthToUse}|${dateToUse ?? "nodate"}|${
                activeParentTaskId ?? "root"
              }|${commitOrder}|${details.title}`
            ),
            date: dateToUse,
            year,
            month: monthToUse,
            parentId: activeParentTaskId,
            title: details.title,
            url: details.url,
            status: details.status,
            source: "annual_log",
            sortOrder: commitOrder * 10,
            links: details.links,
          });
        }
        continue;
      }

      const topMatch = line.match(/^-\s+\[([ xX\-])\]\s*(.*)$/);
      if (topMatch) {
        const details = parseTaskLineDetails(topMatch[2], topMatch[1]);
        const targetDate = details.extractedDate;
        const targetMonth = targetDate
          ? Number(targetDate.slice(5, 7))
          : currentMonth;

        // Date-only group header like "- [x] [[2026-04-30]]" -> sub-items become direct dated commitments
        if (targetDate && !details.title) {
          activeParentDate = targetDate;
          activeParentTaskId = null;
          continue;
        }

        if (details.title) {
          commitOrder += 1;
          const id = deterministicImportId(
            "imp_ann",
            `${year}|m${targetMonth}|${targetDate ?? "nodate"}|${commitOrder}|${details.title}`
          );
          activeParentDate = targetDate;
          activeParentTaskId = id;
          commitments.push({
            id,
            date: targetDate,
            year,
            month: targetMonth,
            parentId: null,
            title: details.title,
            url: details.url,
            status: details.status,
            source: "annual_log",
            sortOrder: commitOrder * 10,
            links: details.links,
          });
        }
      }
    }
  }

  return { goals, commitments };
}
