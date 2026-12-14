"use client";

import { use } from "react";

import { CusteioModeloView } from "@/components/fabrica/custeio-views";

export default function FabricaCusteioModeloPage({
  params,
}: {
  params: Promise<{ modeloId: string }>;
}) {
  const { modeloId } = use(params);
  return <CusteioModeloView modeloId={modeloId} />;
}
