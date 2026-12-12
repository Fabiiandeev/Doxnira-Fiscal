"use client";

import { use } from "react";

import { FichaTecnicaView } from "@/components/fabrica/ficha-tecnica-view";

export default function FabricaModeloFichaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <FichaTecnicaView modelId={id} />;
}
