import { Suspense } from "react";

import { BomListView } from "@/components/fabrica/bom-views";

export default function FabricaBomPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-subtle">Carregando BOMs...</div>}>
      <BomListView />
    </Suspense>
  );
}
