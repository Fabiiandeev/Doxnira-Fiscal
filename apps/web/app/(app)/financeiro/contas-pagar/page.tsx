import { Suspense } from "react";

import { ContasPagarView } from "@/components/finance/contas-pagar-view";

export default function ContasPagarPage() {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-3xl bg-white/60" />}>
      <ContasPagarView />
    </Suspense>
  );
}
