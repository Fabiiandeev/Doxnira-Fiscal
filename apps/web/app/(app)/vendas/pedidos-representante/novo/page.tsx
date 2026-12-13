import { Suspense } from "react";

import { PedidoRepresentanteFormView } from "@/components/fabrica/vendas-views";

export default function VendasPedidoRepresentanteNovoPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-subtle">Carregando formulário...</div>}>
      <PedidoRepresentanteFormView />
    </Suspense>
  );
}
