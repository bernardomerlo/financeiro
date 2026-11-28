"use client";

import React, { useMemo } from "react";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  BarChart3,
  Table2,
  CalendarClock,
  SlidersHorizontal,
  Bell,
  HeartPulse,
  Layers,
  LayoutGrid,
  Library,
  Search,
  Wallet,
  BookOpenCheck,
} from "lucide-react";
import { openGlobalSearchPalette } from "./global-command-palette";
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
import { NavLink } from "./nav-link";

let headerHydratePromise: Promise<void> | null = null;

function ensureFinanceStoreHydrated() {
  if (useCashflowStore.getState().isHydrated) return;
  if (!headerHydratePromise) {
    headerHydratePromise = fetch("/api/finance/header", {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.ok && data.cashflowData && !useCashflowStore.getState().isHydrated) {
          useCashflowStore.getState().hydrateFromServer(data.cashflowData);
        }
      })
      .catch(() => {
        // Silently ignored; user can still navigate to /financeiro to hydrate
      })
      .finally(() => {
        headerHydratePromise = null;
      });
  }
}

interface TopNavbarProps {
  currentBalance?: number;
  projectedEndOfMonth?: number;
  projectedQuarterEnd?: number;
  simulationImpact?: number;
  onExportCSV?: () => void;
}

