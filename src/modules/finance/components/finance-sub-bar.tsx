"use client";

import React, { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Table2,
} from "lucide-react";
import { NavTabs, type NavTabItem } from "@/core/components/nav-tabs";
import { useCashflowStore } from "@/store/use-cashflow-store";
import {
  addMonthsToYearMonth,
  calculateCashflowProjection,
  classifyLiquidity,
  formatMonthTitle,
  getLocalTodayIsoDate,
  type DailyOverrideRecord,
} from "@/lib/cashflow-engine";
import { formatBRL, formatFullDate } from "@/lib/format";

let financeSubBarHydratePromise: Promise<void> | null = null;

function ensureFinanceStoreHydrated() {
  if (useCashflowStore.getState().isHydrated) return;
  if (!financeSubBarHydratePromise) {
    financeSubBarHydratePromise = fetch("/api/finance/header", {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (
          data?.ok &&
          data.cashflowData &&
          !useCashflowStore.getState().isHydrated
        ) {
          useCashflowStore.getState().hydrateFromServer(data.cashflowData);
        }
      })
      .catch(() => {
        // Non-blocking fallback hydration
      })
      .finally(() => {
        financeSubBarHydratePromise = null;
      });
  }
}

export interface FinanceSubBarProps {
  currentBalance?: number;
  projectedEndOfMonth?: number;
  projectedQuarterEnd?: number;
  simulationImpact?: number;
  showBalances?: boolean;
  sticky?: boolean;
}

