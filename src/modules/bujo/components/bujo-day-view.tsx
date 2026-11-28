"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Ban,
  BookOpen,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CornerDownRight,
  Dumbbell,
  Eye,
  Footprints,
  Loader2,
  Moon,
  Pencil,
  Pill,
  Plus,
  Save,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { formatBRL, formatFullDate, formatShortDate } from "@/lib/format";
import {
  formatDurationHoursMinutes,
  formatExerciseTypeLabel,
} from "@/modules/health/health-sync";
import {
  createBujoTaskAction,
  deleteBujoTaskAction,
  migrateBujoTaskToDateAction,
  saveBujoDayNoteAction,
  toggleBujoTaskStatusAction,
  updateBujoDayHabitsAction,
} from "@/modules/bujo/actions";
import { isValidIsoDate } from "@/modules/bujo/bujo-utils";
import { useSerializedMutationQueue } from "@/modules/bujo/use-mutation-queue";
import {
  getReusableCachedDay,
  invalidateAllOtherAndRemoveDate,
  markOtherCachedDaysStale,
  setFreshDayCacheEntry,
  type CachedBujoDayEntry,
} from "@/modules/bujo/day-cache";
import { NavLink } from "@/core/components/nav-link";
import { startNavProgress, stopNavProgress } from "@/core/lib/nav-progress-bus";
import { useBujoNavigation } from "./bujo-navigation-context";
import type {
  BujoDayViewData,
  BujoTaskDTO,
  BujoTaskStatus,
  ResolvedHabitState,
} from "../types";
import { MarkdownWithLinks } from "./markdown-with-links";

interface BujoDayViewProps {
  data: BujoDayViewData;
  todayIso: string;
}

function updateTaskTreeStatus(
  tasks: BujoTaskDTO[],
  targetId: string,
  status: BujoTaskStatus,
  completedAt: string | null
): BujoTaskDTO[] {
  return tasks.map((t) => {
    if (t.id === targetId) {
      return { ...t, status, completedAt };
    }
    if (t.subtasks.some((s) => s.id === targetId)) {
      return {
        ...t,
        subtasks: t.subtasks.map((s) =>
          s.id === targetId ? { ...s, status, completedAt } : s
        ),
      };
    }
    return t;
  });
}

function appendSubtaskToTree(
  tasks: BujoTaskDTO[],
  parentId: string,
  subtask: BujoTaskDTO
): BujoTaskDTO[] {
  return tasks.map((t) =>
    t.id === parentId ? { ...t, subtasks: [...t.subtasks, subtask] } : t
  );
}

function removeTaskFromTree(
  tasks: BujoTaskDTO[],
  targetId: string
): BujoTaskDTO[] {
  return tasks
    .filter((t) => t.id !== targetId)
    .map((t) => ({
      ...t,
      subtasks: t.subtasks.filter((s) => s.id !== targetId),
    }));
}

