import React from "react";
import { getBiHubServerPayload } from "@/core/bi/server";
import { BiHubClient } from "@/core/bi/components/bi-hub-client";

export const dynamic = "force-dynamic";

export default async function CentralInsightsPage() {
  const payload = await getBiHubServerPayload();
  return <BiHubClient payload={payload} />;
}
