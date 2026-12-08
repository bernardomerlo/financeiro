import React from "react";
import { Loader2 } from "lucide-react";

export default function NotasLoading() {
  return (
    <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-4 space-y-4">
      <div className="flex items-center justify-between gap-2 overflow-hidden bg-surface rounded-2xl border border-border p-4">
        <div className="h-8 flex-1 max-w-[120px] sm:max-w-[260px] min-w-0 rounded-xl bg-surface-raised animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success-soft border border-success-border text-xs font-bold text-success shrink-0 max-w-full truncate">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span className="truncate">Carregando Conhecimento...</span>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 h-80 bg-surface rounded-2xl border border-border animate-pulse" />
        <div className="lg:col-span-5 h-80 bg-surface rounded-2xl border border-border animate-pulse" />
      </div>
    </main>
  );
}
