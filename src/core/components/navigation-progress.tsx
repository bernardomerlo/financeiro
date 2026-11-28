"use client";

import React, { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import {
  clearAllNavProgress,
  startNavProgress,
  subscribeNavProgress,
} from "@/core/lib/nav-progress-bus";

export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isNavigating, setIsNavigating] = useState(false);
  const [showPill, setShowPill] = useState(false);
  const [progress, setProgress] = useState(0);

  // Subscribe to explicit start/stop signals + global link clicks
  useEffect(() => {
    const unsubscribe = subscribeNavProgress((active) => {
      setIsNavigating(active);
    });

    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#")) return;

      let parsed: URL;
      try {
        parsed = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }

      if (parsed.origin !== window.location.origin) return;

      const currentUrl =
        window.location.pathname + window.location.search;
      const nextUrl = parsed.pathname + parsed.search;

      // Ignore clicks pointing cleanly to the exact current URL
      if (currentUrl === nextUrl) return;

      startNavProgress("click");
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      unsubscribe();
      document.removeEventListener("click", handleClick, true);
    };
  }, []);

  // Route change completed -> immediately finish progress bar
  const searchKey = searchParams?.toString() ?? "";
  useEffect(() => {
    clearAllNavProgress();
  }, [pathname, searchKey]);

  // Animate progress smoothly and delay floating pill by 90ms to avoid flicker
  useEffect(() => {
    if (!isNavigating) {
      setShowPill(false);
      setProgress(0);
      return;
    }

    setProgress(22);
    const step1 = window.setTimeout(() => setProgress(58), 90);
    const step2 = window.setTimeout(() => setProgress(84), 450);
    const pillTimer = window.setTimeout(() => setShowPill(true), 90);

    return () => {
      window.clearTimeout(step1);
      window.clearTimeout(step2);
      window.clearTimeout(pillTimer);
    };
  }, [isNavigating]);

  if (!isNavigating) return null;

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[9999] pointer-events-none"
      role="status"
      aria-live="polite"
      aria-label="Carregando navegação"
    >
      {/* Top 3px animated emerald progress bar */}
      <div className="h-[3px] w-full bg-[#e8f5e9]/70 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#2d6a3e] via-[#49af5d] to-[#1b5e20] transition-all duration-300 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Explicit visible pill indicator for perceptible loading states */}
      {showPill && (
        <div className="flex justify-center pt-2 px-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#141f17]/92 text-white text-[11px] font-bold shadow-lg border border-[#2d6a3e]/60 backdrop-blur-xs">
            <Loader2 className="w-3 h-3 animate-spin text-[#7bc96f]" />
            <span>Carregando...</span>
          </div>
        </div>
      )}
    </div>
  );
}
