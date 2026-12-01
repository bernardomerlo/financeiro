import React from "react";

export default function BujoWeekLoading() {
  return (
    <div className="max-w-6xl mx-auto px-3 py-6 space-y-3 animate-pulse">
      <div className="h-14 rounded-xl bg-white border border-[#cfd8d2]" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="h-24 rounded-xl bg-white border border-[#cfd8d2]" />
        <div className="h-24 rounded-xl bg-white border border-[#cfd8d2]" />
        <div className="h-24 rounded-xl bg-white border border-[#cfd8d2]" />
        <div className="h-24 rounded-xl bg-white border border-[#cfd8d2]" />
      </div>
      <div className="h-56 rounded-xl bg-white border border-[#cfd8d2]" />
    </div>
  );
}
