import { and, asc, desc, eq, gte, inArray, lt, lte, or } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { settings } from "@/db/schema";
import {
  BI_SETTING_KEYS,
  parseHealthGoals,
  type HealthGoals,
} from "@/core/bi/config";
import {
  addDays,
  endOfIsoWeek,
  enumerateDates,
  startOfIsoWeek,
} from "@/core/bi/period";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { healthExercises, healthSleeps } from "@/modules/health/schema";
import { getHealthDailySummaryMap } from "@/modules/health/summary";
import { getFinanceDailySummaryMap } from "@/modules/finance/summary";
import { getLibraryDailySummaryMap } from "@/modules/library/summary";
import { getMusicDailySummaryMap } from "@/modules/music/summary";
import { ensureFreshMusicSync } from "@/modules/music/sync";
import { notes } from "@/modules/knowledge/schema";
import {
  computeAnnualAnalytics,
  computeMonthlyExecutiveSummary,
  computeWeeklyReview,
  countMarkdownWords,
  type BujoAnalyticsDay,
  type BujoAnalyticsTask,
  type BujoEntityLinkInput,
  type WeeklyReviewAnalytics,
} from "./analytics";
import { bujoDays, bujoEntityLinks, bujoMonths, bujoTasks } from "./schema";
import {
  buildMonthCalendarGrid,
  computeHeatmapColorAndIntensity,
  getDaysCountInMonth,
  getMonthNamePt,
  getWeekdayForIsoDate,
  nestTasksWithSubtasks,
  resolveHabitBoolean,
  resolveSleepState,
  shiftIsoDate,
  shiftYearMonth,
  WEEKDAY_NAMES_PT,
} from "./bujo-utils";
import type {
  BujoAnnualHeatmapDay,
  BujoAnnualMonthSection,
  BujoAnnualViewData,
  BujoDayViewData,
  BujoMonthDayRow,
  BujoMonthViewData,
} from "./types";

