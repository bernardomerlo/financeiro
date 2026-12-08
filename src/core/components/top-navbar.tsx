"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import {
  BarChart3,
  Bell,
  BookOpenCheck,
  Disc3,
  HeartPulse,
  Layers,
  LayoutGrid,
  Library,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Wallet,
} from "lucide-react";
import { openGlobalSearchPalette } from "./global-command-palette";
import { SPRING_SNAPPY, TabPill } from "./motion-primitives";
import { NavLink } from "./nav-link";
import { ScrollableRail } from "./scrollable-rail";
import { ThemeControl } from "./theme-control";
import { useCashflowStore } from "@/store/use-cashflow-store";

export function TopNavbar() {
  const pathname = usePathname();
  const setSettingsModalOpen = useCashflowStore((s) => s.setSettingsModalOpen);

  const isHubHome = pathname === "/" || pathname.startsWith("/hub");
  const isBujoModule = pathname.startsWith("/bujo");
  const isLibraryModule = pathname.startsWith("/biblioteca");
  const isMusicModule = pathname.startsWith("/musica");
  const isNotesModule =
    pathname.startsWith("/notas") || pathname.startsWith("/conhecimento");
  const isFinanceModule =
    pathname.startsWith("/financeiro") || pathname.startsWith("/notificacoes");
  const isHealthModule = pathname.startsWith("/saude");
  const isInsightsModule = pathname.startsWith("/insights");
  const isFinanceInsights = pathname.includes("insights") && isFinanceModule;
  const isFinanceNotifications =
    pathname.includes("notificacoes") && isFinanceModule;

  const [pendingNotifCount, setPendingNotifCount] = useState(0);
  const mobileNavRef = useRef<HTMLDivElement | null>(null);

  const modules = [
    {
      href: "/",
      label: "Hub",
      title: "Visão Geral do Hub",
      active: isHubHome,
      icon: LayoutGrid,
    },
    {
      href: "/bujo",
      label: "BuJo",
      title: "Bullet Journal",
      active: isBujoModule,
      icon: BookOpenCheck,
    },
    {
      href: "/biblioteca",
      label: "Biblioteca",
      title: "Biblioteca & Leituras",
      active: isLibraryModule,
      icon: Library,
    },
    {
      href: "/musica",
      label: "Música",
      title: "1001 Albums Generator",
      active: isMusicModule,
      icon: Disc3,
    },
    {
      href: "/notas",
      label: "Notas",
      title: "Conhecimento & Notas",
      active: isNotesModule,
      icon: Layers,
    },
    {
      href: "/financeiro",
      label: "Financeiro",
      title: "Módulo Financeiro",
      active: isFinanceModule,
      icon: Wallet,
    },
    {
      href: "/saude",
      label: "Saúde",
      title: "Módulo Samsung Health",
      active: isHealthModule,
      icon: HeartPulse,
    },
    {
      href: "/insights",
      label: "BI 360°",
      title: "Central Personal BI 360°",
      active: isInsightsModule,
      icon: Sparkles,
    },
  ] as const;

  useEffect(() => {
    const container = mobileNavRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[data-active="true"]');
    if (!activeEl || container.scrollWidth <= container.clientWidth + 2) return;

    const containerRect = container.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();
    if (
      activeRect.left < containerRect.left + 8 ||
      activeRect.right > containerRect.right - 8
    ) {
      const targetLeft =
        activeEl.offsetLeft -
        container.clientWidth / 2 +
        activeEl.offsetWidth / 2;
      container.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: "auto",
      });
    }
  }, [pathname]);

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

  const notifAriaLabel =
    pendingNotifCount > 0
      ? `Notificações bancárias (${pendingNotifCount} pendente${
          pendingNotifCount > 1 ? "s" : ""
        })`
      : "Notificações bancárias";

  return (
    <header className="sticky top-0 z-30 w-full h-[var(--topbar-h)] bg-surface-glass backdrop-blur-xs border-b border-border select-none shrink-0">
      {/* MOBILE LAYOUT (< lg) */}
      <div className="flex lg:hidden h-full px-2 items-center justify-between gap-1.5">
        <ScrollableRail
          fadeColorClass="from-surface"
          className="flex-1 min-w-0"
          scrollContainerRef={mobileNavRef}
        >
          <LayoutGroup id="mobile-hub-nav">
            <nav
              aria-label="Navegação principal do Hub"
              className="flex items-center gap-1 py-1"
            >
              {modules.map((mod) => {
                const Icon = mod.icon;
                return (
                  <NavLink
                    key={mod.href}
                    href={mod.href}
                    aria-current={mod.active ? "page" : undefined}
                    data-active={mod.active ? "true" : undefined}
                    title={mod.title}
                    icon={
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          mod.active ? "text-success" : "text-brand"
                        }`}
                        aria-hidden="true"
                      />
                    }
                    spinnerClassName="w-3.5 h-3.5 animate-spin shrink-0 text-brand"
                    className={`relative isolate h-8 px-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                      mod.active
                        ? "text-success"
                        : "text-content-muted hover:text-content active:bg-surface-raised"
                    }`}
                  >
                    {mod.active && (
                      <TabPill
                        layoutId="mobile-hub-nav-pill"
                        className="absolute inset-0 -z-10 rounded-lg bg-success-soft border border-success-border/80"
                      />
                    )}
                    <span>{mod.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </LayoutGroup>
        </ScrollableRail>

        <div className="flex items-center gap-1 shrink-0">
          <ThemeControl />
          <button
            type="button"
            onClick={openGlobalSearchPalette}
            className="w-9 h-9 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised active:bg-surface-inset text-content-muted flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            aria-label="Buscar no Hub (Ctrl+K)"
            title="Buscar no Hub (Ctrl+K)"
          >
            <Search className="w-4 h-4 text-brand" aria-hidden="true" />
          </button>

          {pathname !== "/financeiro" && (
            <NavLink
              href="/financeiro/notificacoes"
              aria-current={isFinanceNotifications ? "page" : undefined}
              icon={
                <Bell
                  className="w-4 h-4 text-brand shrink-0"
                  aria-hidden="true"
                />
              }
              spinnerClassName="w-4 h-4 animate-spin text-brand shrink-0"
              className={`w-9 h-9 rounded-lg border flex items-center justify-center relative shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                isFinanceNotifications
                  ? "border-success-border bg-success-soft text-success"
                  : "border-border bg-surface-soft hover:bg-surface-raised active:bg-surface-inset text-content-muted"
              }`}
              aria-label={notifAriaLabel}
              title="Notificações bancárias"
            >
              <AnimatePresence>
                {pendingNotifCount > 0 && (
                  <motion.span
                    key="mobile-notif-badge"
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0, opacity: 0 }}
                    transition={SPRING_SNAPPY}
                    className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-brand-strong-bg text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none shadow-2xs"
                  >
                    {pendingNotifCount}
                  </motion.span>
                )}
              </AnimatePresence>
            </NavLink>
          )}

          {isFinanceModule && (
            <>
              <NavLink
                href={isFinanceInsights ? "/financeiro" : "/financeiro/insights"}
                icon={
                  isFinanceInsights ? (
                    <Table2
                      className="w-4 h-4 text-brand shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <BarChart3
                      className="w-4 h-4 text-brand shrink-0"
                      aria-hidden="true"
                    />
                  )
                }
                spinnerClassName="w-4 h-4 animate-spin text-brand shrink-0"
                className="w-9 h-9 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised active:bg-surface-inset text-content-muted flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                aria-label={
                  isFinanceInsights
                    ? "Voltar para Planilha / Fluxo"
                    : "Abrir Dashboards"
                }
                title={
                  isFinanceInsights
                    ? "Voltar para Planilha / Fluxo"
                    : "Abrir Dashboards"
                }
              />

              <button
                type="button"
                onClick={() => setSettingsModalOpen(true)}
                className="w-9 h-9 rounded-lg border border-border bg-surface hover:bg-surface-raised active:bg-surface-inset text-content-muted flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                aria-label="Configurações"
                title="Configurações"
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* DESKTOP LAYOUT (lg+) */}
      <div className="hidden lg:flex h-full px-3 items-center justify-between gap-3">
        <LayoutGroup id="desktop-hub-nav">
          <nav
            aria-label="Navegação principal do Hub"
            className="flex items-center gap-1 min-w-0"
          >
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <NavLink
                  key={mod.href}
                  href={mod.href}
                  aria-current={mod.active ? "page" : undefined}
                  title={mod.title}
                  icon={
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        mod.active ? "text-success" : "text-brand"
                      }`}
                      aria-hidden="true"
                    />
                  }
                  spinnerClassName="w-3.5 h-3.5 animate-spin shrink-0 text-brand"
                  className={`relative isolate whitespace-nowrap shrink-0 h-8 px-2.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                    mod.active
                      ? "text-success"
                      : "text-content-muted hover:text-content hover:bg-surface-raised/70 active:bg-surface-inset"
                  }`}
                >
                  {mod.active && (
                    <TabPill
                      layoutId="desktop-hub-nav-pill"
                      className="absolute inset-0 -z-10 rounded-lg bg-success-soft border border-success-border/80"
                    />
                  )}
                  <span>{mod.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </LayoutGroup>

        <div className="flex items-center gap-1.5 shrink-0">
          <ThemeControl />
          <button
            type="button"
            onClick={openGlobalSearchPalette}
            className="h-8 px-2.5 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised active:bg-surface-inset text-xs font-semibold text-content-muted hover:text-content flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            title="Buscar Notas, Livros e BuJo (Ctrl+K)"
            aria-label="Buscar no Hub (Ctrl+K)"
          >
            <Search
              className="w-3.5 h-3.5 text-brand shrink-0"
              aria-hidden="true"
            />
            <span>Buscar</span>
            <kbd className="px-1.5 py-0.5 rounded bg-surface border border-border text-[10px] font-bold text-content-muted leading-none">
              Ctrl+K
            </kbd>
          </button>

          {!isFinanceModule && (
            <NavLink
              href="/financeiro/notificacoes"
              icon={
                <Bell
                  className="w-4 h-4 text-brand shrink-0"
                  aria-hidden="true"
                />
              }
              spinnerClassName="w-4 h-4 animate-spin text-brand shrink-0"
              className="h-8 w-8 rounded-lg border border-border bg-surface-soft hover:bg-surface-raised active:bg-surface-inset text-content-muted hover:text-content flex items-center justify-center relative shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              aria-label={notifAriaLabel}
              title="Notificações bancárias"
            >
              <AnimatePresence>
                {pendingNotifCount > 0 && (
                  <motion.span
                    key="desktop-notif-badge"
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0, opacity: 0 }}
                    transition={SPRING_SNAPPY}
                    className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-brand-strong-bg text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none shadow-2xs"
                  >
                    {pendingNotifCount}
                  </motion.span>
                )}
              </AnimatePresence>
            </NavLink>
          )}
        </div>
      </div>
    </header>
  );
}
