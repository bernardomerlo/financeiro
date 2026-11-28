import fs from "node:fs";
import path from "node:path";
import { client, ensureSchema } from "../src/db";
import {
  isValidIsoDate,
  isValidYearMonth,
  MONTH_NAMES_PT,
} from "../src/modules/bujo/bujo-utils";
import {
  parseObsidianAnnualLog,
  parseObsidianDayMarkdown,
  parseObsidianMonthMarkdown,
  type ParsedImportedDay,
  type ParsedImportedMonth,
  type ParsedImportedTask,
} from "../src/modules/bujo/obsidian-import";

const DEFAULT_VAULT_BUJO_PATH = path.join(
  "C:",
  "Users",
  "Bernardo",
  "Documents",
  "Tudo",
  "1 - BuJo",
  "2026"
);

function walkMarkdownFiles(dirPath: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dirPath)) return results;

  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkMarkdownFiles(full));
    } else if (entry.name.endsWith(".md")) {
      results.push(full);
    }
  }
  return results;
}

function resolveYearMonthFromMonthFile(
  filePath: string,
  fallbackYear = 2026
): string | null {
  const parentFolder = path.basename(path.dirname(filePath));
  const folderMatch = parentFolder.match(/^(\d{1,2})\s*-\s+/);
  if (folderMatch) {
    const monthNum = Number(folderMatch[1]);
    if (monthNum >= 1 && monthNum <= 12) {
      const ym = `${fallbackYear}-${String(monthNum).padStart(2, "0")}`;
      if (isValidYearMonth(ym)) return ym;
    }
  }

  const base = path.basename(filePath, ".md")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
  const idx = MONTH_NAMES_PT.findIndex(
    (m) =>
      m
        .toLowerCase()
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "") === base
  );
  if (idx >= 0) {
    return `${fallbackYear}-${String(idx + 1).padStart(2, "0")}`;
  }
  return null;
}