export function TopNavbar({
  currentBalance: propCurrentBalance,
  projectedEndOfMonth: propProjectedEndOfMonth,
  projectedQuarterEnd: propProjectedQuarterEnd,
  simulationImpact: propSimulationImpact,
}: TopNavbarProps) {
  const pathname = usePathname();
  const isHealthModule = pathname.startsWith("/saude");
  const isBujoModule = pathname.startsWith("/bujo");
  const isLibraryModule = pathname.startsWith("/biblioteca");
  const isNotesModule =
    pathname.startsWith("/notas") || pathname.startsWith("/conhecimento");
  const isFinanceModule =
    pathname.startsWith("/financeiro") ||
    pathname.startsWith("/insights") ||
    pathname.startsWith("/notificacoes");
  const isHubHome = pathname === "/" || pathname.startsWith("/hub");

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
    setSettingsModalOpen,
    setRecurringModalOpen,
  } = useCashflowStore();

  const needsStoreProjection =
    propCurrentBalance === undefined || propProjectedEndOfMonth === undefined;

  React.useEffect(() => {
    const syncToday = () => {
      syncCurrentDate(getLocalTodayIsoDate());
    };
    syncToday();
    const interval = window.setInterval(syncToday, 60_000);
    return () => window.clearInterval(interval);
  }, [syncCurrentDate]);

  React.useEffect(() => {
    if (needsStoreProjection && !isHydrated) {
      ensureFinanceStoreHydrated();
    }
  }, [needsStoreProjection, isHydrated]);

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
  const quarterLabel = `${shortMonth(prevYM)} • ${shortMonth(centerYearMonth)} • ${shortMonth(nextYM)} ${centerYear}`;

  const todayLiquidity = classifyLiquidity(currentBalance);
  const endLiquidity = classifyLiquidity(projectedEndOfMonth);
  const [pendingNotifCount, setPendingNotifCount] = React.useState(0);

  React.useEffect(() => {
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
          // ignore
        });
    };
    checkPendingNotifs();
    const timer = window.setInterval(checkPendingNotifs, 45_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pathname]);

  return (
    <>
      {/* MOBILE HEADER: Hub Module Switcher + Quick Actions */}
      <header className="flex lg:hidden h-12 bg-white border-b border-[#d8e0da] px-2.5 items-center justify-between gap-1.5 select-none shrink-0 z-30 sticky top-0">
        <div className="flex items-center gap-1 min-w-0 overflow-x-auto thin-scroll">
          <NavLink
            href="/"
            icon={<LayoutGrid className="w-3.5 h-3.5 shrink-0" />}
            spinnerClassName="w-3.5 h-3.5 animate-spin shrink-0"
            className={`h-8 px-2 rounded-lg border flex items-center gap-1 shrink-0 text-xs font-bold transition-colors ${
              isHubHome
                ? "bg-[#2d6a3e] border-[#2d6a3e] text-white"
                : "bg-[#eff3f0] border-[#d5ded8] text-[#141f17]"
            }`}
            title="Hub Central"
          >
            <span>Hub</span>
          </NavLink>

          <div className="flex items-center bg-[#eff3f0] p-0.5 rounded-lg border border-[#d5ded8] shrink-0">
            <NavLink
              href="/bujo"
              icon={<BookOpenCheck className="w-3 h-3 text-[#2d6a3e] shrink-0" />}
              spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
              className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
                isBujoModule
                  ? "bg-white text-[#141f17] shadow-2xs"
                  : "text-[#4e6153]"
              }`}
            >
              <span>BuJo</span>
            </NavLink>
            <NavLink
              href="/biblioteca"
              icon={<Library className="w-3 h-3 text-[#2d6a3e] shrink-0" />}
              spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
              className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
                isLibraryModule
                  ? "bg-white text-[#141f17] shadow-2xs"
                  : "text-[#4e6153]"
              }`}
            >
              <span>Biblioteca</span>
            </NavLink>
            <NavLink
              href="/notas"
              icon={<Layers className="w-3 h-3 text-[#2d6a3e] shrink-0" />}
              spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
              className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
                isNotesModule
                  ? "bg-white text-[#141f17] shadow-2xs"
                  : "text-[#4e6153]"
              }`}
            >
              <span>Notas</span>
            </NavLink>
            <NavLink
              href="/financeiro"
              icon={<Wallet className="w-3 h-3 text-[#2d6a3e] shrink-0" />}
              spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
              className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
                isFinanceModule
                  ? "bg-white text-[#141f17] shadow-2xs"
                  : "text-[#4e6153]"
              }`}
            >
              <span>Finanças</span>
            </NavLink>
            <NavLink
              href="/saude"
              icon={<HeartPulse className="w-3 h-3 text-[#2d6a3e] shrink-0" />}
              spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
              className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
                isHealthModule
                  ? "bg-white text-[#141f17] shadow-2xs"
                  : "text-[#4e6153]"
              }`}
            >
              <span>Saúde</span>
            </NavLink>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={openGlobalSearchPalette}
            className="w-8 h-8 rounded-lg border border-[#d5ded8] bg-[#f8faf8] active:bg-[#eff3f0] text-[#4e6153] flex items-center justify-center cursor-pointer"
            aria-label="Buscar no Hub (Ctrl+K)"
            title="Buscar no Hub (Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 text-[#2d6a3e]" />
          </button>

          <NavLink
            href="/financeiro/notificacoes"
            icon={<Bell className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />}
            spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
            className={`w-8 h-8 rounded-lg border flex items-center justify-center relative ${
              pathname.includes("notificacoes")
                ? "border-[#2d6a3e] bg-[#e8f5e9] text-[#1b5e20]"
                : "border-[#d5ded8] bg-[#f8faf8] active:bg-[#eff3f0] text-[#4e6153]"
            }`}
            aria-label="Notificações"
            title="Notificações"
          >
            {pendingNotifCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#1b5e20] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {pendingNotifCount}
              </span>
            )}
          </NavLink>

          {isFinanceModule && (
            <>
              <NavLink
                href={
                  pathname.includes("insights")
                    ? "/financeiro"
                    : "/financeiro/insights"
                }
                icon={<BarChart3 className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />}
                spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
                className="w-8 h-8 rounded-lg border border-[#d5ded8] bg-[#f8faf8] active:bg-[#eff3f0] text-[#4e6153] flex items-center justify-center"
                aria-label="Dashboards"
                title="Dashboards"
              />

              <button
                type="button"
                onClick={() => setSettingsModalOpen(true)}
                className="w-8 h-8 rounded-lg border border-[#d5ded8] bg-white active:bg-[#eff3f0] text-[#4e6153] flex items-center justify-center cursor-pointer"
                aria-label="Configurações"
                title="Configurações"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* DESKTOP HEADER: Global Hub Switcher + Module Sub-Navigation */}
      <header className="hidden lg:flex h-11 bg-white border-b border-[#d8e0da] px-3 items-center justify-between gap-2 select-none shrink-0 z-30">
        {/* Left: Global Hub Module Switcher + Feature Sub-navigation */}
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-[#141f17] text-white p-0.5 rounded-lg">
            <NavLink
              href="/"
              icon={<LayoutGrid className="w-3.5 h-3.5 shrink-0" />}
              className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                isHubHome
                  ? "bg-[#2d6a3e] text-white"
                  : "text-[#c5d1c8] hover:text-white"
              }`}
              title="Visão Geral do Hub"
            >
              <span>Hub</span>
            </NavLink>

            <NavLink
              href="/bujo"
              icon={<BookOpenCheck className="w-3.5 h-3.5 shrink-0" />}
              className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                isBujoModule
                  ? "bg-[#2d6a3e] text-white"
                  : "text-[#c5d1c8] hover:text-white"
              }`}
              title="Bullet Journal"
            >
              <span>BuJo</span>
            </NavLink>

            <NavLink
              href="/biblioteca"
              icon={<Library className="w-3.5 h-3.5 shrink-0" />}
              className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                isLibraryModule
                  ? "bg-[#2d6a3e] text-white"
                  : "text-[#c5d1c8] hover:text-white"
              }`}
              title="Biblioteca & Leituras"
            >
              <span>Biblioteca</span>
            </NavLink>

            <NavLink
              href="/notas"
              icon={<Layers className="w-3.5 h-3.5 shrink-0" />}
              className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                isNotesModule
                  ? "bg-[#2d6a3e] text-white"
                  : "text-[#c5d1c8] hover:text-white"
              }`}
              title="Conhecimento & Notas"
            >
              <span>Notas</span>
            </NavLink>

            <NavLink
              href="/financeiro"
              icon={<Wallet className="w-3.5 h-3.5 shrink-0" />}
              className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                isFinanceModule
                  ? "bg-[#2d6a3e] text-white"
                  : "text-[#c5d1c8] hover:text-white"
              }`}
              title="Módulo Financeiro"
            >
              <span>Financeiro</span>
            </NavLink>

            <NavLink
              href="/saude"
              icon={<HeartPulse className="w-3.5 h-3.5 shrink-0" />}
              className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center gap-1.5 transition-colors ${
                isHealthModule
                  ? "bg-[#2d6a3e] text-white"
                  : "text-[#c5d1c8] hover:text-white"
              }`}
              title="Módulo Samsung Health"
            >
              <span>Saúde</span>
            </NavLink>
          </div>

          <button
            type="button"
            onClick={openGlobalSearchPalette}
            className="h-8 px-2.5 rounded-lg border border-[#d5ded8] bg-[#f8faf8] hover:bg-[#eff3f0] text-xs font-semibold text-[#4e6153] flex items-center gap-1.5 cursor-pointer"
            title="Buscar Notas, Livros e BuJo (Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 text-[#2d6a3e]" />
            <span className="hidden xl:inline">Buscar</span>
            <kbd className="px-1 py-0.5 rounded bg-white border border-[#d5ded8] text-[9px] font-bold text-[#526657]">
              Ctrl+K
            </kbd>
          </button>

          {/* Financeiro Sub-navigation */}
          {isFinanceModule && (
            <>
              <nav className="flex items-center bg-[#eff3f0] p-0.5 rounded-lg border border-[#d5ded8]">
                {[
                  { href: "/financeiro", label: "Fluxo", icon: Table2 },
                  {
                    href: "/financeiro/insights",
                    label: "Dashboards",
                    icon: BarChart3,
                  },
                  {
                    href: "/financeiro/notificacoes",
                    label: "Notificações",
                    icon: Bell,
                  },
                ].map((tab) => {
                  const isActive =
                    pathname === tab.href ||
                    (tab.href === "/financeiro/insights" &&
                      pathname === "/insights") ||
                    (tab.href === "/financeiro/notificacoes" &&
                      pathname === "/notificacoes");
                  const Icon = tab.icon;
                  return (
                    <NavLink
                      key={tab.href}
                      href={tab.href}
                      icon={<Icon className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />}
                      spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                        isActive
                          ? "bg-white text-[#141f17] shadow-2xs border border-[#d5ded8]/80"
                          : "text-[#4e6153] hover:text-[#141f17]"
                      }`}
                    >
                      <span>{tab.label}</span>
                      {tab.href === "/financeiro/notificacoes" &&
                        pendingNotifCount > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-[#1b5e20] text-white text-[10px] font-bold tabular-nums">
                            {pendingNotifCount}
                          </span>
                        )}
                    </NavLink>
                  );
                })}
              </nav>

              <div className="flex items-center bg-[#eff3f0] border border-[#d5ded8] rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => navigateMonths(-1)}
                  className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-white text-[#4e6153] hover:text-[#141f17] transition-colors cursor-pointer"
                  aria-label="Mês anterior"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={resetToCurrentQuarter}
                  className="px-2.5 h-6 text-xs font-semibold text-[#141f17] hover:text-[#2d6a3e] transition-colors cursor-pointer"
                >
                  {quarterLabel}
                </button>
                <button
                  type="button"
                  onClick={() => navigateMonths(1)}
                  className="w-6 h-6 flex items-center justify-center rounded-md hover:bg-white text-[#4e6153] hover:text-[#141f17] transition-colors cursor-pointer"
                  aria-label="Próximo mês"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Center: Live Balances */}
        <div className="hidden lg:flex items-center gap-2 text-xs tabular-nums">
          {hasFinanceSnapshot ? (
            <>
              <div
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#eff3f0] border border-[#d5ded8]"
                title={`Dia atual: ${formatFullDate(settings.referenceToday)}`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: todayLiquidity.hex }}
                />
                <span className="text-[#526657] font-medium">Hoje:</span>
                <span className="font-bold text-[#141f17]">
                  {formatBRL(currentBalance)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#eff3f0] border border-[#d5ded8]">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: endLiquidity.hex }}
                />
                <span className="text-[#526657] font-medium">Fim Mês:</span>
                <span className="font-bold text-[#141f17]">
                  {formatBRL(projectedEndOfMonth)}
                </span>
                {simulationImpact !== 0 && (
                  <span className="text-[11px] font-semibold text-[#7c5800] bg-[#fff3cd] px-1.5 py-0.2 rounded border border-[#ffe69c]">
                    {formatBRL(simulationImpact, true)}
                  </span>
                )}
              </div>

              {projectedQuarterEnd !== undefined && isFinanceModule && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#eff3f0] border border-[#d5ded8]">
                  <span className="text-[#526657] font-medium">Fim Trimestre:</span>
                  <span className="font-bold text-[#141f17]">
                    {formatBRL(projectedQuarterEnd)}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2">
              <div className="h-7 w-28 rounded-lg bg-[#eff3f0] border border-[#d5ded8] animate-pulse" />
              <div className="h-7 w-32 rounded-lg bg-[#eff3f0] border border-[#d5ded8] animate-pulse" />
            </div>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5">
          {isFinanceModule ? (
            <>
              <button
                type="button"
                onClick={() => setRecurringModalOpen(true)}
                className="h-7 px-2.5 rounded-lg border border-[#d5ded8] bg-white hover:bg-[#eff3f0] text-[#141f17] flex items-center gap-1 text-xs font-medium cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5 text-[#2d6a3e]" />
                <span>Fixos</span>
              </button>

              <button
                type="button"
                onClick={() => setSettingsModalOpen(true)}
                className="h-7 px-2.5 rounded-lg border border-[#d5ded8] bg-white hover:bg-[#eff3f0] text-[#141f17] flex items-center gap-1 text-xs font-medium cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#4e6153]" />
                <span>Config</span>
              </button>
            </>
          ) : (
            <NavLink
              href="/financeiro/notificacoes"
              icon={<Bell className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />}
              spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
              className="h-7 px-2.5 rounded-lg border border-[#d5ded8] bg-white hover:bg-[#eff3f0] text-[#141f17] flex items-center gap-1.5 text-xs font-semibold"
            >
              <span>Notificações</span>
              {pendingNotifCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#1b5e20] text-white text-[10px] font-bold tabular-nums">
                  {pendingNotifCount}
                </span>
              )}
            </NavLink>
          )}
        </div>
      </header>
    </>
  );
}
