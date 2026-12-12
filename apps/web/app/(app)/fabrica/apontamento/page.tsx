import { Suspense } from "react";

import { ApontamentoView } from "@/components/fabrica/apontamento-view";

export default function FabricaApontamentoPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-subtle">Carregando apontamento...</div>}>
      <ApontamentoView />
    </Suspense>
  );
}
