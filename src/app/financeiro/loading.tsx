import React from "react";
import { Loader2 } from "lucide-react";

export default function FinanceiroLoading() {
  return (
    <div className="h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17] overflow-hidden">
      <div className="h-[var(--topbar-h)] bg-white border-b border-[#d8e0da] px-3 flex items-center justify-between gap-2 overflow-hidden shrink-0">
        <div className="h-6 flex-1 max-w-[120px] sm:max-w-[260px] min-w-0 rounded-lg bg-[#eff3f0] animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-[11px] font-bold text-[#1b5e20] shrink-0 max-w-full truncate">
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          <span className="truncate">Carregando Módulo Financeiro...</span>
        </div>
        <div className="h-6 w-36 rounded-lg bg-[#eff3f0] animate-pulse hidden sm:block shrink-0" />
      </div>

      <div className="hidden lg:flex h-9 bg-[#f7faf8] border-b border-[#d8e0da] px-3 items-center justify-between gap-2 shrink-0">
        <div className="h-6 w-56 rounded-lg bg-[#e6ede8] animate-pulse" />
        <div className="h-6 w-72 rounded-lg bg-[#e6ede8] animate-pulse" />
        <div className="h-6 w-28 rounded-lg bg-[#e6ede8] animate-pulse" />
      </div>

      <div className="flex-1 p-3 flex flex-col gap-3 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 shrink-0">
          <div className="h-14 bg-white rounded-lg border border-[#cfd8d2] animate-pulse" />
          <div className="hidden lg:block h-14 bg-white rounded-lg border border-[#cfd8d2] animate-pulse" />
          <div className="hidden lg:block h-14 bg-white rounded-lg border border-[#cfd8d2] animate-pulse" />
        </div>
        <div className="flex-1 bg-white rounded-xl border border-[#cfd8d2] grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#d8e0da] overflow-hidden">
          {[0, 1, 2].map((col) => (
            <div key={col} className="p-3 space-y-2">
              <div className="h-6 bg-[#edf2ee] rounded animate-pulse" />
              <div className="space-y-1.5">
                {Array.from({ length: 16 }).map((_, idx) => (
                  <div key={idx} className="h-4 bg-[#f2f6f3] rounded animate-pulse" />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
