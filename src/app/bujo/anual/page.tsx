import React from "react";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import { getBujoAnnualViewData } from "@/modules/bujo/queries";
import { BujoShell } from "@/modules/bujo/components/bujo-shell";
import { BujoAnnualView } from "@/modules/bujo/components/bujo-annual-view";

export const dynamic = "force-dynamic";

export default async function BujoCurrentAnnualPage() {
  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );
  const currentYear = Number(todayIso.slice(0, 4));
  const annualData = await getBujoAnnualViewData(currentYear);

  return (
    <BujoShell todayIso={todayIso} activeYear={currentYear}>
      <BujoAnnualView data={annualData} todayIso={todayIso} />
    </BujoShell>
  );
}
