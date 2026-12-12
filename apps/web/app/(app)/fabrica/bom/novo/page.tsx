import { Suspense } from "react";

import { BomFormView } from "@/components/fabrica/bom-views";

export default function FabricaNovaBomPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-subtle">Carregando formulário...</div>}>
      <BomFormView />
    </Suspense>
  );
}
