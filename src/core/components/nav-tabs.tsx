"use client";

import React from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { NavLink } from "@/core/components/nav-link";
import { SPRING_SNAPPY, TabPill } from "@/core/components/motion-primitives";

export interface NavTabItem {
  href: string;
  label: string;
  active: boolean;
  icon?: React.ReactNode;
  title?: string;
  badge?: number | string;
  pendingCount?: number;
  ariaLabel?: string;
}

export interface NavTabsProps {
  items: ReadonlyArray<NavTabItem>;
  ariaLabel: string;
  layoutId: string;
  className?: string;
  itemClassName?: string;
  onItemClick?: (item: NavTabItem) => void;
  dataNavIgnoreWhenActive?: boolean;
}

export function NavTabs({
  items,
  ariaLabel,
  layoutId,
  className = "",
  itemClassName = "",
  onItemClick,
  dataNavIgnoreWhenActive = false,
}: NavTabsProps) {
  return (
    <LayoutGroup id={layoutId}>
      <nav
        aria-label={ariaLabel}
        className={`inline-flex items-center bg-surface-raised p-0.5 rounded-lg border border-border ${className}`}
      >
        {items.map((item) => {
          const badgeValue =
            item.badge !== undefined && item.badge !== "" && item.badge !== 0
              ? item.badge
              : item.pendingCount !== undefined && item.pendingCount > 0
              ? item.pendingCount
              : undefined;

          return (
            <NavLink
              key={item.href}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              aria-label={item.ariaLabel}
              title={item.title}
              data-active={item.active ? "true" : undefined}
              data-nav-ignore={
                dataNavIgnoreWhenActive && item.active ? "true" : undefined
              }
              onClick={onItemClick ? () => onItemClick(item) : undefined}
              icon={
                item.icon ? (
                  <span
                    className="relative z-10 inline-flex items-center justify-center w-3.5 h-3.5 shrink-0 text-brand"
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                ) : undefined
              }
              spinnerClassName="w-3.5 h-3.5 animate-spin text-brand shrink-0 relative z-10"
              className={`relative isolate px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset ${
                item.active
                  ? "text-content"
                  : "text-content-muted hover:text-content active:bg-surface-glass/60"
              } ${itemClassName}`}
            >
              {item.active && (
                <TabPill
                  layoutId={layoutId}
                  className="absolute inset-0 -z-10 rounded-md bg-surface shadow-2xs border border-border/80"
                />
              )}
              <span className="relative z-10">{item.label}</span>
              <AnimatePresence>
                {badgeValue !== undefined && (
                  <motion.span
                    key={`${item.href}-badge`}
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0, opacity: 0 }}
                    transition={SPRING_SNAPPY}
                    className="relative z-10 min-w-[16px] h-4 px-1.5 rounded-full bg-brand-strong-bg text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none"
                  >
                    {badgeValue}
                  </motion.span>
                )}
              </AnimatePresence>
            </NavLink>
          );
        })}
      </nav>
    </LayoutGroup>
  );
}
