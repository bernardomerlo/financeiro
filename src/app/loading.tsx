import React from "react";
import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    <div className="min-h-dvh flex flex-col bg-app text-content">
      <div className="h-[var(--topbar-h)] bg-surface border-b border-border px-3 flex items-center justify-between gap-2 overflow-hidden shrink-0">
        <div className="h-6 flex-1 max-w-[120px] sm:max-w-[260px] min-w-0 rounded-lg bg-surface-raised animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-soft border border-success-border text-[11px] font-bold text-success shrink-0 max-w-full truncate">
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          <span className="truncate">Carregando Hub Pessoal...</span>
        </div>
        <div className="h-6 w-32 rounded-lg bg-surface-raised animate-pulse hidden sm:block shrink-0" />
      </div>

      <main className="flex-1 max-w-[1640px] w-full mx-auto px-3 sm:px-6 py-4 space-y-3">
        <div className="h-20 bg-surface rounded-xl border border-border p-3 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[0, 1, 2].map((col) => (
            <div
              key={col}
              className="h-64 bg-surface rounded-xl border border-border p-4 space-y-3 animate-pulse"
            >
              <div className="h-5 w-1/2 bg-surface-raised rounded" />
              <div className="h-4 w-3/4 bg-surface-raised rounded" />
              <div className="h-28 bg-app rounded-lg" />
              <div className="h-8 bg-surface-raised rounded-lg" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
