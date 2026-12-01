import React from "react";
import {
  fetchInitialCashflowData,
  fetchMobileNotificationsAction,
} from "../../actions";
import { InsightsClient } from "@/modules/finance/components/insights-client";

export const dynamic = "force-dynamic";

export default async function FinanceiroInsightsPage() {
  const [initialData, initialNotifications] = await Promise.all([
    fetchInitialCashflowData(),
    fetchMobileNotificationsAction(500),
  ]);

  return (
    <InsightsClient
      initialData={initialData}
      initialNotifications={initialNotifications}
    />
  );
}