export function BujoDayView({ data, todayIso }: BujoDayViewProps) {
  const { enqueue, waitForIdle, isSyncing } = useSerializedMutationQueue();
  const nav = useBujoNavigation();

  const [dayState, setDayState] = useState<BujoDayViewData>(data);
  const [todayNote, setTodayNote] = useState(data.todayNote);
  const [noteDirty, setNoteDirty] = useState(false);
  const [notePreviewMode, setNotePreviewMode] = useState(false);
  const [showYesterdayPanel, setShowYesterdayPanel] = useState(
    Boolean(data.yesterdayNote.trim())
  );
  const [loadingTargetDate, setLoadingTargetDate] = useState<string | null>(null);
  const [dayLoadError, setDayLoadError] = useState<string | null>(null);

  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [subtaskParentId, setSubtaskParentId] = useState<string | null>(null);
  const [subtaskTitle, setSubtaskTitle] = useState("");

  const dayCacheRef = useRef<Map<string, CachedBujoDayEntry>>(new Map());
  const activeDateRef = useRef(data.date);
  const requestedDateRef = useRef(data.date);
  const todayNoteRef = useRef(data.todayNote);
  const lastSavedNoteRef = useRef(data.todayNote);
  const debounceTimerRef = useRef<number | null>(null);
  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const mutationEpochRef = useRef(0);

  const markMutated = useCallback((mutatedDate: string) => {
    mutationEpochRef.current += 1;
    prefetchAbortRef.current?.abort();
    markOtherCachedDaysStale(dayCacheRef.current, mutatedDate);
  }, []);

  const applyLoadedDay = useCallback(
    (nextData: BujoDayViewData) => {
      activeDateRef.current = nextData.date;
      requestedDateRef.current = nextData.date;
      setFreshDayCacheEntry(dayCacheRef.current, nextData);
      setDayState(nextData);
      setTodayNote(nextData.todayNote);
      todayNoteRef.current = nextData.todayNote;
      lastSavedNoteRef.current = nextData.todayNote;
      setNoteDirty(false);
      setSubtaskParentId(null);
      setSubtaskTitle("");
      setShowYesterdayPanel(Boolean(nextData.yesterdayNote.trim()));
      setLoadingTargetDate(null);
      setDayLoadError(null);
      nav?.setIsLoadingDay(false);
      nav?.setActiveDate(nextData.date);
    },
    [nav]
  );

  useEffect(() => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    activeFetchAbortRef.current?.abort();
    prefetchAbortRef.current?.abort();
    applyLoadedDay(data);
  }, [data, applyLoadedDay]);

  // Keep current day cache entry synchronized with optimistic state while idle on that day
  useEffect(() => {
    if (loadingTargetDate || activeDateRef.current !== dayState.date) return;
    setFreshDayCacheEntry(dayCacheRef.current, {
      ...dayState,
      todayNote,
    });
  }, [dayState, todayNote, loadingTargetDate]);

  const monthNumber = Number(dayState.date.slice(5, 7));
  const isToday = dayState.date === todayIso;

  const flushNoteSaveForDate = useCallback(
    (targetDate: string, noteToSave: string, showSuccessToast = false) => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (noteToSave === lastSavedNoteRef.current) {
        if (activeDateRef.current === targetDate) {
          setNoteDirty(false);
        }
        return;
      }

      const prevSaved = lastSavedNoteRef.current;
      markMutated(targetDate);
      if (activeDateRef.current === targetDate) {
        setNoteDirty(false);
      }

      enqueue({
        run: () =>
          saveBujoDayNoteAction({
            date: targetDate,
            todayNote: noteToSave,
          }),
        onSuccess: () => {
          if (activeDateRef.current === targetDate) {
            lastSavedNoteRef.current = noteToSave;
          }
          if (showSuccessToast) {
            toast.success("Considerações salvas.");
          }
        },
        rollback: () => {
          invalidateAllOtherAndRemoveDate(dayCacheRef.current, targetDate);
          if (activeDateRef.current === targetDate) {
            lastSavedNoteRef.current = prevSaved;
            setNoteDirty(true);
          }
        },
        errorMessage: "Falha ao salvar considerações do dia",
      });
    },
    [enqueue, markMutated]
  );

  const flushNoteSave = useCallback(
    (noteToSave: string, showSuccessToast = false) => {
      flushNoteSaveForDate(activeDateRef.current, noteToSave, showSuccessToast);
    },
    [flushNoteSaveForDate]
  );

  function handleTodayNoteChange(nextText: string) {
    todayNoteRef.current = nextText;
    setTodayNote(nextText);
    setNoteDirty(nextText !== lastSavedNoteRef.current);

    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }
    const targetDate = activeDateRef.current;
    debounceTimerRef.current = window.setTimeout(() => {
      flushNoteSaveForDate(targetDate, nextText, false);
    }, 650);
  }

  const navigateToDay = useCallback(
    (targetDate: string, opts?: { pushHistory?: boolean }) => {
      if (!isValidIsoDate(targetDate)) return;
      if (
        targetDate === activeDateRef.current &&
        requestedDateRef.current === targetDate &&
        !loadingTargetDate
      ) {
        return;
      }

      // 1. Guarantee zero lost note edits before switching away
      const leavingDate = activeDateRef.current;
      const latestNote = todayNoteRef.current;
      if (latestNote !== lastSavedNoteRef.current) {
        flushNoteSaveForDate(leavingDate, latestNote, false);
      } else if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      // 2. Abort any stale in-flight day fetch / background prefetch
      activeFetchAbortRef.current?.abort();
      prefetchAbortRef.current?.abort();
      requestedDateRef.current = targetDate;

      // 3. Keep browser URL and top shell aligned
      const targetPath = `/bujo/${targetDate}`;
      if (
        opts?.pushHistory !== false &&
        typeof window !== "undefined" &&
        window.location.pathname !== targetPath
      ) {
        window.history.pushState({ bujoDate: targetDate }, "", targetPath);
      }

      // 4. Instant cache hit when fresh & no writes pending
      const cached = getReusableCachedDay(dayCacheRef.current, targetDate);
      if (cached && !isSyncing) {
        applyLoadedDay(cached);
        return;
      }

      // 5. Explicit loading feedback + FIFO queue barrier before reading server
      setLoadingTargetDate(targetDate);
      setDayLoadError(null);
      nav?.setIsLoadingDay(true);
      nav?.setActiveDate(targetDate);
      startNavProgress("bujo-day-fetch");

      const controller = new AbortController();
      activeFetchAbortRef.current = controller;

      void (async () => {
        try {
          await waitForIdle();
          if (
            controller.signal.aborted ||
            requestedDateRef.current !== targetDate
          ) {
            return;
          }

          const res = await fetch(
            `/api/bujo/day?date=${encodeURIComponent(targetDate)}`,
            { cache: "no-store", signal: controller.signal }
          );
          const json = await res.json();
          if (!res.ok || !json?.ok || !json?.data) {
            throw new Error(json?.error || `HTTP ${res.status}`);
          }
          if (
            controller.signal.aborted ||
            requestedDateRef.current !== targetDate
          ) {
            return;
          }

          applyLoadedDay(json.data as BujoDayViewData);
        } catch (err) {
          if (controller.signal.aborted) return;
          console.error("[BuJo Day Load Error]:", err);
          const msg =
            err instanceof Error && err.message
              ? err.message
              : "Falha ao carregar dados do dia.";
          setLoadingTargetDate(null);
          setDayLoadError(msg);
          nav?.setIsLoadingDay(false);
          nav?.setActiveDate(activeDateRef.current);
          toast.error(`Erro ao carregar ${targetDate}: ${msg}`);
        } finally {
          if (
            requestedDateRef.current === targetDate ||
            controller.signal.aborted
          ) {
            stopNavProgress("bujo-day-fetch");
          }
        }
      })();
    },
    [
      applyLoadedDay,
      flushNoteSaveForDate,
      isSyncing,
      loadingTargetDate,
      nav,
      waitForIdle,
    ]
  );

  useEffect(() => {
    nav?.registerDayNavigator((d) => navigateToDay(d));
    return () => {
      nav?.registerDayNavigator(null);
    };
  }, [nav, navigateToDay]);

  useEffect(() => {
    const onPopState = () => {
      const p = window.location.pathname;
      if (p === "/bujo" || p === "/bujo/") {
        navigateToDay(todayIso, { pushHistory: false });
      } else {
        const match = p.match(/^\/bujo\/(\d{4}-\d{2}-\d{2})$/);
        if (match) {
          navigateToDay(match[1], { pushHistory: false });
        }
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [todayIso, navigateToDay]);

  // Safe background prefetch of adjacent prev/next days while idle
  useEffect(() => {
    if (loadingTargetDate || isSyncing) return;

    const candidates = [dayState.prevDate, dayState.nextDate].filter(
      (d) => isValidIsoDate(d) && !getReusableCachedDay(dayCacheRef.current, d)
    );
    if (candidates.length === 0) return;

    const timer = window.setTimeout(() => {
      const controller = new AbortController();
      prefetchAbortRef.current?.abort();
      prefetchAbortRef.current = controller;
      const startEpoch = mutationEpochRef.current;

      void (async () => {
        for (const targetDate of candidates) {
          if (
            controller.signal.aborted ||
            startEpoch !== mutationEpochRef.current
          ) {
            break;
          }
          try {
            const res = await fetch(
              `/api/bujo/day?date=${encodeURIComponent(targetDate)}`,
              { cache: "no-store", signal: controller.signal }
            );
            if (!res.ok) continue;
            const json = await res.json();
            if (
              !controller.signal.aborted &&
              startEpoch === mutationEpochRef.current &&
              json?.ok &&
              json?.data
            ) {
              setFreshDayCacheEntry(
                dayCacheRef.current,
                json.data as BujoDayViewData
              );
            }
          } catch {
            // Best-effort background prefetch
          }
        }
      })();
    }, 220);

    return () => {
      window.clearTimeout(timer);
      prefetchAbortRef.current?.abort();
    };
  }, [dayState.date, dayState.prevDate, dayState.nextDate, loadingTargetDate, isSyncing]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
      activeFetchAbortRef.current?.abort();
      prefetchAbortRef.current?.abort();
    };
  }, []);

  function handleToggleGym() {
    const targetDate = dayState.date;
    const prevGym: ResolvedHabitState = dayState.gym;
    let nextOverride: number | null;
    if (prevGym.source === "auto") {
      nextOverride = prevGym.value ? 0 : 1;
    } else if (prevGym.value) {
      nextOverride = 0;
    } else {
      nextOverride = null;
    }

    const nextGym: ResolvedHabitState =
      nextOverride === null
        ? { value: prevGym.autoValue, source: "auto", autoValue: prevGym.autoValue }
        : { value: nextOverride === 1, source: "manual", autoValue: prevGym.autoValue };

    markMutated(targetDate);
    setDayState((prev) => ({ ...prev, gym: nextGym }));
    enqueue({
      run: () =>
        updateBujoDayHabitsAction({
          date: targetDate,
          gymOverride: nextOverride,
        }),
      rollback: () => {
        invalidateAllOtherAndRemoveDate(dayCacheRef.current, targetDate);
        setDayState((prev) =>
          prev.date === targetDate ? { ...prev, gym: prevGym } : prev
        );
      },
      errorMessage: "Erro ao atualizar Academia",
    });
  }

  function handleToggleCardio() {
    const targetDate = dayState.date;
    const prevCardio: ResolvedHabitState = dayState.cardio;
    let nextOverride: number | null;
    if (prevCardio.source === "auto") {
      nextOverride = prevCardio.value ? 0 : 1;
    } else if (prevCardio.value) {
      nextOverride = 0;
    } else {
      nextOverride = null;
    }

    const nextCardio: ResolvedHabitState =
      nextOverride === null
        ? {
            value: prevCardio.autoValue,
            source: "auto",
            autoValue: prevCardio.autoValue,
          }
        : {
            value: nextOverride === 1,
            source: "manual",
            autoValue: prevCardio.autoValue,
          };

    markMutated(targetDate);
    setDayState((prev) => ({ ...prev, cardio: nextCardio }));
    enqueue({
      run: () =>
        updateBujoDayHabitsAction({
          date: targetDate,
          cardioOverride: nextOverride,
        }),
      rollback: () => {
        invalidateAllOtherAndRemoveDate(dayCacheRef.current, targetDate);
        setDayState((prev) =>
          prev.date === targetDate ? { ...prev, cardio: prevCardio } : prev
        );
      },
      errorMessage: "Erro ao atualizar Cardio",
    });
  }

  function handleToggleVitamin() {
    const targetDate = dayState.date;
    const prevVitamin = dayState.vitamin;
    const nextVitamin = !prevVitamin;
    markMutated(targetDate);
    setDayState((prev) => ({ ...prev, vitamin: nextVitamin }));
    enqueue({
      run: () =>
        updateBujoDayHabitsAction({
          date: targetDate,
          vitamin: nextVitamin,
        }),
      rollback: () => {
        invalidateAllOtherAndRemoveDate(dayCacheRef.current, targetDate);
        setDayState((prev) =>
          prev.date === targetDate ? { ...prev, vitamin: prevVitamin } : prev
        );
      },
      errorMessage: "Erro ao atualizar Vitamina",
    });
  }

  function handleToggleReading() {
    const targetDate = dayState.date;
    const prevReading = dayState.reading;
    const nextOverride = prevReading.value ? 0 : 1;
    const nextReading: ResolvedHabitState = {
      value: nextOverride === 1,
      source: "manual",
      autoValue: prevReading.autoValue,
    };

    markMutated(targetDate);
    setDayState((prev) => ({ ...prev, reading: nextReading }));
    enqueue({
      run: () =>
        updateBujoDayHabitsAction({
          date: targetDate,
          readingOverride: nextOverride,
        }),
      rollback: () => {
        invalidateAllOtherAndRemoveDate(dayCacheRef.current, targetDate);
        setDayState((prev) =>
          prev.date === targetDate ? { ...prev, reading: prevReading } : prev
        );
      },
      errorMessage: "Erro ao atualizar Leitura",
    });
  }

  function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newTaskTitle.trim();
    if (!cleaned) return;

    const targetDate = dayState.date;
    const targetYear = dayState.year;
    const id = `btask_${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    const sortOrder = Date.now();
    const newTask: BujoTaskDTO = {
      id,
      date: targetDate,
      year: targetYear,
      month: monthNumber,
      parentId: null,
      title: cleaned,
      url: null,
      status: "todo",
      source: "daily",
      sortOrder,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
    };

    markMutated(targetDate);
    setNewTaskTitle("");
    setDayState((prev) => ({
      ...prev,
      dayTasks: [...prev.dayTasks, newTask],
    }));

    enqueue({
      run: () =>
        createBujoTaskAction({
          id,
          date: targetDate,
          title: cleaned,
          source: "daily",
          sortOrder,
        }),
      rollback: () => {
        invalidateAllOtherAndRemoveDate(dayCacheRef.current, targetDate);
        setDayState((prev) =>
          prev.date === targetDate
            ? {
                ...prev,
                dayTasks: prev.dayTasks.filter((t) => t.id !== id),
              }
            : prev
        );
      },
      errorMessage: "Erro ao criar tarefa",
    });
  }

  function handleAddSubtask(parentId: string, source: BujoTaskDTO["source"]) {
    const cleaned = subtaskTitle.trim();
    if (!cleaned) return;

    const targetDate = dayState.date;
    const targetYear = dayState.year;
    const subId = `btask_${crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    const sortOrder = Date.now();
    const newSubtask: BujoTaskDTO = {
      id: subId,
      date: targetDate,
      year: targetYear,
      month: monthNumber,
      parentId,
      title: cleaned,
      url: null,
      status: "todo",
      source,
      sortOrder,
      completedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
      subtasks: [],
    };

    markMutated(targetDate);
    setSubtaskTitle("");
    setSubtaskParentId(null);

    setDayState((prev) => ({
      ...prev,
      dayTasks: appendSubtaskToTree(prev.dayTasks, parentId, newSubtask),
      annualCommitments: appendSubtaskToTree(
        prev.annualCommitments,
        parentId,
        newSubtask
      ),
    }));

    enqueue({
      run: () =>
        createBujoTaskAction({
          id: subId,
          date: targetDate,
          parentId,
          title: cleaned,
          source,
          sortOrder,
        }),
      rollback: () => {
        invalidateAllOtherAndRemoveDate(dayCacheRef.current, targetDate);
        setDayState((prev) =>
          prev.date === targetDate
            ? {
                ...prev,
                dayTasks: removeTaskFromTree(prev.dayTasks, subId),
                annualCommitments: removeTaskFromTree(
                  prev.annualCommitments,
                  subId
                ),
              }
            : prev
        );
      },
      errorMessage: "Erro ao criar subtarefa",
    });
  }

  function handleTaskStatus(task: BujoTaskDTO, nextStatus: BujoTaskStatus) {
    const targetDate = dayState.date;
    const prevStatus = task.status;
    const prevCompletedAt = task.completedAt;
    const nextCompletedAt =
      nextStatus === "done" ? new Date().toISOString() : null;

    markMutated(targetDate);
    setDayState((prev) => ({
      ...prev,
      dayTasks: updateTaskTreeStatus(
        prev.dayTasks,
        task.id,
        nextStatus,
        nextCompletedAt
      ),
      annualCommitments: updateTaskTreeStatus(
        prev.annualCommitments,
        task.id,
        nextStatus,
        nextCompletedAt
      ),
      rolledOverTasks: updateTaskTreeStatus(
        prev.rolledOverTasks,
        task.id,
        nextStatus,
        nextCompletedAt
      ),
    }));

    enqueue({
      run: () =>
        toggleBujoTaskStatusAction({ id: task.id, status: nextStatus }),
      rollback: () => {
        invalidateAllOtherAndRemoveDate(dayCacheRef.current, targetDate);
        setDayState((prev) =>
          prev.date === targetDate
            ? {
                ...prev,
                dayTasks: updateTaskTreeStatus(
                  prev.dayTasks,
                  task.id,
                  prevStatus,
                  prevCompletedAt
                ),
                annualCommitments: updateTaskTreeStatus(
                  prev.annualCommitments,
                  task.id,
                  prevStatus,
                  prevCompletedAt
                ),
                rolledOverTasks: updateTaskTreeStatus(
                  prev.rolledOverTasks,
                  task.id,
                  prevStatus,
                  prevCompletedAt
                ),
              }
            : prev
        );
      },
      errorMessage: "Erro ao atualizar status da tarefa",
    });
  }

  function handleMigrateToToday(task: BujoTaskDTO) {
    const targetDate = dayState.date;
    const targetYear = dayState.year;
    const snapshot = task;
    const migratedTask: BujoTaskDTO = {
      ...task,
      date: targetDate,
      year: targetYear,
      month: monthNumber,
      subtasks: task.subtasks.map((s) => ({
        ...s,
        date: targetDate,
        year: targetYear,
        month: monthNumber,
      })),
    };

    markMutated(targetDate);
    setDayState((prev) => ({
      ...prev,
      rolledOverTasks: prev.rolledOverTasks.filter((t) => t.id !== task.id),
      dayTasks:
        task.source === "daily"
          ? [...prev.dayTasks, migratedTask]
          : prev.dayTasks,
      annualCommitments:
        task.source === "annual_log"
          ? [...prev.annualCommitments, migratedTask]
          : prev.annualCommitments,
    }));

    enqueue({
      run: () =>
        migrateBujoTaskToDateAction({
          id: task.id,
          targetDate,
        }),
      rollback: () => {
        invalidateAllOtherAndRemoveDate(dayCacheRef.current, targetDate);
        setDayState((prev) =>
          prev.date === targetDate
            ? {
                ...prev,
                rolledOverTasks: [...prev.rolledOverTasks, snapshot],
                dayTasks: prev.dayTasks.filter((t) => t.id !== task.id),
                annualCommitments: prev.annualCommitments.filter(
                  (t) => t.id !== task.id
                ),
              }
            : prev
        );
      },
      errorMessage: "Erro ao migrar tarefa para hoje",
    });
  }

  function handleDeleteTask(task: BujoTaskDTO) {
    const targetDate = dayState.date;
    const prevDayTasks = dayState.dayTasks;
    const prevAnnual = dayState.annualCommitments;
    const prevRolled = dayState.rolledOverTasks;

    markMutated(targetDate);
    setDayState((prev) => ({
      ...prev,
      dayTasks: removeTaskFromTree(prev.dayTasks, task.id),
      annualCommitments: removeTaskFromTree(prev.annualCommitments, task.id),
      rolledOverTasks: removeTaskFromTree(prev.rolledOverTasks, task.id),
    }));

    enqueue({
      run: () => deleteBujoTaskAction(task.id),
      rollback: () => {
        invalidateAllOtherAndRemoveDate(dayCacheRef.current, targetDate);
        setDayState((prev) =>
          prev.date === targetDate
            ? {
                ...prev,
                dayTasks: prevDayTasks,
                annualCommitments: prevAnnual,
                rolledOverTasks: prevRolled,
              }
            : prev
        );
      },
      errorMessage: "Erro ao excluir tarefa",
    });
  }

  function renderTaskRow(
    task: BujoTaskDTO,
    options?: { isRolledOver?: boolean }
  ) {
    const isDone = task.status === "done";
    const isCancelled = task.status === "cancelled";

    return (
      <div
        key={task.id}
        className="rounded-lg border border-[#e4ebe6] bg-[#f8faf8] px-2.5 py-2 space-y-1.5"
      >
        <div className="flex items-start justify-between gap-2 text-xs">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => handleTaskStatus(task, isDone ? "todo" : "done")}
              className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                isDone
                  ? "bg-[#2d6a3e] border-[#2d6a3e] text-white"
                  : isCancelled
                    ? "bg-[#eeeeee] border-[#bdbdbd] text-[#757575]"
                    : "bg-white border-[#8fa395] hover:border-[#2d6a3e]"
              }`}
              title={isDone ? "Marcar como pendente" : "Concluir tarefa"}
            >
              {isDone ? (
                <Check className="w-3 h-3" />
              ) : isCancelled ? (
                <Ban className="w-2.5 h-2.5" />
              ) : null}
            </button>

            <div className="min-w-0 flex-1">
              <div
                className={`break-words ${
                  isDone || isCancelled
                    ? "line-through text-[#526657]"
                    : "text-[#141f17] font-medium"
                }`}
              >
                {task.title}
              </div>
              {task.url && (
                <a
                  href={task.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[#0369a1] underline break-all"
                >
                  {task.url}
                </a>
              )}
              {options?.isRolledOver && task.date && (
                <Link
                  href={`/bujo/${task.date}`}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateToDay(task.date!);
                  }}
                  className="inline-block text-[10px] font-semibold text-[#7c5800] bg-[#fff3cd] px-1.5 py-0.2 rounded border border-[#ffe69c] mt-0.5 hover:underline"
                >
                  De {formatShortDate(task.date)}
                </Link>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {options?.isRolledOver && (
              <button
                type="button"
                onClick={() => handleMigrateToToday(task)}
                className="h-6 px-2 rounded bg-[#e8f5e9] border border-[#a5d6a7] text-[10px] font-bold text-[#1b5e20] flex items-center gap-0.5 cursor-pointer"
                title="Migrar esta tarefa para esta data"
              >
                <span>Migrar</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
            {!options?.isRolledOver && (
              <button
                type="button"
                onClick={() => {
                  setSubtaskParentId(
                    subtaskParentId === task.id ? null : task.id
                  );
                  setSubtaskTitle("");
                }}
                className="p-1 rounded text-[#526657] hover:text-[#2d6a3e] hover:bg-[#eff3f0] cursor-pointer"
                title="Adicionar subtarefa"
              >
                <CornerDownRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                handleTaskStatus(task, isCancelled ? "todo" : "cancelled")
              }
              className="p-1 rounded text-[#526657] hover:text-[#7c5800] hover:bg-[#fff3cd] cursor-pointer"
              title={isCancelled ? "Reabrir tarefa" : "Cancelar tarefa"}
            >
              <Ban className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => handleDeleteTask(task)}
              className="p-1 rounded text-[#526657] hover:text-[#9e1c1c] hover:bg-[#ffebee] cursor-pointer"
              title="Excluir"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Subtasks */}
        {task.subtasks.length > 0 && (
          <div className="pl-5 space-y-1 border-l-2 border-[#d5ded8] ml-2">
            {task.subtasks.map((sub) => {
              const subDone = sub.status === "done";
              return (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 text-xs py-0.5"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        handleTaskStatus(sub, subDone ? "todo" : "done")
                      }
                      className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                        subDone
                          ? "bg-[#2d6a3e] border-[#2d6a3e] text-white"
                          : "bg-white border-[#8fa395]"
                      }`}
                    >
                      {subDone && <Check className="w-2.5 h-2.5" />}
                    </button>
                    <span
                      className={`truncate ${
                        subDone ? "line-through text-[#526657]" : "text-[#141f17]"
                      }`}
                    >
                      {sub.title}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteTask(sub)}
                    className="p-0.5 text-[#526657] hover:text-[#9e1c1c] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Inline add subtask */}
        {subtaskParentId === task.id && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddSubtask(task.id, task.source);
            }}
            className="pl-5 flex items-center gap-1.5 pt-1"
          >
            <input
              type="text"
              autoFocus
              value={subtaskTitle}
              onChange={(e) => setSubtaskTitle(e.target.value)}
              placeholder="Nova subtarefa..."
              className="flex-1 h-7 px-2 rounded border border-[#2d6a3e] bg-white text-xs"
            />
            <button
              type="submit"
              className="h-7 px-2.5 rounded bg-[#2d6a3e] text-white text-xs font-bold cursor-pointer"
            >
              Add
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Day Header & Navigation */}
      <div className="bg-white rounded-xl border border-[#cfd8d2] p-3 shadow-2xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link
            href={`/bujo/${dayState.prevDate}`}
            onClick={(e) => {
              e.preventDefault();
              navigateToDay(dayState.prevDate);
            }}
            className="w-8 h-8 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] flex items-center justify-center"
            title={`Dia anterior (${dayState.prevDate})`}
            aria-label={`Dia anterior (${dayState.prevDate})`}
          >
            {loadingTargetDate === dayState.prevDate ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#2d6a3e]" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </Link>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm sm:text-base font-extrabold text-[#141f17] capitalize">
                {formatFullDate(dayState.date)}
              </h1>
              {isToday && (
                <span className="px-2 py-0.5 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-[10px] font-bold text-[#1b5e20]">
                  Hoje
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  loadingTargetDate
                    ? "bg-[#e8f5e9] text-[#1b5e20] border border-[#a5d6a7]"
                    : isSyncing || noteDirty
                      ? "bg-[#fff3cd] text-[#7c5800] border border-[#ffe69c]"
                      : "bg-[#eff3f0] text-[#526657]"
                }`}
              >
                {loadingTargetDate ? (
                  <>
                    <Loader2 className="w-2.5 h-2.5 animate-spin text-[#2d6a3e]" />
                    <span>Carregando {formatShortDate(loadingTargetDate)}...</span>
                  </>
                ) : isSyncing ? (
                  <>
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    <span>Sincronizando</span>
                  </>
                ) : noteDirty ? (
                  <span>Digitando...</span>
                ) : (
                  <>
                    <CheckCircle2 className="w-2.5 h-2.5 text-[#2d6a3e]" />
                    <span>Salvo</span>
                  </>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#526657]">
              <span>{dayState.date}</span>
            </div>
          </div>

          <Link
            href={`/bujo/${dayState.nextDate}`}
            onClick={(e) => {
              e.preventDefault();
              navigateToDay(dayState.nextDate);
            }}
            className="w-8 h-8 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] flex items-center justify-center"
            title={`Próximo dia (${dayState.nextDate})`}
            aria-label={`Próximo dia (${dayState.nextDate})`}
          >
            {loadingTargetDate === dayState.nextDate ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#2d6a3e]" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </Link>
        </div>

        {/* Integrated Signals Strip: Sleep + Habits */}
        <div className="flex flex-wrap items-center gap-1.5">
          <NavLink
            href="/saude"
            icon={<Moon className="w-3.5 h-3.5 text-[#0284c7] shrink-0" />}
            spinnerClassName="w-3.5 h-3.5 animate-spin text-[#0284c7] shrink-0"
            className="h-8 px-2.5 rounded-lg border border-[#d5ded8] bg-[#f8faf8] hover:bg-[#eff3f0] flex items-center gap-1.5 text-xs"
            title="Dados vindos do Samsung Health"
          >
            <span className="font-bold text-[#141f17] tabular-nums">
              {dayState.sleep.minutes != null
                ? formatDurationHoursMinutes(dayState.sleep.minutes)
                : "Sem sono"}
            </span>
            {dayState.sleep.score != null && (
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-extrabold ${
                  dayState.sleep.score >= 75
                    ? "bg-[#e8f5e9] text-[#1b5e20]"
                    : "bg-[#ffebee] text-[#9e1c1c]"
                }`}
              >
                {dayState.sleep.score}
              </span>
            )}
          </NavLink>

          <button
            type="button"
            onClick={handleToggleGym}
            className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              dayState.gym.value
                ? "bg-[#e8f5e9] border-[#a5d6a7] text-[#1b5e20]"
                : "bg-white border-[#d5ded8] text-[#526657] hover:bg-[#f8faf8]"
            }`}
            title={`Academia (${
              dayState.gym.source === "auto" ? "Automático Saúde" : "Manual"
            }) — clique para alternar`}
          >
            <Dumbbell className="w-3.5 h-3.5" />
            <span>Academia</span>
            {dayState.gym.source === "auto" && dayState.gym.value && (
              <span className="text-[9px] uppercase opacity-75">Auto</span>
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleCardio}
            className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              dayState.cardio.value
                ? "bg-[#e0f2fe] border-[#bae6fd] text-[#0369a1]"
                : "bg-white border-[#d5ded8] text-[#526657] hover:bg-[#f8faf8]"
            }`}
            title={`Cardio (${
              dayState.cardio.source === "auto" ? "Automático Saúde" : "Manual"
            }) — clique para alternar`}
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>Cardio</span>
            {dayState.cardio.source === "auto" && dayState.cardio.value && (
              <span className="text-[9px] uppercase opacity-75">Auto</span>
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleVitamin}
            className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              dayState.vitamin
                ? "bg-[#f3e8ff] border-[#d8b4fe] text-[#6b21a8]"
                : "bg-white border-[#d5ded8] text-[#526657] hover:bg-[#f8faf8]"
            }`}
          >
            <Pill className="w-3.5 h-3.5" />
            <span>Vitamina</span>
          </button>

          <button
            type="button"
            onClick={handleToggleReading}
            className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              dayState.reading.value
                ? "bg-[#fff3cd] border-[#ffe69c] text-[#7c5800]"
                : "bg-white border-[#d5ded8] text-[#526657] hover:bg-[#f8faf8]"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Leitura</span>
          </button>
        </div>
      </div>

      {/* Visible Loading / Error Feedback Banner on Day Switch */}
      {loadingTargetDate && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[#a5d6a7] bg-[#e8f5e9] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[#1b5e20] shadow-2xs"
        >
          <div className="flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#2d6a3e] shrink-0" />
            <span>
              {isSyncing
                ? `Sincronizando alterações pendentes e carregando ${formatFullDate(loadingTargetDate)}...`
                : `Carregando ${formatFullDate(loadingTargetDate)}...`}
            </span>
          </div>
          <span className="text-[11px] font-mono text-[#2d6a3e] shrink-0">
            {loadingTargetDate}
          </span>
        </div>
      )}

      {dayLoadError && !loadingTargetDate && (
        <div className="rounded-xl border border-[#ef9a9a] bg-[#ffebee] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#9e1c1c]">
          <span>Não foi possível trocar de dia: {dayLoadError}</span>
          <button
            type="button"
            onClick={() => setDayLoadError(null)}
            className="px-2 py-0.5 rounded bg-white border border-[#ef9a9a] text-[11px] font-bold cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Main Two-Column Grid */}
      <div
        className={`grid grid-cols-1 lg:grid-cols-12 gap-3 transition-opacity duration-150 ${
          loadingTargetDate ? "opacity-55 pointer-events-none select-none" : ""
        }`}
      >
        {/* Left 5 Cols: Tasks & Daily Context */}
        <div className="lg:col-span-5 space-y-3">
          <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider flex items-center gap-1.5">
                <CalendarCheck className="w-3.5 h-3.5 text-[#2d6a3e]" />
                <span>Tarefas do Dia</span>
              </h2>
              <span className="text-[11px] font-semibold text-[#526657]">
                {dayState.dayTasks.filter((t) => t.status === "done").length}/
                {dayState.dayTasks.length} concluídas
              </span>
            </div>

            <form onSubmit={handleAddTask} className="flex items-center gap-1.5">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Nova tarefa para hoje..."
                className="flex-1 h-8 px-2.5 rounded-lg border border-[#c5d1c8] bg-white text-xs text-[#141f17]"
              />
              <button
                type="submit"
                disabled={!newTaskTitle.trim()}
                className="h-8 px-3 rounded-lg bg-[#2d6a3e] hover:bg-[#204f2d] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>

            {dayState.annualCommitments.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#2d6a3e]">
                  Compromissos do Log Anual ({dayState.annualCommitments.length})
                </div>
                <div className="space-y-1.5">
                  {dayState.annualCommitments.map((t) => renderTaskRow(t))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {dayState.dayTasks.length === 0 ? (
                <div className="text-xs text-[#526657] py-2 text-center border border-dashed border-[#d5ded8] rounded-lg">
                  Nenhuma tarefa criada neste dia ainda.
                </div>
              ) : (
                dayState.dayTasks.map((t) => renderTaskRow(t))
              )}
            </div>

            {dayState.rolledOverTasks.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[#e4ebe6]">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#7c5800]">
                  Pendentes de Dias Anteriores ({dayState.rolledOverTasks.length})
                </div>
                <div className="space-y-1.5">
                  {dayState.rolledOverTasks.map((t) =>
                    renderTaskRow(t, { isRolledOver: true })
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[#2d6a3e]" />
                <span>Resumo Financeiro do Dia</span>
              </h2>
              <NavLink
                href="/financeiro"
                spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
                className="text-[11px] font-bold text-[#2d6a3e] hover:underline inline-flex items-center gap-1"
              >
                <span>Abrir Planilha →</span>
              </NavLink>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
              <div className="p-2 rounded-lg bg-[#f8faf8] border border-[#e4ebe6]">
                <div className="text-[10px] text-[#526657]">Diário</div>
                <div className="font-extrabold text-[#141f17]">
                  {formatBRL(dayState.financeSummary.dailySpent)}
                </div>
                <div className="text-[10px] text-[#526657]">
                  Meta {formatBRL(dayState.financeSummary.dailyTarget)}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-[#f8faf8] border border-[#e4ebe6]">
                <div className="text-[10px] text-[#526657]">Saídas</div>
                <div className="font-extrabold text-[#9e1c1c]">
                  {formatBRL(dayState.financeSummary.fixedOut)}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-[#f8faf8] border border-[#e4ebe6]">
                <div className="text-[10px] text-[#526657]">Entradas</div>
                <div className="font-extrabold text-[#1b5e20]">
                  {formatBRL(dayState.financeSummary.income)}
                </div>
              </div>
            </div>
          </div>

          {dayState.exerciseRecords.length > 0 && (
            <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider flex items-center gap-1.5">
                  <Dumbbell className="w-3.5 h-3.5 text-[#2d6a3e]" />
                  <span>Treinos do Dia (Samsung Health)</span>
                </h2>
                <NavLink
                  href="/saude"
                  spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
                  className="text-[11px] font-bold text-[#2d6a3e] hover:underline inline-flex items-center gap-1"
                >
                  <span>Detalhes →</span>
                </NavLink>
              </div>
              <div className="space-y-1.5">
                {dayState.exerciseRecords.map((ex) => (
                  <div
                    key={ex.uid}
                    className="p-2 rounded-lg bg-[#f8faf8] border border-[#e4ebe6] text-xs flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-[#141f17]">
                        {formatExerciseTypeLabel(ex.exerciseType)}
                      </div>
                      <div className="text-[11px] text-[#526657]">
                        {ex.caloriesKcal != null
                          ? `${Math.round(ex.caloriesKcal)} kcal`
                          : ""}
                        {ex.distanceMeters != null && ex.distanceMeters > 0
                          ? ` • ${(ex.distanceMeters / 1000).toFixed(2)} km`
                          : ""}
                        {ex.notes ? ` • ${ex.notes}` : ""}
                      </div>
                    </div>
                    <span className="font-extrabold text-[#2d6a3e] tabular-nums">
                      {formatDurationHoursMinutes(ex.durationMinutes)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {dayState.readingRecords && dayState.readingRecords.length > 0 && (
            <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#7c5800]" />
                  <span>Leitura do Dia (Biblioteca)</span>
                </h2>
                <NavLink
                  href="/biblioteca"
                  spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
                  className="text-[11px] font-bold text-[#2d6a3e] hover:underline inline-flex items-center gap-1"
                >
                  <span>Estante →</span>
                </NavLink>
              </div>
              <div className="space-y-1.5">
                {dayState.readingRecords.map((rd, idx) => (
                  <NavLink
                    key={`${rd.bookId}_${idx}`}
                    href={`/biblioteca/${rd.bookId}`}
                    className="p-2 rounded-lg bg-[#f8faf8] border border-[#e4ebe6] hover:border-[#2d6a3e] text-xs flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#141f17] truncate">
                        {rd.bookTitle}
                      </div>
                      <div className="text-[11px] text-[#526657] truncate">
                        {rd.author || "Biblioteca"}
                        {rd.pageNumber != null ? ` • Pág. ${rd.pageNumber}` : ""}
                      </div>
                    </div>
                    {rd.pagesReadDelta > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#fff3cd] text-[#7c5800] text-[10px] font-bold shrink-0 tabular-nums">
                        +{rd.pagesReadDelta} pág.
                      </span>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right 7 Cols: Considerações do Dia */}
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider">
                  Ontem ({formatShortDate(dayState.prevDate)})
                </h2>
                {dayState.yesterdayNoteFromPreviousDay && (
                  <span className="px-1.5 py-0.2 rounded bg-[#eff3f0] text-[10px] font-semibold text-[#526657]">
                    Herdado automaticamente
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowYesterdayPanel((v) => !v)}
                className="text-[11px] font-semibold text-[#2d6a3e] hover:underline cursor-pointer"
              >
                {showYesterdayPanel ? "Ocultar" : "Mostrar"}
              </button>
            </div>

            {showYesterdayPanel && (
              <div className="p-2.5 rounded-lg bg-[#f8faf8] border border-[#e4ebe6]">
                <MarkdownWithLinks
                  content={dayState.yesterdayNote}
                  emptyText="Nenhuma anotação registrada ontem."
                />
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-[#cfd8d2] p-3.5 shadow-2xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-extrabold text-[#141f17] uppercase tracking-wider">
                  Considerações de Hoje
                </h2>
                {noteDirty && (
                  <span className="px-1.5 py-0.2 rounded bg-[#fff3cd] border border-[#ffe69c] text-[10px] font-bold text-[#7c5800]">
                    Auto-salvando...
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <div className="flex items-center bg-[#eff3f0] p-0.5 rounded-lg border border-[#d5ded8]">
                  <button
                    type="button"
                    onClick={() => setNotePreviewMode(false)}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                      !notePreviewMode
                        ? "bg-white text-[#141f17] shadow-2xs"
                        : "text-[#4e6153]"
                    }`}
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Escrever</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotePreviewMode(true)}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                      notePreviewMode
                        ? "bg-white text-[#141f17] shadow-2xs"
                        : "text-[#4e6153]"
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>Visualizar</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => flushNoteSave(todayNote, true)}
                  className="h-7 px-2.5 rounded-lg bg-[#2d6a3e] hover:bg-[#204f2d] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Salvar</span>
                </button>
              </div>
            </div>

            {notePreviewMode ? (
              <div className="min-h-[260px] p-3 rounded-lg bg-[#f8faf8] border border-[#e4ebe6]">
                <MarkdownWithLinks
                  content={todayNote}
                  emptyText="Nada escrito para hoje ainda. Clique em 'Escrever' para começar."
                />
              </div>
            ) : (
              <textarea
                value={todayNote}
                onChange={(e) => handleTodayNoteChange(e.target.value)}
                onBlur={() => {
                  if (todayNote !== lastSavedNoteRef.current) {
                    flushNoteSave(todayNote, false);
                  }
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                    e.preventDefault();
                    flushNoteSave(todayNote, true);
                  }
                }}
                placeholder="Escreva como foi o seu dia, estudos, trabalho, ideias..."
                rows={12}
                className="w-full p-3 rounded-lg border border-[#c5d1c8] bg-white text-xs font-mono text-[#141f17] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#2d6a3e] resize-y"
              />
            )}

            {dayState.backlinks.length > 0 && (
              <div className="pt-2 border-t border-[#e4ebe6]">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-bold text-[#526657]">
                    Citado por:
                  </span>
                  {dayState.backlinks.map((bl) => {
                    const targetHref =
                      bl.href ??
                      (bl.sourceType === "bujo_day"
                        ? `/bujo/${bl.sourceId}`
                        : "/bujo");
                    const displayLabel = bl.label ?? bl.sourceId;
                    return (
                      <Link
                        key={bl.id}
                        href={targetHref}
                        onClick={(e) => {
                          if (
                            bl.sourceType === "bujo_day" &&
                            isValidIsoDate(bl.sourceId)
                          ) {
                            e.preventDefault();
                            navigateToDay(bl.sourceId);
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-[#fff3cd] border border-[#ffe69c] text-[#7c5800] font-semibold hover:underline"
                      >
                        {displayLabel}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
