"use server";

import { revalidatePath } from "next/cache";
import { client, ensureSchema } from "@/db";
import { extractWikilinks } from "./bujo-utils";
import type { BujoTaskSource, BujoTaskStatus } from "./types";

function revalidateBujoRoutes(
  date?: string | null,
  extra?: { year?: number | null; month?: number | null }
) {
  revalidatePath("/");
  revalidatePath("/bujo");
  revalidatePath("/bujo/semana");
  revalidatePath("/bujo/mes");
  revalidatePath("/bujo/anual");
  if (date) {
    revalidatePath(`/bujo/${date}`);
    revalidatePath(`/bujo/mes/${date.slice(0, 7)}`);
    revalidatePath(`/bujo/anual/${date.slice(0, 4)}`);
  } else if (extra?.year) {
    revalidatePath(`/bujo/anual/${extra.year}`);
    if (extra.month) {
      const ym = `${extra.year}-${String(extra.month).padStart(2, "0")}`;
      revalidatePath(`/bujo/mes/${ym}`);
    }
  }
}

export async function saveBujoDayNoteAction(input: {
  date: string;
  todayNote: string;
  yesterdayNote?: string | null;
}) {
  await ensureSchema();
  const now = new Date().toISOString();
  const links = extractWikilinks(input.todayNote);

  const statements: Array<{
    sql: string;
    args: Array<string | number | null>;
  }> = [
    {
      sql: `INSERT INTO bujo_days (
              date, yesterday_note, today_note, vitamin, created_at, updated_at
            ) VALUES (?, ?, ?, 0, ?, ?)
            ON CONFLICT(date) DO UPDATE SET
              today_note = excluded.today_note,
              yesterday_note = COALESCE(excluded.yesterday_note, bujo_days.yesterday_note),
              updated_at = excluded.updated_at`,
      args: [
        input.date,
        input.yesterdayNote !== undefined ? input.yesterdayNote : null,
        input.todayNote,
        now,
        now,
      ],
    },
    {
      sql: `DELETE FROM bujo_entity_links WHERE source_type = 'bujo_day' AND source_id = ?`,
      args: [input.date],
    },
  ];

  for (const link of links) {
    statements.push({
      sql: `INSERT INTO bujo_entity_links (
              id, source_type, source_id, target_raw, target_slug, created_at
            ) VALUES (?, 'bujo_day', ?, ?, ?, ?)`,
      args: [
        `lnk_${crypto.randomUUID()}`,
        input.date,
        link.targetRaw,
        link.targetSlug,
        now,
      ],
    });
  }

  await client.batch(statements, "write");
  revalidateBujoRoutes(input.date);
  return { ok: true };
}

export async function updateBujoDayHabitsAction(input: {
  date: string;
  gymOverride?: number | null;
  cardioOverride?: number | null;
  vitamin?: boolean;
  readingOverride?: number | null;
  sleepMinutesOverride?: number | null;
  sleepScoreOverride?: number | null;
}) {
  await ensureSchema();
  const now = new Date().toISOString();

  const updateSetParts: string[] = ["updated_at = excluded.updated_at"];
  if (input.gymOverride !== undefined) {
    updateSetParts.push("gym_override = excluded.gym_override");
  }
  if (input.cardioOverride !== undefined) {
    updateSetParts.push("cardio_override = excluded.cardio_override");
  }
  if (input.vitamin !== undefined) {
    updateSetParts.push("vitamin = excluded.vitamin");
  }
  if (input.readingOverride !== undefined) {
    updateSetParts.push("reading_override = excluded.reading_override");
  }
  if (input.sleepMinutesOverride !== undefined) {
    updateSetParts.push(
      "sleep_minutes_override = excluded.sleep_minutes_override"
    );
  }
  if (input.sleepScoreOverride !== undefined) {
    updateSetParts.push("sleep_score_override = excluded.sleep_score_override");
  }

  await client.execute({
    sql: `INSERT INTO bujo_days (
            date, yesterday_note, today_note,
            gym_override, cardio_override, vitamin, reading_override,
            sleep_minutes_override, sleep_score_override,
            created_at, updated_at
          ) VALUES (?, NULL, '', ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(date) DO UPDATE SET ${updateSetParts.join(", ")}`,
    args: [
      input.date,
      input.gymOverride ?? null,
      input.cardioOverride ?? null,
      input.vitamin ? 1 : 0,
      input.readingOverride ?? null,
      input.sleepMinutesOverride ?? null,
      input.sleepScoreOverride ?? null,
      now,
      now,
    ],
  });

  revalidateBujoRoutes(input.date);
  return { ok: true };
}

