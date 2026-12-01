"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { client, db, ensureSchema } from "@/db";
import { biDigests } from "@/db/schema";
import { classifyExerciseCategory } from "@/modules/health/health-sync";
import { computeProactiveAlerts } from "./alerts-engine";
import {
  BI_SETTING_KEYS,
  normalizeVitalityWeights,
  type VitalityWeights,
} from "./config";
import {
  addDays,
  endOfIsoWeek,
  endOfMonth,
  isoWeekKey,
  startOfIsoWeek,
  startOfMonth,
} from "./period";
import { getBiHubServerPayload, type BiDigestDTO } from "./server";
import { buildUnifiedDataset } from "./unified-dataset";
import { computeVitalityScore } from "./vitality-score";

export async function saveVitalityWeightsAction(weights: VitalityWeights) {
  await ensureSchema();
  const normalized = normalizeVitalityWeights(weights);
  await client.execute({
    sql: `INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`,
    args: [BI_SETTING_KEYS.vitalityWeights, JSON.stringify(normalized)],
  });
  revalidatePath("/");
  revalidatePath("/insights");
  return { ok: true, weights: normalized };
}

export async function generateBiDigestAction(input: {
  periodType: "weekly" | "monthly" | "annual";
  referenceDate?: string;
}): Promise<{ ok: boolean; digest: BiDigestDTO }> {
  await ensureSchema();
  const payload = await getBiHubServerPayload();
  const ref = input.referenceDate || payload.todayIso;

  let from: string;
  let to: string;
  let periodKey: string;

  if (input.periodType === "weekly") {
    from = startOfIsoWeek(ref);
    to = endOfIsoWeek(ref);
    periodKey = isoWeekKey(ref);
  } else if (input.periodType === "monthly") {
    from = startOfMonth(ref);
    to = endOfMonth(ref);
    periodKey = ref.slice(0, 7);
  } else {
    const year = ref.slice(0, 4);
    from = `${year}-01-01`;
    to = `${year}-12-31`;
    periodKey = year;
  }

  const effectiveTo = to > payload.todayIso ? payload.todayIso : to;
  const days = buildUnifiedDataset({
    from,
    to: effectiveTo < from ? from : effectiveTo,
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
    days,
    today: effectiveTo < from ? from : effectiveTo,
    dailyTarget: payload.dailyTarget,
    weights: payload.config.vitalityWeights,
    health: payload.config.healthGoals,
    library: payload.config.libraryGoals,
    knowledge: payload.knowledgeSnapshot,
    librarySnapshot: payload.librarySnapshot,
    pendingNotifications: payload.pendingNotificationsCount,
  });

  const days30 = buildUnifiedDataset({
    from: addDays(payload.todayIso, -29),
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

  const dailySpent = Number(
    days.reduce((a, d) => a + d.dailySpent, 0).toFixed(2)
  );
  const sleepDays = days.filter((d) => d.sleepMinutes != null);
  const avgSleepMin =
    sleepDays.length > 0
      ? Math.round(
          sleepDays.reduce((a, d) => a + (d.sleepMinutes ?? 0), 0) /
            sleepDays.length
        )
      : null;
  const scoredDays = days.filter((d) => d.sleepScore != null);
  const avgSleepScore =
    scoredDays.length > 0
      ? Math.round(
          scoredDays.reduce((a, d) => a + (d.sleepScore ?? 0), 0) /
            scoredDays.length
        )
      : null;
  const activeDays = days.filter(
    (d) => d.didGym || d.didCardio || d.exerciseCount > 0
  ).length;
  const rootDone = days.reduce((a, d) => a + d.rootDone, 0);
  const rootOpen = days.reduce((a, d) => a + d.rootOpen, 0);
  const execPct =
    rootDone + rootOpen > 0
      ? Math.round((rootDone / (rootDone + rootOpen)) * 100)
      : null;
  const pagesRead = days.reduce((a, d) => a + d.pagesRead, 0);

  const highlights: string[] = [
    `Vitality Score congelado em ${vitality.score ?? 0}/100 (confiança ${vitality.confidencePct}%).`,
    `Gasto diário acumulado (Competência): R$ ${dailySpent.toFixed(2)} em ${days.length} dia(s).`,
    avgSleepMin != null
      ? `Sono médio de ${Math.floor(avgSleepMin / 60)}h${String(avgSleepMin % 60).padStart(2, "0")}${avgSleepScore != null ? ` (score ${avgSleepScore})` : ""} e ${activeDays} dia(s) ativo(s).`
      : `${activeDays} dia(s) ativo(s) registrados no período.`,
    execPct != null
      ? `BuJo: ${execPct}% de execução (${rootDone} concluídas, ${payload.zombieTasksCount} zumbis).`
      : `BuJo: ${rootDone} tarefas concluídas no período.`,
    `Biblioteca: ${pagesRead} página(s) lidas • Conhecimento: ${payload.knowledgeSnapshot.openTickets} chamado(s) abertos.`,
  ];

  const actions = alerts.slice(0, 4).map((a) => ({
    title: a.title,
    href: a.actionHref,
    severity: a.severity,
  }));

  const pillarScores = vitality.pillars.map((p) => ({
    key: p.key,
    label: p.label,
    score: p.score,
    effectiveWeight: p.effectiveWeight,
  }));

  const metricsSnapshot = {
    from,
    to: effectiveTo < from ? from : effectiveTo,
    dailySpent,
    avgSleepMin,
    avgSleepScore,
    activeDays,
    rootDone,
    execPct,
    pagesRead,
    openTickets: payload.knowledgeSnapshot.openTickets,
  };

  const nowIso = new Date().toISOString();
  const existing = await db
    .select()
    .from(biDigests)
    .where(eq(biDigests.periodKey, periodKey))
    .limit(1);

  const id = existing[0]?.id ?? `digest_${crypto.randomUUID()}`;
  const executiveNotes = existing[0]?.executiveNotes ?? "";

  if (existing[0]) {
    await db
      .update(biDigests)
      .set({
        vitalityScore: vitality.score ?? 0,
        confidencePct: vitality.confidencePct,
        pillarScoresJson: JSON.stringify(pillarScores),
        metricsSnapshotJson: JSON.stringify(metricsSnapshot),
        highlightsJson: JSON.stringify(highlights),
        actionsJson: JSON.stringify(actions),
        generatedAt: nowIso,
        updatedAt: nowIso,
      })
      .where(eq(biDigests.id, id));
  } else {
    await db.insert(biDigests).values({
      id,
      periodType: input.periodType,
      periodKey,
      vitalityScore: vitality.score ?? 0,
      confidencePct: vitality.confidencePct,
      pillarScoresJson: JSON.stringify(pillarScores),
      metricsSnapshotJson: JSON.stringify(metricsSnapshot),
      highlightsJson: JSON.stringify(highlights),
      actionsJson: JSON.stringify(actions),
      executiveNotes,
      generatedAt: nowIso,
      updatedAt: nowIso,
    });
  }

  revalidatePath("/insights");
  return {
    ok: true,
    digest: {
      id,
      periodType: input.periodType,
      periodKey,
      vitalityScore: vitality.score ?? 0,
      confidencePct: vitality.confidencePct,
      pillarScores,
      metricsSnapshot,
      highlights,
      actions,
      executiveNotes,
      generatedAt: nowIso,
      updatedAt: nowIso,
    },
  };
}

export async function updateBiDigestNotesAction(input: {
  id: string;
  executiveNotes: string;
}): Promise<{ ok: boolean }> {
  await ensureSchema();
  await db
    .update(biDigests)
    .set({
      executiveNotes: input.executiveNotes,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(biDigests.id, input.id));
  revalidatePath("/insights");
  return { ok: true };
}

export async function deleteBiDigestAction(id: string): Promise<{ ok: boolean }> {
  await ensureSchema();
  await db.delete(biDigests).where(eq(biDigests.id, id));
  revalidatePath("/insights");
  return { ok: true };
}
