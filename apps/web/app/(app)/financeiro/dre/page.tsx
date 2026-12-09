import { Suspense } from "react";

import { DreView } from "@/components/finance/dre-view";

export default function DrePage() {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-3xl bg-white/60" />}>
      <DreView />
    </Suspense>
  );
}
