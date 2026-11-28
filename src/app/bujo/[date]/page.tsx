import React from "react";
import { redirect } from "next/navigation";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { getBujoDayViewData } from "@/modules/bujo/queries";
import { isValidIsoDate } from "@/modules/bujo/bujo-utils";
import { BujoShell } from "@/modules/bujo/components/bujo-shell";
import { BujoDayView } from "@/modules/bujo/components/bujo-day-view";

export const dynamic = "force-dynamic";

export default async function BujoSpecificDayPage({
  params,
}: {
  params: Promise<{ date: string }>;
}) {
  const { date } = await params;
  if (!isValidIsoDate(date)) {
    redirect("/bujo");
  }

  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const dayData = await getBujoDayViewData(date);

  return (
    <BujoShell todayIso={todayIso} activeDate={date}>
      <BujoDayView data={dayData} todayIso={todayIso} />
    </BujoShell>
  );
}
