"use client";

import React, { useEffect, useRef } from "react";
import { LayoutGroup } from "framer-motion";
import { GlassLens } from "@/components/liquid-glass/glass-lens";
import { ScrollableRail } from "@/core/components/scrollable-rail";

export interface SegmentedTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  title?: string;
  group?: number;
  badge?: string | number;
  disabled?: boolean;
}

export interface SegmentedTabsProps<T extends string = string> {
  tabs: ReadonlyArray<SegmentedTabItem<T>>;
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  layoutId: string;
  desktopWrap?: boolean;
  size?: "sm" | "md";
  className?: string;
  tabClassName?: string;
}

export function SegmentedTabs<T extends string = string>({
  tabs,
  value,
  onChange,
  ariaLabel,
  layoutId,
  desktopWrap = true,
  size = "md",
  className = "",
  tabClassName = "",
}: SegmentedTabsProps<T>) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasMountedRef = useRef(false);

  const activeIndex = tabs.findIndex((t) => t.id === value && !t.disabled);
  const firstEnabledIndex = tabs.findIndex((t) => !t.disabled);

  useEffect(() => {
    const container = railRef.current;
    const activeButton = activeIndex >= 0 ? buttonRefs.current[activeIndex] : null;
    if (!container || !activeButton) return;

    // Only auto-scroll horizontally when overflowing (mobile rail), never hijack vertical scroll
    if (container.scrollWidth <= container.clientWidth + 2) {
      hasMountedRef.current = true;
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const btnRect = activeButton.getBoundingClientRect();
    const isLeftOut = btnRect.left < containerRect.left + 8;
    const isRightOut = btnRect.right > containerRect.right - 8;

    if (isLeftOut || isRightOut) {
      const targetLeft =
        activeButton.offsetLeft -
        container.clientWidth / 2 +
        activeButton.offsetWidth / 2;
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      container.scrollTo({
        left: Math.max(0, targetLeft),
        behavior:
          !hasMountedRef.current || prefersReducedMotion ? "auto" : "smooth",
      });
    }
    hasMountedRef.current = true;
  }, [activeIndex, value]);

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    const enabledIndices: number[] = [];
    for (let i = 0; i < tabs.length; i++) {
      if (!tabs[i].disabled) enabledIndices.push(i);
    }
    if (enabledIndices.length === 0) return;

    const currentEnabledPos = enabledIndices.indexOf(currentIndex);
    let nextIndex: number | null = null;

    if (e.key === "ArrowRight") {
      const nextPos =
        currentEnabledPos >= 0
          ? (currentEnabledPos + 1) % enabledIndices.length
          : 0;
      nextIndex = enabledIndices[nextPos];
    } else if (e.key === "ArrowLeft") {
      const prevPos =
        currentEnabledPos >= 0
          ? (currentEnabledPos - 1 + enabledIndices.length) %
            enabledIndices.length
          : enabledIndices.length - 1;
      nextIndex = enabledIndices[prevPos];
    } else if (e.key === "Home") {
      nextIndex = enabledIndices[0];
    } else if (e.key === "End") {
      nextIndex = enabledIndices[enabledIndices.length - 1];
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const targetTab = tabs[nextIndex];
      buttonRefs.current[nextIndex]?.focus();
      if (targetTab && targetTab.id !== value) {
        onChange(targetTab.id);
      }
    }
  };

  const sizeClasses =
    size === "sm"
      ? "py-1 px-2.5 text-xs font-semibold"
      : "py-1.5 px-3 text-xs font-bold";

  const trackPadding = size === "sm" ? "p-0.5 rounded-xl" : "p-1 rounded-xl";

  return (
    <div
      className={`bg-surface-raised border border-border ${trackPadding} min-w-0 ${className}`}
    >
      <ScrollableRail
        showArrows
        fadeColorClass="from-surface-raised"
        scrollContainerRef={railRef}
        railClassName={
          desktopWrap
            ? "overflow-x-auto md:overflow-visible no-scrollbar"
            : "overflow-x-auto no-scrollbar"
        }
        contentClassName={
          desktopWrap ? "w-max min-w-full md:w-full" : "w-max min-w-full"
        }
      >
        <LayoutGroup id={layoutId}>
          <div
            role="tablist"
            aria-label={ariaLabel}
            data-glass-host=""
            className={`relative isolate flex items-center gap-0.5 ${
              desktopWrap ? "flex-nowrap md:flex-wrap" : "flex-nowrap"
            }`}
          >
            <GlassLens value={value} />
            {tabs.map((tab, idx) => {
              const active = tab.id === value;
              const isTabStop =
                active || (activeIndex === -1 && idx === firstEnabledIndex);
              const showGroupDivider =
                idx > 0 &&
                tab.group !== undefined &&
                tabs[idx - 1].group !== undefined &&
                tab.group !== tabs[idx - 1].group;

              return (
                <React.Fragment key={tab.id}>
                  {showGroupDivider && (
                    <span
                      aria-hidden="true"
                      className="hidden xl:block h-4 w-px bg-surface-inset mx-0.5 shrink-0"
                    />
                  )}
                  <button
                    ref={(el) => {
                      buttonRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    tabIndex={isTabStop ? 0 : -1}
                    disabled={tab.disabled}
                    title={tab.title}
                    data-active={active ? "true" : undefined}
                    onClick={() => {
                      if (!tab.disabled && tab.id !== value) {
                        onChange(tab.id);
                      }
                    }}
                    onKeyDown={(e) => handleKeyDown(e, idx)}
                    className={`relative isolate rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset ${sizeClasses} ${
                      active
                        ? "text-content"
                        : "text-content-muted hover:text-content active:bg-surface-glass/60"
                    } ${
                      tab.disabled
                        ? "opacity-45 cursor-not-allowed pointer-events-none"
                        : ""
                    } ${tabClassName}`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        data-glass-highlight=""
                        className="absolute inset-0 -z-10 rounded-lg border border-border/80 bg-surface shadow-2xs [[data-glass-moving]_&]:opacity-0"
                      />
                    )}
                    {tab.icon && (
                      <span
                        className="inline-flex items-center justify-center shrink-0 text-brand"
                        aria-hidden="true"
                      >
                        {tab.icon}
                      </span>
                    )}
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && tab.badge !== "" && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none ${
                          active
                            ? "bg-success-soft text-success"
                            : "bg-[#dfe7e1] text-content-muted"
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        </LayoutGroup>
      </ScrollableRail>
    </div>
  );
}
