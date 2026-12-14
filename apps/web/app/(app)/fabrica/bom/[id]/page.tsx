"use client";

import { use } from "react";

import { BomDetailView } from "@/components/fabrica/bom-views";

export default function FabricaBomDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <BomDetailView id={id} />;
}
