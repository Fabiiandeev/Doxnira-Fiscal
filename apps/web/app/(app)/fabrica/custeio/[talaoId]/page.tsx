"use client";

import { use } from "react";

import { CusteioDetailView } from "@/components/fabrica/custeio-views";

export default function FabricaCusteioDetailPage({
  params,
}: {
  params: Promise<{ talaoId: string }>;
}) {
  const { talaoId } = use(params);
  return <CusteioDetailView talaoId={talaoId} />;
}
