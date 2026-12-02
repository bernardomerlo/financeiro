import React from "react";
import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    <div className="min-h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17]">
      <div className="h-[var(--topbar-h)] bg-white border-b border-[#d8e0da] px-3 flex items-center justify-between gap-2 overflow-hidden shrink-0">
        <div className="h-6 flex-1 max-w-[120px] sm:max-w-[260px] min-w-0 rounded-lg bg-[#eff3f0] animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-[11px] font-bold text-[#1b5e20] shrink-0 max-w-full truncate">
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          <span className="truncate">Carregando Hub Pessoal...</span>
        </div>
        <div className="h-6 w-32 rounded-lg bg-[#eff3f0] animate-pulse hidden sm:block shrink-0" />
      </div>

      <main className="flex-1 max-w-[1640px] w-full mx-auto px-3 sm:px-6 py-4 space-y-3">
        <div className="h-20 bg-white rounded-xl border border-[#cfd8d2] p-3 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[0, 1, 2].map((col) => (
            <div
              key={col}
              className="h-64 bg-white rounded-xl border border-[#cfd8d2] p-4 space-y-3 animate-pulse"
            >
              <div className="h-5 w-1/2 bg-[#e8f0ea] rounded" />
              <div className="h-4 w-3/4 bg-[#eff3f0] rounded" />
              <div className="h-28 bg-[#f4f6f4] rounded-lg" />
              <div className="h-8 bg-[#eff3f0] rounded-lg" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
