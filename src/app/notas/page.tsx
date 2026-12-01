import React, { Suspense } from "react";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import {
  getEnrichedTicketsData,
  getKnowledgeDashboardData,
  getKnowledgeHealthData,
  getTicketSlaConfig,
} from "@/modules/knowledge/queries";
import {
  KnowledgeHomeClient,
  type KnowledgeMainView,
} from "@/modules/knowledge/components/knowledge-home-client";

export const dynamic = "force-dynamic";

export default async function NotasPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    folder?: string;
    focus?: string;
    q?: string;
  }>;
}) {
  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );

  const [initialData, initialTickets, initialHealthReport, initialSlaConfig, params] =
    await Promise.all([
      getKnowledgeDashboardData(),
      getEnrichedTicketsData(),
      getKnowledgeHealthData(todayIso),
      getTicketSlaConfig(),
      searchParams,
    ]);

  const viewParam: KnowledgeMainView =
    params.view === "tickets" ||
    params.view === "graph" ||
    params.view === "health"
      ? params.view
      : "home";

  return (
    <Suspense fallback={null}>
      <KnowledgeHomeClient
        initialData={initialData}
        initialTickets={initialTickets}
        initialHealthReport={initialHealthReport}
        initialSlaConfig={initialSlaConfig}
        todayIso={todayIso}
        initialView={viewParam}
        initialFolder={params.folder ?? ""}
        initialFocusSlug={params.focus ?? ""}
        initialQuery={params.q ?? ""}
      />
    </Suspense>
  );
}
