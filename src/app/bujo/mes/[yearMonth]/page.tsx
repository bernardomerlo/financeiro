import React from "react";
import { redirect } from "next/navigation";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { getBujoMonthViewData } from "@/modules/bujo/queries";
import { isValidYearMonth } from "@/modules/bujo/bujo-utils";
import { BujoShell } from "@/modules/bujo/components/bujo-shell";
import { BujoMonthView } from "@/modules/bujo/components/bujo-month-view";

export const dynamic = "force-dynamic";

export default async function BujoSpecificMonthPage({
  params,
}: {
  params: Promise<{ yearMonth: string }>;
}) {
  const { yearMonth } = await params;
  if (!isValidYearMonth(yearMonth)) {
    redirect("/bujo/mes");
  }

  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const monthData = await getBujoMonthViewData(yearMonth);

  return (
    <BujoShell todayIso={todayIso} activeYearMonth={yearMonth}>
      <BujoMonthView data={monthData} todayIso={todayIso} />
    </BujoShell>
  );
}
