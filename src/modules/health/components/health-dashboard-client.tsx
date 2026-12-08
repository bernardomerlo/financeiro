"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Award,
  Check,
  Clock,
  Copy,
  Dumbbell,
  Flame,
  Footprints,
  HeartPulse,
  Loader2,
  Moon,
  Pencil,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { HealthGoals } from "@/core/bi/config";
import { formatShortDate } from "@/lib/format";
import {
  classifyExerciseCategory,
  formatDurationHoursMinutes,
  formatExerciseTypeLabel,
} from "@/modules/health/health-sync";
import {
  deleteHealthExerciseAction,
  deleteHealthSleepAction,
  fetchHealthDashboardDataAction,
  saveHealthGoalsAction,
  updateHealthExerciseManualAction,
  updateHealthSleepManualAction,
  type HealthDashboardData,
  type HealthExerciseRecord,
  type HealthSleepRecord,
} from "@/modules/health/actions";
import {
  computeHealthAnalytics,
  HEALTH_PERIOD_OPTIONS,
  type HealthPeriodPreset,
} from "@/modules/health/analytics";
import {
  HealthCircadianTab,
  HealthConsistencyTab,
  HealthGoalsModal,
  HealthOverviewBiStrip,
} from "./health-bi-panels";
import { TopNavbar } from "@/core/components/top-navbar";
import { SegmentedTabs } from "@/core/components/segmented-tabs";
import {
  EASE_FLUID,
  FadeSection,
  SPRING_SNAPPY,
  StaggerGrid,
  StaggerItem,
} from "@/core/components/motion-primitives";

interface HealthDashboardClientProps {
  initialHealthData: HealthDashboardData;
}

type HealthTab =
  | "overview"
  | "circadian"
  | "consistency"
  | "sleeps"
  | "exercises"
  | "setup";

