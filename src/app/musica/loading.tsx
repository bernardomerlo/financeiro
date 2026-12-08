import React from "react";
import { Loader2 } from "lucide-react";

export default function MusicaLoading() {
  return (
    <div className="min-h-dvh flex flex-col bg-app text-content">
      <div className="h-[var(--topbar-h)] bg-surface border-b border-border px-3 flex items-center justify-between gap-2 overflow-hidden shrink-0">
        <div className="h-6 flex-1 max-w-[120px] sm:max-w-[260px] min-w-0 rounded-lg bg-surface-raised animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-soft border border-success-border text-[11px] font-bold text-success shrink-0 max-w-full truncate">
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          <span className="truncate">Carregando 1001 Albums...</span>
        </div>
        <div className="h-6 w-28 rounded-lg bg-surface-raised animate-pulse hidden sm:block shrink-0" />
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
        <div className="h-16 bg-surface rounded-2xl border border-border animate-pulse" />
        <div className="h-48 bg-surface rounded-2xl border border-border animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-44 bg-surface rounded-xl border border-border animate-pulse"
            />
          ))}
        </div>
      </main>
    </div>
  );
}
