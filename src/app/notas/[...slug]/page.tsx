import React from "react";
import { notFound } from "next/navigation";
import {
  getKnowledgeDashboardData,
  getNoteDetailBySlug,
} from "@/modules/knowledge/queries";
import { NoteDetailClient } from "@/modules/knowledge/components/note-detail-client";

export const dynamic = "force-dynamic";

export default async function NotaDetailPage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const fullSlug = slug.map((part) => decodeURIComponent(part)).join("/");

  const [detail, dashboard] = await Promise.all([
    getNoteDetailBySlug(fullSlug),
    getKnowledgeDashboardData(),
  ]);

  if (!detail) {
    notFound();
  }

  return (
    <NoteDetailClient initialDetail={detail} allNotes={dashboard.notes} />
  );
}
