import type {
  RecurringRuleRecord,
  TransactionRecord,
} from "../../lib/cashflow-engine";
import { classifyExerciseCategory } from "../../modules/health/health-sync";
import { resolveHabitBoolean } from "../../modules/bujo/bujo-utils";

export interface CrossSleepInput {
  date: string;
  durationMinutes: number;
  sleepScore: number | null;
}

export interface CrossExerciseInput {
  date: string;
  exerciseType: string;
  durationMinutes: number;
  caloriesKcal: number | null;
  distanceMeters: number | null;
}

export interface CrossBujoDayInput {
  date: string;
  gymOverride: number | null;
  cardioOverride: number | null;
  vitamin: number;
  readingOverride: number | null;
  sleepMinutesOverride?: number | null;
  sleepScoreOverride?: number | null;
  todayNote: string;
}

export interface CrossBujoTaskInput {
  id: string;
  date: string | null;
  status: string;
  source: string;
  title: string;
  parentId: string | null;
}

export interface CrossNotificationInput {
  id: string;
  status: string;
  detectedType: string;
  parsedAmount: number | null;
  parsedMerchant: string | null;
  appName: string | null;
  eventDate: string | null;
}

export interface CrossBookInput {
  id: string;
  title: string;
  status: string;
  currentPage: number;
  totalPages: number | null;
}

export interface CrossReadingLogInput {
  bookId: string;
  date: string;
  eventType: string;
  pagesReadDelta: number;
}

export interface CrossInsightsPayload {
  sleeps: CrossSleepInput[];
  exercises: CrossExerciseInput[];
  bujoDays: CrossBujoDayInput[];
  bujoTasks: CrossBujoTaskInput[];
  notifications: CrossNotificationInput[];
  books?: CrossBookInput[];
  readingLogs?: CrossReadingLogInput[];
  notesSummary?: {
    totalNotes: number;
    contactsCount: number;
    systemsCount: number;
    openTicketsCount: number;
    totalTicketsCount: number;
    coursesCount: number;
    techCount: number;
    projectsCount: number;
  };
}

export interface UnifiedDayCrossRecord {
  date: string;
  weekdayIndex: number;
  dailySpent: number;
  fixedOut: number;
  income: number;
  txCount: number;
  topTag: string | null;
  sleepMinutes: number | null;
  sleepScore: number | null;
  didGym: boolean;
  didCardio: boolean;
  vitamin: boolean;
  reading: boolean;
  exerciseCount: number;
  exerciseMinutes: number;
  caloriesKcal: number;
  hasNote: boolean;
  tasksDone: number;
  tasksTotal: number;
  pendingNotifs: number;
  activeModulesCount: number;
}

export type CrossDomainName =
  | "Finanças"
  | "Sono"
  | "Treinos"
  | "BuJo"
  | "Biblioteca"
  | "Conhecimento"
  | "Notificações";

export interface CrossDomainInsightItem {
  id: string;
  tone: "positive" | "warning" | "info" | "opportunity";
  domains: CrossDomainName[];
  title: string;
  summary: string;
  metricLabel?: string;
  actionHref?: string;
  actionLabel?: string;
}

export interface CrossWeekdayStat {
  weekdayIndex: number;
  label: string;
  financeDaysCount: number;
  avgDailySpent: number;
  overTargetDays: number;
  sleepDaysCount: number;
  avgSleepMinutes: number | null;
  avgSleepScore: number | null;
  activeWorkoutsCount: number;
  bujoDoneTasksCount: number;
}

