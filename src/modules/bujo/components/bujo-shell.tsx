"use client";

import React, { useEffect, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import {
  BookOpenCheck,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Loader2,
  Sparkles,
} from "lucide-react";
import { TopNavbar } from "@/core/components/top-navbar";
import { NavLink } from "@/core/components/nav-link";
import { startNavProgress, stopNavProgress } from "@/core/lib/nav-progress-bus";
import {
  BujoNavigationProvider,
  useBujoNavigationActions,
  useBujoNavigationState,
} from "./bujo-navigation-context";

interface BujoShellProps {
  todayIso: string;
  activeDate?: string;
  activeYearMonth?: string;
  activeYear?: number;
  children: React.ReactNode;
}

const TAB_PILL_SPRING = {
  type: "spring" as const,
  stiffness: 520,
  damping: 38,
};

function BujoShellInner({
  todayIso,
  activeDate,
  activeYearMonth,
  activeYear,
  children,
}: BujoShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const navState = useBujoNavigationState();
  const navActions = useBujoNavigationActions();
  const [isPendingRoute, startTransition] = useTransition();

  useEffect(() => {
    if (activeDate && navActions) {
      navActions.setActiveDate(activeDate);
    }
  }, [activeDate, navActions]);

  useEffect(() => {
    if (!isPendingRoute) {
      stopNavProgress("bujo-date-input");
    }
  }, [isPendingRoute]);

  const refDate = navState?.activeDate || activeDate || todayIso;
  const refYearMonth = activeYearMonth || refDate.slice(0, 7);
  const refYear = activeYear || Number(refYearMonth.slice(0, 4));

  const isWeekTab = pathname.startsWith("/bujo/semana");
  const isMonthTab = pathname.startsWith("/bujo/mes");
  const isAnnualTab = pathname.startsWith("/bujo/anual");
  const isDayTab = !isWeekTab && !isMonthTab && !isAnnualTab;
  const isDateBusy = isPendingRoute || Boolean(navState?.isLoadingDay);

  function handlePickDate(nextDate: string) {
    if (!nextDate || nextDate === refDate) return;
    if (isDayTab && navActions?.navigateToDay(nextDate)) {
      return;
    }
    startNavProgress("bujo-date-input");
    startTransition(() => {
      router.push(`/bujo/${nextDate}`);
    });
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17] overflow-x-clip">
      <TopNavbar />

      <main className="flex-1 max-w-6xl w-full min-w-0 mx-auto px-3 py-4 pb-16 space-y-3">
        {/* BuJo Module Sub-Navigation */}
        <div className="bg-white rounded-xl border border-[#cfd8d2] p-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 flex-wrap min-w-0 max-w-full">
            <div className="flex items-center gap-1.5 px-2 shrink-0">
              <BookOpenCheck className="w-4 h-4 text-[#2d6a3e] shrink-0" />
              <span className="text-xs font-extrabold text-[#141f17] whitespace-nowrap">
                Bullet Journal
              </span>
            </div>

            <LayoutGroup id="bujo-shell-tabs">
              <nav className="flex items-center bg-[#eff3f0] p-0.5 rounded-lg border border-[#d5ded8] max-w-full overflow-x-auto no-scrollbar">
                <NavLink
                  href={`/bujo/${todayIso}`}
                  data-nav-ignore={isDayTab ? "true" : undefined}
                  onClick={(e) => {
                    if (isDayTab && navActions?.navigateToDay(todayIso)) {
                      e.preventDefault();
                    }
                  }}
                  icon={
                    <CalendarDays className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />
                  }
                  spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
                  className={`relative isolate px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    isDayTab
                      ? "text-[#141f17]"
                      : "text-[#4e6153] hover:text-[#141f17]"
                  }`}
                >
                  {isDayTab && (
                    <motion.span
                      layoutId="bujo-shell-tab-pill"
                      transition={TAB_PILL_SPRING}
                      className="absolute inset-0 rounded-md bg-white shadow-2xs -z-10"
                    />
                  )}
                  <span>Diário</span>
                </NavLink>

                <NavLink
                  href="/bujo/semana"
                  icon={
                    <CalendarClock className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />
                  }
                  spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
                  className={`relative isolate px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    isWeekTab
                      ? "text-[#141f17]"
                      : "text-[#4e6153] hover:text-[#141f17]"
                  }`}
                >
                  {isWeekTab && (
                    <motion.span
                      layoutId="bujo-shell-tab-pill"
                      transition={TAB_PILL_SPRING}
                      className="absolute inset-0 rounded-md bg-white shadow-2xs -z-10"
                    />
                  )}
                  <span>Semana</span>
                </NavLink>

                <NavLink
                  href={`/bujo/mes/${refYearMonth}`}
                  icon={
                    <CalendarRange className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />
                  }
                  spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
                  className={`relative isolate px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    isMonthTab
                      ? "text-[#141f17]"
                      : "text-[#4e6153] hover:text-[#141f17]"
                  }`}
                >
                  {isMonthTab && (
                    <motion.span
                      layoutId="bujo-shell-tab-pill"
                      transition={TAB_PILL_SPRING}
                      className="absolute inset-0 rounded-md bg-white shadow-2xs -z-10"
                    />
                  )}
                  <span>Mensal</span>
                </NavLink>

                <NavLink
                  href={`/bujo/anual/${refYear}`}
                  icon={
                    <Sparkles className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />
                  }
                  spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
                  className={`relative isolate px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    isAnnualTab
                      ? "text-[#141f17]"
                      : "text-[#4e6153] hover:text-[#141f17]"
                  }`}
                >
                  {isAnnualTab && (
                    <motion.span
                      layoutId="bujo-shell-tab-pill"
                      transition={TAB_PILL_SPRING}
                      className="absolute inset-0 rounded-md bg-white shadow-2xs -z-10"
                    />
                  )}
                  <span>Log Anual</span>
                </NavLink>
              </nav>
            </LayoutGroup>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap max-w-full">
            <AnimatePresence initial={false}>
              {isDateBusy && (
                <motion.span
                  key="bujo-shell-loading"
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92 }}
                  transition={{ duration: 0.14, ease: "easeOut" }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#e8f5e9] border border-[#a5d6a7] text-[11px] font-bold text-[#1b5e20] shrink-0 whitespace-nowrap"
                >
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                  <span>Carregando...</span>
                </motion.span>
              )}
            </AnimatePresence>
            {isDayTab && (
              <input
                type="date"
                value={refDate}
                onChange={(e) => handlePickDate(e.target.value)}
                className="h-8 px-2 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] text-xs font-semibold text-[#141f17] min-w-0 max-w-full"
                title="Ir para outra data"
              />
            )}
            <NavLink
              href="/bujo"
              data-nav-ignore={isDayTab ? "true" : undefined}
              onClick={(e) => {
                if (isDayTab && navActions?.navigateToDay(todayIso)) {
                  e.preventDefault();
                }
              }}
              spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
              className="h-8 px-2.5 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-xs font-bold text-[#2d6a3e] flex items-center gap-1 shrink-0 whitespace-nowrap"
            >
              <span>Hoje</span>
            </NavLink>
          </div>
        </div>

        {children}
      </main>
    </div>
  );
}

export function BujoShell(props: BujoShellProps) {
  return (
    <BujoNavigationProvider initialDate={props.activeDate ?? null}>
      <BujoShellInner {...props} />
    </BujoNavigationProvider>
  );
}