function formatLocalTime(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "--:--";
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

function formatLocalDateTime(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

function classifySleepScore(score: number | null): {
  label: string;
  badgeClass: string;
  barColor: string;
} {
  if (score == null) {
    return {
      label: "Sem Score",
      badgeClass: "bg-surface-raised text-content-muted border-border",
      barColor: "#8fa395",
    };
  }
  if (score >= 85) {
    return {
      label: "Excelente",
      badgeClass: "bg-success-soft text-success border-success-border",
      barColor: "#2d6a3e",
    };
  }
  if (score >= 70) {
    return {
      label: "Bom",
      badgeClass: "bg-info-soft text-info border-info-border",
      barColor: "#0284c7",
    };
  }
  if (score >= 55) {
    return {
      label: "Regular",
      badgeClass: "bg-warning-soft text-warning border-warning-border",
      barColor: "#d97706",
    };
  }
  return {
    label: "Baixo",
    badgeClass: "bg-danger-soft text-danger border-danger-border",
    barColor: "#e11d48",
  };
}

export function HealthDashboardClient({
  initialHealthData,
}: HealthDashboardClientProps) {
  const [healthData, setHealthData] =
    useState<HealthDashboardData>(initialHealthData);
  const [activeTab, setActiveTab] = useState<HealthTab>("overview");
  const [periodPreset, setPeriodPreset] = useState<HealthPeriodPreset>("30D");
  const [isGoalsModalOpen, setIsGoalsModalOpen] = useState(false);
  const [isSavingGoals, setIsSavingGoals] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [originUrl, setOriginUrl] = useState("");
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Inline manual edit state (protects records with isManualOverride = 1)
  const [editingSleepUid, setEditingSleepUid] = useState<string | null>(null);
  const [sleepDraft, setSleepDraft] = useState<{
    durationMinutes: string;
    sleepScore: string;
    notes: string;
  }>({ durationMinutes: "", sleepScore: "", notes: "" });

  const [editingExerciseUid, setEditingExerciseUid] = useState<string | null>(
    null
  );
  const [exerciseDraft, setExerciseDraft] = useState<{
    exerciseType: string;
    durationMinutes: string;
    caloriesKcal: string;
    notes: string;
  }>({ exerciseType: "", durationMinutes: "", caloriesKcal: "", notes: "" });

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOriginUrl(window.location.origin);
    }
  }, []);

  const endpointUrl = originUrl
    ? `${originUrl}/api/health/sync`
    : "https://<seu-dominio>/api/health/sync";

  const refreshHealthData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setIsRefreshing(true);
    try {
      const fresh = await fetchHealthDashboardDataAction();
      setHealthData(fresh);
    } catch (err) {
      console.error(err);
      toast.error("Erro ao atualizar dados de saúde.");
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const biReport = useMemo(
    () =>
      computeHealthAnalytics({
        preset: periodPreset,
        todayIso: healthData.todayIso,
        nowIso: healthData.nowIso,
        goals: healthData.goals,
        sleeps: healthData.sleeps,
        exercises: healthData.exercises,
        bujoDays: healthData.bujoDays,
        syncLogs: healthData.syncLogs,
      }),
    [healthData, periodPreset]
  );

  async function handleSaveGoals(nextGoals: HealthGoals) {
    setIsSavingGoals(true);
    try {
      const res = await saveHealthGoalsAction(nextGoals);
      if (res?.ok) {
        setHealthData((prev) => ({ ...prev, goals: res.goals }));
        setIsGoalsModalOpen(false);
        toast.success("Metas de Saúde atualizadas!");
      }
    } catch {
      toast.error("Erro ao salvar metas de saúde.");
    } finally {
      setIsSavingGoals(false);
    }
  }

  const metrics = useMemo(() => {
    const sleeps = healthData.sleeps;
    const exercises = healthData.exercises;
    const latestSleep = sleeps[0] ?? null;

    const recentSleeps7 = sleeps.slice(0, 7);
    const avgSleepMinutes7 =
      recentSleeps7.length > 0
        ? Math.round(
            recentSleeps7.reduce((acc, s) => acc + s.durationMinutes, 0) /
              recentSleeps7.length
          )
        : 0;

    const scoredSleeps = recentSleeps7.filter((s) => s.sleepScore != null);
    const avgSleepScore7 =
      scoredSleeps.length > 0
        ? Math.round(
            scoredSleeps.reduce((acc, s) => acc + (s.sleepScore ?? 0), 0) /
              scoredSleeps.length
          )
        : null;

    const totalExerciseMinutes = exercises.reduce(
      (acc, e) => acc + e.durationMinutes,
      0
    );
    const totalCalories = Math.round(
      exercises.reduce((acc, e) => acc + (e.caloriesKcal ?? 0), 0)
    );
    const totalDistanceKm = Number(
      (
        exercises.reduce((acc, e) => acc + (e.distanceMeters ?? 0), 0) / 1000
      ).toFixed(2)
    );

    const byModalityMap = new Map<
      string,
      {
        type: string;
        label: string;
        count: number;
        totalMinutes: number;
        totalCalories: number;
        totalDistanceMeters: number;
      }
    >();

    for (const ex of exercises) {
      const key = ex.exerciseType;
      const existing = byModalityMap.get(key) ?? {
        type: key,
        label: formatExerciseTypeLabel(key),
        count: 0,
        totalMinutes: 0,
        totalCalories: 0,
        totalDistanceMeters: 0,
      };
      existing.count += 1;
      existing.totalMinutes += ex.durationMinutes;
      existing.totalCalories += ex.caloriesKcal ?? 0;
      existing.totalDistanceMeters += ex.distanceMeters ?? 0;
      byModalityMap.set(key, existing);
    }

    const modalities = Array.from(byModalityMap.values()).sort(
      (a, b) => b.totalMinutes - a.totalMinutes
    );

    const lastSync = healthData.syncLogs[0] ?? null;

    return {
      latestSleep,
      avgSleepMinutes7,
      avgSleepScore7,
      totalWorkouts: exercises.length,
      totalExerciseMinutes,
      totalCalories,
      totalDistanceKm,
      modalities,
      lastSync,
    };
  }, [healthData]);

  async function handleCopy(text: string, fieldId: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(fieldId);
      toast.success("Copiado para a área de transferência.");
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      toast.error("Não foi possível copiar.");
    }
  }

  function startEditSleep(sleep: HealthSleepRecord) {
    setEditingSleepUid(sleep.uid);
    setSleepDraft({
      durationMinutes: String(sleep.durationMinutes),
      sleepScore: sleep.sleepScore != null ? String(sleep.sleepScore) : "",
      notes: sleep.notes || "",
    });
  }

  async function saveSleepEdit(uid: string) {
    const mins = Number(sleepDraft.durationMinutes);
    if (!Number.isFinite(mins) || mins < 0) {
      toast.error("Duração inválida.");
      return;
    }
    const score =
      sleepDraft.sleepScore.trim() !== ""
        ? Number(sleepDraft.sleepScore)
        : null;
    const prevSleeps = healthData.sleeps;
    const cleanMinutes = Math.max(0, Math.round(mins));
    const cleanScore =
      score != null && Number.isFinite(score)
        ? Math.min(100, Math.max(0, Math.round(score)))
        : null;
    const cleanNotes = sleepDraft.notes.trim() || null;

    setEditingSleepUid(null);
    setHealthData((prev) => ({
      ...prev,
      sleeps: prev.sleeps.map((s) =>
        s.uid === uid
          ? {
              ...s,
              durationMinutes: cleanMinutes,
              sleepScore: cleanScore,
              notes: cleanNotes,
              isManualOverride: true,
            }
          : s
      ),
    }));

    try {
      await updateHealthSleepManualAction({
        uid,
        durationMinutes: cleanMinutes,
        sleepScore: cleanScore,
        notes: cleanNotes,
      });
      toast.success("Sono atualizado e protegido contra sobrescrita.");
    } catch {
      setHealthData((prev) => ({ ...prev, sleeps: prevSleeps }));
      toast.error("Erro ao salvar alteração do sono.");
    }
  }

  function startEditExercise(ex: HealthExerciseRecord) {
    setEditingExerciseUid(ex.uid);
    setExerciseDraft({
      exerciseType: ex.exerciseType,
      durationMinutes: String(ex.durationMinutes),
      caloriesKcal: ex.caloriesKcal != null ? String(ex.caloriesKcal) : "",
      notes: ex.notes || "",
    });
  }

  async function saveExerciseEdit(uid: string) {
    const mins = Number(exerciseDraft.durationMinutes);
    if (!Number.isFinite(mins) || mins < 0) {
      toast.error("Duração inválida.");
      return;
    }
    const kcal =
      exerciseDraft.caloriesKcal.trim() !== ""
        ? Number(exerciseDraft.caloriesKcal)
        : null;
    const prevExercises = healthData.exercises;
    const cleanMinutes = Math.max(0, Math.round(mins));
    const cleanType = exerciseDraft.exerciseType.trim().toUpperCase() || "OTHER";
    const cleanCalories =
      kcal != null && Number.isFinite(kcal)
        ? Number(Math.max(0, kcal).toFixed(1))
        : null;
    const cleanNotes = exerciseDraft.notes.trim() || null;

    setEditingExerciseUid(null);
    setHealthData((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) =>
        ex.uid === uid
          ? {
              ...ex,
              exerciseType: cleanType,
              durationMinutes: cleanMinutes,
              caloriesKcal: cleanCalories,
              notes: cleanNotes,
              isManualOverride: true,
            }
          : ex
      ),
    }));

    try {
      await updateHealthExerciseManualAction({
        uid,
        exerciseType: cleanType,
        durationMinutes: cleanMinutes,
        caloriesKcal: cleanCalories,
        notes: cleanNotes,
      });
      toast.success("Exercício atualizado e protegido contra sobrescrita.");
    } catch {
      setHealthData((prev) => ({ ...prev, exercises: prevExercises }));
      toast.error("Erro ao salvar alteração do exercício.");
    }
  }

  async function handleDeleteSleep(uid: string) {
    const prevSleeps = healthData.sleeps;
    setHealthData((prev) => ({
      ...prev,
      sleeps: prev.sleeps.filter((s) => s.uid !== uid),
    }));
    try {
      await deleteHealthSleepAction(uid);
      toast.success("Registro de sono removido.");
    } catch {
      setHealthData((prev) => ({ ...prev, sleeps: prevSleeps }));
      toast.error("Erro ao remover registro.");
    }
  }

  async function handleDeleteExercise(uid: string) {
    const prevExercises = healthData.exercises;
    setHealthData((prev) => ({
      ...prev,
      exercises: prev.exercises.filter((ex) => ex.uid !== uid),
    }));
    try {
      await deleteHealthExerciseAction(uid);
      toast.success("Registro de exercício removido.");
    } catch {
      setHealthData((prev) => ({ ...prev, exercises: prevExercises }));
      toast.error("Erro ao remover exercício.");
    }
  }

  async function handleTestApiConnection() {
    setIsSendingTest(true);
    try {
      const res = await fetch("/api/health/sync", {
        method: "GET",
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        toast.success(
          `Endpoint /api/health/sync ativo! (${data.sleeps?.length ?? 0} sonos, ${data.exercises?.length ?? 0} exercícios salvos)`
        );
      } else {
        toast.error(data.error || "Falha ao validar endpoint.");
      }
    } catch {
      toast.error("Erro de conexão com /api/health/sync.");
    } finally {
      setIsSendingTest(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col bg-app text-content">
      <TopNavbar />

      <main
        id="main-content"
        className="flex-1 max-w-7xl w-full min-w-0 mx-auto px-3 py-4 pb-16 space-y-3"
      >
        {/* Header Bar */}
        <FadeSection className="bg-surface rounded-xl border border-border p-3 shadow-2xs flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-success-soft border border-success-border text-success flex items-center justify-center shrink-0">
              <HeartPulse className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="text-sm font-extrabold text-content">
                  Samsung Health • Sono & Exercícios
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-success-soft border border-success-border text-[10px] font-bold text-success shrink-0">
                  HealthSync API
                </span>
              </div>
              <p className="text-[11px] text-content-muted break-words">
                {metrics.lastSync
                  ? `Última sincronização recebida em ${formatLocalDateTime(
                      metrics.lastSync.syncedAt
                    )} (${metrics.lastSync.device})`
                  : "Aguardando primeiro envio do app Android HealthSync"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap max-w-full min-w-0">
            <SegmentedTabs<HealthTab>
              size="sm"
              desktopWrap
              value={activeTab}
              onChange={setActiveTab}
              ariaLabel="Visões de Saúde"
              layoutId="health-tab-pill"
              className="max-w-full"
              tabs={[
                { id: "overview", label: "Visão & Metas" },
                { id: "circadian", label: "Sono & Circadiano" },
                { id: "consistency", label: "Consistência & Sync" },
                {
                  id: "sleeps",
                  label: "Sono",
                  badge: healthData.sleeps.length,
                },
                {
                  id: "exercises",
                  label: "Exercícios",
                  badge: healthData.exercises.length,
                },
                { id: "setup", label: "Celular" },
              ]}
            />

            <button
              type="button"
              onClick={() => setIsGoalsModalOpen(true)}
              className="h-8 px-2.5 rounded-lg border border-brand/40 bg-success-soft hover:bg-success-soft text-xs font-bold text-success flex items-center gap-1 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              title="Configurar metas de sono e treinos"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Metas</span>
            </button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              transition={SPRING_SNAPPY}
              onClick={() => refreshHealthData(true)}
              disabled={isRefreshing}
              className="h-8 px-2.5 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised text-xs font-semibold text-content flex items-center gap-1 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              title="Atualizar dados"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-brand ${
                  isRefreshing ? "animate-spin" : ""
                }`}
              />
              <span className="hidden sm:inline">Atualizar</span>
            </motion.button>
          </div>
        </FadeSection>

        {/* BI Period Preset Strip */}
        {(activeTab === "overview" ||
          activeTab === "circadian" ||
          activeTab === "consistency") && (
          <div className="bg-surface rounded-xl border border-border px-3 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-content-muted whitespace-nowrap">Janela BI:</span>
              <div className="flex flex-wrap items-center bg-surface-raised p-0.5 rounded-lg border border-border">
                {HEALTH_PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.preset}
                    type="button"
                    onClick={() => setPeriodPreset(opt.preset)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset ${
                      periodPreset === opt.preset
                        ? "bg-surface text-content shadow-2xs"
                        : "text-content-muted hover:text-content"
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-content-muted">
                {formatShortDate(biReport.range.from)} →{" "}
                {formatShortDate(biReport.range.to)}
              </span>
            </div>
            <div className="text-[11px] text-content-muted">
              Meta sono: <strong>{formatDurationHoursMinutes(healthData.goals.sleepMinutes)}</strong> •
              Musc. <strong>{healthData.goals.gymPerWeek}x</strong> • Cardio{" "}
              <strong>{healthData.goals.cardioPerWeek}x</strong>/sem
            </div>
          </div>
        )}

        {/* KPI Cards Row */}
        <StaggerGrid className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <StaggerItem className="bg-surface rounded-xl border border-border p-3 shadow-2xs space-y-1 min-w-0">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-content-muted">
              <span className="truncate">Último Sono</span>
              <Moon className="w-3.5 h-3.5 text-brand shrink-0" />
            </div>
            <div className="text-lg font-extrabold text-content tabular-nums">
              {metrics.latestSleep
                ? formatDurationHoursMinutes(metrics.latestSleep.durationMinutes)
                : "--"}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="text-content-muted">
                {metrics.latestSleep
                  ? formatShortDate(metrics.latestSleep.date)
                  : "Sem registros"}
              </span>
              {metrics.latestSleep?.sleepScore != null && (
                <span
                  className={`px-1.5 py-0.2 rounded border text-[10px] font-bold shrink-0 ${
                    classifySleepScore(metrics.latestSleep.sleepScore)
                      .badgeClass
                  }`}
                >
                  Score {metrics.latestSleep.sleepScore}
                </span>
              )}
            </div>
          </StaggerItem>

          <StaggerItem className="bg-surface rounded-xl border border-border p-3 shadow-2xs space-y-1 min-w-0">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-content-muted">
              <span className="truncate">Média de Sono (7 noites)</span>
              <Award className="w-3.5 h-3.5 text-info shrink-0" />
            </div>
            <div className="text-lg font-extrabold text-content tabular-nums">
              {metrics.avgSleepMinutes7 > 0
                ? formatDurationHoursMinutes(metrics.avgSleepMinutes7)
                : "--"}
            </div>
            <div className="text-[11px] text-content-muted">
              {metrics.avgSleepScore7 != null
                ? `Sleep Score médio: ${metrics.avgSleepScore7}/100`
                : "Aguardando scores do Samsung Health"}
            </div>
          </StaggerItem>

          <StaggerItem className="bg-surface rounded-xl border border-border p-3 shadow-2xs space-y-1 min-w-0">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-content-muted">
              <span className="truncate">Treinos Sincronizados</span>
              <Dumbbell className="w-3.5 h-3.5 text-brand shrink-0" />
            </div>
            <div className="text-lg font-extrabold text-content tabular-nums">
              {metrics.totalWorkouts} treino(s)
            </div>
            <div className="text-[11px] text-content-muted">
              Tempo total:{" "}
              <strong className="text-content">
                {formatDurationHoursMinutes(metrics.totalExerciseMinutes)}
              </strong>
            </div>
          </StaggerItem>

          <StaggerItem className="bg-surface rounded-xl border border-border p-3 shadow-2xs space-y-1 min-w-0">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-content-muted">
              <span className="truncate">Gasto & Distância</span>
              <Flame className="w-3.5 h-3.5 text-warning shrink-0" />
            </div>
            <div className="text-lg font-extrabold text-content tabular-nums">
              {metrics.totalCalories.toLocaleString("pt-BR")} kcal
            </div>
            <div className="text-[11px] text-content-muted">
              Distância acumulada:{" "}
              <strong className="text-content">
                {metrics.totalDistanceKm.toLocaleString("pt-BR")} km
              </strong>
            </div>
          </StaggerItem>
        </StaggerGrid>

        <AnimatePresence mode="wait">
          {/* TAB 1: OVERVIEW */}
          {activeTab === "overview" && (
            <motion.div
              key="health-tab-overview"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: EASE_FLUID }}
              className="space-y-3"
            >
              <HealthOverviewBiStrip report={biReport} />

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-7 bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
                    <Moon className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span>Histórico Recente de Sono & Sleep Score</span>
                  </h2>
                  <p className="text-[11px] text-content-muted">
                    Duração e pontuação consolidada pelo Samsung Health
                  </p>
                </div>
                {healthData.sleeps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("sleeps")}
                    className="text-[11px] font-bold text-brand hover:underline cursor-pointer shrink-0"
                  >
                    Ver todos ({healthData.sleeps.length})
                  </button>
                )}
              </div>

              {healthData.sleeps.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-surface-soft p-6 text-center space-y-2">
                  <Moon className="w-5 h-5 text-content-muted mx-auto" />
                  <div className="text-xs font-bold text-content">
                    Nenhum registro de sono recebido ainda
                  </div>
                  <p className="text-[11px] text-content-muted max-w-md mx-auto break-words">
                    Configure a URL{" "}
                    <code className="px-1.5 py-0.5 rounded bg-surface border border-border font-mono text-[10px] break-all">
                      {endpointUrl}
                    </code>{" "}
                    no app Android <strong>HealthSync</strong> e toque em{" "}
                    <em>Sincronizar Agora</em>.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("setup")}
                    className="h-8 px-3 rounded-lg bg-brand-bg text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Ver Guia de Instalação no Celular</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {healthData.sleeps.slice(0, 10).map((sleep, idx) => {
                    const scoreMeta = classifySleepScore(sleep.sleepScore);
                    const durationPct = Math.min(
                      100,
                      Math.round((sleep.durationMinutes / 480) * 100)
                    );
                    return (
                      <div
                        key={sleep.uid}
                        className="p-2.5 rounded-lg border border-border-soft bg-surface-soft space-y-1.5 min-w-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                            <span className="font-bold text-content">
                              {formatShortDate(sleep.date)}
                            </span>
                            <span className="text-[11px] text-content-muted">
                              {formatLocalTime(sleep.startTime)} →{" "}
                              {formatLocalTime(sleep.endTime)}
                            </span>
                            {sleep.isManualOverride && (
                              <span
                                className="px-1.5 py-0.2 rounded bg-warning-soft border border-warning-border text-[10px] font-bold text-warning"
                                title="Editado manualmente (protegido contra sync)"
                              >
                                Manual
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${scoreMeta.badgeClass}`}
                            >
                              {sleep.sleepScore != null
                                ? `Score ${sleep.sleepScore} • ${scoreMeta.label}`
                                : "Sem Score"}
                            </span>
                            <span className="font-extrabold text-content tabular-nums">
                              {formatDurationHoursMinutes(sleep.durationMinutes)}
                            </span>
                          </div>
                        </div>

                        {sleep.notes && (
                          <div className="text-[11px] text-content-muted break-words">
                            {sleep.notes}
                          </div>
                        )}

                        <div className="w-full h-1.5 rounded-full bg-surface-inset overflow-hidden">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: durationPct / 100 }}
                            transition={{
                              duration: 0.45,
                              ease: EASE_FLUID,
                              delay: Math.min(idx * 0.03, 0.25),
                            }}
                            style={{
                              transformOrigin: "left center",
                              backgroundColor: scoreMeta.barColor,
                            }}
                            className="h-full w-full rounded-full"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-3 min-w-0">
              <div className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span>Modalidades de Exercício</span>
                  </h2>
                  {healthData.exercises.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("exercises")}
                      className="text-[11px] font-bold text-brand hover:underline cursor-pointer shrink-0"
                    >
                      Ver todos ({healthData.exercises.length})
                    </button>
                  )}
                </div>

                {metrics.modalities.length === 0 ? (
                  <div className="text-xs text-content-muted py-4 text-center">
                    Nenhum exercício sincronizado ainda.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {metrics.modalities.map((mod) => (
                      <div
                        key={mod.type}
                        className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-surface-soft border border-border-soft text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-content break-words">
                            {mod.label}
                          </div>
                          <div className="text-[11px] text-content-muted">
                            {mod.count} sessão(ões) •{" "}
                            {Math.round(mod.totalCalories)} kcal
                            {mod.totalDistanceMeters > 0
                              ? ` • ${(mod.totalDistanceMeters / 1000).toFixed(
                                  2
                                )} km`
                              : ""}
                          </div>
                        </div>
                        <span className="font-extrabold text-brand tabular-nums shrink-0">
                          {formatDurationHoursMinutes(mod.totalMinutes)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2 min-w-0">
                <h2 className="text-xs font-extrabold text-content uppercase tracking-wider flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-brand shrink-0" />
                  <span>Últimos Envios do Celular</span>
                </h2>

                {healthData.syncLogs.length === 0 ? (
                  <div className="text-xs text-content-muted py-2 break-words">
                    Nenhum lote recebido em{" "}
                    <code className="font-mono text-[11px] break-all">
                      /api/health/sync
                    </code>
                    .
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {healthData.syncLogs.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] p-2 rounded-lg bg-surface-soft border border-border-soft"
                      >
                        <span className="font-semibold text-content">
                          {formatLocalDateTime(log.syncedAt)}
                        </span>
                        <span className="text-content-muted">
                          +{log.sleepsUpserted} sono(s) • +
                          {log.exercisesUpserted} treino(s)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            </div>
            </motion.div>
          )}

          {/* TAB 1B: CIRCADIAN & SLEEP BI (RN-25, RN-31) */}
          {activeTab === "circadian" && (
            <motion.div
              key="health-tab-circadian"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: EASE_FLUID }}
            >
              <HealthCircadianTab report={biReport} />
            </motion.div>
          )}

          {/* TAB 1C: CONSISTENCY, STREAKS & SYNC RELIABILITY */}
          {activeTab === "consistency" && (
            <motion.div
              key="health-tab-consistency"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: EASE_FLUID }}
            >
              <HealthConsistencyTab report={biReport} />
            </motion.div>
          )}

        {/* TAB 2: SLEEPS LIST (with inline manual override & notes) */}
        {activeTab === "sleeps" && (
          <motion.div
            key="health-tab-sleeps"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_FLUID }}
            className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2.5 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-extrabold text-content uppercase tracking-wider">
                Todos os Registros de Sono ({healthData.sleeps.length})
              </h2>
              <span className="text-[11px] text-content-muted flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-brand shrink-0" />
                <span>
                  Edições manuais ficam protegidas contra sobrescrita no próximo
                  sync
                </span>
              </span>
            </div>
            {healthData.sleeps.length === 0 ? (
              <div className="text-xs text-content-muted py-6 text-center">
                Nenhum registro de sono sincronizado.
              </div>
            ) : (
              <div className="divide-y divide-[#e4ebe6]">
                {healthData.sleeps.map((sleep) => {
                  const scoreMeta = classifySleepScore(sleep.sleepScore);
                  const isEditing = editingSleepUid === sleep.uid;
                  return (
                    <div key={sleep.uid} className="py-2.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-start sm:items-center justify-between gap-2">
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-bold text-content">
                              {formatShortDate(sleep.date)}
                            </span>
                            <span className="text-content-muted">
                              Dormiu {formatLocalTime(sleep.startTime)} • Acordou{" "}
                              {formatLocalTime(sleep.endTime)}
                            </span>
                            {sleep.isManualOverride && (
                              <span className="px-1.5 py-0.2 rounded bg-warning-soft border border-warning-border text-[10px] font-bold text-warning">
                                Editado manualmente
                              </span>
                            )}
                          </div>
                          {sleep.notes && !isEditing && (
                            <div className="text-[11px] text-content-muted break-words">
                              {sleep.notes}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-bold ${scoreMeta.badgeClass}`}
                          >
                            {sleep.sleepScore != null
                              ? `Score ${sleep.sleepScore}`
                              : "Sem Score"}
                          </span>
                          <span className="font-extrabold text-content tabular-nums">
                            {formatDurationHoursMinutes(sleep.durationMinutes)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              isEditing
                                ? setEditingSleepUid(null)
                                : startEditSleep(sleep)
                            }
                            className="p-1.5 rounded-lg text-content-muted hover:text-content hover:bg-surface-raised cursor-pointer"
                            title="Editar manualmente / Anotar"
                          >
                            {isEditing ? (
                              <X className="w-3.5 h-3.5" />
                            ) : (
                              <Pencil className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSleep(sleep.uid)}
                            className="p-1.5 rounded-lg text-content-muted hover:text-danger hover:bg-danger-soft cursor-pointer"
                            title="Excluir registro de sono"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="p-2.5 rounded-lg bg-surface-soft border border-brand grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input
                            type="number"
                            value={sleepDraft.durationMinutes}
                            onChange={(e) =>
                              setSleepDraft((p) => ({
                                ...p,
                                durationMinutes: e.target.value,
                              }))
                            }
                            placeholder="Minutos"
                            className="w-full min-w-0 h-8 px-2 rounded border border-border bg-surface text-xs"
                          />
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={sleepDraft.sleepScore}
                            onChange={(e) =>
                              setSleepDraft((p) => ({
                                ...p,
                                sleepScore: e.target.value,
                              }))
                            }
                            placeholder="Sleep Score (0-100)"
                            className="w-full min-w-0 h-8 px-2 rounded border border-border bg-surface text-xs"
                          />
                          <input
                            type="text"
                            value={sleepDraft.notes}
                            onChange={(e) =>
                              setSleepDraft((p) => ({
                                ...p,
                                notes: e.target.value,
                              }))
                            }
                            placeholder="Observações do sono..."
                            className="w-full min-w-0 h-8 px-2 rounded border border-border bg-surface text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => saveSleepEdit(sleep.uid)}
                            className="h-8 px-3 rounded bg-brand-bg text-white font-bold text-xs cursor-pointer"
                          >
                            Salvar Override
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}

        {/* TAB 3: EXERCISES LIST (with inline manual override & notes) */}
        {activeTab === "exercises" && (
          <motion.div
            key="health-tab-exercises"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_FLUID }}
            className="bg-surface rounded-xl border border-border p-3.5 shadow-2xs space-y-2.5 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-extrabold text-content uppercase tracking-wider">
                Todos os Exercícios Sincronizados ({healthData.exercises.length})
              </h2>
              <span className="text-[11px] text-content-muted flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-brand shrink-0" />
                <span>Anotações e edições manuais protegidas</span>
              </span>
            </div>
            {healthData.exercises.length === 0 ? (
              <div className="text-xs text-content-muted py-6 text-center">
                Nenhum registro de exercício sincronizado.
              </div>
            ) : (
              <div className="divide-y divide-[#e4ebe6]">
                {healthData.exercises.map((ex) => {
                  const isEditing = editingExerciseUid === ex.uid;
                  return (
                    <div key={ex.uid} className="py-2.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-start sm:items-center justify-between gap-2">
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-success-soft border border-success-border text-success font-bold text-[11px]">
                              {formatExerciseTypeLabel(ex.exerciseType)}
                            </span>
                            {(() => {
                              const cat = classifyExerciseCategory(ex.exerciseType);
                              if (cat === "cardio") {
                                return (
                                  <span className="px-1.5 py-0.5 rounded bg-info-soft border border-info-border text-info font-bold text-[10px]">
                                    Cardio
                                  </span>
                                );
                              }
                              if (cat === "gym") {
                                return (
                                  <span className="px-1.5 py-0.5 rounded bg-surface-raised border border-border text-brand font-bold text-[10px]">
                                    Musculação
                                  </span>
                                );
                              }
                              return null;
                            })()}
                            <span className="font-bold text-content">
                              {formatShortDate(ex.date)}
                            </span>
                            <span className="text-content-muted">
                              {formatLocalTime(ex.startTime)} →{" "}
                              {formatLocalTime(ex.endTime)}
                            </span>
                            {ex.isManualOverride && (
                              <span className="px-1.5 py-0.2 rounded bg-warning-soft border border-warning-border text-[10px] font-bold text-warning">
                                Editado manualmente
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-content-muted flex flex-wrap items-center gap-3">
                            {ex.caloriesKcal != null && (
                              <span className="inline-flex items-center gap-1">
                                <Flame className="w-3 h-3 text-warning" />
                                {Math.round(ex.caloriesKcal)} kcal
                              </span>
                            )}
                            {ex.distanceMeters != null &&
                              ex.distanceMeters > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <Footprints className="w-3 h-3 text-brand" />
                                  {(ex.distanceMeters / 1000).toFixed(2)} km
                                </span>
                              )}
                          </div>
                          {ex.notes && !isEditing && (
                            <div className="text-[11px] text-content-muted pt-0.5 break-words">
                              {ex.notes}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                          <span className="font-extrabold text-content tabular-nums">
                            {formatDurationHoursMinutes(ex.durationMinutes)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              isEditing
                                ? setEditingExerciseUid(null)
                                : startEditExercise(ex)
                            }
                            className="p-1.5 rounded-lg text-content-muted hover:text-content hover:bg-surface-raised cursor-pointer"
                            title="Editar / Anotar treino"
                          >
                            {isEditing ? (
                              <X className="w-3.5 h-3.5" />
                            ) : (
                              <Pencil className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExercise(ex.uid)}
                            className="p-1.5 rounded-lg text-content-muted hover:text-danger hover:bg-danger-soft cursor-pointer"
                            title="Excluir exercício"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <div className="p-2.5 rounded-lg bg-surface-soft border border-brand grid grid-cols-1 sm:grid-cols-5 gap-2">
                          <input
                            type="text"
                            value={exerciseDraft.exerciseType}
                            onChange={(e) =>
                              setExerciseDraft((p) => ({
                                ...p,
                                exerciseType: e.target.value,
                              }))
                            }
                            placeholder="Tipo (ex: WEIGHT_MACHINE)"
                            className="w-full min-w-0 h-8 px-2 rounded border border-border bg-surface text-xs"
                          />
                          <input
                            type="number"
                            value={exerciseDraft.durationMinutes}
                            onChange={(e) =>
                              setExerciseDraft((p) => ({
                                ...p,
                                durationMinutes: e.target.value,
                              }))
                            }
                            placeholder="Minutos"
                            className="w-full min-w-0 h-8 px-2 rounded border border-border bg-surface text-xs"
                          />
                          <input
                            type="number"
                            value={exerciseDraft.caloriesKcal}
                            onChange={(e) =>
                              setExerciseDraft((p) => ({
                                ...p,
                                caloriesKcal: e.target.value,
                              }))
                            }
                            placeholder="Kcal"
                            className="w-full min-w-0 h-8 px-2 rounded border border-border bg-surface text-xs"
                          />
                          <input
                            type="text"
                            value={exerciseDraft.notes}
                            onChange={(e) =>
                              setExerciseDraft((p) => ({
                                ...p,
                                notes: e.target.value,
                              }))
                            }
                            placeholder="Notas (ex: Treino A - Peito/Tríceps)"
                            className="w-full min-w-0 h-8 px-2 rounded border border-border bg-surface text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => saveExerciseEdit(ex.uid)}
                            className="h-8 px-3 rounded bg-brand-bg text-white font-bold text-xs cursor-pointer"
                          >
                            Salvar Override
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}

        {/* TAB 4: ANDROID APP SETUP & CONFIGURATION */}
        {activeTab === "setup" && (
          <motion.div
            key="health-tab-setup"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_FLUID }}
            className="bg-surface rounded-xl border border-border p-4 shadow-2xs space-y-4 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-soft pb-3">
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-content flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-brand shrink-0" />
                  <span className="break-words">
                    Configuração do App Android (automacao_samsung_health /
                    HealthSync)
                  </span>
                </h2>
                <p className="text-xs text-content-muted break-words">
                  Contrato validado com o repositório{" "}
                  <code className="font-mono text-[11px] break-all">
                    bernardomerlo/automacao_samsung_health
                  </code>
                </p>
              </div>

              <button
                type="button"
                onClick={handleTestApiConnection}
                disabled={isSendingTest}
                className="h-8 px-3 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {isSendingTest ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Testar Endpoint Agora</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-surface-soft border border-border space-y-1.5 min-w-0">
                <div className="text-xs font-bold text-content">
                  1. URL do Endpoint (campo &quot;URL do endpoint (POST)&quot; no
                  app)
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <input
                    type="text"
                    readOnly
                    value={endpointUrl}
                    className="flex-1 min-w-0 w-full h-8 px-2.5 rounded-lg border border-border bg-surface font-mono text-xs text-content"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(endpointUrl, "url")}
                    className="h-8 px-2.5 rounded-lg bg-brand-bg text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedField === "url" ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copiar</span>
                  </button>
                </div>
                <p className="text-[11px] text-content-muted break-words">
                  Aceita{" "}
                  <code className="font-mono break-all">
                    POST /api/health/sync
                  </code>{" "}
                  (ou{" "}
                  <code className="font-mono break-all">POST /api/health</code>)
                  com o{" "}
                  <code className="font-mono break-all">SyncBatchPayload</code>.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-surface-soft border border-border space-y-1.5 min-w-0">
                <div className="text-xs font-bold text-content">
                  2. Header de Autorização (campo &quot;Header de autorização&quot;
                  no app)
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <input
                    type="text"
                    readOnly
                    value="Bearer <SUA_SENHA_OU_WEBHOOK_SECRET>"
                    className="flex-1 min-w-0 w-full h-8 px-2.5 rounded-lg border border-border bg-surface font-mono text-xs text-content"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy("Bearer ", "auth")}
                    className="h-8 px-2.5 rounded-lg border border-border bg-surface text-xs font-bold text-content flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedField === "auth" ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copiar Prefixo</span>
                  </button>
                </div>
                <p className="text-[11px] text-content-muted break-words">
                  Você pode informar{" "}
                  <code className="font-mono break-all">Bearer SUA_SENHA</code>,{" "}
                  <code className="font-mono break-all">
                    x-api-key: SUA_SENHA
                  </code>{" "}
                  ou sua senha diretamente.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-border-soft bg-surface-soft space-y-1.5 min-w-0">
                <div className="font-extrabold text-content flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-brand shrink-0" />
                  <span>A. Ativar Modo Desenvolvedor no Samsung Health</span>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-content-muted">
                  <li>
                    Abra o app <strong>Samsung Health</strong> no celular.
                  </li>
                  <li>
                    Toque em <strong>Menu (⋮) → Configurações → Sobre o Samsung Health</strong>.
                  </li>
                  <li>
                    Toque <strong>10 vezes seguidas</strong> no número da versão
                    até aparecer <em>&quot;Developer Mode&quot;</em>.
                  </li>
                </ol>
              </div>

              <div className="p-3 rounded-xl border border-border-soft bg-surface-soft space-y-1.5 min-w-0">
                <div className="font-extrabold text-content flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-brand shrink-0" />
                  <span>B. Conceder Permissões no HealthSync</span>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-content-muted">
                  <li>
                    Abra o app <strong>HealthSync</strong> instalado no celular.
                  </li>
                  <li>
                    Toque em <strong>&quot;Pedir Permissões Samsung Health&quot;</strong> e
                    autorize a leitura de <strong>Sono</strong> e{" "}
                    <strong>Exercícios</strong>.
                  </li>
                  <li>
                    Cole a URL acima, ative o switch de{" "}
                    <strong>Sync Periódico (1h)</strong> e toque em{" "}
                    <strong>&quot;Sincronizar Agora&quot;</strong>.
                  </li>
                </ol>
              </div>

              <div className="p-3 rounded-xl border border-border-soft bg-surface-soft space-y-1.5 min-w-0">
                <div className="font-extrabold text-content flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-brand shrink-0" />
                  <span>C. Bateria Irrestrita na One UI</span>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-content-muted">
                  <li>
                    No Android, abra{" "}
                    <strong>Configurações → Aplicativos → HealthSync</strong>.
                  </li>
                  <li>
                    Toque em <strong>Bateria</strong> e selecione{" "}
                    <strong>Irrestrito (Unrestricted)</strong>.
                  </li>
                  <li>
                    Isso garante que a One UI não suspenda o{" "}
                    <code className="font-mono break-all">WorkManager</code> em
                    segundo plano.
                  </li>
                </ol>
              </div>
            </div>
          </motion.div>
        )}
        </AnimatePresence>
      </main>

      {isGoalsModalOpen && (
        <HealthGoalsModal
          goals={healthData.goals}
          isSaving={isSavingGoals}
          onClose={() => setIsGoalsModalOpen(false)}
          onSave={handleSaveGoals}
        />
      )}
    </div>
  );
}
