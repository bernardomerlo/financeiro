import React from "react";
import { fetchInitialCashflowData } from "../../actions";
import { getCrossModuleInsightsData } from "@/core/hub/cross-insights-server";
import { InsightsClient } from "@/modules/finance/components/insights-client";

export const dynamic = "force-dynamic";

export default async function FinanceiroInsightsPage() {
  const [initialData, initialCrossData] = await Promise.all([
    fetchInitialCashflowData(),
    getCrossModuleInsightsData(),
  ]);

  return (
    <InsightsClient
      initialData={initialData}
      initialCrossData={initialCrossData}
    />
  );
}
