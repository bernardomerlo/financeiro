"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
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
  classifyExerciseCategory,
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
import {
  isValidIsoDate,
  resolveNextHabitToggle,
  restoreTaskInList,
  shiftIsoDate,
} from "@/modules/bujo/bujo-utils";
import { useSerializedMutationQueue } from "@/modules/bujo/use-mutation-queue";
import {
  getReusableCachedDay,
  invalidateAllOtherAndRemoveDate,
  markOtherCachedDaysStale,
  setFreshDayCacheEntry,
  type CachedBujoDayEntry,
} from "@/modules/bujo/day-cache";
import { NavLink } from "@/core/components/nav-link";
import { SegmentedTabs } from "@/core/components/segmented-tabs";
import { startNavProgress, stopNavProgress } from "@/core/lib/nav-progress-bus";
import { DailyAlbumCard } from "@/modules/music/components/daily-album-card";
import { useBujoNavigationActions } from "./bujo-navigation-context";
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

type TaskListKey = "dayTasks" | "annualCommitments" | "rolledOverTasks";

interface TaskLocation {
  listKey: TaskListKey;
  parentId: string | null;
  index: number;
}

const DAY_SLIDE_VARIANTS = {
  enter: (direction: number) => ({
    x: direction * 20,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
    transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] as const },
  },
  exit: (direction: number) => ({
    x: direction * -16,
    opacity: 0,
    transition: { duration: 0.12, ease: "easeIn" as const },
  }),
};

