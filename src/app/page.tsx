import React from "react";
import { getTodayIsoDate } from "@/lib/cashflow-engine";
import {
  fetchInitialCashflowData,
  fetchMobileNotificationsAction,
} from "./actions";
import { fetchHealthDashboardDataAction } from "@/modules/health/actions";
import { getBujoDayViewData } from "@/modules/bujo/queries";
import { getLibraryDashboardData } from "@/modules/library/queries";
import { getKnowledgeDashboardData } from "@/modules/knowledge/queries";
import { HubOverviewClient } from "@/core/hub/hub-overview-client";

export const dynamic = "force-dynamic";

export default async function HubHomePage() {
  const todayIso = getTodayIsoDate(
    new Date(),
    process.env.APP_TIMEZONE || undefined
  );

  const [
    cashflowData,
    notifications,
    healthData,
    todayBujo,
    libraryData,
    knowledgeData,
  ] = await Promise.all([
    fetchInitialCashflowData(),
    fetchMobileNotificationsAction(),
    fetchHealthDashboardDataAction(),
    getBujoDayViewData(todayIso),
    getLibraryDashboardData(),
    getKnowledgeDashboardData(),
  ]);

  return (
    <HubOverviewClient
      initialCashflowData={cashflowData}
      initialNotifications={notifications}
      initialHealthData={healthData}
      initialTodayBujo={todayBujo}
      initialLibrarySummary={libraryData.summary}
      initialReadingBooks={libraryData.books
        .filter((b) => b.status === "reading")
        .slice(0, 2)
        .map((b) => ({
          id: b.id,
          title: b.title,
          author: b.author,
          currentPage: b.currentPage,
          totalPages: b.totalPages,
          progressPct: b.progressPct,
        }))}
      initialKnowledgeStats={knowledgeData.stats}
    />
  );
}