export async function getBujoDayViewData(
  date: string
): Promise<BujoDayViewData> {
  await ensureSchema();

  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  if (date === todayIso) {
    await ensureFreshMusicSync({ todayIso });
  }

  const prevDate = shiftIsoDate(date, -1);
  const nextDate = shiftIsoDate(date, 1);
  const yearMonth = date.slice(0, 7);
  const year = Number(date.slice(0, 4));
  const rollLookbackStart = shiftIsoDate(date, -45);

  const [
    dayRows,
    taskRows,
    sleepRows,
    exerciseRows,
    linkRows,
    healthSummaryMap,
    financeSummaryMap,
    librarySummaryMap,
    musicSummaryMap,
  ] = await Promise.all([
    db
      .select()
      .from(bujoDays)
      .where(inArray(bujoDays.date, [prevDate, date])),
    db
      .select()
      .from(bujoTasks)
      .where(
        or(
          eq(bujoTasks.date, date),
          and(
            eq(bujoTasks.status, "todo"),
            gte(bujoTasks.date, rollLookbackStart),
            lt(bujoTasks.date, date),
            inArray(bujoTasks.source, ["daily", "annual_log"])
          )
        )
      )
      .orderBy(asc(bujoTasks.sortOrder), asc(bujoTasks.createdAt)),
    db
      .select()
      .from(healthSleeps)
      .where(eq(healthSleeps.date, date))
      .orderBy(desc(healthSleeps.endTime)),
    db
      .select()
      .from(healthExercises)
      .where(eq(healthExercises.date, date))
      .orderBy(asc(healthExercises.startTime)),
    db
      .select()
      .from(bujoEntityLinks)
      .where(
        or(
          and(
            eq(bujoEntityLinks.sourceType, "bujo_day"),
            eq(bujoEntityLinks.sourceId, date)
          ),
          eq(bujoEntityLinks.targetSlug, date)
        )
      ),
    getHealthDailySummaryMap(date, date),
    getFinanceDailySummaryMap(date, date),
    getLibraryDailySummaryMap(date, date),
    getMusicDailySummaryMap(date, date),
  ]);

  const currentDay = dayRows.find((d) => d.date === date);
  const previousDay = dayRows.find((d) => d.date === prevDate);

  const hasExplicitYesterday =
    currentDay?.yesterdayNote != null &&
    currentDay.yesterdayNote.trim().length > 0;

  const yesterdayNote = hasExplicitYesterday
    ? currentDay!.yesterdayNote!
    : previousDay?.todayNote ?? "";

  const healthSummary = healthSummaryMap.get(date);
  const librarySummary = librarySummaryMap.get(date);
  const financeSummary = financeSummaryMap.get(date) ?? {
    date,
    dailySpent: 0,
    fixedOut: 0,
    income: 0,
    dailyTarget: 50,
    transactionCount: 0,
  };

  const nestedAll = nestTasksWithSubtasks(taskRows);
  const annualCommitments = nestedAll.filter(
    (t) => t.date === date && t.source === "annual_log"
  );
  const dayTasks = nestedAll.filter(
    (t) => t.date === date && t.source === "daily"
  );
  // Only roll over top-level tasks (`parentId === null`) so orphan subtasks
  // whose parent was already completed/cancelled are never promoted on their own.
  const rolledOverTasks = nestedAll.filter(
    (t) =>
      t.date != null &&
      t.date < date &&
      t.status === "todo" &&
      t.parentId === null
  );

  const outgoingLinks = linkRows
    .filter((l) => l.sourceType === "bujo_day" && l.sourceId === date)
    .map((l) => ({
      id: l.id,
      sourceType: l.sourceType,
      sourceId: l.sourceId,
      targetRaw: l.targetRaw,
      targetSlug: l.targetSlug,
    }));

  const backlinkNoteIds = Array.from(
    new Set(
      linkRows
        .filter((l) => l.targetSlug === date && l.sourceType === "note")
        .map((l) => l.sourceId)
    )
  );
  const backlinkTaskIds = Array.from(
    new Set(
      linkRows
        .filter((l) => l.targetSlug === date && l.sourceType === "bujo_task")
        .map((l) => l.sourceId)
    )
  );

  const backlinkNoteMap = new Map<string, { slug: string; title: string }>();
  const backlinkTaskMap = new Map<
    string,
    { date: string | null; year: number; title: string; source: string }
  >();

  await Promise.all([
    backlinkNoteIds.length > 0
      ? db
          .select({ id: notes.id, slug: notes.slug, title: notes.title })
          .from(notes)
          .where(inArray(notes.id, backlinkNoteIds))
          .then((matchedNotes) => {
            for (const mn of matchedNotes) {
              backlinkNoteMap.set(mn.id, { slug: mn.slug, title: mn.title });
            }
          })
      : Promise.resolve(),
    backlinkTaskIds.length > 0
      ? db
          .select({
            id: bujoTasks.id,
            date: bujoTasks.date,
            year: bujoTasks.year,
            title: bujoTasks.title,
            source: bujoTasks.source,
          })
          .from(bujoTasks)
          .where(inArray(bujoTasks.id, backlinkTaskIds))
          .then((matchedTasks) => {
            for (const mt of matchedTasks) {
              backlinkTaskMap.set(mt.id, {
                date: mt.date,
                year: mt.year,
                title: mt.title,
                source: mt.source,
              });
            }
          })
      : Promise.resolve(),
  ]);

  const backlinks = linkRows
    .filter(
      (l) =>
        l.targetSlug === date &&
        !(l.sourceType === "bujo_day" && l.sourceId === date)
    )
    .map((l) => {
      if (l.sourceType === "note") {
        const ref = backlinkNoteMap.get(l.sourceId);
        return {
          id: l.id,
          sourceType: l.sourceType,
          sourceId: l.sourceId,
          targetRaw: l.targetRaw,
          targetSlug: l.targetSlug,
          href: ref ? `/notas/${ref.slug}` : "/notas",
          label: ref ? `Nota: ${ref.title}` : "Nota conectada",
        };
      }
      if (l.sourceType === "bujo_task") {
        const taskRef = backlinkTaskMap.get(l.sourceId);
        const taskHref = taskRef?.date
          ? `/bujo/${taskRef.date}`
          : taskRef?.source === "goal" || taskRef?.source === "annual_log"
            ? `/bujo/anual/${taskRef.year}`
            : "/bujo";
        const shortTitle = taskRef
          ? taskRef.title.length > 48
            ? `${taskRef.title.slice(0, 47)}…`
            : taskRef.title
          : null;
        const taskLabel = taskRef
          ? taskRef.date
            ? `Tarefa (${taskRef.date}): ${shortTitle}`
            : `Tarefa: ${shortTitle}`
          : "Tarefa vinculada";
        return {
          id: l.id,
          sourceType: l.sourceType,
          sourceId: l.sourceId,
          targetRaw: l.targetRaw,
          targetSlug: l.targetSlug,
          href: taskHref,
          label: taskLabel,
        };
      }
      return {
        id: l.id,
        sourceType: l.sourceType,
        sourceId: l.sourceId,
        targetRaw: l.targetRaw,
        targetSlug: l.targetSlug,
      };
    });

  return {
    date,
    prevDate,
    nextDate,
    yearMonth,
    year,
    yesterdayNote,
    yesterdayNoteFromPreviousDay: !hasExplicitYesterday && Boolean(previousDay?.todayNote),
    todayNote: currentDay?.todayNote ?? "",
    sleep: resolveSleepState(currentDay, healthSummary),
    gym: resolveHabitBoolean(
      currentDay?.gymOverride,
      healthSummary?.didGym ?? false
    ),
    cardio: resolveHabitBoolean(
      currentDay?.cardioOverride,
      healthSummary?.didCardio ?? false
    ),
    vitamin: Boolean(currentDay?.vitamin),
    reading: resolveHabitBoolean(
      currentDay?.readingOverride,
      librarySummary?.didRead ?? false
    ),
    sleepRecords: sleepRows.map((s) => ({
      uid: s.uid,
      startTime: s.startTime,
      endTime: s.endTime,
      durationMinutes: s.durationMinutes,
      sleepScore: s.sleepScore,
      notes: s.notes ?? null,
      isManualOverride: Boolean(s.isManualOverride),
    })),
    exerciseRecords: exerciseRows.map((e) => ({
      uid: e.uid,
      exerciseType: e.exerciseType,
      startTime: e.startTime,
      endTime: e.endTime,
      durationMinutes: e.durationMinutes,
      caloriesKcal: e.caloriesKcal,
      distanceMeters: e.distanceMeters,
      notes: e.notes ?? null,
      isManualOverride: Boolean(e.isManualOverride),
    })),
    readingRecords: librarySummary?.entries ?? [],
    dailyAlbum: musicSummaryMap.get(date) ?? null,
    financeSummary,
    annualCommitments,
    rolledOverTasks,
    dayTasks,
    outgoingLinks,
    backlinks,
  };
}