export async function createBujoTaskAction(input: {
  id?: string;
  date?: string | null;
  year?: number;
  month?: number | null;
  parentId?: string | null;
  title: string;
  url?: string | null;
  source?: BujoTaskSource;
  sortOrder?: number;
}) {
  await ensureSchema();
  const cleanTitle = input.title.trim();
  if (!cleanTitle) {
    throw new Error("Informe o título da tarefa.");
  }

  const now = new Date().toISOString();
  const dateStr = input.date && input.date.trim() ? input.date.trim() : null;
  const resolvedYear =
    input.year ??
    (dateStr ? Number(dateStr.slice(0, 4)) : new Date().getFullYear());
  const resolvedMonth =
    input.month ?? (dateStr ? Number(dateStr.slice(5, 7)) : null);

  const id =
    input.id && input.id.startsWith("btask_")
      ? input.id
      : `btask_${crypto.randomUUID()}`;
  const sortOrder = input.sortOrder ?? Date.now();
  const taskSource: BujoTaskSource = input.source ?? "daily";

  const statements: Array<{
    sql: string;
    args: Array<string | number | null>;
  }> = [
    {
      sql: `INSERT INTO bujo_tasks (
              id, date, year, month, parent_id, title, url, status, source,
              sort_order, completed_at, original_date, migration_count,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'todo', ?, ?, NULL, ?, 0, ?, ?)`,
      args: [
        id,
        dateStr,
        resolvedYear,
        resolvedMonth,
        input.parentId ?? null,
        cleanTitle,
        input.url?.trim() || null,
        taskSource,
        sortOrder,
        dateStr,
        now,
        now,
      ],
    },
  ];

  const links = extractWikilinks(cleanTitle);
  for (const link of links) {
    statements.push({
      sql: `INSERT INTO bujo_entity_links (
              id, source_type, source_id, target_raw, target_slug, created_at
            ) VALUES (?, 'bujo_task', ?, ?, ?, ?)`,
      args: [
        `lnk_${crypto.randomUUID()}`,
        id,
        link.targetRaw,
        link.targetSlug,
        now,
      ],
    });
  }

  await client.batch(statements, "write");
  revalidateBujoRoutes(dateStr, { year: resolvedYear, month: resolvedMonth });
  return { ok: true, id };
}