export function FinanceSubBar({
  currentBalance: propCurrentBalance,
  projectedEndOfMonth: propProjectedEndOfMonth,
  projectedQuarterEnd: propProjectedQuarterEnd,
  simulationImpact: propSimulationImpact,
  showBalances = true,
  sticky = false,
}: FinanceSubBarProps) {
  const pathname = usePathname();
  const [pendingNotifCount, setPendingNotifCount] = useState(0);

  const {
    isHydrated,
    settings,
    centerYearMonth,
    dbTransactions,
    dbDailyOverrides,
    recurringRules,
    recurringOccurrences,
    stagedTransactions,
    stagedOverrides,
    stagedDeletedTxIds,
    includeSimulations,
    navigateMonths,
    resetToCurrentQuarter,
    syncCurrentDate,
    setRecurringModalOpen,
    setSettingsModalOpen,
  } = useCashflowStore();

  const needsStoreProjection =
    showBalances &&
    (propCurrentBalance === undefined ||
      propProjectedEndOfMonth === undefined);

  useEffect(() => {
    const syncToday = () => {
      syncCurrentDate(getLocalTodayIsoDate());
    };
    syncToday();
    const interval = window.setInterval(syncToday, 60_000);
    return () => window.clearInterval(interval);
  }, [syncCurrentDate]);

  useEffect(() => {
    if (needsStoreProjection && !isHydrated) {
      ensureFinanceStoreHydrated();
    }
  }, [needsStoreProjection, isHydrated]);

  useEffect(() => {
    let active = true;
    const checkPendingNotifs = () => {
      fetch("/api/notifications?countOnly=1&status=pending", {
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active && data?.ok && typeof data.count === "number") {
            setPendingNotifCount(data.count);
          }
        })
        .catch(() => {
          // Non-blocking notification count refresh
        });
    };
    checkPendingNotifs();
    const timer = window.setInterval(checkPendingNotifs, 45_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pathname]);

  const computedBalances = useMemo(() => {
    if (!needsStoreProjection || !isHydrated) return null;

    const visibleYearMonths: [string, string, string] = [
      addMonthsToYearMonth(centerYearMonth, -1),
      centerYearMonth,
      addMonthsToYearMonth(centerYearMonth, 1),
    ];

    const deletedSet = new Set(stagedDeletedTxIds);
    const mergedTransactions = [
      ...dbTransactions.filter((t) => !deletedSet.has(t.id)),
      ...stagedTransactions,
    ];

    const overrideMap = new Map<string, DailyOverrideRecord>();
    for (const o of dbDailyOverrides) overrideMap.set(o.date, o);
    if (includeSimulations) {
      for (const st of stagedOverrides) overrideMap.set(st.date, st);
    }

    const projection = calculateCashflowProjection({
      settings,
      visibleYearMonths,
      transactions: mergedTransactions,
      dailyOverrides: Array.from(overrideMap.values()),
      recurringRules,
      recurringOccurrences,
      includeSimulations,
    });

    const todayBal =
      projection.todayRow?.projectedBalance ?? settings.initialBalance;
    const centerMonthCol = projection.months[1];
    const endOfMonthRow =
      centerMonthCol.days[centerMonthCol.days.length - 1] ?? null;
    const endBal = endOfMonthRow?.projectedBalance ?? todayBal;

    return {
      currentBalance: todayBal,
      projectedEndOfMonth: endBal,
      projectedQuarterEnd: projection.quarterEndRow?.projectedBalance,
      simulationImpact: projection.totalSimulationImpactOnCurrentMonth,
    };
  }, [
    needsStoreProjection,
    isHydrated,
    centerYearMonth,
    settings,
    dbTransactions,
    dbDailyOverrides,
    recurringRules,
    recurringOccurrences,
    stagedTransactions,
    stagedOverrides,
    stagedDeletedTxIds,
    includeSimulations,
  ]);

  const hasFinanceSnapshot = !needsStoreProjection || isHydrated;
  const currentBalance =
    propCurrentBalance ??
    computedBalances?.currentBalance ??
    settings.initialBalance;
  const projectedEndOfMonth =
    propProjectedEndOfMonth ??
    computedBalances?.projectedEndOfMonth ??
    settings.initialBalance;
  const projectedQuarterEnd =
    propProjectedQuarterEnd ?? computedBalances?.projectedQuarterEnd;
  const simulationImpact =
    propSimulationImpact ?? computedBalances?.simulationImpact ?? 0;

  const prevYM = addMonthsToYearMonth(centerYearMonth, -1);
  const nextYM = addMonthsToYearMonth(centerYearMonth, 1);
  const shortMonth = (ym: string) => {
    const [mName] = formatMonthTitle(ym).split(" ");
    return mName.slice(0, 3);
  };
  const centerYear = centerYearMonth.split("-")[0];
  const quarterLabel = `${shortMonth(prevYM)} • ${shortMonth(
    centerYearMonth
  )} • ${shortMonth(nextYM)} ${centerYear}`;

  const todayLiquidity = classifyLiquidity(currentBalance);
  const endLiquidity = classifyLiquidity(projectedEndOfMonth);

  const navItems: NavTabItem[] = [
    {
      href: "/financeiro",
      label: "Fluxo",
      active: pathname === "/financeiro",
      icon: <Table2 className="w-3.5 h-3.5" />,
    },
    {
      href: "/financeiro/insights",
      label: "Dashboards",
      active: pathname === "/financeiro/insights",
      icon: <BarChart3 className="w-3.5 h-3.5" />,
    },
    {
      href: "/financeiro/notificacoes",
      label: "Notificações",
      active:
        pathname === "/financeiro/notificacoes" ||
        pathname === "/notificacoes",
      icon: <Bell className="w-3.5 h-3.5" />,
      pendingCount: pendingNotifCount,
    },
  ];

  return (
    <div
      className={`hidden lg:flex h-9 bg-surface-soft border-b border-border px-2.5 xl:px-3 items-center justify-between gap-2 select-none shrink-0 z-20 ${
        sticky ? "sticky top-[var(--topbar-h)]" : ""
      }`}
    >
      {/* Left: Financeiro Route Sub-Navigation */}
      <NavTabs
        items={navItems}
        ariaLabel="Seções do módulo Financeiro"
        layoutId="finance-subnav-pill"
        itemClassName="px-2 xl:px-2.5"
        dataNavIgnoreWhenActive
      />

      {/* Center: Quarter Selector + Inline Balance Telemetry */}
      <div className="flex items-center gap-2 xl:gap-3 min-w-0">
        <div className="flex items-center bg-surface-raised border border-border rounded-lg p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => navigateMonths(-1)}
            className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-surface active:bg-surface-inset text-content-muted hover:text-content transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset"
            aria-label="Mês anterior"
            title="Mês anterior"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={resetToCurrentQuarter}
            className="px-2 xl:px-2.5 h-7 rounded-md text-[11px] xl:text-xs font-semibold text-content hover:text-brand hover:bg-surface/70 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset"
            title="Voltar ao trimestre atual"
            aria-label="Trimestre visível: clique para voltar ao trimestre atual"
          >
            {quarterLabel}
          </button>
          <button
            type="button"
            onClick={() => navigateMonths(1)}
            className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-surface active:bg-surface-inset text-content-muted hover:text-content transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset"
            aria-label="Próximo mês"
            title="Próximo mês"
          >
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {showBalances && (
          <div className="flex items-center gap-1.5 xl:gap-2.5 text-[11px] xl:text-xs tabular-nums min-w-0">
            {hasFinanceSnapshot ? (
              <>
                <div
                  className="flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  title={`Dia atual: ${formatFullDate(settings.referenceToday)}`}
                >
                  <span className="text-content-muted font-medium">Hoje:</span>
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: todayLiquidity.hex }}
                  />
                  <span className="font-bold text-content whitespace-nowrap tabular-nums">
                    {formatBRL(currentBalance)}
                  </span>
                </div>

                <span
                  aria-hidden="true"
                  className="h-3.5 w-px bg-surface-inset shrink-0"
                />

                <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
                  <span className="text-content-muted font-medium">Fim Mês:</span>
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: endLiquidity.hex }}
                  />
                  <span className="font-bold text-content whitespace-nowrap tabular-nums">
                    {formatBRL(projectedEndOfMonth)}
                  </span>
                  {simulationImpact !== 0 && (
                    <span className="text-[10.5px] font-semibold text-warning bg-warning-soft px-1.5 py-0.5 rounded border border-warning-border whitespace-nowrap tabular-nums leading-none">
                      {formatBRL(simulationImpact, true)}
                    </span>
                  )}
                </div>

                {projectedQuarterEnd !== undefined && (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-px bg-surface-inset shrink-0"
                    />
                    <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0">
                      <span className="hidden xl:inline text-content-muted font-medium">
                        Fim Trimestre:
                      </span>
                      <span className="inline xl:hidden text-content-muted font-medium">
                        Trim.:
                      </span>
                      <span className="font-bold text-content whitespace-nowrap tabular-nums">
                        {formatBRL(projectedQuarterEnd)}
                      </span>
                    </div>
                  </>
                )}
              </>
            ) : (
              <div className="flex items-center gap-2">
                <div className="h-4 w-24 rounded bg-surface-inset animate-pulse" />
                <span
                  aria-hidden="true"
                  className="h-3.5 w-px bg-surface-inset shrink-0"
                />
                <div className="h-4 w-28 rounded bg-surface-inset animate-pulse" />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Financeiro Context Actions (RN-02: no Simular/Lançar buttons here) */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setRecurringModalOpen(true)}
          className="h-7 px-2 xl:px-2.5 rounded-lg border border-border bg-surface hover:bg-surface-raised active:bg-surface-inset text-content flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset"
        >
          <CalendarClock
            className="w-3.5 h-3.5 text-brand shrink-0"
            aria-hidden="true"
          />
          <span>Fixos</span>
        </button>

        <button
          type="button"
          onClick={() => setSettingsModalOpen(true)}
          className="h-7 px-2 xl:px-2.5 rounded-lg border border-border bg-surface hover:bg-surface-raised active:bg-surface-inset text-content flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset"
        >
          <SlidersHorizontal
            className="w-3.5 h-3.5 text-content-muted shrink-0"
            aria-hidden="true"
          />
          <span>Config</span>
        </button>
      </div>
    </div>
  );
}
