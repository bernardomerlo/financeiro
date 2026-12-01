import { describe, expect, it } from "vitest";
import {
  cleanEntityDisplayLabel,
  computeTaskExecutionKpis,
  detectZombieTasks,
  evaluateHeatmapLens,
  type BujoAnalyticsTask,
} from "./analytics";

describe("bujo analytics (RN-28)", () => {
  it("excludes cancelled from execution denominator and flags > 25% cancel rate", () => {
    const tasks: BujoAnalyticsTask[] = [
      { id: "1", date: "2026-11-30", year: 2026, month: 11, parentId: null, title: "A", status: "done", source: "daily", completedAt: "2026-11-30T12:00:00Z", createdAt: "2026-11-30T08:00:00Z" },
      { id: "2", date: "2026-11-30", year: 2026, month: 11, parentId: null, title: "B", status: "todo", source: "daily", completedAt: null, createdAt: "2026-11-30T08:00:00Z" },
      { id: "3", date: "2026-11-30", year: 2026, month: 11, parentId: null, title: "C", status: "cancelled", source: "daily", completedAt: null, createdAt: "2026-11-30T08:00:00Z" },
      { id: "4", date: "2026-11-30", year: 2026, month: 11, parentId: "1", title: "Sub1", status: "done", source: "daily", completedAt: "2026-11-30T11:00:00Z", createdAt: "2026-11-30T08:00:00Z" },
    ];

    const kpi = computeTaskExecutionKpis(tasks);
    // Root: 1 done / (1 done + 1 open) = 50% (cancelled excluded)
    expect(kpi.root.executionPct).toBe(50);
    // Root cancel rate: 1 / 3 = 33% > 25%
    expect(kpi.root.cancelRatePct).toBe(33);
    expect(kpi.root.cancelRateAlert).toBe(true);
    // Subtasks separated: 1 / 1 = 100%
    expect(kpi.subtasks.executionPct).toBe(100);
  });

  it("detects zombie tasks (>7d or >=3 migrations) and never flags planned-ahead future tasks", () => {
    const tasks: BujoAnalyticsTask[] = [
      {
        id: "old",
        date: "2026-11-20",
        originalDate: "2026-11-20",
        migrationCount: 0,
        year: 2026,
        month: 11,
        parentId: null,
        title: "Old open task",
        status: "todo",
        source: "daily",
        completedAt: null,
        createdAt: "2026-11-20T09:00:00Z",
      },
      {
        id: "migrated",
        date: "2026-12-01",
        originalDate: "2026-11-28",
        migrationCount: 3,
        year: 2026,
        month: 12,
        parentId: null,
        title: "Rolled 3x",
        status: "todo",
        source: "daily",
        completedAt: null,
        createdAt: "2026-11-28T09:00:00Z",
      },
      {
        id: "planned_ahead",
        date: "2026-12-15",
        originalDate: "2026-12-15",
        migrationCount: 0,
        year: 2026,
        month: 12,
        parentId: null,
        title: "Future commitment",
        status: "todo",
        source: "annual_log",
        completedAt: null,
        createdAt: "2026-11-01T09:00:00Z",
      },
    ];

    const zombies = detectZombieTasks(tasks, "2026-12-01");
    expect(zombies.map((z) => z.taskId)).toEqual(["migrated", "old"]);
    expect(zombies.some((z) => z.taskId === "planned_ahead")).toBe(false);
  });

  it("strips wikilink syntax for clean entity labels and evaluates all annual heatmap lenses", () => {
    expect(cleanEntityDisplayLabel("[[Sistema Alpha|Alpha]]")).toBe("Alpha");
    expect(cleanEntityDisplayLabel("[[Projeto X#Notas]]")).toBe("Projeto X");

    const cell = evaluateHeatmapLens(
      {
        date: "2026-12-01",
        sleepMinutes: 460,
        sleepScore: 88,
        didGym: true,
        didCardio: true,
        didVitamin: true,
        didReading: true,
        hasNote: true,
        noteWordCount: 150,
        completedTasksCount: 6,
      },
      "habits_index"
    );
    expect(cell.level).toBe(4);
    expect(cell.active).toBe(true);
  });
});
