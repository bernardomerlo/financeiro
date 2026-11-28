import React from "react";
import { getKnowledgeDashboardData } from "@/modules/knowledge/queries";
import { KnowledgeWorkspaceShell } from "@/modules/knowledge/components/knowledge-workspace-shell";

export const dynamic = "force-dynamic";

export default async function NotasLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const data = await getKnowledgeDashboardData();

  return (
    <KnowledgeWorkspaceShell initialNotes={data.notes}>
      {children}
    </KnowledgeWorkspaceShell>
  );
}