export interface CrossInsightsReport {
  coverage: {
    financeTransactionsCount: number;
    realFinanceTransactionsCount: number;
    activeRecurringCount: number;
    topFinanceTag: string | null;
    topFinanceTagAmount: number;
    topFinanceTagSharePct: number;
    notificationsTotal: number;
    notificationsApproved: number;
    notificationsPending: number;
    notificationsPendingAmount: number;
    notificationsApprovedAmount: number;
    sleepsCount: number;
    avgSleepMinutes: number | null;
    avgSleepScore: number | null;
    goodSleepDaysCount: number;
    poorSleepDaysCount: number;
    exercisesCount: number;
    totalExerciseMinutes: number;
    totalExerciseCalories: number;
    totalDistanceKm: number;
    bujoDaysCount: number;
    bujoNotesCount: number;
    bujoTasksTotal: number;
    bujoTasksDone: number;
    bujoTasksPending: number;
    bujoGoalsTotal: number;
    bujoGoalsDone: number;
    booksTotal: number;
    booksReading: number;
    booksFinished: number;
    readingLogsCount: number;
    readingPagesTotal: number;
    notesTotal: number;
    notesSystemsCount: number;
    notesOpenTicketsCount: number;
    notesCoursesCount: number;
    notesContactsCount: number;
  };
  correlations: {
    sleepPairedDays: number;
    goodSleepAvgDailySpent: number | null;
    poorSleepAvgDailySpent: number | null;
    goodSleepAvgSleepMinutes: number | null;
    poorSleepAvgSleepMinutes: number | null;
    spendingDeltaPoorMinusGood: number | null;
    activeDaysCount: number;
    restDaysCount: number;
    activeDaysAvgDailySpent: number | null;
    restDaysAvgDailySpent: number | null;
    activeDaysAvgSleepScore: number | null;
    restDaysAvgSleepScore: number | null;
    gymRatePct: number | null;
    cardioRatePct: number | null;
    vitaminRatePct: number | null;
    readingRatePct: number | null;
    tasksCompletionPct: number | null;
    goalsCompletionPct: number | null;
  };
  weekdayProfile: CrossWeekdayStat[];
  timeline: UnifiedDayCrossRecord[];
  insights: CrossDomainInsightItem[];
}

const WEEKDAY_SHORT_PT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function isGoodSleep(s: {
  sleepScore: number | null;
  sleepMinutes: number | null;
}): boolean {
  if (s.sleepScore != null) return s.sleepScore >= 75;
  if (s.sleepMinutes != null) return s.sleepMinutes >= 420;
  return false;
}

