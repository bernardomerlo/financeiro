import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const biDigests = sqliteTable("bi_digests", {
  id: text("id").primaryKey(),
  periodType: text("period_type").notNull(), // 'weekly' | 'monthly' | 'annual'
  periodKey: text("period_key").notNull().unique(), // '2026-W48' | '2026-11' | '2026'
  vitalityScore: integer("vitality_score").notNull(),
  confidencePct: integer("confidence_pct").notNull(),
  pillarScoresJson: text("pillar_scores_json").notNull(),
  metricsSnapshotJson: text("metrics_snapshot_json").notNull(),
  highlightsJson: text("highlights_json").notNull(),
  actionsJson: text("actions_json").notNull(),
  executiveNotes: text("executive_notes").default("").notNull(),
  generatedAt: text("generated_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
