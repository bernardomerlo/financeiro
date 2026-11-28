"use client";

import React, { useEffect, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpenCheck,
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
  useBujoNavigation,
} from "./bujo-navigation-context";

interface BujoShellProps {
  todayIso: string;
  activeDate?: string;
  activeYearMonth?: string;
  activeYear?: number;
  children: React.ReactNode;
}

function BujoShellInner({
  todayIso,
  activeDate,
  activeYearMonth,
  activeYear,
  children,
}: BujoShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const nav = useBujoNavigation();
  const [isPendingRoute, startTransition] = useTransition();

  useEffect(() => {
    if (activeDate && nav) {
      nav.setActiveDate(activeDate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDate]);

  useEffect(() => {
    if (!isPendingRoute) {
      stopNavProgress("bujo-date-input");
    }
  }, [isPendingRoute]);

  const refDate = nav?.activeDate || activeDate || todayIso;
  const refYearMonth = activeYearMonth || refDate.slice(0, 7);
  const refYear = activeYear || Number(refYearMonth.slice(0, 4));

  const isMonthTab = pathname.startsWith("/bujo/mes");
  const isAnnualTab = pathname.startsWith("/bujo/anual");
  const isDayTab = !isMonthTab && !isAnnualTab;
  const isDateBusy = isPendingRoute || Boolean(nav?.isLoadingDay);

  function handlePickDate(nextDate: string) {
    if (!nextDate || nextDate === refDate) return;
    if (isDayTab && nav?.navigateToDay(nextDate)) {
      return;
    }
    startNavProgress("bujo-date-input");
    startTransition(() => {
      router.push(`/bujo/${nextDate}`);
    });
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17]">
      <TopNavbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 py-4 pb-16 space-y-3">
        {/* BuJo Module Sub-Navigation */}
        <div className="bg-white rounded-xl border border-[#cfd8d2] p-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 px-2">
              <BookOpenCheck className="w-4 h-4 text-[#2d6a3e]" />
              <span className="text-xs font-extrabold text-[#141f17]">
                Bullet Journal
              </span>
            </div>

            <nav className="flex items-center bg-[#eff3f0] p-0.5 rounded-lg border border-[#d5ded8]">
              <NavLink
                href={`/bujo/${todayIso}`}
                onClick={(e) => {
                  if (isDayTab && nav?.navigateToDay(todayIso)) {
                    e.preventDefault();
                  }
                }}
                icon={<CalendarDays className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />}
                spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
                className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  isDayTab
                    ? "bg-white text-[#141f17] shadow-2xs"
                    : "text-[#4e6153] hover:text-[#141f17]"
                }`}
              >
                <span>Diário</span>
              </NavLink>

              <NavLink
                href={`/bujo/mes/${refYearMonth}`}
                icon={<CalendarRange className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />}
                spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
                className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  isMonthTab
                    ? "bg-white text-[#141f17] shadow-2xs"
                    : "text-[#4e6153] hover:text-[#141f17]"
                }`}
              >
                <span>Mensal</span>
              </NavLink>

              <NavLink
                href={`/bujo/anual/${refYear}`}
                icon={<Sparkles className="w-3.5 h-3.5 text-[#2d6a3e] shrink-0" />}
                spinnerClassName="w-3.5 h-3.5 animate-spin text-[#2d6a3e] shrink-0"
                className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  isAnnualTab
                    ? "bg-white text-[#141f17] shadow-2xs"
                    : "text-[#4e6153] hover:text-[#141f17]"
                }`}
              >
                <span>Log Anual</span>
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-1.5">
            {isDateBusy && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#e8f5e9] border border-[#a5d6a7] text-[11px] font-bold text-[#1b5e20]">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Carregando...</span>
              </span>
            )}
            {isDayTab && (
              <input
                type="date"
                value={refDate}
                onChange={(e) => handlePickDate(e.target.value)}
                className="h-8 px-2 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] text-xs font-semibold text-[#141f17]"
                title="Ir para outra data"
              />
            )}
            <NavLink
              href="/bujo"
              onClick={(e) => {
                if (isDayTab && nav?.navigateToDay(todayIso)) {
                  e.preventDefault();
                }
              }}
              spinnerClassName="w-3 h-3 animate-spin text-[#2d6a3e] shrink-0"
              className="h-8 px-2.5 rounded-lg border border-[#cfd8d2] bg-[#f8faf8] hover:bg-[#eff3f0] text-xs font-bold text-[#2d6a3e] flex items-center gap-1"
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
