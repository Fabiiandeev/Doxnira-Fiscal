"use client";

import { use } from "react";

import { ModeloDetailView } from "@/components/fabrica/modelo-detail-view";

export default function FabricaModeloDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <ModeloDetailView id={id} />;
}
