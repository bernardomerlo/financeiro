"use client";

import React, { useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BedDouble,
  Clock,
  Flame,
  Gauge,
  Moon,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
  X,
} from "lucide-react";
import type { HealthGoals } from "@/core/bi/config";
import { formatShortDate } from "@/lib/format";
import { formatDurationHoursMinutes } from "../health-sync";
import type { HealthAnalyticsReport } from "../analytics";

function DeltaBadge({
  value,
  suffix = "",
  invert = false,
}: {
  value: number | null;
  suffix?: string;
  invert?: boolean;
}) {
  if (value == null || Math.abs(value) < 0.05) return null;
  const good = invert ? value < 0 : value > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[10px] font-bold tabular-nums ${
        good ? "text-success" : "text-danger"
      }`}
    >
      {value > 0 ? (
        <ArrowUpRight className="w-3 h-3" />
      ) : (
        <ArrowDownRight className="w-3 h-3" />
      )}
      {value > 0 ? "+" : ""}
      {Number.isInteger(value) ? value : value.toFixed(1)}
      {suffix}
    </span>
  );
}

// ============================================================================
// Health Goals Modal (saves to settings.health_goals)
// ============================================================================

export function HealthGoalsModal({
  goals,
  isSaving,
  onClose,
  onSave,
}: {
  goals: HealthGoals;
  isSaving: boolean;
  onClose: () => void;
  onSave: (next: HealthGoals) => void;
}) {
  const [draft, setDraft] = useState<HealthGoals>(goals);

  const setNum = (key: keyof HealthGoals, val: string) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return;
    setDraft((prev) => ({ ...prev, [key]: Math.max(0, n) }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/45 backdrop-blur-[1px]">
      <div className="bg-surface w-full max-w-md rounded-2xl border border-border shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-border bg-surface-raised flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-extrabold text-content">
            <SlidersHorizontal className="w-4 h-4 text-brand" />
            <span>Metas de Saúde & Sono</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-surface text-content-muted cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave(draft);
          }}
          className="p-4 space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-bold text-content-muted">Sono Principal (min)</span>
              <input
                type="number"
                min={240}
                max={720}
                step={15}
                value={draft.sleepMinutes}
                onChange={(e) => setNum("sleepMinutes", e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-border tabular-nums"
              />
              <span className="text-[10px] text-content-muted">
                = {formatDurationHoursMinutes(draft.sleepMinutes)}/noite
              </span>
            </label>

            <label className="space-y-1">
              <span className="font-bold text-content-muted">Sleep Score Meta</span>
              <input
                type="number"
                min={40}
                max={100}
                value={draft.sleepScore}
                onChange={(e) => setNum("sleepScore", e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-border tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="font-bold text-content-muted">Horário Alvo Dormir</span>
              <input
                type="time"
                value={draft.bedtimeTarget}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, bedtimeTarget: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-border"
              />
            </label>

            <label className="space-y-1">
              <span className="font-bold text-content-muted">Dias Ativos / sem</span>
              <input
                type="number"
                min={1}
                max={7}
                value={draft.activeDaysPerWeek}
                onChange={(e) => setNum("activeDaysPerWeek", e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-border tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="font-bold text-content-muted">Musculação / sem</span>
              <input
                type="number"
                min={0}
                max={7}
                value={draft.gymPerWeek}
                onChange={(e) => setNum("gymPerWeek", e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-border tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="font-bold text-content-muted">Cardio / sem</span>
              <input
                type="number"
                min={0}
                max={7}
                value={draft.cardioPerWeek}
                onChange={(e) => setNum("cardioPerWeek", e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-border tabular-nums"
              />
            </label>

            <label className="space-y-1 col-span-2">
              <span className="font-bold text-content-muted">Vitamina / semana</span>
              <input
                type="number"
                min={0}
                max={7}
                value={draft.vitaminPerWeek}
                onChange={(e) => setNum("vitaminPerWeek", e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-border tabular-nums"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-border-soft">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 rounded-lg border border-border bg-surface font-semibold text-content-muted cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-9 px-4 rounded-lg bg-brand-bg hover:bg-brand-strong-bg text-white font-bold cursor-pointer disabled:opacity-60"
            >
              {isSaving ? "Salvando..." : "Salvar Metas"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// OVERVIEW BI STRIP: Alerts + Goal Progress + PoP + ACWR (RN-25, RN-31)
// ============================================================================

export function HealthOverviewBiStrip({
  report,
}: {
  report: HealthAnalyticsReport;
}) {
  const { current, pop, goalProgress, acwr, alerts } = report;

  const acwrBadge =
    acwr.status === "risk"
      ? "bg-danger-soft text-danger border-danger-border"
      : acwr.status === "warning"
      ? "bg-warning-soft text-warning border-warning-border"
      : acwr.status === "optimal"
      ? "bg-success-soft text-success border-success-border"
      : "bg-surface-raised text-content-muted border-border";

  return (
    <div className="space-y-3">
      {/* Preventive Alerts Strip (RN-31) */}
      {alerts.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {alerts.slice(0, 6).map((a) => (
            <div
              key={a.id}
              className={`p-3 rounded-xl border space-y-1 ${
                a.severity === "critical"
                  ? "bg-danger-soft border-danger-border"
                  : a.severity === "warning"
                  ? "bg-warning-soft border-warning-border"
                  : "bg-[#f4f8ff] border-[#bfdbfe]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-content flex items-center gap-1.5">
                  <ShieldAlert
                    className={`w-3.5 h-3.5 shrink-0 ${
                      a.severity === "critical"
                        ? "text-[#dc2626]"
                        : "text-warning"
                    }`}
                  />
                  <span>{a.title}</span>
                </span>
                {a.metric && (
                  <span className="px-1.5 py-0.5 rounded bg-surface border border-border text-[10px] font-extrabold tabular-nums shrink-0">
                    {a.metric}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-content-muted leading-snug">{a.detail}</p>
            </div>
          ))}
        </div>
      )}

      {/* Goal Progress (6 Metas) + ACWR Workload Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-8 bg-surface rounded-xl border border-border p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-content">
              <Target className="w-4 h-4 text-brand" />
              <span>
                Aderência às Metas ({report.range.label} • Fonte Única Health + BuJo)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-content-muted">
              <span>
                Sono:{" "}
                <strong className="text-content">
                  {current.avgSleepMinutes != null
                    ? formatDurationHoursMinutes(current.avgSleepMinutes)
                    : "--"}
                </strong>{" "}
                <DeltaBadge value={pop.avgSleepMinutes} suffix="m" />
              </span>
              <span>
                Score:{" "}
                <strong className="text-content">
                  {current.avgSleepScore ?? "--"}
                </strong>{" "}
                <DeltaBadge value={pop.avgSleepScore} suffix=" pts" />
              </span>
              <span>
                Treinos:{" "}
                <strong className="text-content">{current.workoutCount}</strong>{" "}
                <DeltaBadge value={pop.workoutCount} />
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {goalProgress.map((g) => (
              <div
                key={g.id}
                className="p-2.5 rounded-xl bg-surface-soft border border-border-soft space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-content">{g.label}</span>
                  <span className="font-extrabold tabular-nums text-brand">
                    {g.formattedActual}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-surface-inset overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      g.status === "met"
                        ? "bg-brand-bg"
                        : g.status === "close"
                        ? "bg-[#d97706]"
                        : g.status === "behind"
                        ? "bg-[#dc2626]"
                        : "bg-[#94a3b8]"
                    }`}
                    style={{ width: `${Math.min(100, g.pct)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-content-muted">
                  <span>Meta: {g.formattedTarget}</span>
                  <span className="font-bold tabular-nums">{g.pct}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ACWR Workload Card (RN-31) */}
        <div className="lg:col-span-4 bg-surface rounded-xl border border-border p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-content flex items-center gap-1.5">
                <Gauge className="w-4 h-4 text-info" />
                <span>Carga de Treino (ACWR)</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${acwrBadge}`}
              >
                {acwr.available && acwr.ratio != null
                  ? acwr.ratio.toFixed(2)
                  : "Coletando"}
              </span>
            </div>
            <p className="text-[11px] text-content-muted">{acwr.label}</p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft">
              <div className="text-[10px] text-content-muted">Carga Aguda (7d)</div>
              <div className="font-black text-sm tabular-nums">
                {acwr.acuteLoad7d} u.p.
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft">
              <div className="text-[10px] text-content-muted">Média Crônica (28d)</div>
              <div className="font-black text-sm tabular-nums">
                {acwr.chronicWeeklyLoad28d} u.p./sem
              </div>
            </div>
          </div>

          <div className="text-[10px] text-content-muted pt-2 border-t border-border-soft">
            Pesos RN-31: 1.4x alta (corrida/HIIT/bike) • 1.0x força/moderada • 0.5x leve (caminhada/yoga). Limiar &gt; 1,3 atenção / &gt; 1,5 risco.
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// TAB: SONO & RITMO CIRCADIANO (RN-25, RN-31)
// ============================================================================

export function HealthCircadianTab({
  report,
}: {
  report: HealthAnalyticsReport;
}) {
  const { circadian, current, goals } = report;
  const points = circadian.series;
  const maxMin = Math.max(
    goals.sleepMinutes + 90,
    ...points.map((p) => p.total24hMinutes ?? p.mainMinutes ?? 0),
    540
  );

  return (
    <div className="space-y-3">
      {/* Row 1: 4 Circadian KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Weekly Sleep Debt */}
        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-content-muted flex items-center justify-between">
            <span>Dívida de Sono (7d)</span>
            <Moon className="w-3.5 h-3.5 text-info" />
          </div>
          <div
            className={`text-xl font-black tabular-nums ${
              circadian.weeklySleepDebt.netDebtMinutes > 120
                ? "text-danger"
                : circadian.weeklySleepDebt.netDebtMinutes <= 0
                ? "text-success"
                : "text-warning"
            }`}
          >
            {circadian.weeklySleepDebt.nightsEvaluated === 0
              ? "--"
              : `${circadian.weeklySleepDebt.netDebtMinutes > 0 ? "−" : "+"}${formatDurationHoursMinutes(
                  Math.abs(circadian.weeklySleepDebt.netDebtMinutes)
                )}`}
          </div>
          <div className="text-[10.5px] text-content-muted">
            {circadian.weeklySleepDebt.nightsEvaluated} noite(s) vs meta{" "}
            {formatDurationHoursMinutes(goals.sleepMinutes)}
          </div>
        </div>

        {/* Social Jetlag (RN-31) */}
        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-content-muted flex items-center justify-between">
            <span>Social Jetlag</span>
            <Sun className="w-3.5 h-3.5 text-warning" />
          </div>
          <div
            className={`text-xl font-black tabular-nums ${
              circadian.socialJetlag.severity === "critical"
                ? "text-danger"
                : circadian.socialJetlag.severity === "warning"
                ? "text-warning"
                : "text-success"
            }`}
          >
            {circadian.socialJetlag.deltaMinutes != null
              ? formatDurationHoursMinutes(circadian.socialJetlag.deltaMinutes)
              : "--"}
          </div>
          <div className="text-[10.5px] text-content-muted">
            Úteis {circadian.socialJetlag.weekdayMidpointLabel} vs Fim sem.{" "}
            {circadian.socialJetlag.weekendMidpointLabel}
          </div>
        </div>

        {/* Regularity (Circular Mean & SD) */}
        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-content-muted flex items-center justify-between">
            <span>Regularidade Circadiana</span>
            <Clock className="w-3.5 h-3.5 text-brand" />
          </div>
          <div className="text-lg font-black text-content tabular-nums">
            {circadian.regularity.avgBedtimeLabel} →{" "}
            {circadian.regularity.avgWaketimeLabel}
          </div>
          <div className="text-[10.5px] text-content-muted">
            Desvio dormir: ±{circadian.regularity.bedtimeStdDevMinutes ?? "--"}m •
            acordar: ±{circadian.regularity.waketimeStdDevMinutes ?? "--"}m
          </div>
        </div>

        {/* Efficiency + Naps */}
        <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-content-muted flex items-center justify-between">
            <span>Eficiência & Cochilos</span>
            <BedDouble className="w-3.5 h-3.5 text-purple" />
          </div>
          <div className="text-xl font-black text-content tabular-nums">
            {circadian.efficiency.avgEfficiencyPct != null
              ? `${circadian.efficiency.avgEfficiencyPct}%`
              : "--"}
          </div>
          <div className="text-[10.5px] text-content-muted">
            {circadian.efficiency.fragmentedNightsCount} noite(s) fragmentadas •{" "}
            {current.napCount} cochilo(s) ({formatDurationHoursMinutes(current.totalNapMinutes)})
          </div>
        </div>
      </div>

      {/* Main Sleep + 24h Total + MA7/MA30 Chart (RN-25) */}
      <div className="bg-surface rounded-xl border border-border p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
              Sono Principal Consolidado + Cochilos (RN-25)
            </h3>
            <p className="text-[11px] text-content-muted">
              Blocos noturnos com intervalo ≤ 90 min consolidados • Linha tracejada = meta ({formatDurationHoursMinutes(goals.sleepMinutes)}) • Média móvel 7d em azul
            </p>
          </div>
          <div className="text-[11px] text-content-muted tabular-nums">
            Média 24h:{" "}
            <strong className="text-content">
              {current.avgTotal24hMinutes != null
                ? formatDurationHoursMinutes(current.avgTotal24hMinutes)
                : "--"}
            </strong>
          </div>
        </div>

        {points.length === 0 ? (
          <div className="py-10 text-center text-xs text-content-muted">
            Sem noites registradas no período selecionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${Math.max(520, points.length * 20)} 180`}
              className="w-full h-44 min-w-[500px]"
            >
              {(() => {
                const w = Math.max(520, points.length * 20);
                const padL = 34;
                const padR = 12;
                const padT = 14;
                const padB = 24;
                const plotW = w - padL - padR;
                const plotH = 180 - padT - padB;
                const barW = Math.max(4, Math.min(16, plotW / points.length - 3));
                const yFor = (m: number) =>
                  padT + plotH - (Math.min(maxMin, Math.max(0, m)) / maxMin) * plotH;
                const xFor = (i: number) =>
                  padL + (i + 0.5) * (plotW / points.length);

                const ma7Path = points
                  .map((p, i) =>
                    p.ma7Minutes != null ? { x: xFor(i), y: yFor(p.ma7Minutes) } : null
                  )
                  .filter((v): v is { x: number; y: number } => v != null)
                  .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                  .join(" ");

                const goalY = yFor(goals.sleepMinutes);

                return (
                  <>
                    <line
                      x1={padL}
                      x2={w - padR}
                      y1={goalY}
                      y2={goalY}
                      stroke="var(--brand)"
                      strokeDasharray="4 3"
                      strokeWidth="1.2"
                    />
                    {points.map((p, i) => {
                      const cx = xFor(i);
                      const mainH =
                        p.mainMinutes != null
                          ? padT + plotH - yFor(p.mainMinutes)
                          : 0;
                      const napH =
                        p.napMinutes > 0
                          ? (p.napMinutes / maxMin) * plotH
                          : 0;
                      const met =
                        p.mainMinutes != null && p.mainMinutes >= goals.sleepMinutes;
                      return (
                        <g key={p.date}>
                          {p.mainMinutes != null && (
                            <rect
                              x={cx - barW / 2}
                              y={padT + plotH - mainH}
                              width={barW}
                              height={Math.max(2, mainH)}
                              rx="2"
                              fill={met ? "#2d6a3e" : "#d97706"}
                              opacity={p.sleepSource === "manual" ? 0.65 : 0.9}
                            >
                              <title>
                                {`${formatShortDate(p.date)}: ${formatDurationHoursMinutes(p.mainMinutes)} principal${
                                  p.napMinutes > 0
                                    ? ` + ${formatDurationHoursMinutes(p.napMinutes)} cochilo`
                                    : ""
                                }${p.sleepScore != null ? ` (Score ${p.sleepScore})` : ""}`}
                              </title>
                            </rect>
                          )}
                          {napH > 0 && (
                            <rect
                              x={cx - barW / 2}
                              y={padT + plotH - mainH - napH}
                              width={barW}
                              height={Math.max(2, napH)}
                              rx="1.5"
                              fill="#7c3aed"
                            />
                          )}
                          {(i === 0 ||
                            i === points.length - 1 ||
                            i % Math.max(1, Math.ceil(points.length / 8)) === 0) && (
                            <text
                              x={cx}
                              y={172}
                              textAnchor="middle"
                              fontSize="9"
                              fill="var(--content-muted)"
                            >
                              {p.date.slice(8, 10)}/{p.date.slice(5, 7)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    {ma7Path && (
                      <path
                        d={ma7Path}
                        fill="none"
                        stroke="#0284c7"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                  </>
                );
              })()}
            </svg>
          </div>
        )}
      </div>

      {/* Bedtime Cutoffs & Target Impact */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-8 bg-surface rounded-xl border border-border p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
            Impacto da Hora de Dormir no Sleep Score
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {circadian.bedtimeCutoffs.map((b) => (
              <div
                key={b.key}
                className="p-3 rounded-xl bg-surface-soft border border-border-soft space-y-1"
              >
                <div className="text-xs font-extrabold text-content">
                  {b.label}
                </div>
                <div className="text-xl font-black text-brand tabular-nums">
                  {b.avgScore != null ? `${b.avgScore} pts` : "--"}
                </div>
                <div className="text-[11px] text-content-muted">
                  {b.nights} noite(s) • méd.{" "}
                  {b.avgDurationMinutes != null
                    ? formatDurationHoursMinutes(b.avgDurationMinutes)
                    : "--"}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 bg-surface rounded-xl border border-border p-4 shadow-2xs flex flex-col justify-between gap-2">
          <div className="text-xs font-extrabold uppercase tracking-wider text-content flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-brand" />
            <span>Meta de Dormir ({circadian.bedtimeTargetImpact.targetLabel})</span>
          </div>
          {circadian.bedtimeTargetImpact.scoreDelta != null ? (
            <div className="space-y-1">
              <div className="text-2xl font-black text-success tabular-nums">
                {circadian.bedtimeTargetImpact.scoreDelta >= 0 ? "+" : ""}
                {circadian.bedtimeTargetImpact.scoreDelta} pts
              </div>
              <p className="text-xs text-content-muted">
                Dormindo até {circadian.bedtimeTargetImpact.targetLabel}: score médio{" "}
                <strong>{circadian.bedtimeTargetImpact.beforeAvgScore}</strong> (
                {circadian.bedtimeTargetImpact.beforeNights} noites) vs{" "}
                <strong>{circadian.bedtimeTargetImpact.afterAvgScore}</strong> após a meta (
                {circadian.bedtimeTargetImpact.afterNights} noites).
              </p>
            </div>
          ) : (
            <p className="text-xs text-content-muted">
              Registre noites antes e depois das {circadian.bedtimeTargetImpact.targetLabel} para medir o ganho real no seu Sleep Score.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// TAB: CONSISTÊNCIA, STREAKS & CONFIABILIDADE DO SYNC
// ============================================================================

export function HealthConsistencyTab({
  report,
}: {
  report: HealthAnalyticsReport;
}) {
  const { consistency, reliability } = report;

  const streakCards = [
    { label: "Sono na Meta", stat: consistency.streaks.sleepOnGoal },
    { label: "Musculação", stat: consistency.streaks.gym },
    { label: "Cardio", stat: consistency.streaks.cardio },
    { label: "Vitamina", stat: consistency.streaks.vitamin },
    { label: "Dia Ativo", stat: consistency.streaks.activeDay },
  ];

  return (
    <div className="space-y-3">
      {/* Streaks Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {streakCards.map((s) => (
          <div
            key={s.label}
            className="bg-surface rounded-xl border border-border p-3 space-y-1"
          >
            <div className="text-[11px] font-bold text-content-muted flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-warning" />
              <span>{s.label}</span>
            </div>
            <div className="text-xl font-black text-content tabular-nums">
              {s.stat.current}d
            </div>
            <div className="text-[10.5px] text-content-muted">
              Recorde: <strong>{s.stat.best}d</strong>
            </div>
          </div>
        ))}
      </div>

      {/* Consistency Heatmap + Weekday Profile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-7 bg-surface rounded-xl border border-border p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
                Mapa de Consistência ({consistency.heatmapDays.length} dias)
              </h3>
              <p className="text-[11px] text-content-muted">
                Intensidade 0–4 (Sono na meta + Musculação + Cardio + Vitamina) •{" "}
                <strong>{consistency.perfectDaysCount}</strong> dia(s) perfeitos
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {consistency.heatmapDays.map((d) => {
              const colors = [
                "bg-[#ebedf0]",
                "bg-[#c6e48b]",
                "bg-[#7bc96f]",
                "bg-[#2e8840]",
                "bg-[#196127]",
              ];
              return (
                <div
                  key={d.date}
                  title={`${formatShortDate(d.date)} • ${d.habitsCount}/4 hábitos${
                    d.mainSleepMinutes != null
                      ? ` • Sono ${formatDurationHoursMinutes(d.mainSleepMinutes)}`
                      : ""
                  }`}
                  className={`w-5 h-5 rounded-sm ${colors[d.habitsCount] ?? colors[0]}`}
                />
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-surface rounded-xl border border-border p-4 space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-content">
            Perfil por Dia da Semana (Seg–Dom)
          </h3>
          <div className="space-y-2 text-xs">
            {consistency.weekdayProfile.map((wd) => (
              <div key={wd.weekdayIndex} className="flex items-center gap-2">
                <span className="w-8 font-bold text-content">{wd.label}</span>
                <div className="flex-1 h-2.5 rounded-full bg-surface-raised overflow-hidden">
                  <div
                    className="h-full bg-brand-bg rounded-full"
                    style={{ width: `${wd.activeRatePct ?? 0}%` }}
                  />
                </div>
                <span className="w-10 text-right font-bold tabular-nums text-brand">
                  {wd.activeRatePct ?? 0}%
                </span>
                <span className="w-16 text-right text-[10.5px] tabular-nums text-content-muted">
                  {wd.avgSleepMinutes != null
                    ? formatDurationHoursMinutes(wd.avgSleepMinutes)
                    : "--"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Sync Reliability & Coverage Diagnostics */}
      <div className="bg-surface rounded-xl border border-border p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-content flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-brand" />
            <span>Cobertura & Confiabilidade do Sync (Sensor vs Manual)</span>
          </h3>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              reliability.syncHealth.status === "critical"
                ? "bg-danger-soft text-danger border-danger-border"
                : reliability.syncHealth.status === "warning"
                ? "bg-warning-soft text-warning border-warning-border"
                : "bg-success-soft text-success border-success-border"
            }`}
          >
            {reliability.syncHealth.hoursSinceLastSync != null
              ? `Último sync há ${reliability.syncHealth.hoursSinceLastSync}h`
              : "Sem sync"}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft">
            <div className="text-[10px] text-content-muted">Cobertura de Sono</div>
            <div className="font-black text-base tabular-nums">
              {reliability.coverage.sleepCoveragePct}% ({reliability.coverage.daysWithSleep}/{reliability.coverage.totalDays}d)
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft">
            <div className="text-[10px] text-content-muted">Sensor vs Manual (Sono)</div>
            <div className="font-black text-base tabular-nums">
              {reliability.coverage.sensorSleepDays} / {reliability.coverage.manualSleepDays}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft">
            <div className="text-[10px] text-content-muted">Dias em Branco</div>
            <div className="font-black text-base tabular-nums">
              {reliability.coverage.blankSleepDays}d
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft">
            <div className="text-[10px] text-content-muted">Envios Vazios</div>
            <div className="font-black text-base tabular-nums">
              {reliability.syncHealth.emptySyncsCount}/{reliability.syncHealth.totalSyncs} ({reliability.syncHealth.emptySyncsPct}%)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
