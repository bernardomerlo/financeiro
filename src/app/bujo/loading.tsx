import React from "react";
import { Loader2 } from "lucide-react";

export default function BujoLoading() {
  return (
    <div className="min-h-dvh flex flex-col bg-[#f4f6f4] text-[#141f17]">
      <div className="h-11 bg-white border-b border-[#d8e0da] px-3 flex items-center justify-between">
        <div className="h-6 w-60 rounded-lg bg-[#eff3f0] animate-pulse" />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e8f5e9] border border-[#a5d6a7] text-[11px] font-bold text-[#1b5e20]">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>Carregando Bullet Journal...</span>
        </div>
        <div className="h-6 w-28 rounded-lg bg-[#eff3f0] animate-pulse hidden sm:block" />
      </div>

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 py-4 space-y-3">
        <div className="h-13 bg-white rounded-xl border border-[#cfd8d2] px-3 flex items-center justify-between animate-pulse">
          <div className="h-7 w-72 rounded-lg bg-[#eff3f0]" />
          <div className="h-7 w-40 rounded-lg bg-[#eff3f0]" />
        </div>

        <div className="h-16 bg-white rounded-xl border border-[#cfd8d2] p-3 animate-pulse flex items-center justify-between">
          <div className="h-6 w-64 rounded bg-[#e8f0ea]" />
          <div className="h-7 w-56 rounded-lg bg-[#eff3f0]" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 space-y-3">
            <div className="h-56 bg-white rounded-xl border border-[#cfd8d2] p-3.5 space-y-2.5 animate-pulse">
              <div className="h-4 w-40 bg-[#e8f0ea] rounded" />
              <div className="h-9 bg-[#eff3f0] rounded-lg" />
              <div className="h-9 bg-[#f4f6f4] rounded-lg" />
              <div className="h-9 bg-[#f4f6f4] rounded-lg" />
            </div>
            <div className="h-28 bg-white rounded-xl border border-[#cfd8d2] p-3.5 animate-pulse" />
          </div>
          <div className="lg:col-span-7 space-y-3">
            <div className="h-24 bg-white rounded-xl border border-[#cfd8d2] p-3.5 animate-pulse" />
            <div className="h-80 bg-white rounded-xl border border-[#cfd8d2] p-3.5 space-y-2.5 animate-pulse">
              <div className="h-4 w-44 bg-[#e8f0ea] rounded" />
              <div className="h-64 bg-[#f8faf8] rounded-lg" />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
