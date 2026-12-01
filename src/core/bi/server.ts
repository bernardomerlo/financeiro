import { desc, eq } from "drizzle-orm";
import { client, db, ensureSchema } from "@/db";
import {
  biDigests,
  books,
  bujoDays,
  bujoEntityLinks,
  bujoTasks,
  dailyOverrides,
  healthExercises,
  healthSleeps,
  healthSyncLogs,
  knowledgeAssets,
  mobileNotifications,
  notes,
  readingLogs,
  settings,
  transactions,
} from "@/db/schema";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { parseBrazilianBankNotification } from "@/lib/notification-parser";
import { classifyExerciseCategory } from "@/modules/health/health-sync";
import { isTicketOpenStatus } from "@/modules/knowledge/knowledge-spaces";
import { parseTicketHistory } from "@/modules/knowledge/ticket-lifecycle";
import { BI_THRESHOLDS, parseBiConfig, type BiConfig } from "./config";
import { computeProactiveAlerts, type ProactiveAlert } from "./alerts-engine";
import { computeDataHealth, type DataHealthReport } from "./data-health";
import { addDays, diffCalendarDays } from "./period";
import {
  buildUnifiedDataset,
  type RawBujoDay,
  type RawBujoTask,
  type RawExercise,
  type RawNotification,
  type RawReadingLog,
  type RawSleep,
  type RawTicketNote,
  type RawTransaction,
} from "./unified-dataset";
import {
  computeScoreTrend,
  computeVitalityScore,
  type KnowledgeSnapshot,
  type LibrarySnapshot,
  type VitalityResult,
} from "./vitality-score";

export interface BiDigestDTO {
  id: string;
  periodType: "weekly" | "monthly" | "annual";
  periodKey: string;
  vitalityScore: number;
  confidencePct: number;
  pillarScores: Array<{ key: string; label: string; score: number | null; effectiveWeight: number }>;
  metricsSnapshot: {
    from: string;
    to: string;
    dailySpent: number;
    avgSleepMin: number | null;
    avgSleepScore: number | null;
    activeDays: number;
    rootDone: number;
    execPct: number | null;
    pagesRead: number;
    openTickets: number;
  };
  highlights: string[];
  actions: Array<{ title: string; href: string; severity: string }>;
  executiveNotes: string;
  generatedAt: string;
  updatedAt: string;
}

export interface BiHubServerPayload {
  todayIso: string;
  nowIso: string;
  dailyTarget: number;
  config: BiConfig;
  earliestDate: string;
  transactions: RawTransaction[];
  sleeps: RawSleep[];
  exercises: RawExercise[];
  bujoDays: RawBujoDay[];
  bujoTasks: RawBujoTask[];
  notifications: RawNotification[];
  readingLogs: RawReadingLog[];
  ticketNotes: RawTicketNote[];
  knowledgeSnapshot: KnowledgeSnapshot;
  librarySnapshot: LibrarySnapshot;
  zombieTasksCount: number;
  stagnantBooksCount: number;
  pendingNotificationsCount: number;
  dataHealth: DataHealthReport;
  digests: BiDigestDTO[];
}

export interface CockpitBiSummary {
  vitality: VitalityResult;
  trend14d: Array<{ date: string; score: number | null }>;
  topAlerts: ProactiveAlert[];
  dataHealthSeverity: DataHealthReport["overallSeverity"];
  dataHealthScore: number;
  pendingNotificationsCount: number;
  healthSyncHoursAgo: number | null;
}

async function fetchFtsCountSafe(): Promise<number | null> {
  try {
    const res = await client.execute(`SELECT COUNT(*) AS cnt FROM notes_fts`);
    return Number(res.rows[0]?.cnt ?? 0);
  } catch {
    return null;
  }
}

