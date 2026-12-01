import React from "react";
import { redirect } from "next/navigation";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { isValidIsoDate } from "@/modules/bujo/bujo-utils";
import { getBujoWeekViewData } from "@/modules/bujo/queries";
import { BujoShell } from "@/modules/bujo/components/bujo-shell";
import { BujoWeekView } from "@/modules/bujo/components/bujo-week-view";

export const dynamic = "force-dynamic";

export default async function BujoSpecificWeekPage({
  params,
}: {
  params: Promise<{ weekStart: string }>;
}) {
  const { weekStart } = await params;
  if (!isValidIsoDate(weekStart)) {
    redirect("/bujo/semana");
  }

  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const weekData = await getBujoWeekViewData(weekStart, todayIso);

  return (
    <BujoShell todayIso={todayIso} activeDate={weekStart}>
      <BujoWeekView data={weekData} todayIso={todayIso} />
    </BujoShell>
  );
}
