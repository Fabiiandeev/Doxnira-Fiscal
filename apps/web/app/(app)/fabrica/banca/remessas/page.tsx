import { Suspense } from "react";

import { RemessasListView } from "@/components/fabrica/remessas-views";

export default function FabricaRemessasPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-subtle">Carregando remessas...</div>}>
      <RemessasListView />
    </Suspense>
  );
}