async function runBatchStatements(
  statements: Array<{ sql: string; args: Array<string | number | null> }>,
  chunkSize = 50
) {
  for (let i = 0; i < statements.length; i += chunkSize) {
    const chunk = statements.slice(i, i + chunkSize);
    await client.batch(chunk, "write");
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const rootArg = args.find((a) => !a.startsWith("--"));
  const bujoYearDir = rootArg || DEFAULT_VAULT_BUJO_PATH;

  if (!fs.existsSync(bujoYearDir)) {
    throw new Error(`Diretório não encontrado: ${bujoYearDir}`);
  }

  await ensureSchema();

  // Check existing Samsung Health dates & existing web-created days so we never overwrite live data
  const [existingHealthRes, existingDaysRes] = await Promise.all([
    client.execute("SELECT DISTINCT date FROM health_sleeps"),
    client.execute(
      "SELECT date, today_note, gym_override, cardio_override, vitamin, reading_override FROM bujo_days"
    ),
  ]);

  const syncedSleepDates = new Set(
    existingHealthRes.rows.map((r) => String(r.date))
  );
  const existingDayRows = new Map(
    existingDaysRes.rows.map((r) => [String(r.date), r])
  );

  const mdFiles = walkMarkdownFiles(bujoYearDir).sort();
  const parsedDays: ParsedImportedDay[] = [];
  const parsedMonths: ParsedImportedMonth[] = [];
  let annualLogTasks: ParsedImportedTask[] = [];
  let annualGoalsCount = 0;
  let annualCommitmentsCount = 0;

  for (const filePath of mdFiles) {
    const baseName = path.basename(filePath, ".md");
    const content = fs.readFileSync(filePath, "utf8");

    if (isValidIsoDate(baseName)) {
      const parsedDay = parseObsidianDayMarkdown(baseName, content);
      // Preserve health_sync source on days already synced via Samsung Health
      if (syncedSleepDates.has(baseName)) {
        parsedDay.sleepMinutesOverride = null;
        parsedDay.sleepScoreOverride = null;
      }
      parsedDays.push(parsedDay);
      continue;
    }

    if (baseName.toLowerCase() === "log anual") {
      const yearMatch = bujoYearDir.match(/\b(20\d{2})\b/);
      const year = yearMatch ? Number(yearMatch[1]) : 2026;
      const annual = parseObsidianAnnualLog(year, content);
      annualGoalsCount = annual.goals.length;
      annualCommitmentsCount = annual.commitments.length;
      annualLogTasks = [...annual.goals, ...annual.commitments];
      continue;
    }

    const ym = resolveYearMonthFromMonthFile(filePath, 2026);
    if (ym) {
      const parsedMonth = parseObsidianMonthMarkdown(ym, content);
      if (parsedMonth.considerationsMarkdown.trim().length > 0) {
        parsedMonths.push(parsedMonth);
      }
    }
  }

  const allDailyTasks = parsedDays.flatMap((d) => d.tasks);
  const allTasks = [...allDailyTasks, ...annualLogTasks];
  const daysWithSleep = parsedDays.filter(
    (d) => d.sleepMinutesOverride != null || d.sleepScoreOverride != null
  ).length;
  const daysWithNotes = parsedDays.filter((d) => d.todayNote.trim().length > 0).length;

  console.log(
    JSON.stringify(
      {
        mode: dryRun ? "DRY_RUN" : "WRITE",
        sourceDir: bujoYearDir,
        markdownFilesScanned: mdFiles.length,
        daysParsed: parsedDays.length,
        daysWithHistoricalSleep: daysWithSleep,
        daysWithNotes,
        monthsWithConsiderations: parsedMonths.length,
        dailyTasks: allDailyTasks.length,
        annualGoals: annualGoalsCount,
        annualCommitments: annualCommitmentsCount,
        totalTasksToUpsert: allTasks.length,
      },
      null,
      2
    )
  );

  if (dryRun) {
    console.log("Dry-run concluído. Nenhuma alteração gravada no Turso.");
    return;
  }

  const nowIso = new Date().toISOString();
  const dayStatements: Array<{
    sql: string;
    args: Array<string | number | null>;
  }> = [];

  for (const day of parsedDays) {
    const existing = existingDayRows.get(day.date);
    // Do not clobber explicit manual note or toggles already made inside the web app
    const existingNote = existing?.today_note ? String(existing.today_note) : "";
    const mergedTodayNote = existingNote.trim().length > 0 ? existingNote : day.todayNote;

    dayStatements.push({
      sql: `INSERT INTO bujo_days (
              date, yesterday_note, today_note, gym_override, cardio_override,
              vitamin, reading_override, sleep_minutes_override, sleep_score_override,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(date) DO UPDATE SET
              yesterday_note = COALESCE(NULLIF(bujo_days.yesterday_note, ''), excluded.yesterday_note),
              today_note = CASE
                WHEN LENGTH(TRIM(bujo_days.today_note)) > 0 THEN bujo_days.today_note
                ELSE excluded.today_note
              END,
              gym_override = COALESCE(bujo_days.gym_override, excluded.gym_override),
              cardio_override = COALESCE(bujo_days.cardio_override, excluded.cardio_override),
              vitamin = MAX(bujo_days.vitamin, excluded.vitamin),
              reading_override = COALESCE(bujo_days.reading_override, excluded.reading_override),
              sleep_minutes_override = COALESCE(bujo_days.sleep_minutes_override, excluded.sleep_minutes_override),
              sleep_score_override = COALESCE(bujo_days.sleep_score_override, excluded.sleep_score_override),
              updated_at = excluded.updated_at`,
      args: [
        day.date,
        day.yesterdayNote,
        mergedTodayNote,
        day.gymOverride,
        day.cardioOverride,
        day.vitamin,
        day.readingOverride,
        day.sleepMinutesOverride,
        day.sleepScoreOverride,
        `${day.date}T12:00:00.000Z`,
        nowIso,
      ],
    });
  }

  const monthStatements = parsedMonths.map((m) => ({
    sql: `INSERT INTO bujo_months (year_month, considerations_markdown, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(year_month) DO UPDATE SET
            considerations_markdown = CASE
              WHEN LENGTH(TRIM(bujo_months.considerations_markdown)) > 0
                THEN bujo_months.considerations_markdown
              ELSE excluded.considerations_markdown
            END,
            updated_at = excluded.updated_at`,
    args: [m.yearMonth, m.considerationsMarkdown, nowIso] as Array<
      string | number | null
    >,
  }));

  const taskStatements = allTasks.map((t) => {
    const completedAt =
      t.status === "done"
        ? t.date
          ? `${t.date}T12:00:00.000Z`
          : nowIso
        : null;
    const timestamp = t.date ? `${t.date}T12:00:00.000Z` : nowIso;
    return {
      sql: `INSERT INTO bujo_tasks (
              id, date, year, month, parent_id, title, url, status, source,
              sort_order, completed_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              date = excluded.date,
              year = excluded.year,
              month = excluded.month,
              parent_id = excluded.parent_id,
              title = excluded.title,
              url = excluded.url,
              status = excluded.status,
              source = excluded.source,
              sort_order = excluded.sort_order,
              completed_at = COALESCE(bujo_tasks.completed_at, excluded.completed_at),
              updated_at = excluded.updated_at`,
      args: [
        t.id,
        t.date,
        t.year,
        t.month,
        t.parentId,
        t.title,
        t.url,
        t.status,
        t.source,
        t.sortOrder,
        completedAt,
        timestamp,
        nowIso,
      ] as Array<string | number | null>,
    };
  });

  await runBatchStatements(dayStatements);
  await runBatchStatements(monthStatements);
  await runBatchStatements(taskStatements);

  console.log(
    `Importação concluída: ${dayStatements.length} dias, ${monthStatements.length} meses e ${taskStatements.length} tarefas/compromissos/objetivos sincronizados no Turso.`
  );
}

main().catch((err) => {
  console.error("Erro fatal na importação:", err);
  process.exit(1);
});
