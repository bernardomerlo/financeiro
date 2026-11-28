import { desc } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { mobileNotifications } from "@/db/schema";
import { bujoDays, bujoTasks } from "@/modules/bujo/schema";
import { healthExercises, healthSleeps } from "@/modules/health/schema";
import { books, readingLogs } from "@/modules/library/schema";
import { notes } from "@/modules/knowledge/schema";
import { parseBrazilianBankNotification } from "@/lib/notification-parser";
import type { CrossInsightsPayload } from "./cross-insights";

export async function getCrossModuleInsightsData(): Promise<CrossInsightsPayload> {
  await ensureSchema();

  const [
    sleepRows,
    exerciseRows,
    bujoDayRows,
    bujoTaskRows,
    notifRows,
    bookRows,
    readingLogRows,
    noteRows,
  ] = await Promise.all([
    db
      .select({
        date: healthSleeps.date,
        durationMinutes: healthSleeps.durationMinutes,
        sleepScore: healthSleeps.sleepScore,
      })
      .from(healthSleeps)
      .orderBy(desc(healthSleeps.date))
      .limit(365),
    db
      .select({
        date: healthExercises.date,
        exerciseType: healthExercises.exerciseType,
        durationMinutes: healthExercises.durationMinutes,
        caloriesKcal: healthExercises.caloriesKcal,
        distanceMeters: healthExercises.distanceMeters,
      })
      .from(healthExercises)
      .orderBy(desc(healthExercises.date))
      .limit(365),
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
      .limit(400),
    db
      .select({
        id: bujoTasks.id,
        date: bujoTasks.date,
        status: bujoTasks.status,
        source: bujoTasks.source,
        title: bujoTasks.title,
        parentId: bujoTasks.parentId,
      })
      .from(bujoTasks),
    db
      .select({
        id: mobileNotifications.id,
        status: mobileNotifications.status,
        detectedType: mobileNotifications.detectedType,
        title: mobileNotifications.title,
        message: mobileNotifications.message,
        parsedAmount: mobileNotifications.parsedAmount,
        parsedMerchant: mobileNotifications.parsedMerchant,
        appName: mobileNotifications.appName,
        eventDate: mobileNotifications.eventDate,
      })
      .from(mobileNotifications)
      .orderBy(desc(mobileNotifications.createdAt))
      .limit(250),
    db
      .select({
        id: books.id,
        title: books.title,
        status: books.status,
        currentPage: books.currentPage,
        totalPages: books.totalPages,
      })
      .from(books),
    db
      .select({
        bookId: readingLogs.bookId,
        date: readingLogs.date,
        eventType: readingLogs.eventType,
        pagesReadDelta: readingLogs.pagesReadDelta,
      })
      .from(readingLogs),
    db
      .select({
        noteType: notes.noteType,
        propertiesJson: notes.propertiesJson,
        isArchived: notes.isArchived,
      })
      .from(notes),
  ]);

  const validNotifs = notifRows.filter((n) => {
    const parsed = parseBrazilianBankNotification(n.title, n.message);
    const isIgnored = n.detectedType === "ignored" || parsed.detectedType === "ignored";
    return !(isIgnored && n.status !== "processed");
  });

  const activeNotes = noteRows.filter((n) => !n.isArchived);
  let openTicketsCount = 0;
  let totalTicketsCount = 0;
  for (const n of activeNotes) {
    if (n.noteType === "ticket") {
      totalTicketsCount += 1;
      try {
        const parsed = JSON.parse(n.propertiesJson || "{}") as { status?: string };
        const st = (parsed.status ?? "").trim().toLowerCase();
        if (st !== "prod" && st !== "done" && st !== "concluido" && st !== "concluído") {
          openTicketsCount += 1;
        }
      } catch {
        openTicketsCount += 1;
      }
    }
  }

  return {
    sleeps: sleepRows,
    exercises: exerciseRows,
    bujoDays: bujoDayRows,
    bujoTasks: bujoTaskRows,
    notifications: validNotifs.map((n) => ({
      id: n.id,
      status: n.status,
      detectedType: n.detectedType,
      parsedAmount: n.parsedAmount,
      parsedMerchant: n.parsedMerchant,
      appName: n.appName,
      eventDate: n.eventDate,
    })),
    books: bookRows,
    readingLogs: readingLogRows,
    notesSummary: {
      totalNotes: activeNotes.length,
      contactsCount: activeNotes.filter((n) => n.noteType === "contact").length,
      systemsCount: activeNotes.filter((n) => n.noteType === "system").length,
      openTicketsCount,
      totalTicketsCount,
      coursesCount: activeNotes.filter((n) => n.noteType === "course").length,
      techCount: activeNotes.filter((n) => n.noteType === "tech").length,
      projectsCount: activeNotes.filter(
        (n) => n.noteType === "project" || n.noteType === "kanban"
      ).length,
    },
  };
}
