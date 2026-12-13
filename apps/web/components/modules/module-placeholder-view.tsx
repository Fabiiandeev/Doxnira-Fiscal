"use client";

import { ArrowRight, Compass } from "lucide-react";
import Link from "next/link";

import { AccountantPortalView } from "@/components/accountant/accountant-portal-view";
import { MarketplacesRealView } from "@/components/marketplaces/marketplaces-real-view";
import { FinanceModuleView } from "@/components/modules/finance-module-view";
import { ModuleView } from "@/components/modules/module-view";
import { AutomationRealView } from "@/components/operations/automation-real-view";
import { CommerceRealView } from "@/components/operations/commerce-real-view";
import { PurchasesRealView } from "@/components/operations/purchases-real-view";
import { SalesRealView } from "@/components/operations/sales-real-view";
import { StockRealView } from "@/components/operations/stock-real-view";
import { PageHeader } from "@/components/page-header";
import { UsersRealView } from "@/components/settings/users-real-view";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

function titleFromPath(segments: string[]) {
  if (segments.length === 0) return "Módulo";
  return segments
    .at(-1)!
    .replace(/-/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function ModulePlaceholderView({ segments }: { segments: string[] }) {
  const path = `/${segments.join("/")}`;

  if (path === "/finance" || path.startsWith("/finance/")) {
    return <FinanceModuleView />;
  }

  if (path === "/stock" || path.startsWith("/stock/")) {
    return <StockRealView />;
  }

  if (path === "/purchases" || path.startsWith("/purchases/")) {
    return <PurchasesRealView />;
  }

  if (path === "/sales" || path.startsWith("/sales/")) {
    return <SalesRealView />;
  }

  if (path === "/automation" || path.startsWith("/automation/")) {
    return <AutomationRealView />;
  }

  if (path === "/commerce" || path.startsWith("/commerce/")) {
    const sub = segments[1] || "commerce";
    return <CommerceRealView section={sub} />;
  }

  if (path === "/marketplaces/mercado-livre") {
    return <MarketplacesRealView focusChannel="MERCADO_LIVRE" initialTab="overview" />;
  }
  if (path === "/marketplaces/shopee") {
    return <MarketplacesRealView focusChannel="SHOPEE" initialTab="overview" />;
  }
  if (path === "/marketplaces/amazon") {
    return <MarketplacesRealView focusChannel="AMAZON" initialTab="overview" />;
  }
  if (path === "/marketplaces/magalu") {
    return <MarketplacesRealView focusChannel="MAGALU" initialTab="overview" />;
  }
  if (path === "/marketplaces/shein") {
    return <MarketplacesRealView focusChannel="SHEIN" initialTab="overview" />;
  }
  if (path === "/marketplaces/tiktok-shop") {
    return <MarketplacesRealView focusChannel="TIKTOK_SHOP" initialTab="overview" />;
  }
  if (path === "/marketplaces/accounts") {
    return <MarketplacesRealView focusChannel="ALL" initialTab="overview" />;
  }
  if (path === "/marketplaces/sync") {
    return <MarketplacesRealView focusChannel="ALL" initialTab="logs" />;
  }
  if (path === "/marketplaces/webhooks") {
    return <MarketplacesRealView focusChannel="ALL" initialTab="webhooks" />;
  }
  if (path === "/marketplaces" || path.startsWith("/marketplaces/")) {
    return <MarketplacesRealView focusChannel="ALL" initialTab="overview" />;
  }

  if (path === "/settings/users" || path === "/users") {
    return <UsersRealView />;
  }

  if (path === "/accountant") {
    return <AccountantPortalView />;
  }

  if (path === "/settings/fiscal") {
    return <ModuleView module="settings" />;
  }

  if (path === "/settings/integrations") {
    return <MarketplacesRealView focusChannel="ALL" initialTab="webhooks" />;
  }

  const title = titleFromPath(segments);
  const quickLinks = [
    { label: "Dashboard Principal", href: "/dashboard", description: "Indicadores e atalhos rápidos" },
    { label: "Emitir NF-e / NFC-e", href: "/emitir-nota", description: "Emissão fiscal com validação" },
    { label: "NFS-e", href: "/nfse", description: "Emissão de notas de serviço e DANFSe" },
    { label: "Boletos & Cobranças", href: "/boletos", description: "Gestão completa e webhooks" },
    { label: "Financeiro", href: "/financeiro/contas-receber", description: "Contas a receber, pagar, DRE e fluxo" },
    { label: "Estoque & Operações", href: "/stock", description: "Saldo real, compras, vendas e automação" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Navegação do sistema"
        title={title}
        description="Acesse diretamente os módulos operacionais ativos do NS Fiscal."
        icon={Compass}
        action={
          <Button variant="lime" size="sm" asChild>
            <Link href="/dashboard">Voltar ao Dashboard</Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {quickLinks.map((item) => (
          <Link key={item.href} href={item.href} className="block">
            <Card className="group p-4 transition hover:-translate-y-0.5 hover:border-ink/25">
              <div className="flex items-center justify-between">
                <p className="text-sm font-extrabold text-ink">{item.label}</p>
                <ArrowRight className="h-4 w-4 text-subtle transition group-hover:translate-x-0.5" />
              </div>
              <p className="mt-1 text-xs text-subtle">{item.description}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
