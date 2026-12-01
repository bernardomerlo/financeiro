import React from "react";
import { Loader2 } from "lucide-react";

export default function NotaDetailLoading() {
  return (
    <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-3 space-y-3">
      <div className="h-12 bg-white rounded-2xl border border-[#cfd8d2] px-4 flex items-center justify-between gap-2 overflow-hidden">
        <div className="h-5 flex-1 max-w-[120px] sm:max-w-[260px] min-w-0 rounded-lg bg-[#eff3f0] animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-[11px] font-bold text-[#1b5e20] shrink-0 max-w-full truncate">
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          <span className="truncate">Carregando nota...</span>
        </div>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 space-y-3">
          <div className="h-28 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
          <div className="h-96 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
        </div>
        <div className="xl:col-span-4 space-y-3">
          <div className="h-72 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
          <div className="h-36 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
        </div>
      </div>
    </main>
  );
}