export async function createBujoTasksBatchAction(
  inputs: Array<{
    id?: string;
    date?: string | null;
    year?: number;
    month?: number | null;
    parentId?: string | null;
    title: string;
    url?: string | null;
    source?: BujoTaskSource;
    sortOrder?: number;
  }>
) {
  await ensureSchema();
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return { ok: true, ids: [] as string[] };
  }

  const now = new Date().toISOString();
  const statements: Array<{
    sql: string;
    args: Array<string | number | null>;
  }> = [];
  const createdIds: string[] = [];
  const affectedDates = new Set<string>();
  const affectedYearMonths = new Set<string>();
  const affectedYears = new Set<number>();

  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i];
    const cleanTitle = input.title.trim();
    if (!cleanTitle) continue;

    const dateStr = input.date && input.date.trim() ? input.date.trim() : null;
    const resolvedYear =
      input.year ??
      (dateStr ? Number(dateStr.slice(0, 4)) : new Date().getFullYear());
    const resolvedMonth =
      input.month ?? (dateStr ? Number(dateStr.slice(5, 7)) : null);

    const id =
      input.id && input.id.startsWith("btask_")
        ? input.id
        : `btask_${crypto.randomUUID()}`;
    const sortOrder = input.sortOrder ?? Date.now() + i;
    const taskSource: BujoTaskSource = input.source ?? "daily";

    createdIds.push(id);
    if (dateStr) affectedDates.add(dateStr);
    if (resolvedYear) affectedYears.add(resolvedYear);
    if (resolvedYear && resolvedMonth) {
      affectedYearMonths.add(
        `${resolvedYear}-${String(resolvedMonth).padStart(2, "0")}`
      );
    }

    statements.push({
      sql: `INSERT INTO bujo_tasks (
              id, date, year, month, parent_id, title, url, status, source,
              sort_order, completed_at, original_date, migration_count,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'todo', ?, ?, NULL, ?, 0, ?, ?)`,
      args: [
        id,
        dateStr,
        resolvedYear,
        resolvedMonth,
        input.parentId ?? null,
        cleanTitle,
        input.url?.trim() || null,
        taskSource,
        sortOrder,
        dateStr,
        now,
        now,
      ],
    });

    const links = extractWikilinks(cleanTitle);
    for (const link of links) {
      statements.push({
        sql: `INSERT INTO bujo_entity_links (
                id, source_type, source_id, target_raw, target_slug, created_at
              ) VALUES (?, 'bujo_task', ?, ?, ?, ?)`,
        args: [
          `lnk_${crypto.randomUUID()}`,
          id,
          link.targetRaw,
          link.targetSlug,
          now,
        ],
      });
    }
  }

  if (statements.length === 0) {
    return { ok: true, ids: [] as string[] };
  }

  // Execute in chunks of 100 SQL statements to avoid oversized payloads
  for (let i = 0; i < statements.length; i += 100) {
    await client.batch(statements.slice(i, i + 100), "write");
  }

  revalidateBujoRoutes(null);
  for (const d of affectedDates) revalidatePath(`/bujo/${d}`);
  for (const ym of affectedYearMonths) revalidatePath(`/bujo/mes/${ym}`);
  for (const y of affectedYears) revalidatePath(`/bujo/anual/${y}`);

  return { ok: true, ids: createdIds };
}

export async function toggleBujoTaskStatusAction(input: {
  id: string;
  status: BujoTaskStatus;
}) {
  await ensureSchema();
  const now = new Date().toISOString();
  const completedAt = input.status === "done" ? now : null;

  const res = await client.execute({
    sql: `UPDATE bujo_tasks
          SET status = ?, completed_at = ?, updated_at = ?
          WHERE id = ?
          RETURNING date, year, month`,
    args: [input.status, completedAt, now, input.id],
  });

  if (res.rows.length === 0) {
    throw new Error("Tarefa não encontrada no banco.");
  }

  const rowDate = res.rows[0]?.date ? String(res.rows[0].date) : null;
  const rowYear = res.rows[0]?.year != null ? Number(res.rows[0].year) : null;
  const rowMonth = res.rows[0]?.month != null ? Number(res.rows[0].month) : null;
  revalidateBujoRoutes(rowDate, { year: rowYear, month: rowMonth });
  return { ok: true };
}

export async function updateBujoTaskAction(input: {
  id: string;
  title: string;
  date?: string | null;
  url?: string | null;
}) {
  await ensureSchema();
  const cleanTitle = input.title.trim();
  if (!cleanTitle) {
    throw new Error("O título da tarefa não pode ficar vazio.");
  }

  const now = new Date().toISOString();
  const nextDate = input.date;
  const hasNewDate = nextDate !== undefined;
  const nextMonth = hasNewDate
    ? nextDate
      ? Number(nextDate.slice(5, 7))
      : null
    : null;
  const nextYear = hasNewDate
    ? nextDate
      ? Number(nextDate.slice(0, 4))
      : new Date().getFullYear()
    : null;

  const res = hasNewDate
    ? await client.execute({
        sql: `UPDATE bujo_tasks
              SET title = ?,
                  original_date = COALESCE(original_date, date, ?),
                  migration_count = migration_count + CASE
                    WHEN date IS NOT NULL AND ? IS NOT NULL AND date != ? THEN 1
                    ELSE 0
                  END,
                  date = ?, month = ?, year = ?,
                  url = COALESCE(?, url), updated_at = ?
              WHERE id = ?
              RETURNING date`,
        args: [
          cleanTitle,
          nextDate ?? null,
          nextDate ?? null,
          nextDate ?? null,
          nextDate ?? null,
          nextMonth,
          nextYear,
          input.url !== undefined ? input.url?.trim() || null : null,
          now,
          input.id,
        ],
      })
    : await client.execute({
        sql: `UPDATE bujo_tasks
              SET title = ?, url = COALESCE(?, url), updated_at = ?
              WHERE id = ?
              RETURNING date`,
        args: [
          cleanTitle,
          input.url !== undefined ? input.url?.trim() || null : null,
          now,
          input.id,
        ],
      });

  if (res.rows.length === 0) {
    throw new Error("Tarefa não encontrada no banco.");
  }

  const rowDate = res.rows[0]?.date ? String(res.rows[0].date) : null;
  revalidateBujoRoutes(rowDate);
  return { ok: true };
}