export async function getBiHubServerPayload(
  explicitTodayIso?: string
): Promise<BiHubServerPayload> {
  await ensureSchema();
  const nowIso = new Date().toISOString();
  const todayIso =
    explicitTodayIso ??
    getTodayIsoDate(new Date(), process.env.APP_TIMEZONE || undefined);

  const [
    rawSettings,
    txRows,
    legacyOverrideRows,
    notifRows,
    sleepRows,
    exerciseRows,
    syncLogRows,
    bujoDayRows,
    bujoTaskRows,
    entityLinkRows,
    bookRows,
    readingLogRows,
    noteRows,
    assetRows,
    ftsCount,
    digestRows,
  ] = await Promise.all([
    db.select().from(settings),
    db
      .select({
        id: transactions.id,
        date: transactions.date,
        purchaseDate: transactions.purchaseDate,
        type: transactions.type,
        amount: transactions.amount,
        category: transactions.category,
        paymentMethod: transactions.paymentMethod,
        isSimulation: transactions.isSimulation,
        isReconciled: transactions.isReconciled,
        installmentGroupId: transactions.installmentGroupId,
      })
      .from(transactions),
    db.select({ date: dailyOverrides.date }).from(dailyOverrides),
    db
      .select({
        id: mobileNotifications.id,
        status: mobileNotifications.status,
        detectedType: mobileNotifications.detectedType,
        title: mobileNotifications.title,
        message: mobileNotifications.message,
        parsedAmount: mobileNotifications.parsedAmount,
        eventDate: mobileNotifications.eventDate,
        createdAt: mobileNotifications.createdAt,
        transactionId: mobileNotifications.transactionId,
      })
      .from(mobileNotifications)
      .orderBy(desc(mobileNotifications.createdAt))
      .limit(500),
    db
      .select({
        uid: healthSleeps.uid,
        date: healthSleeps.date,
        startTime: healthSleeps.startTime,
        endTime: healthSleeps.endTime,
        durationMinutes: healthSleeps.durationMinutes,
        sleepScore: healthSleeps.sleepScore,
        isManualOverride: healthSleeps.isManualOverride,
      })
      .from(healthSleeps)
      .orderBy(desc(healthSleeps.date))
      .limit(450),
    db
      .select({
        uid: healthExercises.uid,
        date: healthExercises.date,
        exerciseType: healthExercises.exerciseType,
        startTime: healthExercises.startTime,
        durationMinutes: healthExercises.durationMinutes,
        caloriesKcal: healthExercises.caloriesKcal,
        isManualOverride: healthExercises.isManualOverride,
      })
      .from(healthExercises)
      .orderBy(desc(healthExercises.date))
      .limit(450),
    db
      .select({
        syncedAt: healthSyncLogs.syncedAt,
        sleepsReceived: healthSyncLogs.sleepsReceived,
        exercisesReceived: healthSyncLogs.exercisesReceived,
      })
      .from(healthSyncLogs)
      .orderBy(desc(healthSyncLogs.syncedAt))
      .limit(20),
    db
      .select({
        date: bujoDays.date,
        gymOverride: bujoDays.gymOverride,
        cardioOverride: bujoDays.cardioOverride,
        vitamin: bujoDays.vitamin,
        readingOverride: bujoDays.readingOverride,
        sleepMinutesOverride: bujoDays.sleepMinutesOverride,
        sleepScoreOverride: bujoDays.sleepScoreOverride,
        todayNote: bujoDays.todayNote,
      })
      .from(bujoDays)
      .orderBy(desc(bujoDays.date))
      .limit(450),
    db
      .select({
        id: bujoTasks.id,
        date: bujoTasks.date,
        status: bujoTasks.status,
        source: bujoTasks.source,
        parentId: bujoTasks.parentId,
        createdAt: bujoTasks.createdAt,
        completedAt: bujoTasks.completedAt,
        migrationCount: bujoTasks.migrationCount,
      })
      .from(bujoTasks),
    db
      .select({
        sourceType: bujoEntityLinks.sourceType,
        sourceId: bujoEntityLinks.sourceId,
        targetSlug: bujoEntityLinks.targetSlug,
      })
      .from(bujoEntityLinks),
    db
      .select({
        id: books.id,
        status: books.status,
      })
      .from(books),
    db
      .select({
        bookId: readingLogs.bookId,
        date: readingLogs.date,
        pagesReadDelta: readingLogs.pagesReadDelta,
      })
      .from(readingLogs),
    db
      .select({
        id: notes.id,
        slug: notes.slug,
        title: notes.title,
        noteType: notes.noteType,
        propertiesJson: notes.propertiesJson,
        contentMarkdown: notes.contentMarkdown,
        isArchived: notes.isArchived,
        createdAt: notes.createdAt,
        updatedAt: notes.updatedAt,
      })
      .from(notes)
      .where(eq(notes.isArchived, 0)),
    db
      .select({
        id: knowledgeAssets.id,
        sizeBytes: knowledgeAssets.sizeBytes,
      })
      .from(knowledgeAssets),
    fetchFtsCountSafe(),
    db
      .select()
      .from(biDigests)
      .orderBy(desc(biDigests.generatedAt))
      .limit(24),
  ]);

  const settingsMap = new Map(rawSettings.map((s) => [s.key, s.value]));
  const config = parseBiConfig(settingsMap);
  const dailyTarget = Number(settingsMap.get("daily_spending_target") ?? "50.00");

  // Filter ignored bank notifications consistently with RN-11
  const validNotifs = notifRows.filter((n) => {
    const parsed = parseBrazilianBankNotification(n.title, n.message);
    const isIgnored = n.detectedType === "ignored" || parsed.detectedType === "ignored";
    return !(isIgnored && n.status !== "processed");
  });
  const pendingNotifs = validNotifs.filter((n) => n.status === "pending");

  const txIdSet = new Set(txRows.map((t) => t.id));
  const processedWithoutTxCount = validNotifs.filter(
    (n) =>
      n.status === "processed" &&
      (!n.transactionId || !txIdSet.has(n.transactionId))
  ).length;

  // Tickets & Knowledge hygiene
  const activeSlugs = new Set(noteRows.map((n) => n.slug));
  const linkedNoteIdsOrSlugs = new Set<string>();
  let brokenEntityLinksCount = 0;

  for (const link of entityLinkRows) {
    linkedNoteIdsOrSlugs.add(link.sourceId);
    linkedNoteIdsOrSlugs.add(link.targetSlug);
    const isDateSlug = /^\d{4}-\d{2}-\d{2}$/.test(link.targetSlug);
    if (!isDateSlug && !activeSlugs.has(link.targetSlug)) {
      brokenEntityLinksCount += 1;
    }
  }

  let openTickets = 0;
  let forgottenTickets = 0;
  let totalTickets = 0;
  let orphanNotesCount = 0;
  const ticketNotes: RawTicketNote[] = [];
  const allNotesMarkdownConcat: string[] = [];

  for (const n of noteRows) {
    allNotesMarkdownConcat.push(n.contentMarkdown || "");
    let props: Record<string, unknown> = {};
    try {
      props = JSON.parse(n.propertiesJson || "{}") as Record<string, unknown>;
    } catch {
      props = {};
    }

    const hasTypedRef =
      Array.isArray(props.systemRef) && props.systemRef.length > 0 ||
      Array.isArray(props.stack) && props.stack.length > 0 ||
      Array.isArray(props.stakeholders) && props.stakeholders.length > 0 ||
      Array.isArray(props.professors) && props.professors.length > 0 ||
      Array.isArray(props.child) && props.child.length > 0 ||
      Boolean(props.canvasRef);

    const ageDays = diffCalendarDays(n.createdAt.slice(0, 10), todayIso);
    if (
      ageDays > 7 &&
      !hasTypedRef &&
      !linkedNoteIdsOrSlugs.has(n.id) &&
      !linkedNoteIdsOrSlugs.has(n.slug)
    ) {
      orphanNotesCount += 1;
    }

    if (n.noteType === "ticket") {
      totalTickets += 1;
      const rawStatus = typeof props.status === "string" ? props.status : null;
      const isOpen = isTicketOpenStatus(rawStatus);
      if (isOpen) {
        openTickets += 1;
        const history = parseTicketHistory(n.contentMarkdown || "");
        const lastHistDate = history[history.length - 1]?.date ?? null;
        const lastEditedDate = n.updatedAt.slice(0, 10);
        const lastActivity =
          lastHistDate && lastHistDate > lastEditedDate ? lastHistDate : lastEditedDate;
        if (
          diffCalendarDays(lastActivity, todayIso) >
          config.ticketSla.forgottenCalendarDays
        ) {
          forgottenTickets += 1;
        }
      }
      ticketNotes.push({
        id: n.id,
        title: n.title,
        status: rawStatus,
        isOpen,
        updatedAt: n.updatedAt,
        createdAt: n.createdAt,
      });
    }
  }

  // Orphan assets (not referenced by `/api/knowledge/assets/<id>` in active notes)
  const joinedMarkdown = allNotesMarkdownConcat.join("\n");
  let orphanAssetsCount = 0;
  let orphanAssetsBytes = 0;
  for (const a of assetRows) {
    if (!joinedMarkdown.includes(a.id)) {
      orphanAssetsCount += 1;
      orphanAssetsBytes += a.sizeBytes;
    }
  }

  // Zombie BuJo tasks (RN-28)
  const zombieTasksCount = bujoTaskRows.filter((t) => {
    if (t.status !== "todo" || t.source === "goal" || t.parentId) return false;
    if ((t.migrationCount ?? 0) >= BI_THRESHOLDS.zombieTaskMigrations) return true;
    const baseDate = t.date ?? t.createdAt.slice(0, 10);
    return diffCalendarDays(baseDate, todayIso) > BI_THRESHOLDS.zombieTaskAgeDays;
  }).length;

  // Stagnant reading books (RN-30)
  const lastLogByBook = new Map<string, string>();
  for (const r of readingLogRows) {
    const prev = lastLogByBook.get(r.bookId);
    if (!prev || r.date > prev) lastLogByBook.set(r.bookId, r.date);
  }
  const readingBooks = bookRows.filter((b) => b.status === "reading");
  const stagnantBooksCount = readingBooks.filter((b) => {
    const last = lastLogByBook.get(b.id);
    if (!last) return true;
    return diffCalendarDays(last, todayIso) > BI_THRESHOLDS.bookStagnantDays;
  }).length;

  // Earliest date across all modules
  const candidateDates: string[] = [];
  for (const t of txRows) if (!t.isSimulation) candidateDates.push(t.date);
  for (const s of sleepRows) candidateDates.push(s.date);
  for (const b of bujoDayRows) candidateDates.push(b.date);
  for (const r of readingLogRows) candidateDates.push(r.date);
  candidateDates.sort();
  const earliestDate = candidateDates[0] ?? addDays(todayIso, -29);

  // Build 30-day window for Data Health
  const from30 = addDays(todayIso, -29);
  const days30 = buildUnifiedDataset({
    from: from30,
    to: todayIso,
    basis: "competence",
    includeSimulations: false,
    transactions: txRows,
    sleeps: sleepRows,
    exercises: exerciseRows,
    bujoDays: bujoDayRows,
    bujoTasks: bujoTaskRows,
    notifications: validNotifs.map((n) => ({
      id: n.id,
      status: n.status,
      parsedAmount: n.parsedAmount,
      eventDate: n.eventDate,
      createdAt: n.createdAt,
      transactionId: n.transactionId,
    })),
    readingLogs: readingLogRows,
    ticketNotes,
    classifyExercise: classifyExerciseCategory,
  });

  // Expense hygiene over last 30d
  const realExpenses30 = txRows.filter(
    (t) =>
      !t.isSimulation &&
      (t.type === "expense_daily" || t.type === "expense_fixed") &&
      t.date >= from30 &&
      t.date <= todayIso
  );
  const untaggedExpenseCount = realExpenses30.filter(
    (t) => !t.category || !t.category.trim() || t.category.trim().toLowerCase() === "outros"
  ).length;
  const unreconciledTxCount = txRows.filter(
    (t) => !t.isSimulation && t.isReconciled === 0 && t.date <= todayIso
  ).length;

  const sleeps30 = sleepRows.filter((s) => s.date >= from30 && s.date <= todayIso);
  const exercises30 = exerciseRows.filter((e) => e.date >= from30 && e.date <= todayIso);
  const bujo30 = bujoDayRows.filter((b) => b.date >= from30 && b.date <= todayIso);
  const bujoManualOverrides = bujo30.filter(
    (b) =>
      b.gymOverride != null ||
      b.cardioOverride != null ||
      b.readingOverride != null ||
      b.sleepMinutesOverride != null ||
      b.sleepScoreOverride != null
  ).length;

  const emptyHealthSyncsCount = syncLogRows.filter(
    (l) => l.sleepsReceived === 0 && l.exercisesReceived === 0
  ).length;

  const dataHealth = computeDataHealth({
    nowIso,
    todayIso,
    days30,
    latestHealthSyncAt: syncLogRows[0]?.syncedAt ?? null,
    emptyHealthSyncsCount,
    latestNotifAt: notifRows[0]?.createdAt ?? null,
    pendingNotifs: pendingNotifs.map((n) => ({
      amount: n.parsedAmount,
      createdAt: n.createdAt,
    })),
    processedWithoutTxCount,
    unreconciledTxCount,
    totalExpenseCount: realExpenses30.length,
    untaggedExpenseCount,
    legacyDailyOverridesCount: legacyOverrideRows.length,
    sleepsTotal: sleeps30.length,
    sleepsManual: sleeps30.filter((s) => s.isManualOverride === 1).length,
    exercisesTotal: exercises30.length,
    exercisesManual: exercises30.filter((e) => e.isManualOverride === 1).length,
    bujoDaysTotal: bujo30.length,
    bujoManualOverrides,
    brokenEntityLinksCount,
    orphanNotesCount,
    orphanAssetsCount,
    orphanAssetsBytes,
    stagnantBooksCount,
    ftsNotesDiffCount: ftsCount == null ? 0 : Math.abs(noteRows.length - ftsCount),
  });

  const parseJsonSafe = <T,>(raw: string, fallback: T): T => {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };

  const digests: BiDigestDTO[] = digestRows.map((d) => ({
    id: d.id,
    periodType: (d.periodType === "monthly" || d.periodType === "annual"
      ? d.periodType
      : "weekly") as BiDigestDTO["periodType"],
    periodKey: d.periodKey,
    vitalityScore: d.vitalityScore,
    confidencePct: d.confidencePct,
    pillarScores: parseJsonSafe(d.pillarScoresJson, []),
    metricsSnapshot: parseJsonSafe(d.metricsSnapshotJson, {
      from: todayIso,
      to: todayIso,
      dailySpent: 0,
      avgSleepMin: null,
      avgSleepScore: null,
      activeDays: 0,
      rootDone: 0,
      execPct: null,
      pagesRead: 0,
      openTickets: 0,
    }),
    highlights: parseJsonSafe(d.highlightsJson, []),
    actions: parseJsonSafe(d.actionsJson, []),
    executiveNotes: d.executiveNotes ?? "",
    generatedAt: d.generatedAt,
    updatedAt: d.updatedAt,
  }));

  return {
    todayIso,
    nowIso,
    dailyTarget,
    config,
    earliestDate,
    transactions: txRows,
    sleeps: sleepRows,
    exercises: exerciseRows,
    bujoDays: bujoDayRows,
    bujoTasks: bujoTaskRows,
    notifications: validNotifs.map((n) => ({
      id: n.id,
      status: n.status,
      parsedAmount: n.parsedAmount,
      eventDate: n.eventDate,
      createdAt: n.createdAt,
      transactionId: n.transactionId,
    })),
    readingLogs: readingLogRows,
    ticketNotes,
    knowledgeSnapshot: { openTickets, forgottenTickets, totalTickets },
    librarySnapshot: { booksTotal: bookRows.length, booksReading: readingBooks.length },
    zombieTasksCount,
    stagnantBooksCount,
    pendingNotificationsCount: pendingNotifs.length,
    dataHealth,
    digests,
  };
}

