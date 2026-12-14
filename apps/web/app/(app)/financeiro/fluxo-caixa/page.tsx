import { Suspense } from "react";

import { FluxoCaixaView } from "@/components/finance/fluxo-caixa-view";

export default function FluxoCaixaPage() {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-3xl bg-white/60" />}>
      <FluxoCaixaView />
    </Suspense>
  );
}