function findTaskLocation(
  state: BujoDayViewData,
  targetId: string
): TaskLocation | null {
  const keys: TaskListKey[] = [
    "dayTasks",
    "annualCommitments",
    "rolledOverTasks",
  ];
  for (const listKey of keys) {
    const list = state[listKey];
    const rootIdx = list.findIndex((t) => t.id === targetId);
    if (rootIdx !== -1) {
      return { listKey, parentId: null, index: rootIdx };
    }
    for (const parent of list) {
      const subIdx = parent.subtasks.findIndex((s) => s.id === targetId);
      if (subIdx !== -1) {
        return { listKey, parentId: parent.id, index: subIdx };
      }
    }
  }
  return null;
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
  const { enqueue, waitForIdle, getPendingCount, isSyncing } =
    useSerializedMutationQueue();
  // Referentially stable actions-only context: never changes when activeDate/isLoadingDay change
  const navActions = useBujoNavigationActions();

  const [dayState, setDayState] = useState<BujoDayViewData>(data);
  const [slideDirection, setSlideDirection] = useState<-1 | 1>(1);
  const [todayNote, setTodayNote] = useState(data.todayNote);
  const [noteDirty, setNoteDirty] = useState(false);
  const [notePreviewMode, setNotePreviewMode] = useState(false);
  const [showYesterdayPanel, setShowYesterdayPanel] = useState(
    Boolean(data.yesterdayNote.trim())
  );
  const [loadingTargetDate, setLoadingTargetDate] = useState<string | null>(
    null
  );
  const [dayLoadError, setDayLoadError] = useState<string | null>(null);

  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [subtaskParentId, setSubtaskParentId] = useState<string | null>(null);
  const [subtaskTitle, setSubtaskTitle] = useState("");

  const dayCacheRef = useRef<Map<string, CachedBujoDayEntry>>(new Map());
  const lastServerRouteDateRef = useRef(data.date);
  const lastServerDataRef = useRef<BujoDayViewData | null>(null);
  const activeDateRef = useRef(data.date);
  const requestedDateRef = useRef(data.date);
  const loadingTargetDateRef = useRef<string | null>(null);
  const todayNoteRef = useRef(data.todayNote);
  const lastSavedNoteRef = useRef(data.todayNote);
  const lastEnqueuedNoteRef = useRef(data.todayNote);
  const noteDirtyRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const mutationEpochRef = useRef(0);
  const flushNoteRef = useRef<
    (targetDate: string, noteToSave: string, showSuccessToast?: boolean) => void
  >(() => {});

  const markMutated = useCallback((mutatedDate: string) => {
    mutationEpochRef.current += 1;
    prefetchAbortRef.current?.abort();
    markOtherCachedDaysStale(dayCacheRef.current, mutatedDate);
  }, []);

  const applyLoadedDay = useCallback(
    (nextData: BujoDayViewData) => {
      activeDateRef.current = nextData.date;
      requestedDateRef.current = nextData.date;
      loadingTargetDateRef.current = null;
      setFreshDayCacheEntry(dayCacheRef.current, nextData);
      setDayState(nextData);
      setTodayNote(nextData.todayNote);
      todayNoteRef.current = nextData.todayNote;
      lastSavedNoteRef.current = nextData.todayNote;
      lastEnqueuedNoteRef.current = nextData.todayNote;
      noteDirtyRef.current = false;
      setNoteDirty(false);
      setSubtaskParentId(null);
      setSubtaskTitle("");
      setShowYesterdayPanel(Boolean(nextData.yesterdayNote.trim()));
      setLoadingTargetDate(null);
      setDayLoadError(null);
      navActions?.setIsLoadingDay(false);
      navActions?.setActiveDate(nextData.date);
    },
    [navActions]
  );

  // Sync SSR `data` safely:
  // 1. Never abort/reset due to navigation context state changes (navActions is stable).
  // 2. Ignore background `revalidatePath` deliveries for the old SSR route date after
  //    client-side arrow navigation (`pushState`) moved the user to a different day.
  // 3. On same-day revalidation, preserve in-flight queue optimism, dirty typing, and open forms.
  useEffect(() => {
    if (lastServerDataRef.current === null) {
      lastServerDataRef.current = data;
      lastServerRouteDateRef.current = data.date;
      setFreshDayCacheEntry(dayCacheRef.current, data);
      navActions?.setActiveDate(data.date);
      return;
    }

    if (lastServerDataRef.current === data) return;
    lastServerDataRef.current = data;

    const prevServerRouteDate = lastServerRouteDateRef.current;
    const isNewServerRouteDate = data.date !== prevServerRouteDate;
    lastServerRouteDateRef.current = data.date;

    // Background revalidation of the initial SSR route while user is on another day via pushState
    if (
      !isNewServerRouteDate &&
      (data.date !== activeDateRef.current ||
        data.date !== requestedDateRef.current)
    ) {
      return;
    }

    // Genuine Next.js route navigation to a different SSR date
    if (isNewServerRouteDate && data.date !== activeDateRef.current) {
      if (todayNoteRef.current !== lastEnqueuedNoteRef.current) {
        flushNoteRef.current(
          activeDateRef.current,
          todayNoteRef.current,
          false
        );
      } else if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      activeFetchAbortRef.current?.abort();
      prefetchAbortRef.current?.abort();
      stopNavProgress("bujo-day-fetch");
      setSlideDirection(data.date < activeDateRef.current ? -1 : 1);
      applyLoadedDay(data);
      return;
    }

    // Same-day server revalidation: do not clobber in-flight mutations, dirty notes, or inline UI
    if (
      data.date === activeDateRef.current &&
      data.date === requestedDateRef.current
    ) {
      if (loadingTargetDateRef.current !== null || getPendingCount() > 0) {
        return;
      }

      const hasPendingNote =
        debounceTimerRef.current !== null ||
        noteDirtyRef.current ||
        todayNoteRef.current !== lastEnqueuedNoteRef.current ||
        todayNoteRef.current !== lastSavedNoteRef.current;

      const mergedData: BujoDayViewData = hasPendingNote
        ? { ...data, todayNote: todayNoteRef.current }
        : data;

      setDayState(mergedData);
      setFreshDayCacheEntry(dayCacheRef.current, mergedData);

      if (!hasPendingNote) {
        setTodayNote(data.todayNote);
        todayNoteRef.current = data.todayNote;
        lastSavedNoteRef.current = data.todayNote;
        lastEnqueuedNoteRef.current = data.todayNote;
        noteDirtyRef.current = false;
        setNoteDirty(false);
      }
    }
  }, [data, applyLoadedDay, getPendingCount, navActions]);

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
      const isActiveDay = activeDateRef.current === targetDate;
      if (isActiveDay && noteToSave === lastEnqueuedNoteRef.current) {
        noteDirtyRef.current = false;
        setNoteDirty(false);
        if (showSuccessToast && noteToSave === lastSavedNoteRef.current) {
          toast.success("Considerações já estão salvas.");
        }
        return;
      }

      const prevEnqueued = lastEnqueuedNoteRef.current;
      if (isActiveDay) {
        lastEnqueuedNoteRef.current = noteToSave;
        noteDirtyRef.current = false;
        setNoteDirty(false);
      }
      markMutated(targetDate);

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
            if (lastEnqueuedNoteRef.current === noteToSave) {
              lastEnqueuedNoteRef.current = prevEnqueued;
            }
            const stillDirty =
              todayNoteRef.current !== lastSavedNoteRef.current;
            noteDirtyRef.current = stillDirty;
            setNoteDirty(stillDirty);
          }
        },
        errorMessage: "Falha ao salvar considerações do dia",
      });
    },
    [enqueue, markMutated]
  );

  flushNoteRef.current = flushNoteSaveForDate;

  const flushNoteSave = useCallback(
    (noteToSave: string, showSuccessToast = false) => {
      flushNoteSaveForDate(activeDateRef.current, noteToSave, showSuccessToast);
    },
    [flushNoteSaveForDate]
  );

  function handleTodayNoteChange(nextText: string) {
    todayNoteRef.current = nextText;
    setTodayNote(nextText);
    const dirty = nextText !== lastEnqueuedNoteRef.current;
    noteDirtyRef.current = dirty;
    setNoteDirty(dirty);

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

      // Returning to the currently displayed day
      if (targetDate === activeDateRef.current) {
        if (
          requestedDateRef.current === targetDate &&
          !loadingTargetDateRef.current
        ) {
          return;
        }
        // Cancel any in-flight navigation to another day and stay on the active day
        activeFetchAbortRef.current?.abort();
        requestedDateRef.current = targetDate;
        loadingTargetDateRef.current = null;
        setLoadingTargetDate(null);
        setDayLoadError(null);
        navActions?.setIsLoadingDay(false);
        navActions?.setActiveDate(targetDate);
        stopNavProgress("bujo-day-fetch");

        const activePath = `/bujo/${targetDate}`;
        if (
          opts?.pushHistory !== false &&
          typeof window !== "undefined" &&
          window.location.pathname !== activePath
        ) {
          window.history.replaceState({ bujoDate: targetDate }, "", activePath);
        }
        return;
      }

      // 1. Guarantee zero lost note edits before switching away
      const leavingDate = activeDateRef.current;
      const latestNote = todayNoteRef.current;
      if (latestNote !== lastEnqueuedNoteRef.current) {
        flushNoteSaveForDate(leavingDate, latestNote, false);
      } else if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      // 2. Capture slide direction & abort any stale in-flight day fetch / prefetch
      const wasLoadingAnotherDay = loadingTargetDateRef.current !== null;
      setSlideDirection(targetDate < activeDateRef.current ? -1 : 1);
      activeFetchAbortRef.current?.abort();
      prefetchAbortRef.current?.abort();
      requestedDateRef.current = targetDate;

      // 3. Keep browser URL aligned (replace pending intermediate entry during rapid clicks)
      const targetPath = `/bujo/${targetDate}`;
      if (
        opts?.pushHistory !== false &&
        typeof window !== "undefined" &&
        window.location.pathname !== targetPath
      ) {
        if (wasLoadingAnotherDay) {
          window.history.replaceState({ bujoDate: targetDate }, "", targetPath);
        } else {
          window.history.pushState({ bujoDate: targetDate }, "", targetPath);
        }
      }

      // 4. Instant cache hit when fresh & no writes pending
      const cached = getReusableCachedDay(dayCacheRef.current, targetDate);
      if (cached && getPendingCount() === 0) {
        stopNavProgress("bujo-day-fetch");
        applyLoadedDay(cached);
        return;
      }

      // 5. Explicit loading feedback + FIFO queue barrier before reading server
      loadingTargetDateRef.current = targetDate;
      setLoadingTargetDate(targetDate);
      setDayLoadError(null);
      navActions?.setIsLoadingDay(true);
      navActions?.setActiveDate(targetDate);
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
          if (
            controller.signal.aborted ||
            requestedDateRef.current !== targetDate
          ) {
            return;
          }
          console.error("[BuJo Day Load Error]:", err);
          const msg =
            err instanceof Error && err.message
              ? err.message
              : "Falha ao carregar dados do dia.";
          loadingTargetDateRef.current = null;
          requestedDateRef.current = activeDateRef.current;
          setLoadingTargetDate(null);
          setDayLoadError(msg);
          navActions?.setIsLoadingDay(false);
          navActions?.setActiveDate(activeDateRef.current);
          toast.error(`Erro ao carregar ${targetDate}: ${msg}`);
        } finally {
          // Only clear global nav progress if this request is still the latest one
          if (requestedDateRef.current === targetDate) {
            stopNavProgress("bujo-day-fetch");
          }
        }
      })();
    },
    [
      applyLoadedDay,
      flushNoteSaveForDate,
      getPendingCount,
      navActions,
      waitForIdle,
    ]
  );

  // Step forward/backward from requestedDateRef so rapid multi-clicks accumulate properly
  const stepDay = useCallback(
    (delta: -1 | 1) => {
      const baseDate = requestedDateRef.current || activeDateRef.current;
      const targetDate = shiftIsoDate(baseDate, delta);
      navigateToDay(targetDate);
    },
    [navigateToDay]
  );

  useEffect(() => {
    navActions?.registerDayNavigator((d) => navigateToDay(d));
    return () => {
      navActions?.registerDayNavigator(null);
    };
  }, [navActions, navigateToDay]);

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

  // Keyboard shortcut: Alt + ArrowLeft / Alt + ArrowRight (when not editing text)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      e.preventDefault();
      stepDay(e.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [stepDay]);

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
  }, [
    dayState.date,
    dayState.prevDate,
    dayState.nextDate,
    loadingTargetDate,
    isSyncing,
  ]);

  // Flush pending note on pagehide / hidden tab / unmount and clean up active requests
  useEffect(() => {
    const flushIfPending = () => {
      if (todayNoteRef.current !== lastEnqueuedNoteRef.current) {
        flushNoteRef.current(
          activeDateRef.current,
          todayNoteRef.current,
          false
        );
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flushIfPending();
      }
    };

    window.addEventListener("pagehide", flushIfPending);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("pagehide", flushIfPending);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      flushIfPending();
      activeFetchAbortRef.current?.abort();
      prefetchAbortRef.current?.abort();
      stopNavProgress("bujo-day-fetch");
      navActions?.setIsLoadingDay(false);
    };
  }, [navActions]);

  function handleToggleGym() {
    if (loadingTargetDate) return;
    const targetDate = dayState.date;
    const prevGym: ResolvedHabitState = dayState.gym;
    const { override: nextOverride, nextState: nextGym } =
      resolveNextHabitToggle(prevGym);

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
    if (loadingTargetDate) return;
    const targetDate = dayState.date;
    const prevCardio: ResolvedHabitState = dayState.cardio;
    const { override: nextOverride, nextState: nextCardio } =
      resolveNextHabitToggle(prevCardio);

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
    if (loadingTargetDate) return;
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
    if (loadingTargetDate) return;
    const targetDate = dayState.date;
    const prevReading: ResolvedHabitState = dayState.reading;
    const { override: nextOverride, nextState: nextReading } =
      resolveNextHabitToggle(prevReading);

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
    const location = findTaskLocation(dayState, task.id);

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
        if (!location) return;
        setDayState((prev) => {
          if (prev.date !== targetDate) return prev;
          return {
            ...prev,
            [location.listKey]: restoreTaskInList(
              prev[location.listKey],
              task,
              location.parentId,
              location.index
            ),
          };
        });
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
        className="rounded-lg border border-border-soft bg-surface-soft px-2.5 py-2 space-y-1.5 min-w-0"
      >
        <div className="flex items-start justify-between gap-2 text-xs min-w-0">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => handleTaskStatus(task, isDone ? "todo" : "done")}
              className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                isDone
                  ? "bg-brand-bg border-brand text-white"
                  : isCancelled
                    ? "bg-[#eeeeee] border-[#bdbdbd] text-[#757575]"
                    : "bg-surface border-border hover:border-brand"
              }`}
              title={isDone ? "Marcar como pendente" : "Concluir tarefa"}
            >
              {isDone ? (
                <Check className="w-3 h-3" />
              ) : isCancelled ? (
                <Ban className="w-2.5 h-2.5" />
              ) : null}
            </motion.button>

            <div className="min-w-0 flex-1">
              <div
                className={`break-words ${
                  isDone || isCancelled
                    ? "line-through text-content-muted"
                    : "text-content font-medium"
                }`}
              >
                {task.title}
              </div>
              {task.url && (
                <a
                  href={task.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-info underline break-all"
                >
                  {task.url}
                </a>
              )}
              {options?.isRolledOver && task.date && (
                <Link
                  href={`/bujo/${task.date}`}
                  data-nav-ignore="true"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateToDay(task.date!);
                  }}
                  className="inline-block text-[10px] font-semibold text-warning bg-warning-soft px-1.5 py-0.2 rounded border border-warning-border mt-0.5 hover:underline"
                >
                  De {formatShortDate(task.date)}
                </Link>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {options?.isRolledOver && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => handleMigrateToToday(task)}
                className="h-6 px-2 rounded bg-success-soft border border-success-border text-[10px] font-bold text-success flex items-center gap-0.5 cursor-pointer shrink-0"
                title="Migrar esta tarefa para esta data"
              >
                <span>Migrar</span>
                <ArrowRight className="w-3 h-3" />
              </motion.button>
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
                className="p-1 rounded text-content-muted hover:text-brand hover:bg-surface-raised cursor-pointer"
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
              className="p-1 rounded text-content-muted hover:text-warning hover:bg-warning-soft cursor-pointer"
              title={isCancelled ? "Reabrir tarefa" : "Cancelar tarefa"}
            >
              <Ban className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => handleDeleteTask(task)}
              className="p-1 rounded text-content-muted hover:text-danger hover:bg-danger-soft cursor-pointer"
              title="Excluir"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Subtasks */}
        {task.subtasks.length > 0 && (
          <div className="pl-5 space-y-1 border-l-2 border-border ml-2 min-w-0">
            {task.subtasks.map((sub) => {
              const subDone = sub.status === "done";
              return (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-2 text-xs py-0.5 min-w-0"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      onClick={() =>
                        handleTaskStatus(sub, subDone ? "todo" : "done")
                      }
                      className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        subDone
                          ? "bg-brand-bg border-brand text-white"
                          : "bg-surface border-border hover:border-brand"
                      }`}
                    >
                      {subDone && <Check className="w-2.5 h-2.5" />}
                    </motion.button>
                    <span
                      className={`truncate ${
                        subDone ? "line-through text-content-muted" : "text-content"
                      }`}
                    >
                      {sub.title}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteTask(sub)}
                    className="p-0.5 text-content-muted hover:text-danger cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Inline add subtask */}
        <AnimatePresence initial={false}>
          {subtaskParentId === task.id && (
            <motion.form
              key={`subtask-form-${task.id}`}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              onSubmit={(e) => {
                e.preventDefault();
                handleAddSubtask(task.id, task.source);
              }}
              className="pl-5 flex items-center gap-1.5 pt-1 overflow-hidden min-w-0"
            >
              <input
                type="text"
                autoFocus
                value={subtaskTitle}
                onChange={(e) => setSubtaskTitle(e.target.value)}
                placeholder="Nova subtarefa..."
                className="flex-1 w-full min-w-0 h-7 px-2 rounded border border-brand bg-surface text-xs"
              />
              <button
                type="submit"
                className="h-7 px-2.5 rounded bg-brand-bg text-white text-xs font-bold cursor-pointer shrink-0"
              >
                Add
              </button>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    );
  }

  const navBaseDate = loadingTargetDate ?? dayState.date;
  const nextPrevStepDate = shiftIsoDate(navBaseDate, -1);
  const nextForwardStepDate = shiftIsoDate(navBaseDate, 1);
  const isLoadingPrev =
    loadingTargetDate !== null && loadingTargetDate < dayState.date;
  const isLoadingNext =
    loadingTargetDate !== null && loadingTargetDate > dayState.date;
  const habitsDisabled = Boolean(loadingTargetDate);

  const totalTodayTasks =
    dayState.dayTasks.length + dayState.annualCommitments.length;
  const doneTodayTasks =
    dayState.dayTasks.filter((t) => t.status === "done").length +
    dayState.annualCommitments.filter((t) => t.status === "done").length;

  return (
    <div className="space-y-3 min-w-0">
      {/* Day Header & Navigation */}
      <div className="bg-surface rounded-xl border border-border p-3 shadow-2xs flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 max-w-full">
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => stepDay(-1)}
            className="w-8 h-8 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            title={`Dia anterior (${nextPrevStepDate}) • Alt + ←`}
            aria-label={`Dia anterior (${nextPrevStepDate})`}
          >
            {isLoadingPrev ? (
              <Loader2 className="w-4 h-4 animate-spin text-brand" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </motion.button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm sm:text-base font-extrabold text-content capitalize break-words">
                {formatFullDate(dayState.date)}
              </h1>
              {isToday && (
                <span className="px-2 py-0.5 rounded-full bg-success-soft border border-success-border text-[10px] font-bold text-success shrink-0">
                  Hoje
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                  loadingTargetDate
                    ? "bg-success-soft text-success border border-success-border"
                    : isSyncing || noteDirty
                      ? "bg-warning-soft text-warning border border-warning-border"
                      : "bg-surface-raised text-content-muted"
                }`}
              >
                {loadingTargetDate ? (
                  <>
                    <Loader2 className="w-2.5 h-2.5 animate-spin text-brand" />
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
                    <CheckCircle2 className="w-2.5 h-2.5 text-brand" />
                    <span>Salvo</span>
                  </>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-content-muted">
              <span>{dayState.date}</span>
            </div>
          </div>

          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => stepDay(1)}
            className="w-8 h-8 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            title={`Próximo dia (${nextForwardStepDate}) • Alt + →`}
            aria-label={`Próximo dia (${nextForwardStepDate})`}
          >
            {isLoadingNext ? (
              <Loader2 className="w-4 h-4 animate-spin text-brand" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </motion.button>
        </div>

        {/* Integrated Signals Strip: Sleep + Habits */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
          <NavLink
            href="/saude"
            icon={<Moon className="w-3.5 h-3.5 text-info shrink-0" />}
            spinnerClassName="w-3.5 h-3.5 animate-spin text-info shrink-0"
            className="h-8 px-2.5 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised flex items-center gap-1.5 text-xs shrink-0 whitespace-nowrap"
            title="Dados vindos do Samsung Health"
          >
            <span className="font-bold text-content tabular-nums">
              {dayState.sleep.minutes != null
                ? formatDurationHoursMinutes(dayState.sleep.minutes)
                : "Sem sono"}
            </span>
            {dayState.sleep.score != null && (
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-extrabold ${
                  dayState.sleep.score >= 75
                    ? "bg-success-soft text-success"
                    : "bg-danger-soft text-danger"
                }`}
              >
                {dayState.sleep.score}
              </span>
            )}
          </NavLink>

          <motion.button
            type="button"
            whileTap={habitsDisabled ? undefined : { scale: 0.95 }}
            disabled={habitsDisabled}
            onClick={handleToggleGym}
            className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0 whitespace-nowrap disabled:opacity-55 disabled:cursor-not-allowed ${
              dayState.gym.value
                ? "bg-success-soft border-success-border text-success"
                : "bg-surface border-border text-content-muted hover:bg-surface-soft"
            }`}
            title={`Academia (${
              dayState.gym.source === "auto" ? "Automático Saúde" : "Manual"
            }) — clique para alternar`}
          >
            <Dumbbell className="w-3.5 h-3.5 shrink-0" />
            <span>Academia</span>
            {dayState.gym.source === "auto" && dayState.gym.value && (
              <span className="text-[9px] uppercase opacity-75">Auto</span>
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={habitsDisabled ? undefined : { scale: 0.95 }}
            disabled={habitsDisabled}
            onClick={handleToggleCardio}
            className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0 whitespace-nowrap disabled:opacity-55 disabled:cursor-not-allowed ${
              dayState.cardio.value
                ? "bg-info-soft border-info-border text-info"
                : "bg-surface border-border text-content-muted hover:bg-surface-soft"
            }`}
            title={`Cardio (${
              dayState.cardio.source === "auto" ? "Automático Saúde" : "Manual"
            }) — clique para alternar`}
          >
            <Footprints className="w-3.5 h-3.5 shrink-0" />
            <span>Cardio</span>
            {dayState.cardio.source === "auto" && dayState.cardio.value && (
              <span className="text-[9px] uppercase opacity-75">Auto</span>
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={habitsDisabled ? undefined : { scale: 0.95 }}
            disabled={habitsDisabled}
            onClick={handleToggleVitamin}
            className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0 whitespace-nowrap disabled:opacity-55 disabled:cursor-not-allowed ${
              dayState.vitamin
                ? "bg-purple-soft border-purple-border text-purple"
                : "bg-surface border-border text-content-muted hover:bg-surface-soft"
            }`}
          >
            <Pill className="w-3.5 h-3.5 shrink-0" />
            <span>Vitamina</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={habitsDisabled ? undefined : { scale: 0.95 }}
            disabled={habitsDisabled}
            onClick={handleToggleReading}
            className={`h-8 px-2.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0 whitespace-nowrap disabled:opacity-55 disabled:cursor-not-allowed ${
              dayState.reading.value
                ? "bg-warning-soft border-warning-border text-warning"
                : "bg-surface border-border text-content-muted hover:bg-surface-soft"
            }`}
            title={`Leitura (${
              dayState.reading.source === "auto"
                ? "Automático Biblioteca"
                : "Manual"
            }) — clique para alternar`}
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>Leitura</span>
            {dayState.reading.source === "auto" && dayState.reading.value && (
              <span className="text-[9px] uppercase opacity-75">Auto</span>
            )}
          </motion.button>
        </div>
      </div>

      {/* Visible Loading / Error Feedback Banner on Day Switch */}
      <AnimatePresence initial={false}>
        {loadingTargetDate && (
          <motion.div
            key="bujo-day-loading-banner"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            role="status"
            aria-live="polite"
            className="rounded-xl border border-success-border bg-success-soft px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-success shadow-2xs min-w-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Loader2 className="w-4 h-4 animate-spin text-brand shrink-0" />
              <span className="truncate">
                {isSyncing
                  ? `Sincronizando alterações pendentes e carregando ${formatFullDate(loadingTargetDate)}...`
                  : `Carregando ${formatFullDate(loadingTargetDate)}...`}
              </span>
            </div>
            <span className="text-[11px] font-mono text-brand shrink-0">
              {loadingTargetDate}
            </span>
          </motion.div>
        )}

        {dayLoadError && !loadingTargetDate && (
          <motion.div
            key="bujo-day-error-banner"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-danger min-w-0"
          >
            <span className="min-w-0 break-words">
              Não foi possível trocar de dia: {dayLoadError}
            </span>
            <button
              type="button"
              onClick={() => setDayLoadError(null)}
              className="px-2 py-0.5 rounded bg-surface border border-danger-border text-[11px] font-bold cursor-pointer shrink-0"
            >
              Fechar
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Two-Column Grid with Directional Day Transition */}
      <div className="overflow-x-clip min-w-0">
        <AnimatePresence mode="wait" initial={false} custom={slideDirection}>
          <motion.div
            key={dayState.date}
            custom={slideDirection}
            variants={DAY_SLIDE_VARIANTS}
            initial="enter"
            animate="center"
            exit="exit"
            className={`grid grid-cols-1 lg:grid-cols-12 gap-3 transition-opacity duration-150 min-w-0 ${
              loadingTargetDate
                ? "opacity-55 pointer-events-none select-none"
                : ""
            }`}
          >
            {/* Left 5 Cols: Tasks & Daily Context */}
            <div className="lg:col-span-5 space-y-3 min-w-0">
              <div className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <h2 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5 min-w-0">
                    <CalendarCheck className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span className="truncate">Tarefas do Dia</span>
                  </h2>
                  <span className="text-[11px] font-semibold text-content-muted shrink-0 tabular-nums">
                    {doneTodayTasks}/{totalTodayTasks} concluídas
                  </span>
                </div>

                <form
                  onSubmit={handleAddTask}
                  className="flex items-center gap-1.5 min-w-0"
                >
                  <input
                    type="text"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Nova tarefa para hoje..."
                    className="flex-1 w-full min-w-0 h-8 px-2.5 rounded-lg border border-border bg-surface text-xs text-content"
                  />
                  <button
                    type="submit"
                    disabled={!newTaskTitle.trim()}
                    className="h-8 px-3 rounded-lg bg-brand-bg hover:bg-brand-strong-bg disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </form>

                {dayState.annualCommitments.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-brand">
                      Compromissos do Log Anual (
                      {dayState.annualCommitments.length})
                    </div>
                    <div className="space-y-1.5">
                      {dayState.annualCommitments.map((t) => renderTaskRow(t))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  {dayState.dayTasks.length === 0 ? (
                    <div className="text-xs text-content-muted py-2 text-center border border-dashed border-border rounded-lg">
                      Nenhuma tarefa criada neste dia ainda.
                    </div>
                  ) : (
                    dayState.dayTasks.map((t) => renderTaskRow(t))
                  )}
                </div>

                {dayState.rolledOverTasks.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-border-soft">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-warning">
                      Pendentes de Dias Anteriores (
                      {dayState.rolledOverTasks.length})
                    </div>
                    <div className="space-y-1.5">
                      {dayState.rolledOverTasks.map((t) =>
                        renderTaskRow(t, { isRolledOver: true })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2.5 min-w-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span>Resumo Financeiro do Dia</span>
                  </h2>
                  <NavLink
                    href="/financeiro"
                    spinnerClassName="w-3 h-3 animate-spin text-brand shrink-0"
                    className="text-[11px] font-bold text-brand hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    <span>Abrir Planilha →</span>
                  </NavLink>
                </div>

                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-[11px] sm:text-xs tabular-nums min-w-0">
                  <div className="p-1.5 sm:p-2 rounded-lg bg-surface-soft border border-border-soft min-w-0">
                    <div className="text-[10px] text-content-muted truncate">Diário</div>
                    <div className="text-[11px] sm:text-xs font-extrabold text-content truncate">
                      {formatBRL(dayState.financeSummary.dailySpent)}
                    </div>
                    <div className="text-[10px] text-content-muted truncate">
                      Meta {formatBRL(dayState.financeSummary.dailyTarget)}
                    </div>
                  </div>
                  <div className="p-1.5 sm:p-2 rounded-lg bg-surface-soft border border-border-soft min-w-0">
                    <div className="text-[10px] text-content-muted truncate">Saídas</div>
                    <div className="text-[11px] sm:text-xs font-extrabold text-danger truncate">
                      {formatBRL(dayState.financeSummary.fixedOut)}
                    </div>
                  </div>
                  <div className="p-1.5 sm:p-2 rounded-lg bg-surface-soft border border-border-soft min-w-0">
                    <div className="text-[10px] text-content-muted truncate">Entradas</div>
                    <div className="text-[11px] sm:text-xs font-extrabold text-success truncate">
                      {formatBRL(dayState.financeSummary.income)}
                    </div>
                  </div>
                </div>
              </div>

              {dayState.exerciseRecords.length > 0 && (
                <div className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h2 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
                      <Dumbbell className="w-3.5 h-3.5 text-brand shrink-0" />
                      <span>Treinos do Dia (Samsung Health)</span>
                    </h2>
                    <NavLink
                      href="/saude"
                      spinnerClassName="w-3 h-3 animate-spin text-brand shrink-0"
                      className="text-[11px] font-bold text-brand hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Detalhes →</span>
                    </NavLink>
                  </div>
                  <div className="space-y-1.5">
                    {dayState.exerciseRecords.map((ex) => (
                      <div
                        key={ex.uid}
                        className="p-2 rounded-lg bg-surface-soft border border-border-soft text-xs flex items-center justify-between gap-2 min-w-0"
                      >
                        <div className="min-w-0 flex-1 break-words">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-content break-words">
                              {formatExerciseTypeLabel(ex.exerciseType)}
                            </span>
                            {(() => {
                              const cat = classifyExerciseCategory(ex.exerciseType);
                              if (cat === "cardio") {
                                return (
                                  <span className="px-1.5 py-0.2 rounded bg-info-soft border border-info-border text-info font-bold text-[10px]">
                                    Cardio
                                  </span>
                                );
                              }
                              if (cat === "gym") {
                                return (
                                  <span className="px-1.5 py-0.2 rounded bg-success-soft border border-success-border text-success font-bold text-[10px]">
                                    Academia
                                  </span>
                                );
                              }
                              return null;
                            })()}
                          </div>
                          <div className="text-[11px] text-content-muted break-words">
                            {ex.caloriesKcal != null
                              ? `${Math.round(ex.caloriesKcal)} kcal`
                              : ""}
                            {ex.distanceMeters != null && ex.distanceMeters > 0
                              ? ` • ${(ex.distanceMeters / 1000).toFixed(2)} km`
                              : ""}
                            {ex.notes ? ` • ${ex.notes}` : ""}
                          </div>
                        </div>
                        <span className="font-extrabold text-brand tabular-nums shrink-0">
                          {formatDurationHoursMinutes(ex.durationMinutes)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {dayState.readingRecords &&
                dayState.readingRecords.length > 0 && (
                  <div className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h2 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-warning shrink-0" />
                        <span>Leitura do Dia (Biblioteca)</span>
                      </h2>
                      <NavLink
                        href="/biblioteca"
                        spinnerClassName="w-3 h-3 animate-spin text-brand shrink-0"
                        className="text-[11px] font-bold text-brand hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Estante →</span>
                      </NavLink>
                    </div>
                    <div className="space-y-1.5">
                      {dayState.readingRecords.map((rd, idx) => (
                        <NavLink
                          key={`${rd.bookId}_${idx}`}
                          href={`/biblioteca/${rd.bookId}`}
                          className="p-2 rounded-lg bg-surface-soft border border-border-soft hover:border-brand text-xs flex items-center justify-between gap-2 transition-colors min-w-0"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-content truncate">
                              {rd.bookTitle}
                            </div>
                            <div className="text-[11px] text-content-muted truncate">
                              {rd.author || "Biblioteca"}
                              {rd.pageNumber != null
                                ? ` • Pág. ${rd.pageNumber}`
                                : ""}
                            </div>
                          </div>
                          {rd.pagesReadDelta > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-warning-soft text-warning text-[10px] font-bold shrink-0 tabular-nums">
                              +{rd.pagesReadDelta} pág.
                            </span>
                          )}
                        </NavLink>
                      ))}
                    </div>
                  </div>
                )}

              {dayState.dailyAlbum && (
                <DailyAlbumCard
                  album={dayState.dailyAlbum}
                  variant="compact"
                  showMusicLink
                  onAlbumUpdated={(updated) => {
                    markMutated(dayState.date);
                    setDayState((prev) =>
                      prev.date === updated.date
                        ? { ...prev, dailyAlbum: updated }
                        : prev
                    );
                  }}
                  onSynced={async () => {
                    const targetDate = activeDateRef.current;
                    try {
                      const res = await fetch(
                        `/api/bujo/day?date=${encodeURIComponent(targetDate)}`,
                        { cache: "no-store" }
                      );
                      if (res.ok) {
                        const json = (await res.json()) as {
                          ok?: boolean;
                          data?: BujoDayViewData;
                        };
                        if (
                          json.ok &&
                          json.data &&
                          activeDateRef.current === targetDate
                        ) {
                          setDayState((prev) => ({
                            ...prev,
                            dailyAlbum: json.data?.dailyAlbum ?? null,
                          }));
                        }
                      }
                    } catch {
                      // Non-blocking refresh
                    }
                  }}
                />
              )}
            </div>

            {/* Right 7 Cols: Considerações do Dia */}
            <div className="lg:col-span-7 space-y-3 min-w-0">
              <div className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <h2 className="text-xs font-extrabold text-content uppercase tracking-wider">
                      Ontem ({formatShortDate(dayState.prevDate)})
                    </h2>
                    {dayState.yesterdayNoteFromPreviousDay && (
                      <span className="px-1.5 py-0.2 rounded bg-surface-raised text-[10px] font-semibold text-content-muted">
                        Herdado automaticamente
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowYesterdayPanel((v) => !v)}
                    className="text-[11px] font-semibold text-brand hover:underline cursor-pointer shrink-0"
                  >
                    {showYesterdayPanel ? "Ocultar" : "Mostrar"}
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {showYesterdayPanel && (
                    <motion.div
                      key="yesterday-note-panel"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18, ease: "easeOut" }}
                      className="overflow-hidden"
                    >
                      <div className="p-2.5 rounded-lg bg-surface-soft border border-border-soft">
                        <MarkdownWithLinks
                          content={dayState.yesterdayNote}
                          emptyText="Nenhuma anotação registrada ontem."
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <h2 className="text-xs font-extrabold text-content uppercase tracking-wider">
                      Considerações de Hoje
                    </h2>
                    {noteDirty && (
                      <span className="px-1.5 py-0.2 rounded bg-warning-soft border border-warning-border text-[10px] font-bold text-warning shrink-0">
                        Auto-salvando...
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap max-w-full">
                    <SegmentedTabs<"write" | "preview">
                      size="sm"
                      desktopWrap={false}
                      value={notePreviewMode ? "preview" : "write"}
                      onChange={(next) => setNotePreviewMode(next === "preview")}
                      ariaLabel="Modo das considerações de hoje"
                      layoutId="bujo-note-mode-pill"
                      tabs={[
                        {
                          id: "write",
                          label: "Escrever",
                          icon: <Pencil className="w-3 h-3" />,
                        },
                        {
                          id: "preview",
                          label: "Visualizar",
                          icon: <Eye className="w-3 h-3" />,
                        },
                      ]}
                    />

                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      onClick={() => flushNoteSave(todayNote, true)}
                      className="h-7 px-2.5 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5 shrink-0" />
                      <span>Salvar</span>
                    </motion.button>
                  </div>
                </div>

                {notePreviewMode ? (
                  <div className="min-h-[260px] p-3 rounded-lg bg-surface-soft border border-border-soft">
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
                      if (todayNoteRef.current !== lastEnqueuedNoteRef.current) {
                        flushNoteSave(todayNoteRef.current, false);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (
                        (e.ctrlKey || e.metaKey) &&
                        e.key.toLowerCase() === "s"
                      ) {
                        e.preventDefault();
                        flushNoteSave(todayNote, true);
                      }
                    }}
                    placeholder="Escreva como foi o seu dia, estudos, trabalho, ideias..."
                    rows={12}
                    className="w-full p-3 rounded-lg border border-border bg-surface text-xs font-mono text-content leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand resize-y"
                  />
                )}

                {dayState.backlinks.length > 0 && (
                  <div className="pt-2 border-t border-border-soft">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-bold text-content-muted">
                        Citado por:
                      </span>
                      {dayState.backlinks.map((bl) => {
                        const targetHref =
                          bl.href ??
                          (bl.sourceType === "bujo_day"
                            ? `/bujo/${bl.sourceId}`
                            : "/bujo");
                        const displayLabel = bl.label ?? bl.sourceId;
                        const bujoDayMatch = targetHref.match(
                          /^\/bujo\/(\d{4}-\d{2}-\d{2})$/
                        );
                        const clientDayTarget =
                          bujoDayMatch && isValidIsoDate(bujoDayMatch[1])
                            ? bujoDayMatch[1]
                            : null;
                        return (
                          <Link
                            key={bl.id}
                            href={targetHref}
                            data-nav-ignore={
                              clientDayTarget ? "true" : undefined
                            }
                            onClick={(e) => {
                              if (clientDayTarget) {
                                e.preventDefault();
                                navigateToDay(clientDayTarget);
                              }
                            }}
                            className="px-2 py-0.5 rounded bg-warning-soft border border-warning-border text-warning font-semibold hover:underline max-w-full truncate"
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
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