export async function getCockpitBiSummary(
  explicitTodayIso?: string
): Promise<CockpitBiSummary> {
  const payload = await getBiHubServerPayload(explicitTodayIso);
  const from30 = addDays(payload.todayIso, -29);
  const days30 = buildUnifiedDataset({
    from: from30,
    to: payload.todayIso,
    basis: "competence",
    includeSimulations: false,
    transactions: payload.transactions,
    sleeps: payload.sleeps,
    exercises: payload.exercises,
    bujoDays: payload.bujoDays,
    bujoTasks: payload.bujoTasks,
    notifications: payload.notifications,
    readingLogs: payload.readingLogs,
    ticketNotes: payload.ticketNotes,
    classifyExercise: classifyExerciseCategory,
  });

  const vitality = computeVitalityScore({
    days: days30.slice(-7),
    today: payload.todayIso,
    dailyTarget: payload.dailyTarget,
    weights: payload.config.vitalityWeights,
    health: payload.config.healthGoals,
    library: payload.config.libraryGoals,
    knowledge: payload.knowledgeSnapshot,
    librarySnapshot: payload.librarySnapshot,
    pendingNotifications: payload.pendingNotificationsCount,
  });

  const trend14d = computeScoreTrend(
    days30,
    {
      dailyTarget: payload.dailyTarget,
      weights: payload.config.vitalityWeights,
      health: payload.config.healthGoals,
      library: payload.config.libraryGoals,
      knowledge: payload.knowledgeSnapshot,
      librarySnapshot: payload.librarySnapshot,
      pendingNotifications: payload.pendingNotificationsCount,
    },
    payload.todayIso,
    14
  );

  const alerts = computeProactiveAlerts({
    days30,
    today: payload.todayIso,
    dailyTarget: payload.dailyTarget,
    healthGoals: payload.config.healthGoals,
    dataHealth: payload.dataHealth,
    zombieTasksCount: payload.zombieTasksCount,
    openTicketsCount: payload.knowledgeSnapshot.openTickets,
    forgottenTicketsCount: payload.knowledgeSnapshot.forgottenTickets,
    stagnantBooksCount: payload.stagnantBooksCount,
  });

  const healthSync = payload.dataHealth.freshness.find(
    (f) => f.source === "samsung_health"
  );

  return {
    vitality,
    trend14d,
    topAlerts: alerts.slice(0, 3),
    dataHealthSeverity: payload.dataHealth.overallSeverity,
    dataHealthScore: payload.dataHealth.overallScore,
    pendingNotificationsCount: payload.pendingNotificationsCount,
    healthSyncHoursAgo: healthSync?.hoursAgo ?? null,
  };
}
