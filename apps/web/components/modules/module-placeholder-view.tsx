"use client";

import { ArrowRight, Compass } from "lucide-react";
import Link from "next/link";

import { CatalogStockModuleView } from "@/components/modules/catalog-stock-module-view";
import { FinanceModuleView } from "@/components/modules/finance-module-view";
import { MarketplacesAutomationModuleView } from "@/components/modules/marketplaces-automation-module-view";
import { SalesOrdersModuleView } from "@/components/modules/sales-orders-module-view";
import { PageHeader } from "@/components/page-header";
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
    return <CatalogStockModuleView mode="stock" />;
  }

  if (path === "/commerce/products") {
    return <CatalogStockModuleView mode="products" />;
  }
  if (path === "/commerce/pricing") {
    return <CatalogStockModuleView mode="pricing" />;
  }
  if (path === "/commerce/margins") {
    return <CatalogStockModuleView mode="margins" />;
  }
  if (path === "/commerce/listings") {
    return <CatalogStockModuleView mode="listings" />;
  }
  if (path === "/commerce/competition") {
    return <CatalogStockModuleView mode="competition" />;
  }
  if (path === "/commerce/opportunities") {
    return <CatalogStockModuleView mode="opportunities" />;
  }

  if (path === "/commerce") {
    return <SalesOrdersModuleView mode="commerce" />;
  }
  if (path === "/commerce/orders") {
    return <SalesOrdersModuleView mode="orders" />;
  }
  if (path === "/sales" || path.startsWith("/sales/")) {
    return <SalesOrdersModuleView mode="sales" />;
  }
  if (path === "/purchases" || path.startsWith("/purchases/")) {
    return <SalesOrdersModuleView mode="purchases" />;
  }

  if (path === "/marketplaces/webhooks") {
    return <MarketplacesAutomationModuleView mode="webhooks" />;
  }
  if (path === "/marketplaces/mercado-livre") {
    return (
      <MarketplacesAutomationModuleView mode="marketplaces" focusChannel="mercado-livre" />
    );
  }
  if (path === "/marketplaces/shopee") {
    return <MarketplacesAutomationModuleView mode="marketplaces" focusChannel="shopee" />;
  }
  if (path === "/marketplaces" || path.startsWith("/marketplaces/")) {
    return <MarketplacesAutomationModuleView mode="marketplaces" />;
  }

  if (path === "/automation" || path.startsWith("/automation/")) {
    return <MarketplacesAutomationModuleView mode="automation" />;
  }

  const title = titleFromPath(segments);
  const quickLinks = [
    { label: "Dashboard Principal", href: "/dashboard", description: "Indicadores e atalhos rápidos" },
    { label: "Emitir NF-e / NFC-e", href: "/emitir-nota", description: "Emissão fiscal com validação" },
    { label: "Boletos & Cobranças", href: "/boletos", description: "Gestão completa e webhooks" },
    { label: "Financeiro", href: "/finance", description: "Contas a receber, DRE e conciliação" },
    { label: "Estoque & Produtos", href: "/stock", description: "Curva ABC e alertas de mínimo" },
    { label: "Portal do Contador", href: "/portal-contador", description: "Acesso contábil e XMLs" },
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
