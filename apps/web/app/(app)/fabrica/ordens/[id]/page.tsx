"use client";

import { use } from "react";

import { OrdemDetailView } from "@/components/fabrica/ordens-views";

export default function FabricaOrdemDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <OrdemDetailView id={id} />;
}