async function getConfiguredHealthGoals(): Promise<HealthGoals> {
  const rows = await db
    .select()
    .from(settings)
    .where(eq(settings.key, BI_SETTING_KEYS.healthGoals))
    .limit(1);
  return parseHealthGoals(rows[0]?.value);
}

function mapTaskToAnalytics(
  t: typeof bujoTasks.$inferSelect
): BujoAnalyticsTask {
  return {
    id: t.id,
    date: t.date,
    year: t.year,
    month: t.month,
    parentId: t.parentId,
    title: t.title,
    url: t.url,
    status: (t.status as BujoAnalyticsTask["status"]) || "todo",
    source: (t.source as BujoAnalyticsTask["source"]) || "daily",
    completedAt: t.completedAt,
    originalDate: t.originalDate ?? null,
    migrationCount: t.migrationCount ?? 0,
    createdAt: t.createdAt,
  };
}

export async function getBujoWeekViewData(
  weekRefDate: string,
  explicitTodayIso?: string
): Promise<WeeklyReviewAnalytics> {
  await ensureSchema();
  const todayIso =
    explicitTodayIso ??
    getTodayIsoDate(new Date(), process.env.APP_TIMEZONE || undefined);

  const weekStart = startOfIsoWeek(weekRefDate);
  const weekEnd = endOfIsoWeek(weekStart);
  const prevWeekStart = addDays(weekStart, -7);
  const prevWeekEnd = addDays(weekStart, -1);
  const nextWeekStart = addDays(weekStart, 7);
  const nextWeekEnd = addDays(weekStart, 13);

  const [
    dayRows,
    periodTasks,
    openCandidateTasks,
    nextWeekCommitmentsRows,
    healthMap,
    libraryMap,
    healthGoals,
  ] = await Promise.all([
    db
      .select()
      .from(bujoDays)
      .where(and(gte(bujoDays.date, prevWeekStart), lte(bujoDays.date, weekEnd))),
    db
      .select()
      .from(bujoTasks)
      .where(
        and(gte(bujoTasks.date, prevWeekStart), lte(bujoTasks.date, weekEnd))
      )
      .orderBy(asc(bujoTasks.date), asc(bujoTasks.sortOrder)),
    db
      .select()
      .from(bujoTasks)
      .where(eq(bujoTasks.status, "todo"))
      .orderBy(asc(bujoTasks.date), asc(bujoTasks.createdAt)),
    db
      .select()
      .from(bujoTasks)
      .where(
        and(
          eq(bujoTasks.source, "annual_log"),
          gte(bujoTasks.date, nextWeekStart),
          lte(bujoTasks.date, nextWeekEnd)
        )
      )
      .orderBy(asc(bujoTasks.date), asc(bujoTasks.sortOrder)),
    getHealthDailySummaryMap(prevWeekStart, weekEnd),
    getLibraryDailySummaryMap(prevWeekStart, weekEnd),
    getConfiguredHealthGoals(),
  ]);

  const dayMap = new Map(dayRows.map((d) => [d.date, d]));
  const buildAnalyticsDays = (from: string, to: string): BujoAnalyticsDay[] =>
    enumerateDates(from, to).map((date) => {
      const bujoDay = dayMap.get(date);
      const health = healthMap.get(date);
      const lib = libraryMap.get(date);
      const resolvedSleep = resolveSleepState(bujoDay, health);
      return {
        date,
        sleepMinutes: resolvedSleep.minutes,
        sleepScore: resolvedSleep.score,
        didGym: resolveHabitBoolean(bujoDay?.gymOverride, health?.didGym ?? false).value,
        didCardio: resolveHabitBoolean(
          bujoDay?.cardioOverride,
          health?.didCardio ?? false
        ).value,
        didVitamin: Boolean(bujoDay?.vitamin),
        didReading: resolveHabitBoolean(
          bujoDay?.readingOverride,
          lib?.didRead ?? false
        ).value,
        hasNote: Boolean(bujoDay?.todayNote && bujoDay.todayNote.trim().length > 0),
        noteWordCount: countMarkdownWords(bujoDay?.todayNote),
      };
    });

  const currentWeekDays = buildAnalyticsDays(weekStart, weekEnd);
  const prevWeekDays = buildAnalyticsDays(prevWeekStart, prevWeekEnd);

  const currentWeekTasks = periodTasks
    .filter((t) => t.date != null && t.date >= weekStart && t.date <= weekEnd)
    .map(mapTaskToAnalytics);
  const prevWeekTasks = periodTasks
    .filter((t) => t.date != null && t.date >= prevWeekStart && t.date <= prevWeekEnd)
    .map(mapTaskToAnalytics);

  return computeWeeklyReview({
    weekStart,
    todayIso,
    currentWeekDays,
    prevWeekDays,
    currentWeekTasks,
    prevWeekTasks,
    allOpenCandidateTasks: openCandidateTasks.map(mapTaskToAnalytics),
    nextWeekCommitments: nextWeekCommitmentsRows.map(mapTaskToAnalytics),
    healthGoals,
  });
}

