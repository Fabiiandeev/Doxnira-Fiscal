"use client";

import { use } from "react";

import { RepresentanteDetailView } from "@/components/fabrica/vendas-views";

export default function VendasRepresentanteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <RepresentanteDetailView id={id} />;
}
