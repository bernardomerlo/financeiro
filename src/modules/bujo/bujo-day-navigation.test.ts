import { describe, expect, it } from "vitest";
import {
  nestTasksWithSubtasks,
  resolveHabitBoolean,
  resolveNextHabitToggle,
  restoreTaskInList,
  shiftIsoDate,
  type FlatBujoTaskRow,
} from "./bujo-utils";
import {
  getReusableCachedDay,
  invalidateAllOtherAndRemoveDate,
  markOtherCachedDaysStale,
  setFreshDayCacheEntry,
  type CachedBujoDayEntry,
} from "./day-cache";
import { createSerializedMutationQueue } from "./use-mutation-queue";
import type { BujoDayViewData, BujoTaskDTO, ResolvedHabitState } from "./types";

function makeTask(overrides: Partial<BujoTaskDTO> = {}): BujoTaskDTO {
  return {
    id: "btask_1",
    date: "2026-12-01",
    year: 2026,
    month: 12,
    parentId: null,
    title: "Tarefa teste",
    url: null,
    status: "todo",
    source: "daily",
    sortOrder: 1,
    completedAt: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    subtasks: [],
    ...overrides,
  };
}

function makeDay(date: string, todayNote = ""): BujoDayViewData {
  return {
    date,
    prevDate: shiftIsoDate(date, -1),
    nextDate: shiftIsoDate(date, 1),
    yearMonth: date.slice(0, 7),
    year: Number(date.slice(0, 4)),
    todayNote,
    yesterdayNote: "",
    yesterdayNoteFromPreviousDay: false,
    gym: { value: false, source: "auto", autoValue: false },
    cardio: { value: false, source: "auto", autoValue: false },
    vitamin: false,
    reading: { value: false, source: "auto", autoValue: false },
    sleep: { minutes: null, score: null, source: "none" },
    sleepRecords: [],
    exerciseRecords: [],
    readingRecords: [],
    dayTasks: [],
    rolledOverTasks: [],
    annualCommitments: [],
    financeSummary: {
      date,
      dailySpent: 0,
      fixedOut: 0,
      income: 0,
      dailyTarget: 50,
      transactionCount: 0,
    },
    outgoingLinks: [],
    backlinks: [],
  };
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("resolveNextHabitToggle", () => {
  it("always alternates value across multiple cycles when autoValue is false", () => {
    let state: ResolvedHabitState = {
      value: false,
      source: "auto",
      autoValue: false,
    };

    // Click 1: false (auto) -> true (manual, override 1)
    const step1 = resolveNextHabitToggle(state);
    expect(step1.override).toBe(1);
    expect(step1.nextState).toEqual({
      value: true,
      source: "manual",
      autoValue: false,
    });
    expect(resolveHabitBoolean(step1.override, false)).toEqual(step1.nextState);
    state = step1.nextState;

    // Click 2: true (manual) -> false (auto, override null)
    const step2 = resolveNextHabitToggle(state);
    expect(step2.override).toBeNull();
    expect(step2.nextState).toEqual({
      value: false,
      source: "auto",
      autoValue: false,
    });
    expect(resolveHabitBoolean(step2.override, false)).toEqual(step2.nextState);
    state = step2.nextState;

    // Click 3 & 4: continues toggling cleanly without getting stuck
    const step3 = resolveNextHabitToggle(state);
    expect(step3.override).toBe(1);
    expect(step3.nextState.value).toBe(true);
    const step4 = resolveNextHabitToggle(step3.nextState);
    expect(step4.override).toBeNull();
    expect(step4.nextState.value).toBe(false);
    expect(step4.nextState.source).toBe("auto");
  });

  it("recovers immediately from stale manual=false when autoValue is false", () => {
    const staleManualOff: ResolvedHabitState = {
      value: false,
      source: "manual",
      autoValue: false,
    };
    const next = resolveNextHabitToggle(staleManualOff);
    expect(next.override).toBe(1);
    expect(next.nextState).toEqual({
      value: true,
      source: "manual",
      autoValue: false,
    });
  });

  it("always alternates value across multiple cycles when autoValue is true", () => {
    let state: ResolvedHabitState = {
      value: true,
      source: "auto",
      autoValue: true,
    };

    // Click 1: true (auto) -> false (manual, override 0)
    const step1 = resolveNextHabitToggle(state);
    expect(step1.override).toBe(0);
    expect(step1.nextState).toEqual({
      value: false,
      source: "manual",
      autoValue: true,
    });
    expect(resolveHabitBoolean(step1.override, true)).toEqual(step1.nextState);
    state = step1.nextState;

    // Click 2: false (manual) -> true (auto, override null)
    const step2 = resolveNextHabitToggle(state);
    expect(step2.override).toBeNull();
    expect(step2.nextState).toEqual({
      value: true,
      source: "auto",
      autoValue: true,
    });
    expect(resolveHabitBoolean(step2.override, true)).toEqual(step2.nextState);

    // Click 3: back to manual OFF
    const step3 = resolveNextHabitToggle(step2.nextState);
    expect(step3.override).toBe(0);
    expect(step3.nextState).toEqual({
      value: false,
      source: "manual",
      autoValue: true,
    });
  });

  it("recovers immediately from stale manual=true when autoValue is true", () => {
    const staleManualOn: ResolvedHabitState = {
      value: true,
      source: "manual",
      autoValue: true,
    };
    const next = resolveNextHabitToggle(staleManualOn);
    expect(next.override).toBe(0);
    expect(next.nextState).toEqual({
      value: false,
      source: "manual",
      autoValue: true,
    });
  });
});

describe("rapid sequential day stepping with shiftIsoDate", () => {
  it("accumulates 3 rapid backward clicks cleanly across a month boundary", () => {
    let requestedDate = "2026-12-01";
    const visited: string[] = [];

    for (let i = 0; i < 3; i++) {
      requestedDate = shiftIsoDate(requestedDate, -1);
      visited.push(requestedDate);
    }

    expect(visited).toEqual(["2026-11-30", "2026-11-29", "2026-11-28"]);
  });

  it("handles rapid zigzag clicks across year and leap-day boundaries", () => {
    let cur = "2026-01-02";
    cur = shiftIsoDate(cur, -1);
    expect(cur).toBe("2026-01-01");
    cur = shiftIsoDate(cur, -1);
    expect(cur).toBe("2025-12-31");
    cur = shiftIsoDate(cur, 1);
    expect(cur).toBe("2026-01-01");

    // Leap year boundary
    let leap = "2024-03-01";
    leap = shiftIsoDate(leap, -1);
    expect(leap).toBe("2024-02-29");
    leap = shiftIsoDate(leap, -1);
    expect(leap).toBe("2024-02-28");
  });
});

describe("surgical delete rollback & rolled-over orphan subtask guard", () => {
  it("restores a deleted root task without wiping out concurrent sibling additions/edits", () => {
    const taskA = makeTask({ id: "t_a", title: "A" });
    const taskC = makeTask({ id: "t_c", title: "C", status: "done" });
    const taskB = makeTask({ id: "t_b", title: "B" });

    // Current optimistic list after deleting A (index 0), marking C done, and adding B
    const currentList = [taskC, taskB];
    const restored = restoreTaskInList(currentList, taskA, null, 0);

    expect(restored.map((t) => t.id)).toEqual(["t_a", "t_c", "t_b"]);
    expect(restored[1].status).toBe("done");

    // Calling restore again does not duplicate
    expect(restoreTaskInList(restored, taskA, null, 0)).toHaveLength(3);
  });

  it("restores a deleted subtask inside its parent while preserving sibling subtasks", () => {
    const sub1 = makeTask({ id: "s_1", parentId: "p_1", title: "Sub 1" });
    const sub2 = makeTask({ id: "s_2", parentId: "p_1", title: "Sub 2" });
    const parent = makeTask({ id: "p_1", title: "Parent", subtasks: [sub2] });

    const restored = restoreTaskInList([parent], sub1, "p_1", 0);
    expect(restored[0].subtasks.map((s) => s.id)).toEqual(["s_1", "s_2"]);
  });

  it("excludes orphan rolled-over subtasks when parent is missing (already completed/cancelled)", () => {
    const rows: FlatBujoTaskRow[] = [
      {
        id: "open_parent",
        date: "2026-11-30",
        year: 2026,
        month: 11,
        parentId: null,
        title: "Open Parent",
        url: null,
        status: "todo",
        source: "daily",
        sortOrder: 1,
        completedAt: null,
        createdAt: "2026-11-30",
        updatedAt: "2026-11-30",
      },
      {
        id: "child_of_open",
        date: "2026-11-30",
        year: 2026,
        month: 11,
        parentId: "open_parent",
        title: "Child of open",
        url: null,
        status: "todo",
        source: "daily",
        sortOrder: 2,
        completedAt: null,
        createdAt: "2026-11-30",
        updatedAt: "2026-11-30",
      },
      {
        id: "orphan_subtask",
        date: "2026-11-30",
        year: 2026,
        month: 11,
        parentId: "completed_parent_not_fetched",
        title: "Orphan subtask",
        url: null,
        status: "todo",
        source: "daily",
        sortOrder: 3,
        completedAt: null,
        createdAt: "2026-11-30",
        updatedAt: "2026-11-30",
      },
    ];

    const targetDate = "2026-12-01";
    const nested = nestTasksWithSubtasks(rows);
    const rolledOver = nested.filter(
      (t) =>
        t.date != null &&
        t.date < targetDate &&
        t.status === "todo" &&
        t.parentId === null
    );

    expect(rolledOver).toHaveLength(1);
    expect(rolledOver[0].id).toBe("open_parent");
    expect(rolledOver[0].subtasks.map((s) => s.id)).toEqual(["child_of_open"]);
  });
});

describe("serialized mutation queue & day cache coordination", () => {
  it("waitForIdle loops until dynamically enqueued mutations finish in FIFO order", async () => {
    const queue = createSerializedMutationQueue();
    const order: string[] = [];
    const d1 = createDeferred<void>();
    const d2 = createDeferred<void>();
    const d3 = createDeferred<void>();

    const p1 = queue.enqueue({
      run: async () => {
        order.push("start-1");
        await d1.promise;
        order.push("end-1");
      },
      errorMessage: "err1",
    });

    expect(queue.getPendingCount()).toBe(1);

    let idleResolved = false;
    const idlePromise = queue.waitForIdle().then(() => {
      idleResolved = true;
    });

    // While task 1 is still running, enqueue tasks 2 and 3
    const p2 = queue.enqueue({
      run: async () => {
        order.push("start-2");
        await d2.promise;
        order.push("end-2");
      },
      errorMessage: "err2",
    });

    queue.enqueue({
      run: async () => {
        order.push("start-3");
        await d3.promise;
        order.push("end-3");
      },
      errorMessage: "err3",
    });

    expect(queue.getPendingCount()).toBe(3);

    d1.resolve();
    await p1;
    await Promise.resolve();
    expect(idleResolved).toBe(false);
    expect(queue.getPendingCount()).toBe(2);

    d2.resolve();
    await p2;
    await Promise.resolve();
    expect(idleResolved).toBe(false);
    expect(queue.getPendingCount()).toBe(1);

    d3.resolve();
    await idlePromise;

    expect(idleResolved).toBe(true);
    expect(queue.getPendingCount()).toBe(0);
    expect(order).toEqual([
      "start-1",
      "end-1",
      "start-2",
      "end-2",
      "start-3",
      "end-3",
    ]);
  });

  it("rolls back failed mutation, invalidates cache, and continues processing subsequent queued items", async () => {
    const errors: Array<string | null> = [];
    const queue = createSerializedMutationQueue({
      onError: (msg) => errors.push(msg),
    });

    const cache = new Map<string, CachedBujoDayEntry>();
    setFreshDayCacheEntry(cache, makeDay("2026-12-01", "Hoje"), 1000);
    setFreshDayCacheEntry(cache, makeDay("2026-11-30", "Ontem"), 1000);

    let rolledBack = false;
    let secondSucceeded = false;

    markOtherCachedDaysStale(cache, "2026-11-30");
    expect(getReusableCachedDay(cache, "2026-12-01", 60_000, 1500)).toBeNull();
    expect(
      getReusableCachedDay(cache, "2026-11-30", 60_000, 1500)?.todayNote
    ).toBe("Ontem");

    queue.enqueue({
      run: async () => {
        throw new Error("DB timeout");
      },
      rollback: () => {
        rolledBack = true;
        invalidateAllOtherAndRemoveDate(cache, "2026-11-30");
      },
      errorMessage: "Falha ao salvar",
    });

    queue.enqueue({
      run: async () => "ok",
      onSuccess: () => {
        secondSucceeded = true;
      },
      errorMessage: "Falha 2",
    });

    await queue.waitForIdle();

    expect(rolledBack).toBe(true);
    expect(secondSucceeded).toBe(true);
    expect(queue.getPendingCount()).toBe(0);
    expect(cache.has("2026-11-30")).toBe(false);
    expect(errors).toContain("Falha ao salvar (DB timeout)");
  });
});
