"use client";

import { use } from "react";

import { MarketplacePedidoDetailView } from "@/components/fabrica/marketplaces-fabrica-views";

export default function MarketplacesPedidoDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <MarketplacePedidoDetailView id={id} />;
}
