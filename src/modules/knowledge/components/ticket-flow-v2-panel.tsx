"use client";

import React, { useMemo, useState, useTransition } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  GitBranch,
  Hourglass,
  Info,
  Layers,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import type { TicketSlaConfig } from "@/core/bi/config";
import type { DayMode } from "@/core/bi/period";
import { NavLink } from "@/core/components/nav-link";
import { saveTicketSlaAction } from "../actions";
import {
  computeTicketFlowV2,
  type FlowPeriodPreset,
} from "../flow-analytics";
import { TICKET_STAGES, type EnrichedTicket } from "../ticket-lifecycle";

const PERIOD_OPTIONS: Array<{ id: FlowPeriodPreset; label: string }> = [
  { id: "30D", label: "30D" },
  { id: "90D", label: "90D" },
  { id: "MONTH", label: "Mês" },
  { id: "QUARTER", label: "Trim." },
  { id: "YTD", label: "YTD" },
  { id: "ALL", label: "Tudo" },
];

export function TicketFlowV2Panel({
  tickets,
  todayIso,
  initialSlaConfig,
}: {
  tickets: EnrichedTicket[];
  todayIso: string;
  initialSlaConfig?: TicketSlaConfig;
}) {
  const [dayMode, setDayMode] = useState<DayMode>("business");
  const [period, setPeriod] = useState<FlowPeriodPreset>("ALL");
  const [slaConfig, setSlaConfig] = useState<TicketSlaConfig | undefined>(
    initialSlaConfig
  );
  const [showSlaEditor, setShowSlaEditor] = useState(false);
  const [isSavingSla, startSaveSla] = useTransition();

  const report = useMemo(
    () =>
      computeTicketFlowV2(tickets, {
        todayIso,
        dayMode,
        period,
        slaConfig,
      }),
    [tickets, todayIso, dayMode, period, slaConfig]
  );

  const [slaDraft, setSlaDraft] = useState<TicketSlaConfig>(report.slaConfig);

  const unitSuffix = dayMode === "business" ? "du" : "dc";

  const handleSaveSla = (e: React.FormEvent) => {
    e.preventDefault();
    startSaveSla(async () => {
      try {
        const res = await saveTicketSlaAction(slaDraft);
        if (res?.ok) {
          setSlaConfig(res.sla);
          setSlaDraft(res.sla);
          setShowSlaEditor(false);
          toast.success("SLAs de chamados atualizados!");
        }
      } catch {
        toast.error("Erro ao salvar SLAs.");
      }
    });
  };

  const maxMonthly = Math.max(
    ...report.monthlyFlow.map((m) => Math.max(m.entries, m.throughput)),
    1
  );

  return (
    <div className="space-y-4">
      {/* Controls Bar: Business/Calendar Toggle + Period + SLA Editor */}
      <div className="bg-white rounded-2xl border border-[#cfd8d2] p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold text-[#141f17] flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-[#2d6a3e]" />
            <span>Flow & Métricas 2.0 (RN-29)</span>
          </span>
          <div className="flex items-center bg-[#eff3f0] p-0.5 rounded-lg border border-[#d5ded8] text-[11px] font-bold">
            {PERIOD_OPTIONS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-2 py-1 rounded-md cursor-pointer ${
                  period === p.id
                    ? "bg-white text-[#141f17] shadow-2xs"
                    : "text-[#526657]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-[#eff3f0] p-0.5 rounded-lg border border-[#d5ded8] text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setDayMode("business")}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                dayMode === "business"
                  ? "bg-white text-[#141f17] shadow-2xs"
                  : "text-[#526657]"
              }`}
            >
              Dias Úteis (Seg–Sex)
            </button>
            <button
              type="button"
              onClick={() => setDayMode("calendar")}
              className={`px-2.5 py-1 rounded-md cursor-pointer ${
                dayMode === "calendar"
                  ? "bg-white text-[#141f17] shadow-2xs"
                  : "text-[#526657]"
              }`}
            >
              Dias Corridos
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setSlaDraft(report.slaConfig);
              setShowSlaEditor((v) => !v);
            }}
            className="h-8 px-2.5 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-xs font-bold text-[#141f17] flex items-center gap-1 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#2d6a3e]" />
            <span>SLAs</span>
          </button>
        </div>
      </div>

      {/* Inline SLA Editor */}
      {showSlaEditor && (
        <form
          onSubmit={handleSaveSla}
          className="bg-white rounded-2xl border border-[#2d6a3e]/40 p-4 shadow-2xs space-y-3 text-xs"
        >
          <div className="font-extrabold text-[#141f17]">
            Configurar Limites de SLA (em dias úteis) & Esquecimento
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {(
              [
                { key: "todo", label: "To Do (du)" },
                { key: "dev", label: "Dev (du)" },
                { key: "hom", label: "Hom (du)" },
                { key: "bgParentDev", label: "BG Pai Dev (du)" },
                { key: "forgottenCalendarDays", label: "Esquecido (dc)" },
              ] as const
            ).map((f) => (
              <label key={f.key} className="space-y-1">
                <span className="font-bold text-[#526657]">{f.label}</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={slaDraft[f.key]}
                  onChange={(e) =>
                    setSlaDraft((prev) => ({
                      ...prev,
                      [f.key]: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="w-full h-8 px-2 rounded-lg border border-[#cfd8d2] tabular-nums"
                />
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSlaEditor(false)}
              className="h-8 px-3 rounded-lg border border-[#cfd8d2] bg-white font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSavingSla}
              className="h-8 px-3 rounded-lg bg-[#2d6a3e] text-white font-bold cursor-pointer disabled:opacity-60"
            >
              {isSavingSla ? "Salvando..." : "Salvar SLAs"}
            </button>
          </div>
        </form>
      )}

      {/* # History Coverage Note (RN-29) */}
      {report.flowEfficiency.hasLegacyWithoutHistory && (
        <div className="px-3.5 py-2 rounded-xl bg-[#f8faf8] border border-[#d5ded8] text-[11px] text-[#526657] flex items-center gap-2">
          <Info className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />
          <span>
            <strong>Cobertura de # History:</strong> {report.flowEfficiency.coverageLabel}.{" "}
            Chamados sem seção <code># History</code> ficam de fora do Cycle Time e Eficiência de Fluxo para evitar distorção.
          </span>
        </div>
      )}

      {/* Row 1: Core Flow KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="bg-white rounded-2xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <Hourglass className="w-3.5 h-3.5 text-[#7c3aed]" />
            <span>Lead Time P50 / P85</span>
          </div>
          <div className="text-lg font-black text-[#141f17] tabular-nums">
            {report.leadTime.medianP50 != null
              ? `${report.leadTime.medianP50}${unitSuffix}`
              : "--"}{" "}
            <span className="text-xs font-bold text-[#526657]">
              / {report.leadTime.p85 != null ? `${report.leadTime.p85}${unitSuffix}` : "--"}
            </span>
          </div>
          <div className="text-[10px] text-[#526657]">
            n = {report.leadTime.sampleCount} concluídos
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#0284c7]" />
            <span>Cycle Time P50 / P85</span>
          </div>
          <div className="text-lg font-black text-[#141f17] tabular-nums">
            {report.cycleTime.medianP50 != null
              ? `${report.cycleTime.medianP50}${unitSuffix}`
              : "--"}{" "}
            <span className="text-xs font-bold text-[#526657]">
              / {report.cycleTime.p85 != null ? `${report.cycleTime.p85}${unitSuffix}` : "--"}
            </span>
          </div>
          <div className="text-[10px] text-[#526657]">
            Dev+Hom ({report.flowEfficiency.coveredCompletedCount} c/ History)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-[#2d6a3e]" />
            <span>Eficiência de Fluxo</span>
          </div>
          <div className="text-lg font-black text-[#2d6a3e] tabular-nums">
            {report.flowEfficiency.pct != null ? `${report.flowEfficiency.pct}%` : "--"}
          </div>
          <div className="text-[10px] text-[#526657]">
            Dev / Lead ({report.flowEfficiency.coveredAllCount}/{report.flowEfficiency.totalAllCount})
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-[#0284c7]" />
            <span>Dev WIP Paralelo</span>
          </div>
          <div
            className={`text-lg font-black tabular-nums ${
              report.devWip.devWipHighAlert ? "text-[#d97706]" : "text-[#141f17]"
            }`}
          >
            {report.devWip.currentDevWip} agora
          </div>
          <div className="text-[10px] text-[#526657]">
            Pico: {report.devWip.maxConcurrentDevWip} • Méd: {report.devWip.avgConcurrentDevWip}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5 text-[#dc2626]" />
            <span>SLA / Esquecidos</span>
          </div>
          <div
            className={`text-lg font-black tabular-nums ${
              report.summary.slaBreachedCount > 0 || report.summary.forgottenCount > 0
                ? "text-[#9e1c1c]"
                : "text-[#1b5e20]"
            }`}
          >
            {report.summary.slaBreachedCount} / {report.summary.forgottenCount}
          </div>
          <div className="text-[10px] text-[#526657]">
            {report.summary.openTickets} abertos no período
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#cfd8d2] p-3.5 space-y-1">
          <div className="text-[11px] font-bold text-[#526657] flex items-center gap-1">
            <RotateCcw className="w-3.5 h-3.5 text-[#d97706]" />
            <span>Retrabalho / Pós-Prod</span>
          </div>
          <div className="text-lg font-black text-[#141f17] tabular-nums">
            {report.reworkAnatomy.commonReworkCount}{" "}
            <span className="text-xs font-bold text-[#dc2626]">
              / {report.reworkAnatomy.postProdRegressionCount} crít.
            </span>
          </div>
          <div className="text-[10px] text-[#526657]">
            {report.reworkAnatomy.totalLostDays}
            {unitSuffix} perdidos ({report.reworkAnatomy.reworkRatePct}%)
          </div>
        </div>
      </div>

      {/* Row 2: Stage Flow P50/P85 vs SLA + Monthly Throughput vs Entries */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
            Tempo por Estágio (P50 / P85 vs SLA)
          </h3>
          <div className="space-y-3">
            {report.stageMetrics.map((s) => {
              const p50 = s.medianP50 ?? 0;
              const p85 = s.p85 ?? 0;
              const overSla = p50 > s.slaLimitDays;
              const scaleMax = Math.max(s.slaLimitDays * 1.5, p85, 5);
              return (
                <div key={s.stage} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      <span>{s.label}</span>
                      <span className="text-[10px] font-normal text-[#526657]">
                        (SLA ≤ {s.slaLimitDays}{unitSuffix})
                      </span>
                    </span>
                    <span
                      className={`font-extrabold tabular-nums ${
                        overSla ? "text-[#9e1c1c]" : "text-[#141f17]"
                      }`}
                    >
                      P50: {s.medianP50 ?? "—"}{unitSuffix} • P85: {s.p85 ?? "—"}{unitSuffix}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#eff3f0] overflow-hidden relative">
                    <div
                      className="h-full rounded-full opacity-35 absolute left-0 top-0"
                      style={{
                        width: `${Math.min(100, (p85 / scaleMax) * 100)}%`,
                        backgroundColor: s.color,
                      }}
                    />
                    <div
                      className="h-full rounded-full relative"
                      style={{
                        width: `${Math.min(100, (p50 / scaleMax) * 100)}%`,
                        backgroundColor: s.color,
                      }}
                    />
                    <span
                      className="absolute top-0 bottom-0 w-0.5 bg-[#141f17]/50"
                      style={{
                        left: `${Math.min(100, (s.slaLimitDays / scaleMax) * 100)}%`,
                      }}
                      title={`Limite SLA: ${s.slaLimitDays}${unitSuffix}`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-[#2d6a3e]" />
              <span>Entradas vs Entregas Mensais (Throughput)</span>
            </h3>
            <div className="flex items-center gap-3 text-[10.5px] text-[#526657]">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#94a3b8]" /> Entradas
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#2d6a3e]" /> Entregas
              </span>
            </div>
          </div>

          {report.monthlyFlow.length === 0 ? (
            <p className="text-xs text-[#526657] py-6 text-center">
              Sem histórico mensal no período.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <div className="flex items-end gap-2 h-36 min-w-[420px] pt-2">
                {report.monthlyFlow.slice(-12).map((m) => (
                  <div
                    key={m.month}
                    className="flex-1 flex flex-col items-center justify-end h-full gap-1"
                    title={`${m.label}: ${m.entries} entrada(s) • ${m.throughput} entrega(s) • Saldo fila: ${m.netFlow >= 0 ? "+" : ""}${m.netFlow}`}
                  >
                    <div className="w-full flex-1 flex items-end justify-center gap-1">
                      <div
                        className="w-2.5 rounded-t bg-[#94a3b8]"
                        style={{
                          height: `${Math.max(m.entries > 0 ? 6 : 0, Math.round((m.entries / maxMonthly) * 100))}%`,
                        }}
                      />
                      <div
                        className="w-2.5 rounded-t bg-[#2d6a3e]"
                        style={{
                          height: `${Math.max(m.throughput > 0 ? 6 : 0, Math.round((m.throughput / maxMonthly) * 100))}%`,
                        }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-[#37473b]">
                      {m.label}
                    </span>
                    <span
                      className={`text-[9px] font-bold tabular-nums ${
                        m.netFlow > 0 ? "text-[#9e1c1c]" : "text-[#1b5e20]"
                      }`}
                    >
                      {m.netFlow > 0 ? `+${m.netFlow}` : m.netFlow}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Aging WIP & SLA Radar + Rework Anatomy (Common vs Post-Prod Regression) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
              Radar Aging WIP & SLA ({report.agingWip.length} abertos)
            </h3>
            {report.forgottenTickets.length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#ffebee] border border-[#ef9a9a] text-[10px] font-bold text-[#9e1c1c]">
                {report.forgottenTickets.length} esquecido(s) &gt; {report.slaConfig.forgottenCalendarDays}d
              </span>
            )}
          </div>

          {report.agingWip.length === 0 ? (
            <p className="text-xs text-[#526657] py-4">
              Nenhum chamado em aberto no filtro atual.
            </p>
          ) : (
            <div className="divide-y divide-[#eef2ef] max-h-80 overflow-y-auto pr-1">
              {report.agingWip.map((item) => (
                <NavLink
                  key={item.ticketId}
                  href={`/notas/${item.slug}`}
                  className="py-2 flex items-center justify-between gap-2 text-xs hover:bg-[#f8faf8] px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[#141f17] truncate flex items-center gap-1.5">
                      <span>{item.title}</span>
                      {item.isForgotten && (
                        <span className="px-1.5 py-0.2 rounded bg-[#ffebee] text-[#9e1c1c] text-[9.5px] font-extrabold shrink-0">
                          Esquecido ({item.daysSinceUpdatedCalendar}d)
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-[#526657]">
                      {item.systemLabel} • {TICKET_STAGES[item.stage].shortLabel} desde{" "}
                      {item.stageEnteredDate}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                        item.slaStatus === "breached"
                          ? "bg-[#ffebee] text-[#9e1c1c] border-[#ef9a9a]"
                          : item.slaStatus === "warning"
                          ? "bg-[#fff8e1] text-[#8d5500] border-[#ffe082]"
                          : "bg-[#e8f5e9] text-[#1b5e20] border-[#a5d6a7]"
                      }`}
                    >
                      {item.ageDays}{unitSuffix} / SLA {item.slaLimitDays}{unitSuffix}
                    </span>
                  </div>
                </NavLink>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
              Anatomia de Retrabalho (RN-29)
            </h3>
            {report.reworkAnatomy.sameDayCorrectionsIgnored > 0 && (
              <span className="text-[10px] text-[#526657]">
                {report.reworkAnatomy.sameDayCorrectionsIgnored} clique(s) mesmo dia ignorados
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-[#fffaf0] border border-[#f6d394]">
              <div className="text-[10px] font-bold text-[#8d5500]">
                Retrabalho Comum (hom → dev)
              </div>
              <div className="text-lg font-black text-[#8d5500] tabular-nums">
                {report.reworkAnatomy.commonReworkCount}x
              </div>
              <div className="text-[10px] text-[#7c5800]">
                {report.reworkAnatomy.commonReworkLostDays}{unitSuffix} perdidos
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-[#fff5f5] border border-[#ef9a9a]">
              <div className="text-[10px] font-bold text-[#9e1c1c]">
                Regressão Pós-Prod (done → aberto)
              </div>
              <div className="text-lg font-black text-[#9e1c1c] tabular-nums">
                {report.reworkAnatomy.postProdRegressionCount}x
              </div>
              <div className="text-[10px] text-[#9e1c1c]">
                {report.reworkAnatomy.regressionLostDays}{unitSuffix} perdidos ({report.reworkAnatomy.postProdRegressionRatePct}%)
              </div>
            </div>
          </div>

          {report.reworkAnatomy.events.length === 0 ? (
            <p className="text-xs text-[#526657] py-2">
              Nenhuma regressão ou retrabalho registrado neste período.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
              {report.reworkAnatomy.events.slice(0, 10).map((ev, idx) => (
                <NavLink
                  key={`${ev.ticketId}_${ev.reopenDate}_${idx}`}
                  href={`/notas/${ev.slug}`}
                  className="flex items-center justify-between gap-2 p-2 rounded-xl border border-[#e4ebe6] hover:border-[#2d6a3e] text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-[#141f17] truncate">
                      {ev.title}
                    </div>
                    <div className="text-[10px] text-[#526657]">
                      {ev.reopenDate} • {ev.fromStage} → {ev.toStage} ({ev.lostDays}{unitSuffix})
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold shrink-0 ${
                      ev.type === "post_prod_regression"
                        ? "bg-[#ffebee] text-[#9e1c1c]"
                        : "bg-[#fff8e1] text-[#8d5500]"
                    }`}
                  >
                    {ev.type === "post_prod_regression" ? "Pós-Prod" : "hom→dev"}
                  </span>
                </NavLink>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 4: BG -> TK Hierarchy Progress + Comparative Ranking by System */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17] flex items-center gap-1.5">
            <GitBranch className="w-3.5 h-3.5 text-[#2d6a3e]" />
            <span>Hierarquia BG → Subtarefas TK ({report.bgProgress.length})</span>
          </h3>
          {report.bgProgress.length === 0 ? (
            <p className="text-xs text-[#526657]">
              Nenhum BG com subtarefas ou em aberto no período.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {report.bgProgress.map((bg) => (
                <div
                  key={bg.bgId}
                  className="p-2.5 rounded-xl bg-[#f8faf8] border border-[#e4ebe6] space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <NavLink
                      href={`/notas/${bg.bgSlug}`}
                      className="font-bold text-[#141f17] hover:text-[#2d6a3e] hover:underline truncate"
                    >
                      {bg.bgTitle}
                    </NavLink>
                    <span className="text-[10.5px] font-extrabold tabular-nums text-[#2d6a3e] shrink-0">
                      {bg.doneChildren}/{bg.totalChildren} TK ({bg.progressPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#e4ebe6] overflow-hidden">
                    <div
                      className="h-full bg-[#2d6a3e] rounded-full"
                      style={{ width: `${bg.progressPct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between text-[10px] text-[#526657]">
                    <span>
                      {bg.systemLabel} • {TICKET_STAGES[bg.bgStage].shortLabel}
                    </span>
                    {bg.doneWithOpenTk && (
                      <span className="text-[#9e1c1c] font-bold flex items-center gap-0.5">
                        <AlertTriangle className="w-3 h-3" /> BG concluído com TK aberto!
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#cfd8d2] p-4 shadow-2xs space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#141f17]">
            Comparativo por Sistema
          </h3>
          {report.bySystem.length === 0 ? (
            <p className="text-xs text-[#526657]">Sem dados por sistema.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#e4ebe6] text-[10.5px] text-[#526657]">
                    <th className="py-1.5 pr-2">Sistema</th>
                    <th className="py-1.5 px-2 text-right">Total</th>
                    <th className="py-1.5 px-2 text-right">Lead P50</th>
                    <th className="py-1.5 px-2 text-right">Hom P50</th>
                    <th className="py-1.5 pl-2 text-right">Retrabalho</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f4f1] tabular-nums">
                  {report.bySystem.map((sys) => (
                    <tr key={sys.key}>
                      <td className="py-2 pr-2 font-bold text-[#141f17]">
                        {sys.label}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {sys.totalCount} ({sys.openCount} ab.)
                      </td>
                      <td className="py-2 px-2 text-right font-semibold">
                        {sys.leadTimeP50 != null ? `${sys.leadTimeP50}${unitSuffix}` : "—"}
                      </td>
                      <td className="py-2 px-2 text-right text-[#526657]">
                        {sys.homTimeP50 != null ? `${sys.homTimeP50}${unitSuffix}` : "—"}
                      </td>
                      <td className="py-2 pl-2 text-right font-bold">
                        {sys.reworkRatePct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
