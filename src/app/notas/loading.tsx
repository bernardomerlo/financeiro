import React from "react";
import { Loader2 } from "lucide-react";

export default function NotasLoading() {
  return (
    <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-4 space-y-4">
      <div className="flex items-center justify-between gap-2 overflow-hidden bg-white rounded-2xl border border-[#cfd8d2] p-4">
        <div className="h-8 flex-1 max-w-[120px] sm:max-w-[260px] min-w-0 rounded-xl bg-[#eff3f0] animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-xs font-bold text-[#1b5e20] shrink-0 max-w-full truncate">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span className="truncate">Carregando Conhecimento...</span>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 h-80 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
        <div className="lg:col-span-5 h-80 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
      </div>
    </main>
  );
}
