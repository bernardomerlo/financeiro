"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  Droplets,
  Gauge,
  History,
  Info,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Store,
  TrendingUp,
} from "lucide-react";
import { NavLink } from "@/core/components/nav-link";
import { resolvePeriod } from "@/core/bi/period";
import type {
  CashflowSettings,
  RecurringOccurrenceRecord,
  RecurringRuleRecord,
  TransactionRecord,
} from "@/lib/cashflow-engine";
import { formatBRL, formatShortDate } from "@/lib/format";
import {
  computeCreditCardAndInstallmentsReport,
  computeHistoricalSeriesReport,
  computeMacroDroidBehaviorReport,
  HOURLY_TIME_SLOTS,
  type FinanceBasis,
  type FinanceNotificationRecord,
} from "../analytics";
import { resolveRecurringDeleteTarget } from "../recurring-delete-utils";
import { DeleteSeriesButton } from "./delete-series-button";

const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// ============================================================================
// TAB A: CARTÃO, PARCELAS & RIGIDEZ FINANCEIRA (RN-09, RN-31)
// ============================================================================

export function CreditCardCascadeTab({
  settings,
  transactions,
  recurringRules,
  recurringOccurrences,
  includeSimulations,
}: {
  settings: CashflowSettings;
  transactions: TransactionRecord[];
  recurringRules: RecurringRuleRecord[];
  recurringOccurrences: RecurringOccurrenceRecord[];
  includeSimulations: boolean;
}) {
  const [horizonMonths, setHorizonMonths] = useState<6 | 12>(12);
  const [selectedCascadeYM, setSelectedCascadeYM] = useState<string | null>(null);

  const report = useMemo(
    () =>
      computeCreditCardAndInstallmentsReport({
        referenceToday: settings.referenceToday,
        creditCardClosingDay: settings.creditCardClosingDay,
        creditCardDueDay: settings.creditCardDueDay,
        transactions,
        recurringRules,
        recurringOccurrences,
        horizonMonths,
        includeSimulations,
        initialBalanceDate: settings.initialBalanceDate,
      }),
    [
      settings,
      transactions,
      recurringRules,
      recurringOccurrences,
      horizonMonths,
      includeSimulations,
    ]
  );

  const maxCascade = Math.max(...report.cascade.map((c) => c.totalAmount), 1);
  const selectedMonth =
    report.cascade.find((c) => c.yearMonth === selectedCascadeYM) ??
    report.cascade[0] ??
    null;

  const rigidityBadge =
    report.rigidity.status === "red"
      ? "bg-danger-soft text-danger border-danger-border"
      : report.rigidity.status === "yellow"
      ? "bg-warning-soft text-warning border-warning-border"
      : report.rigidity.status === "green"
      ? "bg-success-soft text-success border-success-border"
      : "bg-surface-raised text-content-muted border-border";

  const rigidityBarColor =
    report.rigidity.status === "red"
      ? "#dc2626"
      : report.rigidity.status === "yellow"
      ? "#d97706"
      : "#2d6a3e";

  return (
    <div className="space-y-4">
      {/* Row 1: Rigidity Index + Current Invoice Composition + Debt & Relief */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Financial Rigidity Index (RN-31) */}
        <div className="lg:col-span-4 bg-surface rounded-2xl border border-border p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-content-muted flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-brand" />
                <span>Índice de Rigidez Financeira</span>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-black text-content tabular-nums">
                  {report.rigidity.rigidityPct != null
                    ? `${report.rigidity.rigidityPct}%`
                    : "--"}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${rigidityBadge}`}
                >
                  {report.rigidity.statusLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="h-2.5 rounded-full bg-surface-raised overflow-hidden relative">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, report.rigidity.rigidityPct ?? 0)}%`,
                  backgroundColor: rigidityBarColor,
                }}
              />
              {/* 55% and 70% markers */}
              <span
                className="absolute top-0 bottom-0 w-px bg-[#8d5500]/60"
                style={{ left: "55%" }}
                title="Limite saudável: 55%"
              />
              <span
                className="absolute top-0 bottom-0 w-px bg-[#9e1c1c]/70"
                style={{ left: "70%" }}
                title="Limite crítico: 70%"
              />
            </div>
            <div className="flex justify-between text-[10px] text-content-muted tabular-nums">
              <span>0%</span>
              <span>55% (verde)</span>
              <span>70% (crítico)</span>
              <span>100%</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border-soft text-xs">
            <div>
              <div className="text-[10px] text-content-muted">Fixos</div>
              <div className="font-extrabold tabular-nums">
                {formatBRL(report.rigidity.fixedCommitments)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-content-muted">Parcelas</div>
              <div className="font-extrabold tabular-nums">
                {formatBRL(report.rigidity.activeInstallments)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-content-muted">
                Renda ({report.rigidity.incomeSource === "avg_3m" ? "Méd. 3M" : "Mês"})
              </div>
              <div className="font-extrabold tabular-nums">
                {formatBRL(report.rigidity.monthlyIncome)}
              </div>
            </div>
          </div>
        </div>

        {/* Open Credit Card Cycle & Composition */}
        <div className="lg:col-span-5 bg-surface rounded-2xl border border-border p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-content-muted flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-info" />
                <span>Fatura Aberta ({report.cycle.dueYearMonth})</span>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-content tabular-nums">
                  {formatBRL(report.currentInvoice.total)}
                </span>
                {report.currentInvoice.vsHistoricalAvgPct != null && (
                  <span
                    className={`inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums ${
                      report.currentInvoice.vsHistoricalAvgPct > 10
                        ? "text-danger"
                        : "text-success"
                    }`}
                  >
                    {report.currentInvoice.vsHistoricalAvgPct >= 0 ? (
                      <ArrowUpRight className="w-3 h-3" />
                    ) : (
                      <ArrowDownRight className="w-3 h-3" />
                    )}
                    {report.currentInvoice.vsHistoricalAvgPct >= 0 ? "+" : ""}
                    {report.currentInvoice.vsHistoricalAvgPct}% vs méd. 6M
                  </span>
                )}
              </div>
            </div>
            <div className="text-right text-[10.5px] text-content-muted">
              <div>
                Fecha em{" "}
                <strong className="text-content">
                  {formatShortDate(report.cycle.closingDate)}
                </strong>{" "}
                ({report.cycle.daysUntilClosing}d)
              </div>
              <div>
                Vence em{" "}
                <strong className="text-content">
                  {formatShortDate(report.cycle.dueDate)}
                </strong>{" "}
                ({report.cycle.daysUntilDue}d)
              </div>
            </div>
          </div>

          {/* Stacked Composition Bar */}
          <div className="space-y-2">
            <div className="h-3 rounded-full bg-surface-raised overflow-hidden flex">
              {report.currentInvoice.fixedPct > 0 && (
                <div
                  className="bg-[#7c3aed] h-full"
                  style={{ width: `${report.currentInvoice.fixedPct}%` }}
                  title={`Fixos & Assinaturas: ${report.currentInvoice.fixedPct}%`}
                />
              )}
              {report.currentInvoice.oldInstallmentsPct > 0 && (
                <div
                  className="bg-[#d97706] h-full"
                  style={{ width: `${report.currentInvoice.oldInstallmentsPct}%` }}
                  title={`Parcelas Antigas: ${report.currentInvoice.oldInstallmentsPct}%`}
                />
              )}
              {report.currentInvoice.newCyclePct > 0 && (
                <div
                  className="bg-[#0284c7] h-full"
                  style={{ width: `${report.currentInvoice.newCyclePct}%` }}
                  title={`Compras Novas do Ciclo: ${report.currentInvoice.newCyclePct}%`}
                />
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2 rounded-lg bg-surface-soft border border-border-soft">
                <div className="text-[10px] text-content-muted flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#7c3aed]" />
                  Fixos/Assin.
                </div>
                <div className="font-extrabold tabular-nums">
                  {formatBRL(report.currentInvoice.fixedAndSubscriptions)}
                </div>
                <div className="text-[10px] text-content-muted">
                  {report.currentInvoice.fixedPct}%
                </div>
              </div>
              <div className="p-2 rounded-lg bg-surface-soft border border-border-soft">
                <div className="text-[10px] text-content-muted flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#d97706]" />
                  Parcelas Ant.
                </div>
                <div className="font-extrabold tabular-nums">
                  {formatBRL(report.currentInvoice.oldInstallments)}
                </div>
                <div className="text-[10px] text-content-muted">
                  {report.currentInvoice.oldInstallmentsPct}%
                </div>
              </div>
              <div className="p-2 rounded-lg bg-surface-soft border border-border-soft">
                <div className="text-[10px] text-content-muted flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#0284c7]" />
                  Ciclo Atual
                </div>
                <div className="font-extrabold tabular-nums">
                  {formatBRL(report.currentInvoice.newCyclePurchases)}
                </div>
                <div className="text-[10px] text-content-muted">
                  {report.currentInvoice.newCyclePct}%
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Remaining Installment Debt & Relief Month */}
        <div className="lg:col-span-3 bg-surface rounded-2xl border border-border p-4 shadow-2xs flex flex-col justify-between gap-3">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-content-muted">
              Dívida Parcelada Restante
            </div>
            <div className="text-2xl font-black text-content tabular-nums mt-1">
              {formatBRL(report.totalRemainingDebt)}
            </div>
            <div className="text-[11px] text-content-muted">
              {report.activeGroups.length} parcelamento(s) ativo(s)
            </div>
          </div>

          {report.reliefMonth ? (
            <div className="p-3 rounded-xl bg-surface-soft border border-success-border space-y-1">
              <div className="text-[10.5px] font-extrabold uppercase text-success flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Mês de Alívio: {report.reliefMonth.shortLabel}</span>
              </div>
              <div className="text-sm font-black text-success tabular-nums">
                −{formatBRL(report.reliefMonth.dropAmount)} (−
                {report.reliefMonth.dropPct}%)
              </div>
              {report.reliefMonth.freedGroups.length > 0 && (
                <div className="text-[10px] text-content-muted line-clamp-2">
                  Quita: {report.reliefMonth.freedGroups.slice(0, 3).join(", ")}
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-surface-soft border border-border-soft text-[11px] text-content-muted">
              Nenhuma queda relevante de parcelas prevista nos próximos {horizonMonths} meses.
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Installment Cascade Chart (6-12M) */}
      <div className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-content flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-brand" />
              <span>Cascata de Parcelas ({horizonMonths} meses)</span>
            </h3>
            <p className="text-[11px] text-content-muted">
              Clique em um mês para inspecionar os parcelamentos ativos e os que encerram naquela fatura
            </p>
          </div>
          <div className="flex items-center bg-surface-raised p-0.5 rounded-lg border border-border text-xs font-bold">
            {([6, 12] as const).map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHorizonMonths(h)}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  horizonMonths === h
                    ? "bg-surface text-content shadow-2xs"
                    : "text-content-muted"
                }`}
              >
                {h}M
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-6 sm:grid-cols-12 gap-2 items-end h-44 pt-4">
          {report.cascade.map((m) => {
            const pctH = Math.max(4, Math.round((m.totalAmount / maxCascade) * 100));
            const isSel = selectedMonth?.yearMonth === m.yearMonth;
            const isRelief = report.reliefMonth?.yearMonth === m.yearMonth;
            return (
              <button
                key={m.yearMonth}
                type="button"
                onClick={() => setSelectedCascadeYM(m.yearMonth)}
                className={`flex flex-col items-center justify-end h-full gap-1 cursor-pointer group rounded-lg p-1 transition-colors ${
                  isSel ? "bg-success-soft/70 ring-1 ring-brand" : "hover:bg-surface-soft"
                }`}
                title={`${m.title}: ${formatBRL(m.totalAmount)} (${m.activeGroupsCount} ativo(s), ${m.endingGroupsCount} encerra(m))`}
              >
                <span className="text-[9.5px] font-bold tabular-nums text-content-muted truncate max-w-full">
                  {m.totalAmount > 0 ? `${Math.round(m.totalAmount)}` : "0"}
                </span>
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[34px] rounded-t-md transition-all ${
                      isRelief
                        ? "bg-brand-bg"
                        : isSel
                        ? "bg-[#0284c7]"
                        : "bg-[#64748b]/75 group-hover:bg-brand-bg/80"
                    }`}
                    style={{ height: `${m.totalAmount > 0 ? pctH : 3}%` }}
                  />
                </div>
                <span className="text-[10px] font-extrabold text-content">
                  {m.shortLabel}
                </span>
                {m.endingGroupsCount > 0 && (
                  <span className="text-[9px] font-bold text-success bg-success-soft px-1 rounded">
                    -{m.endingGroupsCount} fim
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {selectedMonth && (
          <div className="pt-3 border-t border-border-soft space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-content">
                Parcelas em {selectedMonth.title}: {formatBRL(selectedMonth.totalAmount)} ({selectedMonth.items.length} item(ns))
              </span>
              {selectedMonth.endingGroupsCount > 0 && (
                <span className="text-[11px] font-bold text-success">
                  {selectedMonth.endingGroupsCount} grupo(s) terminam aqui ({formatBRL(selectedMonth.endingGroupsAmount)})
                </span>
              )}
            </div>
            {selectedMonth.items.length === 0 ? (
              <p className="text-xs text-content-muted">Nenhuma parcela agendada neste mês.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {selectedMonth.items.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl bg-surface-soft border border-border-soft flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-content truncate">
                        {item.merchant}
                      </div>
                      <div className="text-[10.5px] text-content-muted">
                        Parcela {item.installmentCurrent}/{item.installmentTotal} •{" "}
                        {item.category || "Sem Tag"}
                        {item.isFinalInstallment && (
                          <span className="ml-1.5 px-1.5 py-0.2 rounded bg-success-soft text-success font-bold">
                            Última!
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="font-extrabold tabular-nums shrink-0">
                      {formatBRL(item.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Row 3: Active Installments Table */}
      <div className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
        <h3 className="text-sm font-extrabold text-content">
          Parcelamentos Ativos ({report.activeGroups.length})
        </h3>
        {report.activeGroups.length === 0 ? (
          <p className="text-xs text-content-muted">
            Nenhum parcelamento ativo no horizonte futuro.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-border-soft text-[11px] text-content-muted">
                  <th className="py-2 pr-3">Compra</th>
                  <th className="py-2 px-2">Tag</th>
                  <th className="py-2 px-2 text-right">Parcela</th>
                  <th className="py-2 px-2">Progresso</th>
                  <th className="py-2 px-2 text-right">Saldo Restante</th>
                  <th className="py-2 px-2 text-right">Última Parcela</th>
                  <th className="py-2 pl-2 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f4f1]">
                {report.activeGroups.map((g) => {
                  const prog = Math.round(
                    (g.paidInstallments / Math.max(g.totalInstallments, 1)) * 100
                  );
                  const deleteTarget = resolveRecurringDeleteTarget(
                    {
                      id: g.groupId,
                      type: "expense_fixed",
                      amount: g.installmentAmount,
                      installmentGroupId: g.groupId,
                      isInMemory: g.groupId.startsWith("simgrp_"),
                    },
                    transactions
                  ) ?? {
                    kind: "installment_group" as const,
                    groupId: g.groupId,
                    ids: [],
                    count: g.totalInstallments,
                    totalAmount: g.totalPurchaseValue,
                    isInMemory: g.groupId.startsWith("simgrp_"),
                    summaryLabel: `${g.totalInstallments} parcelas`,
                  };
                  return (
                    <tr key={g.groupId}>
                      <td className="py-2.5 pr-3 font-bold text-content">
                        {g.merchant}
                      </td>
                      <td className="py-2.5 px-2 text-content-muted">
                        {g.category || "Sem Tag"}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {formatBRL(g.installmentAmount)}
                      </td>
                      <td className="py-2.5 px-2 min-w-[120px]">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-surface-raised overflow-hidden">
                            <div
                              className="h-full bg-brand-bg rounded-full"
                              style={{ width: `${prog}%` }}
                            />
                          </div>
                          <span className="text-[10.5px] font-bold tabular-nums text-content-muted">
                            {g.paidInstallments}/{g.totalInstallments}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-extrabold tabular-nums text-content">
                        {formatBRL(g.remainingBalance)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-content-muted">
                        {formatShortDate(g.lastDueDate)}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <DeleteSeriesButton target={deleteTarget} compact />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// TAB B: COMPORTAMENTO, MERCHANTS & MACRODROID (RN-24, RN-31)
// ============================================================================

export function BehaviorMacroDroidTab({
  referenceToday,
  transactions,
  notifications,
  includeSimulations,
}: {
  referenceToday: string;
  transactions: TransactionRecord[];
  notifications: FinanceNotificationRecord[];
  includeSimulations: boolean;
}) {
  const [windowPreset, setWindowPreset] = useState<"30D" | "90D" | "MONTH" | "YTD">("30D");
  const [basis, setBasis] = useState<FinanceBasis>("competence");
  const [expandedMerchant, setExpandedMerchant] = useState<string | null>(null);

  const range = useMemo(
    () => resolvePeriod(windowPreset, referenceToday),
    [windowPreset, referenceToday]
  );

  const report = useMemo(
    () =>
      computeMacroDroidBehaviorReport({
        transactions,
        notifications,
        from: range.from,
        to: range.to,
        basis,
        includeSimulations,
      }),
    [transactions, notifications, range, basis, includeSimulations]
  );

  const radar = report.reliabilityRadar;

  return (
    <div className="space-y-4">
      {/* Controls & Reliability Radar */}
      <div className="bg-surface rounded-2xl border border-border p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold text-content">Janela:</span>
          <div className="flex items-center bg-surface-raised p-0.5 rounded-lg border border-border text-xs font-bold">
            {(
              [
                { id: "30D", label: "30D" },
                { id: "90D", label: "90D" },
                { id: "MONTH", label: "Mês Atual" },
                { id: "YTD", label: "YTD" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setWindowPreset(opt.id)}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  windowPreset === opt.id
                    ? "bg-surface text-content shadow-2xs"
                    : "text-content-muted"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-content-muted">
            {formatShortDate(range.from)} → {formatShortDate(range.to)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center bg-surface-raised p-0.5 rounded-lg border border-border text-xs font-bold">
            {(
              [
                { id: "competence", label: "Competência" },
                { id: "cash", label: "Caixa" },
              ] as const
            ).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBasis(b.id)}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  basis === b.id
                    ? "bg-surface text-content shadow-2xs"
                    : "text-content-muted"
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Reliability Radar (RN-24 & RN-31) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div
          className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
            radar.pendingNotificationsCount > 0
              ? "bg-warning-soft border-warning-border"
              : "bg-surface border-border"
          }`}
        >
          <div className="space-y-0.5">
            <div className="text-[11px] font-bold text-content-muted flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5 text-warning" />
              <span>Caixa Fantasma (Pendentes)</span>
            </div>
            <div className="text-lg font-black text-content tabular-nums">
              {radar.pendingNotificationsCount} ({formatBRL(radar.pendingNotificationsAmount)})
            </div>
            <div className="text-[10.5px] text-content-muted">
              {radar.oldestPendingDate
                ? `Mais antiga: ${formatShortDate(radar.oldestPendingDate)}`
                : "Nenhuma notificação aguardando"}
            </div>
          </div>
          {radar.pendingNotificationsCount > 0 && (
            <NavLink
              href="/financeiro/notificacoes"
              className="px-2.5 py-1 rounded-lg bg-surface border border-warning-border text-[11px] font-bold text-warning shrink-0"
            >
              Revisar →
            </NavLink>
          )}
        </div>

        <div
          className={`p-3.5 rounded-2xl border space-y-0.5 ${
            radar.isUntaggedAlert
              ? "bg-danger-soft border-danger-border"
              : "bg-surface border-border"
          }`}
        >
          <div className="text-[11px] font-bold text-content-muted flex items-center gap-1.5">
            <ShieldAlert
              className={`w-3.5 h-3.5 ${
                radar.isUntaggedAlert ? "text-[#dc2626]" : "text-brand"
              }`}
            />
            <span>Despesas sem Tag (limite {radar.untaggedAlertThresholdPct}%)</span>
          </div>
          <div className="text-lg font-black text-content tabular-nums">
            {radar.untaggedPct}% ({radar.untaggedCount}/{radar.totalExpensesCount})
          </div>
          <div className="text-[10.5px] text-content-muted">
            {formatBRL(radar.untaggedAmount)} sem classificação
          </div>
        </div>

        <div className="p-3.5 rounded-2xl border border-border bg-surface space-y-0.5">
          <div className="text-[11px] font-bold text-content-muted flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-brand" />
            <span>Não Conciliadas no Período</span>
          </div>
          <div className="text-lg font-black text-content tabular-nums">
            {radar.unreconciledCount} ({formatBRL(radar.unreconciledAmount)})
          </div>
          <div className="text-[10.5px] text-content-muted">
            Total de despesas analisadas: {formatBRL(report.totalExpensesAmount)}
          </div>
        </div>
      </div>

      {/* Top 10 Merchants + Microspends ("Efeito Goteira") */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-content flex items-center gap-1.5">
                <Store className="w-4 h-4 text-brand" />
                <span>Top 10 Estabelecimentos (Híbrido MacroDroid + Manual)</span>
              </h3>
              <p className="text-[11px] text-content-muted">
                Normalizado sem sufixo (n/N) • Clique em uma linha para abrir os lançamentos
              </p>
            </div>
          </div>

          {report.topMerchants.length === 0 ? (
            <p className="text-xs text-content-muted py-4">
              Nenhuma despesa registrada neste período.
            </p>
          ) : (
            <div className="divide-y divide-[#eef2ef]">
              {report.topMerchants.map((m) => {
                const isOpen = expandedMerchant === m.key;
                return (
                  <div key={m.key} className="py-2">
                    <button
                      type="button"
                      onClick={() => setExpandedMerchant(isOpen ? null : m.key)}
                      className="w-full flex items-center justify-between gap-2 text-left text-xs hover:bg-surface-soft p-1.5 rounded-lg cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {isOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 text-content-muted shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-content-muted shrink-0" />
                        )}
                        <span className="font-bold text-content truncate">
                          {m.name}
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-surface-raised text-[9.5px] font-bold text-content-muted shrink-0">
                          {m.source === "macrodroid"
                            ? "MacroDroid"
                            : m.source === "mixed"
                            ? "Híbrido"
                            : "Manual"}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 tabular-nums">
                        <span className="text-[11px] text-content-muted">
                          {m.count}x (méd. {formatBRL(m.avgTicket)})
                        </span>
                        <span className="font-extrabold text-content min-w-[76px] text-right">
                          {formatBRL(m.totalAmount)}
                        </span>
                        <span className="text-[10.5px] font-bold text-brand min-w-[38px] text-right">
                          {m.sharePct}%
                        </span>
                      </div>
                    </button>
                    {isOpen && (
                      <div className="mt-1.5 ml-6 space-y-1">
                        {m.items.slice(0, 8).map((it) => (
                          <div
                            key={it.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface-soft border border-border-soft text-[11px]"
                          >
                            <span className="text-content-muted tabular-nums">
                              {formatShortDate(it.date)} • {it.paymentMethodLabel} •{" "}
                              {it.category || "Sem Tag"}
                            </span>
                            <span className="font-bold tabular-nums">
                              {formatBRL(it.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Microspends ("Efeito Goteira" <= R$ 40) + Payment Method Real Mix */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-content flex items-center gap-1.5">
                <Droplets className="w-4 h-4 text-info" />
                <span>Efeito Goteira (≤ {formatBRL(report.microSpends.threshold)})</span>
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-info-soft text-info text-[10.5px] font-bold tabular-nums">
                {report.microSpends.shareOfAmountPct}% do gasto
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft">
                <div className="text-[10px] text-content-muted">Acumulado</div>
                <div className="font-black text-sm tabular-nums">
                  {formatBRL(report.microSpends.totalAmount)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft">
                <div className="text-[10px] text-content-muted">Compras</div>
                <div className="font-black text-sm tabular-nums">
                  {report.microSpends.count} ({report.microSpends.shareOfCountPct}%)
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-surface-soft border border-border-soft">
                <div className="text-[10px] text-content-muted">Ticket Médio</div>
                <div className="font-black text-sm tabular-nums">
                  {formatBRL(report.microSpends.avgTicket)}
                </div>
              </div>
            </div>
            {report.microSpends.topMerchants.length > 0 && (
              <div className="space-y-1 pt-1">
                <div className="text-[10.5px] font-bold text-content-muted">
                  Principais goteiras:
                </div>
                {report.microSpends.topMerchants.map((mm) => (
                  <div
                    key={mm.key}
                    className="flex items-center justify-between text-xs py-1 border-b border-border-soft last:border-0"
                  >
                    <span className="font-semibold truncate pr-2">
                      {mm.name} ({mm.count}x)
                    </span>
                    <span className="font-extrabold tabular-nums">
                      {formatBRL(mm.totalAmount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
            <h3 className="text-sm font-extrabold text-content">
              Meio de Pagamento Real (RN-24)
            </h3>
            {report.paymentMethodMix.length === 0 ? (
              <p className="text-xs text-content-muted">Sem despesas no período.</p>
            ) : (
              <div className="space-y-2">
                {report.paymentMethodMix.map((pm) => (
                  <div key={pm.key} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-content">
                        {pm.label}{" "}
                        <span className="font-normal text-content-muted">
                          ({pm.count}x)
                        </span>
                      </span>
                      <span className="font-extrabold tabular-nums">
                        {formatBRL(pm.totalAmount)} ({pm.shareAmountPct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-raised overflow-hidden">
                      <div
                        className="h-full bg-brand-bg rounded-full"
                        style={{ width: `${Math.max(3, pm.shareAmountPct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hourly Heatmap + App Breakdown (Exclusively MacroDroid with Coverage Badges — RN-24) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-content flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-brand" />
                <span>Mapa de Calor Horário × Dia da Semana</span>
              </h3>
              <p className="text-[11px] text-content-muted">
                Usa exclusivamente <code>original_timestamp</code> das notificações MacroDroid (nunca created_at)
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-raised border border-border text-[10.5px] font-bold text-content-muted tabular-nums">
              Cobertura: {report.hourlyHeatmap.coveragePct}% ({report.hourlyHeatmap.coveredCount} notif.)
            </span>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[520px] space-y-1.5">
              <div className="grid grid-cols-7 gap-1.5 text-[10.5px] font-bold text-content-muted pl-16">
                {WEEKDAY_SHORT.map((w) => (
                  <div key={w} className="text-center">
                    {w}
                  </div>
                ))}
              </div>
              {HOURLY_TIME_SLOTS.map((slot) => (
                <div key={slot.id} className="flex items-center gap-1.5">
                  <div className="w-16 text-[10.5px] font-bold text-content-muted shrink-0">
                    {slot.shortLabel}
                  </div>
                  <div className="flex-1 grid grid-cols-7 gap-1.5">
                    {[0, 1, 2, 3, 4, 5, 6].map((wd) => {
                      const cell = report.hourlyHeatmap.cells.find(
                        (c) => c.weekday === wd && c.slotId === slot.id
                      );
                      const count = cell?.count ?? 0;
                      const amt = cell?.totalAmount ?? 0;
                      const intensity =
                        report.hourlyHeatmap.maxCellAmount > 0
                          ? amt / report.hourlyHeatmap.maxCellAmount
                          : 0;
                      const bg =
                        count === 0
                          ? "bg-surface-soft text-content-subtle"
                          : intensity > 0.75
                          ? "bg-brand-strong-bg text-white"
                          : intensity > 0.45
                          ? "bg-brand-bg text-white"
                          : intensity > 0.2
                          ? "bg-[#68a678] text-white"
                          : "bg-success-soft text-success";
                      return (
                        <div
                          key={wd}
                          title={`${WEEKDAY_SHORT[wd]} ${slot.label}: ${count} compra(s) • ${formatBRL(amt)}`}
                          className={`h-8 rounded-md flex items-center justify-center text-[10px] font-bold tabular-nums ${bg}`}
                        >
                          {count > 0 ? `${count}x` : "·"}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="xl:col-span-4 bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-content flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-brand" />
              <span>Banco / App Origem</span>
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-surface-raised border border-border text-[10px] font-bold text-content-muted tabular-nums">
              {report.appBreakdown.coveragePct}% cob.
            </span>
          </div>
          {report.appBreakdown.entries.length === 0 ? (
            <p className="text-xs text-content-muted">
              Nenhuma notificação com nome de app neste período.
            </p>
          ) : (
            <div className="space-y-2.5">
              {report.appBreakdown.entries.map((app) => (
                <div key={app.appName} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-content truncate">
                      {app.appName}
                    </span>
                    <span className="font-extrabold tabular-nums shrink-0">
                      {formatBRL(app.totalAmount)} ({app.count}x)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-surface-raised overflow-hidden">
                    <div
                      className="h-full bg-[#0284c7] rounded-full"
                      style={{ width: `${Math.max(4, app.shareAmountPct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// TAB C: SÉRIE HISTÓRICA 6–12 MESES + CAIXA VS COMPETÊNCIA (RN-23, RN-31)
// ============================================================================

export function HistoricalSeriesTab({
  settings,
  transactions,
  recurringRules,
  recurringOccurrences,
  includeSimulations,
}: {
  settings: CashflowSettings;
  transactions: TransactionRecord[];
  recurringRules: RecurringRuleRecord[];
  recurringOccurrences: RecurringOccurrenceRecord[];
  includeSimulations: boolean;
}) {
  const [monthsCount, setMonthsCount] = useState<6 | 12>(12);
  const [basis, setBasis] = useState<FinanceBasis>("competence");

  const report = useMemo(
    () =>
      computeHistoricalSeriesReport({
        referenceToday: settings.referenceToday,
        monthsCount,
        basis,
        transactions,
        recurringRules,
        recurringOccurrences,
        includeSimulations,
        initialBalanceDate: settings.initialBalanceDate,
      }),
    [
      settings,
      monthsCount,
      basis,
      transactions,
      recurringRules,
      recurringOccurrences,
      includeSimulations,
    ]
  );

  const maxBar = Math.max(
    ...report.months.map((m) => Math.max(m.income, m.totalExpenses)),
    1
  );

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="bg-surface rounded-2xl border border-border p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <History className="w-4 h-4 text-brand" />
          <span className="text-xs font-extrabold text-content">
            Série Histórica Financeira ({monthsCount}M)
          </span>
          <div className="flex items-center bg-surface-raised p-0.5 rounded-lg border border-border text-xs font-bold">
            {([6, 12] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMonthsCount(m)}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  monthsCount === m
                    ? "bg-surface text-content shadow-2xs"
                    : "text-content-muted"
                }`}
              >
                {m} Meses
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-surface-raised p-0.5 rounded-lg border border-border text-xs font-bold">
            {(
              [
                { id: "competence", label: "Competência (Compra)" },
                { id: "cash", label: "Caixa (Vencimento)" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBasis(opt.id)}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  basis === opt.id
                    ? "bg-surface text-content shadow-2xs"
                    : "text-content-muted"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Discrete RN-23 coverage note in Competence mode */}
      {basis === "competence" && report.missingPurchaseDateCount > 0 && (
        <div className="px-3.5 py-2 rounded-xl bg-surface-soft border border-border text-[11px] text-content-muted flex items-center gap-2">
          <Info className="w-3.5 h-3.5 text-brand shrink-0" />
          <span>
            Regime de Competência: parcelamentos aparecem integralmente no mês da compra.{" "}
            <strong>{report.purchaseDateCoveragePct}%</strong> das despesas têm{" "}
            <code>purchase_date</code> explícita ({report.missingPurchaseDateCount} lançamento(s)
            legado(s) usaram <code>date</code> como fallback).
          </span>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-surface rounded-2xl border border-border p-3.5">
          <div className="text-[11px] font-bold text-content-muted">Receita Média/Mês</div>
          <div className="text-lg font-black text-success tabular-nums mt-0.5">
            {formatBRL(report.summary.avgMonthlyIncome)}
          </div>
        </div>
        <div className="bg-surface rounded-2xl border border-border p-3.5">
          <div className="text-[11px] font-bold text-content-muted">Despesa Média/Mês</div>
          <div className="text-lg font-black text-danger tabular-nums mt-0.5">
            {formatBRL(report.summary.avgMonthlyExpenses)}
          </div>
        </div>
        <div className="bg-surface rounded-2xl border border-border p-3.5">
          <div className="text-[11px] font-bold text-content-muted">Taxa Poupança Média</div>
          <div className="text-lg font-black text-content tabular-nums mt-0.5">
            {report.summary.avgSavingsRatePct != null
              ? `${report.summary.avgSavingsRatePct}%`
              : "--"}
          </div>
        </div>
        <div className="bg-surface rounded-2xl border border-border p-3.5">
          <div className="text-[11px] font-bold text-content-muted">Resultado Acumulado</div>
          <div
            className={`text-lg font-black tabular-nums mt-0.5 ${
              report.summary.totalNetFlow >= 0 ? "text-success" : "text-danger"
            }`}
          >
            {formatBRL(report.summary.totalNetFlow, true)}
          </div>
        </div>
        <div className="bg-surface rounded-2xl border border-border p-3.5">
          <div className="text-[11px] font-bold text-content-muted">Anomalias (&gt; +20% 3M)</div>
          <div
            className={`text-lg font-black tabular-nums mt-0.5 ${
              report.summary.anomalyCategoriesCount > 0
                ? "text-warning"
                : "text-success"
            }`}
          >
            {report.summary.anomalyCategoriesCount} categoria(s)
          </div>
        </div>
      </div>

      {/* Monthly Bar Chart: Income vs Fixed+Variable Expenses + Savings Rate */}
      <div className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-content flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-brand" />
            <span>Receita vs Despesas (Fixas + Variáveis) • {basis === "competence" ? "Competência" : "Caixa"}</span>
          </h3>
          <div className="flex items-center gap-3 text-[11px] font-semibold text-content-muted">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-brand-bg" /> Receita
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#d97706]" /> Fixas
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#e11d48]" /> Variáveis
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[540px] grid grid-cols-6 sm:grid-cols-12 gap-2 items-end h-48 pt-2">
            {report.months.map((m) => {
              const incH = Math.round((m.income / maxBar) * 100);
              const fixH = Math.round((m.fixedExpenses / maxBar) * 100);
              const varH = Math.round((m.variableExpenses / maxBar) * 100);
              return (
                <div
                  key={m.yearMonth}
                  className={`flex flex-col items-center justify-end h-full gap-1 rounded-lg p-1 ${
                    m.isCurrentMonth ? "bg-surface-soft ring-1 ring-[#a5d6a7]" : ""
                  }`}
                  title={`${m.title}\nReceita: ${formatBRL(m.income)}\nFixas: ${formatBRL(m.fixedExpenses)}\nVariáveis: ${formatBRL(m.variableExpenses)}\nMéd. Móvel 3M: ${m.expensesMovingAvg3m != null ? formatBRL(m.expensesMovingAvg3m) : "—"}`}
                >
                  <div className="w-full flex-1 flex items-end justify-center gap-1">
                    <div
                      className="w-2.5 rounded-t bg-brand-bg"
                      style={{ height: `${Math.max(m.income > 0 ? 4 : 0, incH)}%` }}
                    />
                    <div className="w-2.5 h-full flex flex-col justify-end">
                      <div
                        className="w-full rounded-t bg-[#e11d48]"
                        style={{ height: `${Math.max(m.variableExpenses > 0 ? 3 : 0, varH)}%` }}
                      />
                      <div
                        className="w-full bg-[#d97706]"
                        style={{ height: `${Math.max(m.fixedExpenses > 0 ? 3 : 0, fixH)}%` }}
                      />
                    </div>
                  </div>
                  <span className="text-[10px] font-extrabold text-content">
                    {m.shortLabel}
                  </span>
                  <span
                    className={`text-[9px] font-bold tabular-nums ${
                      (m.savingsRatePct ?? 0) >= 0 ? "text-success" : "text-danger"
                    }`}
                  >
                    {m.savingsRatePct != null ? `${m.savingsRatePct}%` : "—"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Category Trends & Anomaly Alerts (> +20% vs 3M avg — RN-31) */}
      <div className="bg-surface rounded-2xl border border-border p-4 shadow-2xs space-y-3">
        <div>
          <h3 className="text-sm font-extrabold text-content">
            Tendência por Categoria vs Média Móvel 3M (RN-31)
          </h3>
          <p className="text-[11px] text-content-muted">
            Sinaliza automaticamente qualquer categoria cujo mês atual supere +20% da média dos 3 meses anteriores
          </p>
        </div>

        {report.categoryTrends.length === 0 ? (
          <p className="text-xs text-content-muted">Sem categorias com gasto neste histórico.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-border-soft text-[11px] text-content-muted">
                  <th className="py-2 pr-3">Categoria</th>
                  <th className="py-2 px-2 text-right">Mês Atual</th>
                  <th className="py-2 px-2 text-right">Média 3M</th>
                  <th className="py-2 px-2 text-right">Desvio</th>
                  <th className="py-2 px-2 text-right">Total {monthsCount}M</th>
                  <th className="py-2 pl-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f4f1]">
                {report.categoryTrends.map((ct) => (
                  <tr key={ct.category}>
                    <td className="py-2.5 pr-3 font-bold text-content">
                      {ct.category}
                    </td>
                    <td className="py-2.5 px-2 text-right font-extrabold tabular-nums">
                      {formatBRL(ct.currentMonthAmount)}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-content-muted">
                      {ct.movingAvg3m != null ? formatBRL(ct.movingAvg3m) : "—"}
                    </td>
                    <td
                      className={`py-2.5 px-2 text-right font-bold tabular-nums ${
                        ct.isAnomaly
                          ? "text-danger"
                          : (ct.deltaVsAvg3mPct ?? 0) < 0
                          ? "text-success"
                          : "text-content-muted"
                      }`}
                    >
                      {ct.deltaVsAvg3mPct != null
                        ? `${ct.deltaVsAvg3mPct >= 0 ? "+" : ""}${ct.deltaVsAvg3mPct}%`
                        : "—"}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-content-muted">
                      {formatBRL(ct.totalWindow)}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      {ct.isAnomaly ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-danger-soft border border-danger-border text-[10px] font-bold text-danger">
                          <AlertTriangle className="w-3 h-3" />
                          Drift +20%
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-success-soft border border-success-border text-[10px] font-bold text-success">
                          Normal
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
