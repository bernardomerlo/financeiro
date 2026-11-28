import React from "react";
import { notFound } from "next/navigation";
import { getBookDetailData } from "@/modules/library/queries";
import { BookDetailClient } from "@/modules/library/components/book-detail-client";

export const dynamic = "force-dynamic";

export default async function BibliotecaBookPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const detail = await getBookDetailData(id);

  if (!detail) {
    notFound();
  }

  return <BookDetailClient initialDetail={detail} />;
}
