"use client";

import { use } from "react";

import { QualidadeDetailView } from "@/components/fabrica/qualidade-views";

export default function FabricaQualidadeDetailPage({
  params,
}: {
  params: Promise<{ talaoId: string }>;
}) {
  const { talaoId } = use(params);
  return <QualidadeDetailView idOrTalaoId={talaoId} />;
}
