import React from "react";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { getBujoWeekViewData } from "@/modules/bujo/queries";
import { BujoShell } from "@/modules/bujo/components/bujo-shell";
import { BujoWeekView } from "@/modules/bujo/components/bujo-week-view";

export const dynamic = "force-dynamic";

export default async function BujoCurrentWeekPage() {
  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const weekData = await getBujoWeekViewData(todayIso, todayIso);

  return (
    <BujoShell todayIso={todayIso} activeDate={todayIso}>
      <BujoWeekView data={weekData} todayIso={todayIso} />
    </BujoShell>
  );
}
