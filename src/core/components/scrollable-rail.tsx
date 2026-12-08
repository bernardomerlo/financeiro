"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { GlassButton } from "@/components/liquid-glass/glass-button";

export interface ScrollableRailProps {
  children: React.ReactNode;
  className?: string;
  railClassName?: string;
  contentClassName?: string;
  fadeColorClass?: string;
  showArrows?: boolean;
  stepPx?: number;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
}

export function ScrollableRail({
  children,
  className = "",
  railClassName = "overflow-x-auto no-scrollbar",
  contentClassName = "flex items-center w-max min-w-full",
  fadeColorClass = "from-surface",
  showArrows = false,
  stepPx = 180,
  scrollContainerRef,
}: ScrollableRailProps) {
  const internalScrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const assignScrollRef = useCallback(
    (node: HTMLDivElement | null) => {
      internalScrollRef.current = node;
      if (scrollContainerRef) {
        scrollContainerRef.current = node;
      }
    },
    [scrollContainerRef]
  );

  const measureOverflow = useCallback(() => {
    const el = internalScrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const hasOverflow = scrollWidth - clientWidth > 2;
    const nextLeft = hasOverflow && scrollLeft > 2;
    const nextRight = hasOverflow && scrollLeft + clientWidth < scrollWidth - 2;

    setCanScrollLeft((prev) => (prev === nextLeft ? prev : nextLeft));
    setCanScrollRight((prev) => (prev === nextRight ? prev : nextRight));
  }, []);

  useEffect(() => {
    const el = internalScrollRef.current;
    if (!el) return;

    measureOverflow();

    const handleScroll = () => measureOverflow();
    el.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", measureOverflow, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => measureOverflow());
      ro.observe(el);
      if (contentRef.current) {
        ro.observe(contentRef.current);
      }
    }

    return () => {
      el.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", measureOverflow);
      ro?.disconnect();
    };
  }, [measureOverflow, children]);

  const scrollByDirection = useCallback(
    (direction: -1 | 1) => {
      const el = internalScrollRef.current;
      if (!el) return;
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollBy({
        left: direction * stepPx,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    },
    [stepPx]
  );

  return (
    <div className={`flex items-center gap-1 min-w-0 ${className}`}>
      {showArrows && canScrollLeft && (
        <GlassButton
          type="button"
          size="sm"
          material="tinted"
          pull={false}
          onClick={() => scrollByDirection(-1)}
          aria-label="Rolar abas para a esquerda"
          title="Rolar abas para a esquerda"
          className="!h-7 !w-7 !px-0 shrink-0 rounded-md bg-surface-glass text-content-muted hover:text-content shadow-2xs"
        >
          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
        </GlassButton>
      )}

      <div className="relative flex-1 min-w-0">
        {canScrollLeft && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r ${fadeColorClass} to-transparent z-10`}
          />
        )}

        <div
          ref={assignScrollRef}
          className={`min-w-0 overflow-y-hidden ${railClassName}`}
        >
          <div ref={contentRef} className={contentClassName}>
            {children}
          </div>
        </div>

        {canScrollRight && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l ${fadeColorClass} to-transparent z-10`}
          />
        )}
      </div>

      {showArrows && canScrollRight && (
        <GlassButton
          type="button"
          size="sm"
          material="tinted"
          pull={false}
          onClick={() => scrollByDirection(1)}
          aria-label="Rolar abas para a direita"
          title="Rolar abas para a direita"
          className="!h-7 !w-7 !px-0 shrink-0 rounded-md bg-surface-glass text-content-muted hover:text-content shadow-2xs"
        >
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </GlassButton>
      )}
    </div>
  );
}
