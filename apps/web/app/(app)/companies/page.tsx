import type { Metadata } from "next";
import { Suspense } from "react";

import { CompaniesView } from "@/components/companies/companies-view";

export const metadata: Metadata = { title: "Empresas" };

export default function CompaniesPage() {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-3xl bg-white/60" />}>
      <CompaniesView />
    </Suspense>
  );
}
