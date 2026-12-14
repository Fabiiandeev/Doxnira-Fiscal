"use client";

import { use } from "react";

import { PedidoRepresentanteDetailView } from "@/components/fabrica/vendas-views";

export default function VendasPedidoRepresentanteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <PedidoRepresentanteDetailView id={id} />;
}
