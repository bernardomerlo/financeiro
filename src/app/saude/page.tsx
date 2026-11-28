import React from "react";
import { fetchHealthDashboardDataAction } from "@/modules/health/actions";
import { HealthDashboardClient } from "@/modules/health/components/health-dashboard-client";

export const dynamic = "force-dynamic";

export default async function SaudePage() {
  const healthData = await fetchHealthDashboardDataAction();

  return <HealthDashboardClient initialHealthData={healthData} />;
}
