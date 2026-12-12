import { Suspense } from "react";

import { RemessaFormView } from "@/components/fabrica/remessas-views";

export default function FabricaNovaRemessaPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-sm text-subtle">Carregando formulário...</div>}>
      <RemessaFormView />
    </Suspense>
  );
}