export function computeCrossInsightsReport(input: {
  referenceToday: string;
  dailySpendingTarget: number;
  transactions: TransactionRecord[];
  recurringRules: RecurringRuleRecord[];
  payload: CrossInsightsPayload;
}): CrossInsightsReport {
  const { referenceToday, dailySpendingTarget, transactions, recurringRules, payload } =
    input;

  const realTxs = transactions.filter((t) => !t.isSimulation);

  // Collect every observed date cleanly across all modules
  const dayMap = new Map<string, UnifiedDayCrossRecord>();

  const ensureDay = (date: string): UnifiedDayCrossRecord => {
    let entry = dayMap.get(date);
    if (!entry) {
      const dow = new Date(`${date}T00:00:00`).getDay();
      entry = {
        date,
        weekdayIndex: Number.isFinite(dow) ? dow : 0,
        dailySpent: 0,
        fixedOut: 0,
        income: 0,
        txCount: 0,
        topTag: null,
        sleepMinutes: null,
        sleepScore: null,
        didGym: false,
        didCardio: false,
        vitamin: false,
        reading: false,
        exerciseCount: 0,
        exerciseMinutes: 0,
        caloriesKcal: 0,
        hasNote: false,
        tasksDone: 0,
        tasksTotal: 0,
        pendingNotifs: 0,
        activeModulesCount: 0,
      };
      dayMap.set(date, entry);
    }
    return entry;
  };

  // Track finance breakdown per day + overall tag Pareto
  const dayTagTotals = new Map<string, Map<string, number>>();
  const globalExpenseTags = new Map<string, number>();
  let totalExpenseAmount = 0;

  for (const tx of realTxs) {
    const day = ensureDay(tx.date);
    if (tx.amount > 0) {
      day.txCount += 1;
    }
    if (tx.type === "expense_daily") {
      day.dailySpent = round2(day.dailySpent + tx.amount);
    } else if (tx.type === "expense_fixed") {
      day.fixedOut = round2(day.fixedOut + tx.amount);
    } else if (tx.type === "income") {
      day.income = round2(day.income + tx.amount);
    }

    if (
      (tx.type === "expense_daily" || tx.type === "expense_fixed") &&
      tx.amount > 0
    ) {
      const tag = tx.category?.trim() || "Outros";
      globalExpenseTags.set(tag, round2((globalExpenseTags.get(tag) ?? 0) + tx.amount));
      totalExpenseAmount = round2(totalExpenseAmount + tx.amount);

      let tagBucket = dayTagTotals.get(tx.date);
      if (!tagBucket) {
        tagBucket = new Map<string, number>();
        dayTagTotals.set(tx.date, tagBucket);
      }
      tagBucket.set(tag, round2((tagBucket.get(tag) ?? 0) + tx.amount));
    }
  }

  for (const [date, tagBucket] of dayTagTotals.entries()) {
    const day = dayMap.get(date);
    if (!day) continue;
    let bestTag: string | null = null;
    let bestAmt = -1;
    for (const [tag, amt] of tagBucket.entries()) {
      if (amt > bestAmt) {
        bestAmt = amt;
        bestTag = tag;
      }
    }
    day.topTag = bestTag;
  }

  // Merge Sleep
  for (const s of payload.sleeps) {
    const day = ensureDay(s.date);
    day.sleepMinutes = (day.sleepMinutes ?? 0) + Math.max(0, s.durationMinutes);
    if (s.sleepScore != null) {
      day.sleepScore =
        day.sleepScore != null ? Math.max(day.sleepScore, s.sleepScore) : s.sleepScore;
    }
  }

  // Merge Exercises
  const autoWorkoutDates = new Map<string, { didGym: boolean; didCardio: boolean }>();
  let totalExerciseMinutes = 0;
  let totalExerciseCalories = 0;
  let totalDistanceMeters = 0;

  for (const ex of payload.exercises) {
    const day = ensureDay(ex.date);
    const kind = classifyExerciseCategory(ex.exerciseType);
    const flags = autoWorkoutDates.get(ex.date) ?? {
      didGym: false,
      didCardio: false,
    };
    if (kind === "gym") flags.didGym = true;
    if (kind === "cardio") flags.didCardio = true;
    autoWorkoutDates.set(ex.date, flags);

    day.exerciseCount += 1;
    day.exerciseMinutes += Math.max(0, ex.durationMinutes);
    day.caloriesKcal = round2(day.caloriesKcal + (ex.caloriesKcal ?? 0));

    totalExerciseMinutes += Math.max(0, ex.durationMinutes);
    totalExerciseCalories += ex.caloriesKcal ?? 0;
    totalDistanceMeters += ex.distanceMeters ?? 0;
  }

  // Merge BuJo Days (including historical manual sleep fallback if health_sleeps is absent)
  const bujoDayMap = new Map(payload.bujoDays.map((b) => [b.date, b]));
  let bujoNotesCount = 0;
  for (const b of payload.bujoDays) {
    const day = ensureDay(b.date);
    if (b.todayNote.trim().length > 0) {
      day.hasNote = true;
      bujoNotesCount += 1;
    }
    day.vitamin = Boolean(b.vitamin);
    if (day.sleepMinutes == null && b.sleepMinutesOverride != null) {
      day.sleepMinutes = Math.max(0, b.sleepMinutesOverride);
    }
    if (day.sleepScore == null && b.sleepScoreOverride != null) {
      day.sleepScore = b.sleepScoreOverride;
    }
  }

  // Merge Library Reading Logs
  const autoReadingDates = new Set<string>();
  let readingPagesTotal = 0;
  for (const rlog of payload.readingLogs ?? []) {
    autoReadingDates.add(rlog.date);
    readingPagesTotal += Math.max(0, rlog.pagesReadDelta);
    ensureDay(rlog.date);
  }

  // Apply unified habit resolution (auto Samsung Health + auto Library + manual BuJo override)
  const allHabitDates = new Set<string>([
    ...bujoDayMap.keys(),
    ...autoWorkoutDates.keys(),
    ...autoReadingDates.keys(),
  ]);
  for (const date of allHabitDates) {
    const day = ensureDay(date);
    const bujo = bujoDayMap.get(date);
    const auto = autoWorkoutDates.get(date) ?? { didGym: false, didCardio: false };
    day.didGym = resolveHabitBoolean(bujo?.gymOverride, auto.didGym).value;
    day.didCardio = resolveHabitBoolean(bujo?.cardioOverride, auto.didCardio).value;
    day.reading = resolveHabitBoolean(
      bujo?.readingOverride,
      autoReadingDates.has(date)
    ).value;
  }

  // Merge BuJo Tasks
  let bujoTasksTotal = 0;
  let bujoTasksDone = 0;
  let bujoTasksPending = 0;
  let bujoGoalsTotal = 0;
  let bujoGoalsDone = 0;

  for (const task of payload.bujoTasks) {
    if (task.source === "goal" && !task.parentId) {
      bujoGoalsTotal += 1;
      if (task.status === "done") bujoGoalsDone += 1;
      continue;
    }

    bujoTasksTotal += 1;
    if (task.status === "done") bujoTasksDone += 1;
    if (task.status === "todo") bujoTasksPending += 1;

    if (task.date) {
      const day = ensureDay(task.date);
      day.tasksTotal += 1;
      if (task.status === "done") {
        day.tasksDone += 1;
      }
    }
  }

  // Merge Mobile Notifications
  let notificationsApproved = 0;
  let notificationsPending = 0;
  let notificationsPendingAmount = 0;
  let notificationsApprovedAmount = 0;

  for (const notif of payload.notifications) {
    const amt = notif.parsedAmount ?? 0;
    if (notif.status === "processed") {
      notificationsApproved += 1;
      notificationsApprovedAmount = round2(notificationsApprovedAmount + amt);
    } else if (notif.status === "pending") {
      notificationsPending += 1;
      notificationsPendingAmount = round2(notificationsPendingAmount + amt);
      if (notif.eventDate) {
        const day = ensureDay(notif.eventDate);
        day.pendingNotifs += 1;
      }
    }
  }

  // Compute active module count per date
  const allDays = Array.from(dayMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  for (const day of allDays) {
    let modules = 0;
    if (day.txCount > 0 || day.pendingNotifs > 0) modules += 1;
    if (day.sleepMinutes != null || day.sleepScore != null || day.exerciseCount > 0) {
      modules += 1;
    }
    if (
      day.hasNote ||
      day.tasksTotal > 0 ||
      day.vitamin ||
      day.reading ||
      day.didGym ||
      day.didCardio
    ) {
      modules += 1;
    }
    day.activeModulesCount = modules;
  }

  // Top finance tag
  const sortedGlobalTags = Array.from(globalExpenseTags.entries()).sort(
    (a, b) => b[1] - a[1]
  );
  const topTagEntry = sortedGlobalTags[0] ?? null;
  const topFinanceTag = topTagEntry ? topTagEntry[0] : null;
  const topFinanceTagAmount = topTagEntry ? topTagEntry[1] : 0;
  const topFinanceTagSharePct =
    totalExpenseAmount > 0
      ? Number(((topFinanceTagAmount / totalExpenseAmount) * 100).toFixed(1))
      : 0;

  // Sleep summary & correlations
  const sleepDays = allDays.filter(
    (d) => d.sleepMinutes != null || d.sleepScore != null
  );
  const scoredSleeps = sleepDays.filter((d) => d.sleepScore != null);
  const durationSleeps = sleepDays.filter((d) => d.sleepMinutes != null);

  const avgSleepMinutes =
    durationSleeps.length > 0
      ? Math.round(
          durationSleeps.reduce((acc, d) => acc + (d.sleepMinutes ?? 0), 0) /
            durationSleeps.length
        )
      : null;
  const avgSleepScore =
    scoredSleeps.length > 0
      ? Math.round(
          scoredSleeps.reduce((acc, d) => acc + (d.sleepScore ?? 0), 0) /
            scoredSleeps.length
        )
      : null;

  const goodSleepBucket = sleepDays.filter((d) => isGoodSleep(d));
  const poorSleepBucket = sleepDays.filter((d) => !isGoodSleep(d));

  // Only compare daily spending on dates up to referenceToday
  const elapsedSleepDays = sleepDays.filter((d) => d.date <= referenceToday);
  const elapsedGoodSleep = elapsedSleepDays.filter((d) => isGoodSleep(d));
  const elapsedPoorSleep = elapsedSleepDays.filter((d) => !isGoodSleep(d));

  const avgSpent = (arr: UnifiedDayCrossRecord[]): number | null =>
    arr.length > 0
      ? round2(arr.reduce((acc, d) => acc + d.dailySpent, 0) / arr.length)
      : null;
  const avgMins = (arr: UnifiedDayCrossRecord[]): number | null => {
    const valid = arr.filter((d) => d.sleepMinutes != null);
    return valid.length > 0
      ? Math.round(
          valid.reduce((acc, d) => acc + (d.sleepMinutes ?? 0), 0) / valid.length
        )
      : null;
  };
  const avgScore = (arr: UnifiedDayCrossRecord[]): number | null => {
    const valid = arr.filter((d) => d.sleepScore != null);
    return valid.length > 0
      ? Math.round(
          valid.reduce((acc, d) => acc + (d.sleepScore ?? 0), 0) / valid.length
        )
      : null;
  };

  const goodSleepAvgDailySpent = avgSpent(elapsedGoodSleep);
  const poorSleepAvgDailySpent = avgSpent(elapsedPoorSleep);
  const spendingDeltaPoorMinusGood =
    goodSleepAvgDailySpent != null && poorSleepAvgDailySpent != null
      ? round2(poorSleepAvgDailySpent - goodSleepAvgDailySpent)
      : null;

  // Activity vs Rest (among days that have Health or BuJo tracking)
  const trackedDays = allDays.filter(
    (d) =>
      d.date <= referenceToday &&
      (d.sleepMinutes != null ||
        d.exerciseCount > 0 ||
        bujoDayMap.has(d.date))
  );
  const activeDays = trackedDays.filter(
    (d) => d.didGym || d.didCardio || d.exerciseCount > 0
  );
  const restDays = trackedDays.filter(
    (d) => !d.didGym && !d.didCardio && d.exerciseCount === 0
  );

  const activeDaysAvgDailySpent = avgSpent(activeDays);
  const restDaysAvgDailySpent = avgSpent(restDays);
  const activeDaysAvgSleepScore = avgScore(activeDays);
  const restDaysAvgSleepScore = avgScore(restDays);

  // Habit rates across tracked BuJo/Health days
  const habitDenominatorDays = allDays.filter(
    (d) =>
      bujoDayMap.has(d.date) ||
      d.exerciseCount > 0 ||
      autoReadingDates.has(d.date)
  );
  const pct = (num: number, den: number): number | null =>
    den > 0 ? Math.round((num / den) * 100) : null;

  const gymRatePct = pct(
    habitDenominatorDays.filter((d) => d.didGym).length,
    habitDenominatorDays.length
  );
  const cardioRatePct = pct(
    habitDenominatorDays.filter((d) => d.didCardio).length,
    habitDenominatorDays.length
  );
  const vitaminRatePct = pct(
    payload.bujoDays.filter((b) => Boolean(b.vitamin)).length,
    payload.bujoDays.length
  );
  const readingRatePct = pct(
    habitDenominatorDays.filter((d) => d.reading).length,
    habitDenominatorDays.length
  );

  // Weekday Profile (Dom..Sáb) combining real elapsed finance days + sleep + workouts + tasks
  const weekdayProfile: CrossWeekdayStat[] = WEEKDAY_SHORT_PT.map(
    (label, weekdayIndex) => {
      const finDays = allDays.filter(
        (d) =>
          d.weekdayIndex === weekdayIndex &&
          d.date <= referenceToday &&
          d.txCount > 0
      );
      const slDays = allDays.filter(
        (d) => d.weekdayIndex === weekdayIndex && d.sleepMinutes != null
      );
      const scored = slDays.filter((d) => d.sleepScore != null);

      return {
        weekdayIndex,
        label,
        financeDaysCount: finDays.length,
        avgDailySpent:
          finDays.length > 0
            ? round2(
                finDays.reduce((acc, d) => acc + d.dailySpent, 0) / finDays.length
              )
            : 0,
        overTargetDays: finDays.filter((d) => d.dailySpent > dailySpendingTarget)
          .length,
        sleepDaysCount: slDays.length,
        avgSleepMinutes:
          slDays.length > 0
            ? Math.round(
                slDays.reduce((acc, d) => acc + (d.sleepMinutes ?? 0), 0) /
                  slDays.length
              )
            : null,
        avgSleepScore:
          scored.length > 0
            ? Math.round(
                scored.reduce((acc, d) => acc + (d.sleepScore ?? 0), 0) /
                  scored.length
              )
            : null,
        activeWorkoutsCount: allDays.filter(
          (d) =>
            d.weekdayIndex === weekdayIndex &&
            (d.didGym || d.didCardio || d.exerciseCount > 0)
        ).length,
        bujoDoneTasksCount: allDays
          .filter((d) => d.weekdayIndex === weekdayIndex)
          .reduce((acc, d) => acc + d.tasksDone, 0),
      };
    }
  );

  // Timeline: prefer multi-module days + most recent active records
  const timeline = allDays
    .filter((d) => d.activeModulesCount > 0)
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.activeModulesCount - a.activeModulesCount;
    })
    .slice(0, 14);

  // Compute global elapsed finance daily baseline on days with real txs or health logs
  const elapsedAllFinanceDays = allDays.filter(
    (d) => d.date <= referenceToday && d.txCount > 0
  );
  const baselineDailySpent =
    elapsedAllFinanceDays.length > 0
      ? round2(
          elapsedAllFinanceDays.reduce((acc, d) => acc + d.dailySpent, 0) /
            elapsedAllFinanceDays.length
        )
      : 0;

  // Generate Cross-Domain Insights (strictly grounded in registered DB metrics!)
  const insights: CrossDomainInsightItem[] = [];

  if (notificationsPending > 0) {
    insights.push({
      id: "notif-pending",
      tone: "warning",
      domains: ["Notificações", "Finanças"],
      title: `${notificationsPending} compra(s) do MacroDroid aguardando revisão`,
      summary: `Existem lançamentos bancários capturados automaticamente somando R$ ${notificationsPendingAmount.toFixed(
        2
      )} pendentes de aprovação para entrar no Fluxo de Caixa.`,
      metricLabel: `R$ ${notificationsPendingAmount.toFixed(2)} pendente`,
      actionHref: "/financeiro/notificacoes",
      actionLabel: "Revisar notificações",
    });
  }

  if (sleepDays.length > 0) {
    const pairedSpent = avgSpent(elapsedSleepDays);
    if (
      goodSleepAvgDailySpent != null &&
      poorSleepAvgDailySpent != null &&
      spendingDeltaPoorMinusGood != null
    ) {
      const moreOrLess =
        spendingDeltaPoorMinusGood > 0 ? "a mais" : "a menos";
      insights.push({
        id: "sleep-vs-spend-compare",
        tone: spendingDeltaPoorMinusGood > 10 ? "warning" : "positive",
        domains: ["Sono", "Finanças"],
        title:
          spendingDeltaPoorMinusGood > 0
            ? `Dias com sono baixo tiveram gasto diário maior`
            : `Seu gasto diário se manteve controlado mesmo em dias de sono menor`,
        summary: `Nas noites com Score < 75, o gasto diário médio foi de R$ ${poorSleepAvgDailySpent.toFixed(
          2
        )} (${Math.abs(spendingDeltaPoorMinusGood).toFixed(
          2
        )} ${moreOrLess} que nos dias com sono bom: R$ ${goodSleepAvgDailySpent.toFixed(
          2
        )}).`,
        metricLabel: `${elapsedSleepDays.length} dia(s) pareados`,
        actionHref: "/saude",
        actionLabel: "Ver sono",
      });
    } else if (pairedSpent != null) {
      insights.push({
        id: "sleep-vs-spend-paired",
        tone:
          (avgSleepScore ?? 0) >= 75 && pairedSpent <= dailySpendingTarget
            ? "positive"
            : "info",
        domains: ["Sono", "Finanças"],
        title: `Sono registrado em ${sleepDays.length} dia(s) com média ${
          avgSleepScore != null ? `Score ${avgSleepScore}` : "sem score"
        }`,
        summary: `Nos ${elapsedSleepDays.length} dias com registro do Samsung Health, o gasto diário médio foi R$ ${pairedSpent.toFixed(
          2
        )} contra meta de R$ ${dailySpendingTarget.toFixed(
          2
        )}/dia (média geral nos dias com transações: R$ ${baselineDailySpent.toFixed(
          2
        )}).`,
        metricLabel:
          avgSleepMinutes != null
            ? `${Math.floor(avgSleepMinutes / 60)}h ${avgSleepMinutes % 60}m méd.`
            : undefined,
        actionHref: "/saude",
        actionLabel: "Abrir Saúde",
      });
    }
  } else {
    insights.push({
      id: "sleep-missing",
      tone: "opportunity",
      domains: ["Sono", "Finanças"],
      title: "Sem registros de sono pareados no Samsung Health",
      summary:
        "Sincronize o app HealthSync no celular para cruzar qualidade/duração de sono com estouros na meta diária de gastos.",
      actionHref: "/saude",
      actionLabel: "Configurar Saúde",
    });
  }

  if (payload.exercises.length > 0) {
    insights.push({
      id: "workout-cross",
      tone: "positive",
      domains: ["Treinos", "Sono", "Finanças"],
      title: `${payload.exercises.length} treino(s) cruzados com sono e finanças`,
      summary:
        activeDaysAvgDailySpent != null
          ? `Nos ${activeDays.length} dia(s) com atividade física, o gasto diário médio foi R$ ${activeDaysAvgDailySpent.toFixed(
              2
            )}${
              activeDaysAvgSleepScore != null
                ? ` e a nota média de sono ficou em ${activeDaysAvgSleepScore}`
                : ""
            }.`
          : `Acumulados ${totalExerciseMinutes} minutos e ${Math.round(
              totalExerciseCalories
            )} kcal queimadas.`,
      metricLabel: `${totalExerciseMinutes} min ativos`,
      actionHref: "/saude",
      actionLabel: "Ver treinos",
    });
  } else {
    insights.push({
      id: "workouts-empty",
      tone: "info",
      domains: ["Treinos", "BuJo", "Sono"],
      title: "Nenhum treino automático sincronizado ainda",
      summary: `Há ${sleepDays.length} noite(s) de sono no Samsung Health e ${payload.bujoDays.length} dia(s) no BuJo, mas 0 exercícios importados — registre na academia/cardio ou sincronize pelo S24 Ultra para liberar correlações de treino × sono × gasto.`,
      actionHref: "/saude",
      actionLabel: "Ir para Saúde",
    });
  }

  if (payload.bujoDays.length > 0 || bujoTasksTotal > 0 || bujoGoalsTotal > 0) {
    insights.push({
      id: "bujo-routine",
      tone: bujoTasksPending > 0 ? "opportunity" : "positive",
      domains: ["BuJo", "Finanças"],
      title: `BuJo ativo: ${payload.bujoDays.length} dia(s) e ${bujoNotesCount} anotação(ões)`,
      summary: `Tarefas: ${bujoTasksDone}/${bujoTasksTotal} concluídas (${bujoTasksPending} pendentes). Objetivos anuais: ${bujoGoalsDone}/${bujoGoalsTotal}. ${
        habitDenominatorDays.length > 0
          ? `Adesão de hábitos: Vitamina ${vitaminRatePct ?? 0}% • Leitura ${readingRatePct ?? 0}%.`
          : ""
      }`,
      metricLabel: `${payload.bujoDays.length} dia(s) BuJo`,
      actionHref: "/bujo",
      actionLabel: "Abrir BuJo",
    });
  } else {
    insights.push({
      id: "bujo-empty",
      tone: "opportunity",
      domains: ["BuJo", "Finanças", "Sono"],
      title: "Bullet Journal pronto para acumular histórico",
      summary:
        "Preencha hábitos, tarefas e considerações no BuJo diário (ou importe seu histórico de 2026) para correlacionar produtividade e hábitos com gastos e sono.",
      actionHref: "/bujo",
      actionLabel: "Ir ao BuJo",
    });
  }

  const booksList = payload.books ?? [];
  const booksTotal = booksList.length;
  const booksReading = booksList.filter((b) => b.status === "reading").length;
  const booksFinished = booksList.filter((b) => b.status === "finished").length;
  const readingLogsCount = (payload.readingLogs ?? []).length;

  if (booksTotal > 0 || readingLogsCount > 0) {
    const readingDays = allDays.filter(
      (d) => d.date <= referenceToday && d.reading
    );
    const readingDayAvgSpend = avgSpent(readingDays);
    const readingDayAvgSleep = avgScore(readingDays);

    insights.push({
      id: "library-reading-cross",
      tone: "positive",
      domains: ["Biblioteca", "BuJo", "Sono"],
      title: `Biblioteca: ${booksFinished} livro(s) concluído(s) e ${readingPagesTotal} página(s)`,
      summary: `${booksTotal} livros no acervo (${booksReading} em andamento, ${readingLogsCount} sessões registradas).${
        readingDayAvgSpend != null || readingDayAvgSleep != null
          ? ` Nos ${readingDays.length} dia(s) com leitura: gasto diário médio ${
              readingDayAvgSpend != null
                ? `R$ ${readingDayAvgSpend.toFixed(2)}`
                : "--"
            }${
              readingDayAvgSleep != null
                ? ` e nota média de sono ${readingDayAvgSleep}`
                : ""
            }.`
          : ""
      }`,
      metricLabel: `${readingPagesTotal} pág. lidas`,
      actionHref: "/biblioteca",
      actionLabel: "Abrir Biblioteca",
    });
  }

  const notesSummary = payload.notesSummary ?? {
    totalNotes: 0,
    contactsCount: 0,
    systemsCount: 0,
    openTicketsCount: 0,
    totalTicketsCount: 0,
    coursesCount: 0,
    techCount: 0,
    projectsCount: 0,
  };

  if (notesSummary.totalNotes > 0) {
    insights.push({
      id: "knowledge-vault-cross",
      tone: notesSummary.openTicketsCount > 0 ? "info" : "positive",
      domains: ["Conhecimento", "BuJo"],
      title: `Acervo de Conhecimento: ${notesSummary.totalNotes} notas (${notesSummary.openTicketsCount} chamados em aberto)`,
      summary: `Você mantém ${notesSummary.systemsCount} sistemas documentados, ${notesSummary.contactsCount} contatos, ${notesSummary.coursesCount} matérias e ${notesSummary.projectsCount} projetos conectados ao Bullet Journal e busca global Ctrl+K.`,
      metricLabel: `${notesSummary.totalTicketsCount} chamados`,
      actionHref: "/notas",
      actionLabel: "Abrir Conhecimento",
    });
  }

  if (topFinanceTag) {
    insights.push({
      id: "finance-top-tag-automation",
      tone: "info",
      domains: ["Finanças", "Notificações"],
      title: `Maior peso financeiro: ${topFinanceTag} (${topFinanceTagSharePct}%)`,
      summary: `Dos ${realTxs.length} lançamentos reais registrados, "${topFinanceTag}" concentra R$ ${topFinanceTagAmount.toFixed(
        2
      )}. Notificações bancárias já automatizaram ${notificationsApproved} registro(s) (R$ ${notificationsApprovedAmount.toFixed(
        2
      )}).`,
      metricLabel: `${realTxs.length} transações reais`,
    });
  }

  const activeRecurringCount = recurringRules.filter((r) => r.isActive).length;

  return {
    coverage: {
      financeTransactionsCount: transactions.length,
      realFinanceTransactionsCount: realTxs.length,
      activeRecurringCount,
      topFinanceTag,
      topFinanceTagAmount,
      topFinanceTagSharePct,
      notificationsTotal: payload.notifications.length,
      notificationsApproved,
      notificationsPending,
      notificationsPendingAmount,
      notificationsApprovedAmount,
      sleepsCount: Math.max(payload.sleeps.length, sleepDays.length),
      avgSleepMinutes,
      avgSleepScore,
      goodSleepDaysCount: goodSleepBucket.length,
      poorSleepDaysCount: poorSleepBucket.length,
      exercisesCount: payload.exercises.length,
      totalExerciseMinutes,
      totalExerciseCalories: Math.round(totalExerciseCalories),
      totalDistanceKm: Number((totalDistanceMeters / 1000).toFixed(2)),
      bujoDaysCount: payload.bujoDays.length,
      bujoNotesCount,
      bujoTasksTotal,
      bujoTasksDone,
      bujoTasksPending,
      bujoGoalsTotal,
      bujoGoalsDone,
      booksTotal,
      booksReading,
      booksFinished,
      readingLogsCount,
      readingPagesTotal,
      notesTotal: notesSummary.totalNotes,
      notesSystemsCount: notesSummary.systemsCount,
      notesOpenTicketsCount: notesSummary.openTicketsCount,
      notesCoursesCount: notesSummary.coursesCount,
      notesContactsCount: notesSummary.contactsCount,
    },
    correlations: {
      sleepPairedDays: elapsedSleepDays.length,
      goodSleepAvgDailySpent,
      poorSleepAvgDailySpent,
      goodSleepAvgSleepMinutes: avgMins(goodSleepBucket),
      poorSleepAvgSleepMinutes: avgMins(poorSleepBucket),
      spendingDeltaPoorMinusGood,
      activeDaysCount: activeDays.length,
      restDaysCount: restDays.length,
      activeDaysAvgDailySpent,
      restDaysAvgDailySpent,
      activeDaysAvgSleepScore,
      restDaysAvgSleepScore,
      gymRatePct,
      cardioRatePct,
      vitaminRatePct,
      readingRatePct,
      tasksCompletionPct: pct(bujoTasksDone, bujoTasksTotal),
      goalsCompletionPct: pct(bujoGoalsDone, bujoGoalsTotal),
    },
    weekdayProfile,
    timeline,
    insights,
  };
}
