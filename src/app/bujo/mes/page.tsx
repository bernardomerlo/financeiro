import React from "react";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { getBujoMonthViewData } from "@/modules/bujo/queries";
import { BujoShell } from "@/modules/bujo/components/bujo-shell";
import { BujoMonthView } from "@/modules/bujo/components/bujo-month-view";

export const dynamic = "force-dynamic";

export default async function BujoCurrentMonthPage() {
  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const currentYM = todayIso.slice(0, 7);
  const monthData = await getBujoMonthViewData(currentYM);

  return (
    <BujoShell todayIso={todayIso} activeYearMonth={currentYM}>
      <BujoMonthView data={monthData} todayIso={todayIso} />
    </BujoShell>
  );
}
