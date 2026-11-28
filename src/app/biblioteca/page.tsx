import React from "react";
import { getLibraryDashboardData } from "@/modules/library/queries";
import { LibraryDashboardClient } from "@/modules/library/components/library-dashboard-client";

export const dynamic = "force-dynamic";

export default async function BibliotecaPage() {
  const initialData = await getLibraryDashboardData();

  return <LibraryDashboardClient initialData={initialData} />;
}