export async function getBujoMonthViewData(
  yearMonth: string
): Promise<BujoMonthViewData> {
  await ensureSchema();

  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const [year, monthNumber] = yearMonth.split("-").map(Number);
  const totalDays = getDaysCountInMonth(year, monthNumber);
  const startDate = `${yearMonth}-01`;
  const endDate = `${yearMonth}-${String(totalDays).padStart(2, "0")}`;

  const prevYearMonth = shiftYearMonth(yearMonth, -1);
  const [prevY, prevM] = prevYearMonth.split("-").map(Number);
  const prevTotalDays = getDaysCountInMonth(prevY, prevM);
  const prevStartDate = `${prevYearMonth}-01`;
  const prevEndDate = `${prevYearMonth}-${String(prevTotalDays).padStart(2, "0")}`;

  const [
    dayRows,
    monthMetaRows,
    taskRows,
    healthSummaryMap,
    financeSummaryMap,
    librarySummaryMap,
    musicSummaryMap,
    monthLinkRows,
    allNotesMeta,
    healthGoals,
  ] = await Promise.all([
    db
      .select()
      .from(bujoDays)
      .where(and(gte(bujoDays.date, prevStartDate), lte(bujoDays.date, endDate))),
    db
      .select()
      .from(bujoMonths)
      .where(eq(bujoMonths.yearMonth, yearMonth))
      .limit(1),
    db
      .select()
      .from(bujoTasks)
      .where(
        and(
          eq(bujoTasks.year, year),
          or(
            eq(bujoTasks.month, monthNumber),
            and(gte(bujoTasks.date, startDate), lte(bujoTasks.date, endDate))
          )
        )
      )
      .orderBy(asc(bujoTasks.date), asc(bujoTasks.sortOrder), asc(bujoTasks.createdAt)),
    getHealthDailySummaryMap(prevStartDate, endDate),
    getFinanceDailySummaryMap(startDate, endDate),
    getLibraryDailySummaryMap(prevStartDate, endDate),
    getMusicDailySummaryMap(startDate, endDate),
    db
      .select()
      .from(bujoEntityLinks)
      .where(
        and(
          eq(bujoEntityLinks.sourceType, "bujo_day"),
          gte(bujoEntityLinks.sourceId, startDate),
          lte(bujoEntityLinks.sourceId, endDate)
        )
      ),
    db
      .select({ slug: notes.slug, title: notes.title })
      .from(notes)
      .where(eq(notes.isArchived, 0)),
    getConfiguredHealthGoals(),
  ]);

  const dayMap = new Map(dayRows.map((d) => [d.date, d]));
  const nestedTasks = nestTasksWithSubtasks(taskRows);

  const annualCommitments = nestedTasks.filter(
    (t) => t.source === "annual_log"
  );

  const tasksByDate = new Map<string, typeof nestedTasks>();
  for (const t of nestedTasks) {
    if (!t.date) continue;
    const arr = tasksByDate.get(t.date) ?? [];
    arr.push(t);
    tasksByDate.set(t.date, arr);
  }
  const dailyLogEntries = dayRows
    .filter(
      (row) =>
        row.date.startsWith(yearMonth) &&
        (Boolean(row.todayNote?.trim()) ||
          (tasksByDate.get(row.date) ?? []).some(
            (task) => task.source === "daily" && task.parentId === null
          ))
    )
    .map((row) => ({
      date: row.date,
      note: row.todayNote ?? "",
      tasks: (tasksByDate.get(row.date) ?? []).filter(
        (task) => task.source === "daily" && task.parentId === null
      ),
    }));

  const days: BujoMonthDayRow[] = [];
  let sleepMinsSum = 0;
  let sleepMinsCount = 0;
  let sleepScoreSum = 0;
  let sleepScoreCount = 0;
  let gymDays = 0;
  let cardioDays = 0;
  let vitaminDays = 0;
  let readingDays = 0;
  let totalDailySpent = 0;

  for (let d = 1; d <= totalDays; d++) {
    const date = `${yearMonth}-${String(d).padStart(2, "0")}`;
    const bujoDay = dayMap.get(date);
    const health = healthSummaryMap.get(date);
    const finance = financeSummaryMap.get(date);
    const library = librarySummaryMap.get(date);

    const resolvedSleep = resolveSleepState(bujoDay, health);
    const gym = resolveHabitBoolean(
      bujoDay?.gymOverride,
      health?.didGym ?? false
    ).value;
    const cardio = resolveHabitBoolean(
      bujoDay?.cardioOverride,
      health?.didCardio ?? false
    ).value;
    const vitamin = Boolean(bujoDay?.vitamin);
    const reading = resolveHabitBoolean(
      bujoDay?.readingOverride,
      library?.didRead ?? false
    ).value;

    const dailySpent = finance?.dailySpent ?? 0;
    const fixedOut = finance?.fixedOut ?? 0;
    const income = finance?.income ?? 0;

    if (resolvedSleep.minutes != null && resolvedSleep.minutes > 0) {
      sleepMinsSum += resolvedSleep.minutes;
      sleepMinsCount++;
    }
    if (resolvedSleep.score != null && resolvedSleep.score > 0) {
      sleepScoreSum += resolvedSleep.score;
      sleepScoreCount++;
    }
    if (gym) gymDays++;
    if (cardio) cardioDays++;
    if (vitamin) vitaminDays++;
    if (reading) readingDays++;
    totalDailySpent = Number((totalDailySpent + dailySpent).toFixed(2));

    const dateTasks = tasksByDate.get(date) ?? [];
    const pendingTasks = dateTasks.filter((t) => t.status === "todo");
    const doneTasksCount = dateTasks.filter((t) => t.status === "done").length;

    days.push({
      date,
      dayNumber: d,
      weekdayShort: WEEKDAY_NAMES_PT[getWeekdayForIsoDate(date)] ?? "",
      sleepMinutes: resolvedSleep.minutes,
      sleepScore: resolvedSleep.score,
      didGym: gym,
      didCardio: cardio,
      didVitamin: vitamin,
      didReading: reading,
      dailySpent,
      fixedOut,
      income,
      hasNote: Boolean(bujoDay?.todayNote && bujoDay.todayNote.trim().length > 0),
      dailyAlbum: musicSummaryMap.get(date) ?? null,
      pendingTasks,
      doneTasksCount,
    });
  }

  // Build previous month analytics days for MoM deltas
  const prevMonthDays: BujoAnalyticsDay[] = [];
  for (let d = 1; d <= prevTotalDays; d++) {
    const date = `${prevYearMonth}-${String(d).padStart(2, "0")}`;
    const bujoDay = dayMap.get(date);
    const health = healthSummaryMap.get(date);
    const library = librarySummaryMap.get(date);
    const resolvedSleep = resolveSleepState(bujoDay, health);
    prevMonthDays.push({
      date,
      sleepMinutes: resolvedSleep.minutes,
      sleepScore: resolvedSleep.score,
      didGym: resolveHabitBoolean(bujoDay?.gymOverride, health?.didGym ?? false).value,
      didCardio: resolveHabitBoolean(bujoDay?.cardioOverride, health?.didCardio ?? false).value,
      didVitamin: Boolean(bujoDay?.vitamin),
      didReading: resolveHabitBoolean(bujoDay?.readingOverride, library?.didRead ?? false).value,
      hasNote: Boolean(bujoDay?.todayNote && bujoDay.todayNote.trim().length > 0),
    });
  }

  const noteBySlug = new Map(allNotesMeta.map((n) => [n.slug.toLowerCase(), n]));
  const entityLinks: BujoEntityLinkInput[] = monthLinkRows.map((l) => {
    const match = noteBySlug.get(l.targetSlug.toLowerCase());
    return {
      sourceType: l.sourceType,
      sourceId: l.sourceId,
      targetRaw: l.targetRaw,
      targetSlug: l.targetSlug,
      resolvedLabel: match?.title,
      href: match ? `/notas/${match.slug}` : undefined,
    };
  });

  const executiveSummary = computeMonthlyExecutiveSummary({
    yearMonth,
    todayIso,
    days: days.map((d) => ({
      date: d.date,
      sleepMinutes: d.sleepMinutes,
      sleepScore: d.sleepScore,
      didGym: d.didGym,
      didCardio: d.didCardio,
      didVitamin: d.didVitamin,
      didReading: d.didReading,
      hasNote: d.hasNote,
    })),
    prevMonthDays,
    tasks: taskRows.map(mapTaskToAnalytics),
    entityLinks,
    healthGoals,
  });

  return {
    yearMonth,
    year,
    monthNumber,
    monthName: getMonthNamePt(monthNumber),
    prevYearMonth,
    nextYearMonth: shiftYearMonth(yearMonth, 1),
    considerationsMarkdown: monthMetaRows[0]?.considerationsMarkdown ?? "",
    calendarWeeks: buildMonthCalendarGrid(yearMonth),
    days,
    annualCommitments,
    dailyLogEntries,
    stats: {
      avgSleepMinutes:
        sleepMinsCount > 0 ? Math.round(sleepMinsSum / sleepMinsCount) : null,
      avgSleepScore:
        sleepScoreCount > 0
          ? Math.round(sleepScoreSum / sleepScoreCount)
          : null,
      gymDays,
      cardioDays,
      vitaminDays,
      readingDays,
      totalDailySpent,
    },
    executiveSummary,
  };
}

