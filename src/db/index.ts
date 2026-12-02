import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

const url =
  process.env.TURSO_DATABASE_URL ||
  "libsql://financeiro-bernardomerlo.aws-us-east-2.turso.io";
const authToken = process.env.TURSO_AUTH_TOKEN;

export const client = createClient({
  url,
  authToken,
});

export const db = drizzle(client, { schema });

const globalForSchema = globalThis as unknown as {
  __hubSchemaReadyPromise?: Promise<void> | null;
};

async function ensureColumnsExist(
  tableName: string,
  columnsToAdd: Array<{ name: string; definition: string }>
) {
  const info = await client.execute(`PRAGMA table_info(${tableName})`);
  const existingNames = new Set(
    info.rows.map((row) => String(row.name || "").toLowerCase())
  );

  for (const col of columnsToAdd) {
    if (!existingNames.has(col.name.toLowerCase())) {
      await client.execute(
        `ALTER TABLE ${tableName} ADD COLUMN ${col.name} ${col.definition}`
      );
    }
  }
}

async function runSchemaMigration() {
  await client.batch(
    [
      // Finance module
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        description TEXT,
        category TEXT,
        payment_method TEXT NOT NULL DEFAULT 'cash',
        purchase_date TEXT,
        is_simulation INTEGER NOT NULL DEFAULT 0,
        is_reconciled INTEGER NOT NULL DEFAULT 1,
        installment_current INTEGER,
        installment_total INTEGER,
        installment_group_id TEXT,
        recurring_rule_id TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS daily_overrides (
        date TEXT PRIMARY KEY,
        amount REAL NOT NULL,
        note TEXT,
        is_reconciled INTEGER NOT NULL DEFAULT 1
      )`,
      `CREATE TABLE IF NOT EXISTS recurring_rules (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        amount REAL NOT NULL,
        type TEXT NOT NULL,
        category TEXT,
        day_of_month INTEGER NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'cash',
        is_active INTEGER NOT NULL DEFAULT 1
      )`,
      `CREATE TABLE IF NOT EXISTS recurring_occurrences (
        id TEXT PRIMARY KEY,
        rule_id TEXT NOT NULL,
        year_month TEXT NOT NULL,
        status TEXT NOT NULL,
        modified_amount REAL
      )`,
      `CREATE TABLE IF NOT EXISTS mobile_notifications (
        id TEXT PRIMARY KEY,
        fingerprint TEXT NOT NULL UNIQUE,
        app_package TEXT,
        app_name TEXT,
        title TEXT,
        message TEXT NOT NULL,
        original_timestamp TEXT NOT NULL,
        event_date TEXT NOT NULL,
        detected_type TEXT NOT NULL,
        parsed_amount REAL,
        parsed_merchant TEXT,
        parsed_payment_method TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        transaction_id TEXT,
        raw_payload TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_mobile_notifications_fingerprint ON mobile_notifications(fingerprint)`,
      `CREATE INDEX IF NOT EXISTS idx_mobile_notifications_status ON mobile_notifications(status)`,
      `CREATE INDEX IF NOT EXISTS idx_mobile_notifications_event_date ON mobile_notifications(event_date)`,

      // Health module
      `CREATE TABLE IF NOT EXISTS health_sleeps (
        uid TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        sleep_score INTEGER,
        device TEXT NOT NULL DEFAULT 'android-samsung-health',
        notes TEXT,
        is_manual_override INTEGER NOT NULL DEFAULT 0,
        synced_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_health_sleeps_date ON health_sleeps(date)`,
      `CREATE TABLE IF NOT EXISTS health_exercises (
        uid TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        exercise_type TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        calories_kcal REAL,
        distance_meters REAL,
        device TEXT NOT NULL DEFAULT 'android-samsung-health',
        notes TEXT,
        is_manual_override INTEGER NOT NULL DEFAULT 0,
        synced_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_health_exercises_date ON health_exercises(date)`,
      `CREATE TABLE IF NOT EXISTS health_sync_logs (
        id TEXT PRIMARY KEY,
        device TEXT NOT NULL DEFAULT 'android-samsung-health',
        synced_at TEXT NOT NULL,
        sleeps_received INTEGER NOT NULL DEFAULT 0,
        sleeps_upserted INTEGER NOT NULL DEFAULT 0,
        exercises_received INTEGER NOT NULL DEFAULT 0,
        exercises_upserted INTEGER NOT NULL DEFAULT 0,
        raw_payload TEXT,
        created_at TEXT NOT NULL
      )`,

      // BuJo module
      `CREATE TABLE IF NOT EXISTS bujo_days (
        date TEXT PRIMARY KEY,
        yesterday_note TEXT,
        today_note TEXT NOT NULL DEFAULT '',
        gym_override INTEGER,
        cardio_override INTEGER,
        vitamin INTEGER NOT NULL DEFAULT 0,
        reading_override INTEGER,
        sleep_minutes_override INTEGER,
        sleep_score_override INTEGER,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS bujo_months (
        year_month TEXT PRIMARY KEY,
        considerations_markdown TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS bujo_tasks (
        id TEXT PRIMARY KEY,
        date TEXT,
        year INTEGER NOT NULL,
        month INTEGER,
        parent_id TEXT,
        title TEXT NOT NULL,
        url TEXT,
        status TEXT NOT NULL DEFAULT 'todo',
        source TEXT NOT NULL DEFAULT 'daily',
        sort_order INTEGER NOT NULL DEFAULT 0,
        completed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_bujo_tasks_date ON bujo_tasks(date)`,
      `CREATE INDEX IF NOT EXISTS idx_bujo_tasks_year_source ON bujo_tasks(year, source)`,
      `CREATE INDEX IF NOT EXISTS idx_bujo_tasks_parent ON bujo_tasks(parent_id)`,
      `CREATE TABLE IF NOT EXISTS bujo_entity_links (
        id TEXT PRIMARY KEY,
        source_type TEXT NOT NULL,
        source_id TEXT NOT NULL,
        target_raw TEXT NOT NULL,
        target_slug TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_bujo_entity_links_source ON bujo_entity_links(source_type, source_id)`,
      `CREATE INDEX IF NOT EXISTS idx_bujo_entity_links_target ON bujo_entity_links(target_slug)`,
      `CREATE TABLE IF NOT EXISTS books (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        author TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '[]',
        total_pages INTEGER,
        current_page INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'to_read',
        published_date TEXT,
        cover_url TEXT,
        rating INTEGER,
        notes_markdown TEXT NOT NULL DEFAULT '',
        started_at TEXT,
        finished_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_books_status ON books(status)`,
      `CREATE TABLE IF NOT EXISTS reading_logs (
        id TEXT PRIMARY KEY,
        book_id TEXT NOT NULL,
        date TEXT NOT NULL,
        event_type TEXT NOT NULL DEFAULT 'progress',
        page_number INTEGER,
        pages_read_delta INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_reading_logs_book ON reading_logs(book_id, date)`,
      `CREATE INDEX IF NOT EXISTS idx_reading_logs_date ON reading_logs(date)`,
      `CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        folder_path TEXT NOT NULL,
        note_type TEXT NOT NULL DEFAULT 'general',
        tags TEXT NOT NULL DEFAULT '[]',
        properties_json TEXT NOT NULL DEFAULT '{}',
        content_markdown TEXT NOT NULL DEFAULT '',
        is_pinned INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_notes_category ON notes(category)`,
      `CREATE INDEX IF NOT EXISTS idx_notes_type ON notes(note_type)`,
      `CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at)`,
      `CREATE TABLE IF NOT EXISTS knowledge_assets (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        data_base64 TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,

      // BI module (RN-22..RN-30): frozen executive digests + analytics indexes
      `CREATE TABLE IF NOT EXISTS bi_digests (
        id TEXT PRIMARY KEY,
        period_type TEXT NOT NULL,
        period_key TEXT NOT NULL UNIQUE,
        vitality_score INTEGER NOT NULL,
        confidence_pct INTEGER NOT NULL,
        pillar_scores_json TEXT NOT NULL,
        metrics_snapshot_json TEXT NOT NULL,
        highlights_json TEXT NOT NULL,
        actions_json TEXT NOT NULL,
        executive_notes TEXT NOT NULL DEFAULT '',
        generated_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_transactions_date_type ON transactions(date, type)`,
      `CREATE INDEX IF NOT EXISTS idx_transactions_purchase_date ON transactions(purchase_date)`,
      `CREATE INDEX IF NOT EXISTS idx_transactions_installment_group ON transactions(installment_group_id)`,
      `CREATE INDEX IF NOT EXISTS idx_bujo_tasks_status_date ON bujo_tasks(status, date)`,
      `CREATE INDEX IF NOT EXISTS idx_health_sync_logs_synced_at ON health_sync_logs(synced_at)`,

      // Music module (1001 Albums Generator — RN-33)
      `CREATE TABLE IF NOT EXISTS music_daily_albums (
        id TEXT PRIMARY KEY,
        project_slug TEXT NOT NULL,
        date TEXT NOT NULL,
        generated_album_id TEXT,
        generated_at TEXT,
        is_current INTEGER NOT NULL DEFAULT 0,
        album_uuid TEXT NOT NULL,
        album_name TEXT NOT NULL,
        artist TEXT NOT NULL,
        artist_origin TEXT,
        release_date TEXT,
        slug TEXT,
        cover_url TEXT,
        cover_thumb_url TEXT,
        genres_json TEXT NOT NULL DEFAULT '[]',
        styles_json TEXT NOT NULL DEFAULT '[]',
        sub_genres_json TEXT NOT NULL DEFAULT '[]',
        spotify_id TEXT,
        spotify_url TEXT,
        wikipedia_url TEXT,
        global_reviews_url TEXT,
        other_links_json TEXT NOT NULL DEFAULT '{}',
        global_rating REAL,
        remote_rating INTEGER,
        remote_did_not_listen INTEGER NOT NULL DEFAULT 0,
        remote_review TEXT NOT NULL DEFAULT '',
        revealed_album INTEGER NOT NULL DEFAULT 1,
        local_rating INTEGER,
        local_did_not_listen INTEGER NOT NULL DEFAULT 0,
        local_review TEXT NOT NULL DEFAULT '',
        listened INTEGER NOT NULL DEFAULT 0,
        local_updated_at TEXT,
        synced_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_music_albums_project_uuid ON music_daily_albums(project_slug, album_uuid)`,
      `CREATE INDEX IF NOT EXISTS idx_music_albums_date ON music_daily_albums(date)`,
      `CREATE INDEX IF NOT EXISTS idx_music_albums_current ON music_daily_albums(is_current)`,
      `CREATE TABLE IF NOT EXISTS music_sync_logs (
        id TEXT PRIMARY KEY,
        project_slug TEXT NOT NULL,
        synced_at TEXT NOT NULL,
        status TEXT NOT NULL,
        albums_received INTEGER NOT NULL DEFAULT 0,
        albums_upserted INTEGER NOT NULL DEFAULT 0,
        current_album_uuid TEXT,
        error_message TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_music_sync_logs_synced_at ON music_sync_logs(synced_at)`,
    ],
    "write"
  );

  // Enable native SQLite FTS5 full-text search index for Knowledge notes
  try {
    await client.execute(
      `CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
        note_id UNINDEXED,
        title,
        category,
        folder_path,
        tags,
        content
      )`
    );
  } catch (ftsErr) {
    console.warn("FTS5 unavailable on current SQLite instance, using LIKE fallback:", ftsErr);
  }

  // Safe column upgrades for previously created health tables
  await Promise.all([
    ensureColumnsExist("health_sleeps", [
      { name: "notes", definition: "TEXT" },
      { name: "is_manual_override", definition: "INTEGER NOT NULL DEFAULT 0" },
    ]),
    ensureColumnsExist("health_exercises", [
      { name: "notes", definition: "TEXT" },
      { name: "is_manual_override", definition: "INTEGER NOT NULL DEFAULT 0" },
    ]),
    // BI (RN-28): exact rollover tracking for BuJo tasks
    ensureColumnsExist("bujo_tasks", [
      { name: "original_date", definition: "TEXT" },
      { name: "migration_count", definition: "INTEGER NOT NULL DEFAULT 0" },
    ]),
    // BI: Essencial / Assinatura / Cortável classification for recurring rules
    ensureColumnsExist("recurring_rules", [
      { name: "essentiality", definition: "TEXT NOT NULL DEFAULT 'essential'" },
    ]),
  ]);

  // Legacy backfill: tasks created before rollover tracking keep their current date as original
  await client.execute(
    `UPDATE bujo_tasks SET original_date = date WHERE original_date IS NULL AND date IS NOT NULL`
  );

  // Migrate any legacy daily_overrides rows into individual expense_daily transactions (RN-03, RN-04, RN-06)
  const legacyOverrides = await client.execute(
    `SELECT date, amount, note, is_reconciled FROM daily_overrides`
  );
  if (legacyOverrides.rows.length > 0) {
    const now = new Date().toISOString();
    for (const row of legacyOverrides.rows) {
      const date = String(row.date);
      const amount = Number(row.amount ?? 0);
      const note = row.note ? String(row.note) : "Diário (Planilha)";
      const isReconciled = Number(row.is_reconciled ?? 1);
      if (amount > 0) {
        await client.execute({
          sql: `INSERT OR IGNORE INTO transactions (
            id, date, type, amount, description, category, payment_method, purchase_date,
            is_simulation, is_reconciled, created_at
          ) VALUES (?, ?, 'expense_daily', ?, ?, NULL, 'cash', ?, 0, ?, ?)`,
          args: [
            `tx_daily_${date}`,
            date,
            amount,
            note,
            date,
            isReconciled,
            now,
          ],
        });
      }
    }
    await client.execute(`DELETE FROM daily_overrides`);
  }
}

export async function ensureSchema() {
  if (!globalForSchema.__hubSchemaReadyPromise) {
    globalForSchema.__hubSchemaReadyPromise = runSchemaMigration().catch((err) => {
      globalForSchema.__hubSchemaReadyPromise = null;
      throw err;
    });
  }
  return globalForSchema.__hubSchemaReadyPromise;
}
