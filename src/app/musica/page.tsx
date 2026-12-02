import React from "react";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { getMusicDashboardData } from "@/modules/music/queries";
import { MusicDashboardClient } from "@/modules/music/components/music-dashboard-client";

export const dynamic = "force-dynamic";

export default async function MusicaPage() {
  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const initialData = await getMusicDashboardData(todayIso);

  return <MusicDashboardClient initialData={initialData} />;
}
