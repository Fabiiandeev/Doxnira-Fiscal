"use client";

import { use } from "react";

import { RemessaDetailView } from "@/components/fabrica/remessas-views";

export default function FabricaRemessaDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <RemessaDetailView id={id} />;
}
