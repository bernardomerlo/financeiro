import React from "react";
import { getKnowledgeDashboardData } from "@/modules/knowledge/queries";
import { KnowledgeHomeClient } from "@/modules/knowledge/components/knowledge-home-client";

export const dynamic = "force-dynamic";

export default async function NotasPage({
  searchParams,
}: {
  searchParams: Promise<{ space?: string; q?: string }>;
}) {
  const [initialData, params] = await Promise.all([
    getKnowledgeDashboardData(),
    searchParams,
  ]);

  return (
    <KnowledgeHomeClient
      initialData={initialData}
      initialSpace={params.space}
      initialQuery={params.q ?? ""}
    />
  );
}
