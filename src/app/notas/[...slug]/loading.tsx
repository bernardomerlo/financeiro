import React from "react";
import { Loader2 } from "lucide-react";

export default function NotaDetailLoading() {
  return (
    <div className="min-h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17]">
      <div className="h-11 bg-white border-b border-[#d8e0da] px-3 flex items-center justify-between">
        <div className="h-6 w-64 rounded-lg bg-[#eff3f0] animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-[11px] font-bold text-[#1b5e20]">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>Carregando nota...</span>
        </div>
        <div className="h-6 w-28 rounded-lg bg-[#eff3f0] animate-pulse hidden sm:block" />
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-3 space-y-3">
        <div className="h-12 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          <div className="lg:col-span-8 space-y-3">
            <div className="h-28 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
            <div className="h-96 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
          </div>
          <div className="lg:col-span-4 space-y-3">
            <div className="h-44 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
            <div className="h-32 bg-white rounded-2xl border border-[#cfd8d2] animate-pulse" />
          </div>
        </div>
      </main>
    </div>
  );
}
