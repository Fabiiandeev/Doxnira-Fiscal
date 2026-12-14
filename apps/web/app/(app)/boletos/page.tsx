import { Suspense } from "react";

import { BoletosView } from "@/components/boletos/boletos-view";

export default function BoletosPage() {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-3xl bg-white/60" />}>
      <BoletosView />
    </Suspense>
  );
}
