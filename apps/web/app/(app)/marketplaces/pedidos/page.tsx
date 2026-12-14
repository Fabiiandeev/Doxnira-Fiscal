import { Suspense } from "react";

import { MarketplacePedidosListView } from "@/components/fabrica/marketplaces-fabrica-views";

export default function MarketplacesPedidosPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-subtle">Carregando pedidos...</div>}>
      <MarketplacePedidosListView />
    </Suspense>
  );
}