export async function getBujoAnnualViewData(
  year: number
): Promise<BujoAnnualViewData> {
  await ensureSchema();

  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const startDate = `${year}-01-01`;
  const endDate = `${year}-12-31`;

  const [
    dayRows,
    taskRows,
    healthSummaryMap,
    financeSummaryMap,
    librarySummaryMap,
    musicSummaryMap,
  ] = await Promise.all([
    db
      .select()
      .from(bujoDays)
      .where(and(gte(bujoDays.date, startDate), lte(bujoDays.date, endDate))),
    db
      .select()
      .from(bujoTasks)
      .where(eq(bujoTasks.year, year))
      .orderBy(asc(bujoTasks.date), asc(bujoTasks.sortOrder), asc(bujoTasks.createdAt)),
    getHealthDailySummaryMap(startDate, endDate),
    getFinanceDailySummaryMap(startDate, endDate),
    getLibraryDailySummaryMap(startDate, endDate),
    getMusicDailySummaryMap(startDate, endDate),
  ]);

  const dayMap = new Map(dayRows.map((d) => [d.date, d]));
  const nestedTasks = nestTasksWithSubtasks(taskRows);

  const goals = nestedTasks.filter((t) => t.source === "goal");
  const annualCommitments = nestedTasks.filter(
    (t) => t.source === "annual_log"
  );

  // Completed root tasks count per date (for the `tasks_done` annual heatmap lens)
  const completedTasksByDate = new Map<string, number>();
  for (const t of taskRows) {
    if (t.status === "done" && t.parentId === null && t.source !== "goal") {
      const d = t.date ?? (t.completedAt ? t.completedAt.slice(0, 10) : null);
      if (d) {
        completedTasksByDate.set(d, (completedTasksByDate.get(d) ?? 0) + 1);
      }
    }
  }

  const heatmapDays: BujoAnnualHeatmapDay[] = [];
  let daysWithSleep = 0;
  let scoreSum = 0;
  let scoreCount = 0;
  let gymDays = 0;
  let cardioDays = 0;
  let vitaminDays = 0;
  let readingDays = 0;

  for (let month = 1; month <= 12; month++) {
    const ym = `${year}-${String(month).padStart(2, "0")}`;
    const totalDays = getDaysCountInMonth(year, month);
    for (let day = 1; day <= totalDays; day++) {
      const date = `${ym}-${String(day).padStart(2, "0")}`;
      const bujoDay = dayMap.get(date);
      const health = healthSummaryMap.get(date);
      const finance = financeSummaryMap.get(date);
      const library = librarySummaryMap.get(date);
      const dailyAlbum = musicSummaryMap.get(date);

      const resolvedSleep = resolveSleepState(bujoDay, health);
      const didGym = resolveHabitBoolean(
        bujoDay?.gymOverride,
        health?.didGym ?? false
      ).value;
      const didCardio = resolveHabitBoolean(
        bujoDay?.cardioOverride,
        health?.didCardio ?? false
      ).value;
      const didVitamin = Boolean(bujoDay?.vitamin);
      const didReading = resolveHabitBoolean(
        bujoDay?.readingOverride,
        library?.didRead ?? false
      ).value;
      const { color, intensity } = computeHeatmapColorAndIntensity(
        resolvedSleep.score
      );

      if (resolvedSleep.minutes != null && resolvedSleep.minutes > 0) {
        daysWithSleep++;
      }
      if (resolvedSleep.score != null && resolvedSleep.score > 0) {
        scoreSum += resolvedSleep.score;
        scoreCount++;
      }
      if (didGym) gymDays++;
      if (didCardio) cardioDays++;
      if (didVitamin) vitaminDays++;
      if (didReading) readingDays++;

      heatmapDays.push({
        date,
        month,
        day,
        weekday: getWeekdayForIsoDate(date),
        sleepMinutes: resolvedSleep.minutes,
        sleepScore: resolvedSleep.score,
        didGym,
        didCardio,
        didVitamin,
        didReading,
        dailySpent: finance?.dailySpent ?? 0,
        hasNote: Boolean(
          bujoDay?.todayNote && bujoDay.todayNote.trim().length > 0
        ),
        noteWordCount: countMarkdownWords(bujoDay?.todayNote),
        completedTasksCount: completedTasksByDate.get(date) ?? 0,
        albumRating: dailyAlbum?.effectiveRating ?? null,
        albumTitle: dailyAlbum?.albumName ?? null,
        albumArtist: dailyAlbum?.artist ?? null,
        color,
        intensity,
      });
    }
  }

  const monthlySections: BujoAnnualMonthSection[] = [];
  for (let m = 1; m <= 12; m++) {
    const ym = `${year}-${String(m).padStart(2, "0")}`;
    const commitments = annualCommitments.filter((t) => {
      if (t.month === m) return true;
      if (t.date && t.date.startsWith(ym)) return true;
      return false;
    });
    const dailyLogEntries = dayRows
      .filter(
        (row) =>
          row.date.startsWith(ym) &&
          (Boolean(row.todayNote?.trim()) ||
            nestedTasks.some(
              (task) =>
                task.date === row.date &&
                task.source === "daily" &&
                task.parentId === null
            ))
      )
      .map((row) => ({
        date: row.date,
        note: row.todayNote ?? "",
        tasks: nestedTasks.filter(
          (task) =>
            task.date === row.date &&
            task.source === "daily" &&
            task.parentId === null
        ),
      }));
    monthlySections.push({
      monthNumber: m,
      monthName: getMonthNamePt(m),
      yearMonth: ym,
      commitments,
      dailyLogEntries,
    });
  }

  const flatAnalyticsTasks = taskRows.map(mapTaskToAnalytics);
  const annualAnalytics = computeAnnualAnalytics({
    year,
    todayIso,
    days: heatmapDays.map((d) => ({
      date: d.date,
      sleepMinutes: d.sleepMinutes,
      sleepScore: d.sleepScore,
      didGym: d.didGym,
      didCardio: d.didCardio,
      didVitamin: d.didVitamin,
      didReading: d.didReading,
      hasNote: d.hasNote,
      noteWordCount: d.noteWordCount ?? 0,
      completedTasksCount: d.completedTasksCount ?? 0,
      albumRating: d.albumRating ?? null,
      albumTitle: d.albumTitle ?? null,
      albumArtist: d.albumArtist ?? null,
    })),
    goals: flatAnalyticsTasks.filter((t) => t.source === "goal"),
    annualCommitments: flatAnalyticsTasks.filter((t) => t.source === "annual_log"),
  });

  return {
    year,
    goals,
    heatmapDays,
    monthlySections,
    summary: {
      daysWithSleep,
      avgSleepScore: scoreCount > 0 ? Math.round(scoreSum / scoreCount) : null,
      gymDays,
      cardioDays,
      vitaminDays,
      readingDays,
    },
    annualAnalytics,
  };
}
