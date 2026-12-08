import React from "react";
import { Loader2 } from "lucide-react";

export default function FinanceiroLoading() {
  return (
    <div className="h-dvh flex flex-col bg-app text-content overflow-hidden">
      <div className="h-[var(--topbar-h)] bg-surface border-b border-border px-3 flex items-center justify-between gap-2 overflow-hidden shrink-0">
        <div className="h-6 flex-1 max-w-[120px] sm:max-w-[260px] min-w-0 rounded-lg bg-surface-raised animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-soft border border-success-border text-[11px] font-bold text-success shrink-0 max-w-full truncate">
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          <span className="truncate">Carregando Módulo Financeiro...</span>
        </div>
        <div className="h-6 w-36 rounded-lg bg-surface-raised animate-pulse hidden sm:block shrink-0" />
      </div>

      <div className="hidden lg:flex h-9 bg-surface-soft border-b border-border px-3 items-center justify-between gap-2 shrink-0">
        <div className="h-6 w-56 rounded-lg bg-surface-raised animate-pulse" />
        <div className="h-6 w-72 rounded-lg bg-surface-raised animate-pulse" />
        <div className="h-6 w-28 rounded-lg bg-surface-raised animate-pulse" />
      </div>

      <div className="flex-1 p-3 flex flex-col gap-3 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 shrink-0">
          <div className="h-14 bg-surface rounded-lg border border-border animate-pulse" />
          <div className="hidden lg:block h-14 bg-surface rounded-lg border border-border animate-pulse" />
          <div className="hidden lg:block h-14 bg-surface rounded-lg border border-border animate-pulse" />
        </div>
        <div className="flex-1 bg-surface rounded-xl border border-border grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#d8e0da] overflow-hidden">
          {[0, 1, 2].map((col) => (
            <div key={col} className="p-3 space-y-2">
              <div className="h-6 bg-surface-soft rounded animate-pulse" />
              <div className="space-y-1.5">
                {Array.from({ length: 16 }).map((_, idx) => (
                  <div key={idx} className="h-4 bg-surface-soft rounded animate-pulse" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
