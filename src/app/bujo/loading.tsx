import React from "react";
import { Loader2 } from "lucide-react";

export default function BujoLoading() {
  return (
    <div className="min-h-dvh flex flex-col bg-app text-content">
      <div className="h-[var(--topbar-h)] bg-surface border-b border-border px-3 flex items-center justify-between gap-2 overflow-hidden shrink-0">
        <div className="h-6 flex-1 max-w-[120px] sm:max-w-[260px] min-w-0 rounded-lg bg-surface-raised animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-soft border border-success-border text-[11px] font-bold text-success shrink-0 max-w-full truncate">
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          <span className="truncate">Carregando Bullet Journal...</span>
        </div>
        <div className="h-6 w-28 rounded-lg bg-surface-raised animate-pulse hidden sm:block shrink-0" />
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 py-4 space-y-3">
        <div className="h-13 bg-surface rounded-xl border border-border px-3 flex items-center justify-between gap-2 overflow-hidden animate-pulse">
          <div className="h-7 flex-1 max-w-[160px] sm:max-w-[280px] min-w-0 rounded-lg bg-surface-raised" />
          <div className="h-7 w-24 sm:w-40 shrink-0 rounded-lg bg-surface-raised" />
        </div>

        <div className="h-16 bg-surface rounded-xl border border-border p-3 animate-pulse flex items-center justify-between gap-2 overflow-hidden">
          <div className="h-6 flex-1 max-w-[150px] sm:max-w-[256px] min-w-0 rounded bg-surface-raised" />
          <div className="h-7 w-24 sm:w-56 shrink-0 rounded-lg bg-surface-raised" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 space-y-3">
            <div className="h-56 bg-surface rounded-xl border border-border p-3.5 space-y-2.5 animate-pulse">
              <div className="h-4 w-40 bg-surface-raised rounded" />
              <div className="h-9 bg-surface-raised rounded-lg" />
              <div className="h-9 bg-app rounded-lg" />
              <div className="h-9 bg-app rounded-lg" />
            </div>
            <div className="h-28 bg-surface rounded-xl border border-border p-3.5 animate-pulse" />
          </div>
          <div className="lg:col-span-7 space-y-3">
            <div className="h-24 bg-surface rounded-xl border border-border p-3.5 animate-pulse" />
            <div className="h-80 bg-surface rounded-xl border border-border p-3.5 space-y-2.5 animate-pulse">
              <div className="h-4 w-44 bg-surface-raised rounded" />
              <div className="h-64 bg-surface-soft rounded-lg" />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
