import React from "react";
import { Loader2 } from "lucide-react";

export default function BujoWeekLoading() {
  return (
    <div className="min-h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17]">
      <div className="h-[var(--topbar-h)] bg-white border-b border-[#d8e0da] px-3 flex items-center justify-between gap-2 overflow-hidden shrink-0">
        <div className="h-6 flex-1 max-w-[120px] sm:max-w-[260px] min-w-0 rounded-lg bg-[#eff3f0] animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-[11px] font-bold text-[#1b5e20] shrink-0 max-w-full truncate">
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          <span className="truncate">Carregando revisão semanal...</span>
        </div>
        <div className="h-6 w-28 rounded-lg bg-[#eff3f0] animate-pulse hidden sm:block shrink-0" />
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 py-4 space-y-3 animate-pulse">
        <div className="h-13 rounded-xl bg-white border border-[#cfd8d2]" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="h-24 rounded-xl bg-white border border-[#cfd8d2]" />
          <div className="h-24 rounded-xl bg-white border border-[#cfd8d2]" />
          <div className="h-24 rounded-xl bg-white border border-[#cfd8d2]" />
          <div className="h-24 rounded-xl bg-white border border-[#cfd8d2]" />
        </div>
        <div className="h-56 rounded-xl bg-white border border-[#cfd8d2]" />
      </main>
    </div>
  );
}
