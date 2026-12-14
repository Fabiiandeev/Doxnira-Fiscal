"use client";

import { use } from "react";

import { EstoqueSkuDetailView } from "@/components/fabrica/estoque-views";

export default function FabricaEstoqueDetailPage({
  params,
}: {
  params: Promise<{ skuId: string }>;
}) {
  const { skuId } = use(params);
  return <EstoqueSkuDetailView skuId={skuId} />;
}
