import { Suspense } from "react";

import { QualidadeFormView } from "@/components/fabrica/qualidade-views";

export default function FabricaQualidadeNovoPage() {
  return (
    <Suspense
      fallback={
        <div className="py-10 text-center text-sm text-subtle">Carregando formulário de inspeção...</div>
      }
    >
      <QualidadeFormView />
    </Suspense>
  );
}