export async function migrateBujoTaskToDateAction(input: {
  id: string;
  targetDate: string;
}) {
  await ensureSchema();
  const now = new Date().toISOString();
  const targetYear = Number(input.targetDate.slice(0, 4));
  const targetMonth = Number(input.targetDate.slice(5, 7));

  const existing = await client.execute({
    sql: `SELECT DISTINCT date FROM bujo_tasks WHERE id = ? OR parent_id = ?`,
    args: [input.id, input.id],
  });

  if (existing.rows.length === 0) {
    throw new Error("Tarefa não encontrada para migração.");
  }

  const originDates = new Set<string>();
  for (const row of existing.rows) {
    if (row.date) {
      originDates.add(String(row.date));
    }
  }

  const res = await client.execute({
    sql: `UPDATE bujo_tasks
          SET original_date = COALESCE(original_date, date),
              migration_count = migration_count + CASE
                WHEN date IS NULL OR date != ? THEN 1 ELSE 0
              END,
              date = ?, year = ?, month = ?, updated_at = ?
          WHERE id = ? OR parent_id = ?
          RETURNING date`,
    args: [
      input.targetDate,
      input.targetDate,
      targetYear,
      targetMonth,
      now,
      input.id,
      input.id,
    ],
  });

  if (res.rows.length === 0) {
    throw new Error("Tarefa não encontrada para migração.");
  }

  revalidateBujoRoutes(input.targetDate);
  const targetYm = input.targetDate.slice(0, 7);
  const targetYearStr = input.targetDate.slice(0, 4);
  for (const originDate of originDates) {
    if (originDate === input.targetDate) continue;
    revalidatePath(`/bujo/${originDate}`);
    const originYm = originDate.slice(0, 7);
    if (originYm !== targetYm) {
      revalidatePath(`/bujo/mes/${originYm}`);
    }
    const originYearStr = originDate.slice(0, 4);
    if (originYearStr !== targetYearStr) {
      revalidatePath(`/bujo/anual/${originYearStr}`);
    }
  }
  return { ok: true };
}

export async function deleteBujoTaskAction(id: string) {
  await ensureSchema();
  const results = await client.batch(
    [
      {
        sql: `DELETE FROM bujo_entity_links WHERE source_type = 'bujo_task' AND source_id IN (SELECT id FROM bujo_tasks WHERE id = ? OR parent_id = ?)`,
        args: [id, id],
      },
      {
        sql: `DELETE FROM bujo_tasks WHERE parent_id = ?`,
        args: [id],
      },
      {
        sql: `DELETE FROM bujo_tasks WHERE id = ? RETURNING date, year, month`,
        args: [id],
      },
    ],
    "write"
  );

  const deletedRow = results[2]?.rows?.[0];
  const deletedDate = deletedRow?.date ? String(deletedRow.date) : null;
  const deletedYear = deletedRow?.year != null ? Number(deletedRow.year) : null;
  const deletedMonth = deletedRow?.month != null ? Number(deletedRow.month) : null;
  revalidateBujoRoutes(deletedDate, { year: deletedYear, month: deletedMonth });
  return { ok: true };
}

export async function saveBujoMonthConsiderationsAction(input: {
  yearMonth: string;
  considerationsMarkdown: string;
}) {
  await ensureSchema();
  const now = new Date().toISOString();
  await client.execute({
    sql: `INSERT OR REPLACE INTO bujo_months (year_month, considerations_markdown, updated_at)
          VALUES (?, ?, ?)`,
    args: [input.yearMonth, input.considerationsMarkdown, now],
  });
  revalidateBujoRoutes(`${input.yearMonth}-01`);
  return { ok: true };
}
