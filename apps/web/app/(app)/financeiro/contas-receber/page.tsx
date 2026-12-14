import { Suspense } from "react";

import { ContasReceberView } from "@/components/finance/contas-receber-view";

export default function ContasReceberPage() {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-3xl bg-white/60" />}>
      <ContasReceberView />
    </Suspense>
  );
}
