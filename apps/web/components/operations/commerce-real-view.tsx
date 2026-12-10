"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Package,
  RefreshCw,
  ShoppingBag,
  ShoppingCart,
  Store,
  TrendingUp,
  Users,
} from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCompanyId } from "@/lib/api";
import { getCommerceOverview } from "@/lib/services/fase2-service";
import { formatCurrency, formatDate } from "@/lib/utils";

const SUBROUTE_META: Record<
  string,
  { eyebrow: string; title: string; description: string }
> = {
  commerce: {
    eyebrow: "Commerce & Operação",
    title: "Visão Geral de Commerce",
    description:
      "Indicadores consolidados em tempo real a partir de vendas, NF-e autorizadas, estoque e pedidos de marketplaces.",
  },
  products: {
    eyebrow: "Commerce • Catálogo",
    title: "Catálogo & Giro de Produtos",
    description:
      "Produtos mais vendidos, faturamento por item e alertas de estoque mínimo integrados ao cadastro real.",
  },
  orders: {
    eyebrow: "Commerce • Pedidos",
    title: "Central de Pedidos Commerce",
    description:
      "Acompanhe os pedidos de venda recentes de todos os canais (Direto, Mercado Livre e Shopee).",
  },
  pricing: {
    eyebrow: "Commerce • Precificação",
    title: "Precificação & Ticket Médio",
    description:
      "Análise de ticket médio, faturamento por canal e desempenho dos itens do catálogo.",
  },
  margins: {
    eyebrow: "Commerce • Margens",
    title: "Margens & Receita por Canal",
    description:
      "Distribuição de receita entre vendas diretas, NF-e e marketplaces com dados reais.",
  },
  listings: {
    eyebrow: "Commerce • Anúncios",
    title: "Anúncios & Integrações",
    description:
      "Resumo dos produtos ativos e pedidos sincronizados nos canais de marketplace.",
  },
  competition: {
    eyebrow: "Commerce • Performance",
    title: "Desempenho Comercial",
    description:
      "Comparativo de canais, ticket médio e volume de pedidos faturados vs em aberto.",
  },
  opportunities: {
    eyebrow: "Commerce • Oportunidades",
    title: "Oportunidades Operacionais",
    description:
      "Itens com estoque baixo para reposição, pedidos em aberto para faturar e atalhos rápidos.",
  },
};

export function CommerceRealView({ section = "commerce" }: { section?: string }) {
  const companyId = getCompanyId();
  const meta = SUBROUTE_META[section] ?? SUBROUTE_META.commerce;

  const query = useQuery({
    queryKey: ["commerce-overview", companyId],
    queryFn: () => getCommerceOverview(companyId!),
    enabled: Boolean(companyId),
  });

  const kpis = query.data?.kpis;
  const topProducts = query.data?.topProducts ?? [];
  const recentOrders = query.data?.recentOrders ?? [];
  const channels = query.data?.channels ?? [];

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        eyebrow={meta.eyebrow}
        title={meta.title}
        description={meta.description}
        icon={Store}
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw className="h-4 w-4" />
              Atualizar
            </Button>
            <Button variant="lime" size="sm" asChild>
              <Link href="/sales">
                <ShoppingCart className="h-4 w-4" />
                Novo Pedido de Venda
              </Link>
            </Button>
          </div>
        }
      />

      {/* Quick navigation pills */}
      <div className="flex flex-wrap gap-2">
        {[
          { href: "/sales", label: "Pedidos de Venda" },
          { href: "/purchases", label: "Pedidos de Compra" },
          { href: "/stock", label: "Estoque" },
          { href: "/products", label: "Cadastro de Produtos" },
          { href: "/marketplaces/mercado-livre", label: "Marketplaces" },
          { href: "/automation", label: "Automação" },
        ].map((item) => (
          <Button key={item.href} variant="outline" size="sm" asChild>
            <Link href={item.href}>
              {item.label}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        ))}
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-subtle">
            <span className="text-[11px] font-bold uppercase tracking-wider">Receita Total</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 truncate text-xl font-extrabold text-ink sm:text-2xl">
            {formatCurrency(kpis?.totalRevenue ?? 0)}
          </p>
          <p className="mt-1 text-[11px] text-subtle">
            Ticket médio: {formatCurrency(kpis?.averageTicket ?? 0)}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-subtle">
            <span className="text-[11px] font-bold uppercase tracking-wider">Pedidos</span>
            <ShoppingBag className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-ink">{kpis?.ordersCount ?? 0}</p>
          <p className="mt-1 text-[11px] text-subtle">
            {kpis?.invoicedOrdersCount ?? 0} faturados • {kpis?.openOrdersCount ?? 0} abertos
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-subtle">
            <span className="text-[11px] font-bold uppercase tracking-wider">Produtos Ativos</span>
            <Package className="h-4 w-4 text-ink" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-ink">{kpis?.activeProductsCount ?? 0}</p>
          <p className="mt-1 text-[11px] text-amber-700">
            {kpis?.lowStockCount ?? 0} com estoque baixo
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-subtle">
            <span className="text-[11px] font-bold uppercase tracking-wider">Clientes & Canais</span>
            <Users className="h-4 w-4 text-ink" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-ink">{kpis?.clientsCount ?? 0}</p>
          <p className="mt-1 text-[11px] text-subtle">
            {kpis?.marketplaceOrdersCount ?? 0} pedidos marketplace •{" "}
            {kpis?.nfeAuthorizedCount ?? 0} NF-e
          </p>
        </Card>
      </div>

      {(kpis?.lowStockCount ?? 0) > 0 && (
        <Card className="flex flex-col gap-3 border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="text-xs font-extrabold text-amber-900">
                Atenção: {kpis?.lowStockCount} produto(s) abaixo ou no limite do estoque mínimo
              </p>
              <p className="mt-0.5 text-[11px] text-amber-800">
                Revise o saldo em Estoque ou gere um Pedido de Compra para reposição.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/stock">Ver Estoque</Link>
            </Button>
            <Button variant="lime" size="sm" asChild>
              <Link href="/purchases">Nova Compra</Link>
            </Button>
          </div>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Top Products */}
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-ink" />
              <h2 className="text-sm font-extrabold text-ink">Principais Produtos</h2>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/stock">Ver todos</Link>
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[360px] text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase text-subtle">
                  <th className="px-4 py-2.5">Produto</th>
                  <th className="px-4 py-2.5 text-right">Qtd. Vendida</th>
                  <th className="px-4 py-2.5 text-right">Receita</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {topProducts.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-8 text-center text-subtle">
                      Nenhum produto cadastrado ou vendido ainda.
                    </td>
                  </tr>
                )}
                {topProducts.map((p, idx) => (
                  <tr key={p.productId ?? `${p.name}-${idx}`}>
                    <td className="px-4 py-3 font-bold text-ink">
                      {p.name}
                      {p.code && (
                        <span className="ml-1.5 text-[10px] font-normal text-subtle">
                          ({p.code})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-subtle">{p.quantitySold}</td>
                    <td className="px-4 py-3 text-right font-extrabold text-ink">
                      {formatCurrency(p.revenue || p.price || 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Channels Breakdown */}
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-sm font-extrabold text-ink">Desempenho por Canal</h2>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/marketplaces/mercado-livre">Marketplaces</Link>
            </Button>
          </div>
          <div className="divide-y divide-line">
            {channels.length === 0 && (
              <p className="px-5 py-8 text-center text-xs text-subtle">
                Nenhum pedido registrado ainda. Crie uma venda ou sincronize um marketplace.
              </p>
            )}
            {channels.map((ch) => (
              <div
                key={ch.channel}
                className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs"
              >
                <div>
                  <Badge variant="outline">{ch.channel}</Badge>
                  <p className="mt-1 text-[11px] text-subtle">{ch.ordersCount} pedido(s)</p>
                </div>
                <p className="text-sm font-extrabold text-ink">{formatCurrency(ch.revenue)}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Recent Orders */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-sm font-extrabold text-ink">Pedidos Recentes</h2>
          <Button variant="outline" size="sm" asChild>
            <Link href="/sales">Gerenciar Vendas</Link>
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase text-subtle">
                <th className="px-4 py-3">Pedido</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Canal</th>
                <th className="px-4 py-3">Data</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {recentOrders.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-subtle">
                    Nenhum pedido de venda registrado ainda.
                  </td>
                </tr>
              )}
              {recentOrders.map((order) => (
                <tr key={order.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-extrabold text-ink">{order.number}</td>
                  <td className="px-4 py-3 font-medium text-ink">{order.clientName}</td>
                  <td className="px-4 py-3">
                    <Badge variant="outline">{order.channel}</Badge>
                  </td>
                  <td className="px-4 py-3 text-subtle">
                    {order.createdAt ? formatDate(order.createdAt) : "—"}
                  </td>
                  <td className="px-4 py-3 text-right font-extrabold text-ink">
                    {formatCurrency(order.totalAmount)}
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        order.status === "INVOICED"
                          ? "success"
                          : order.status === "CANCELED"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {order.status === "INVOICED"
                        ? "Faturado"
                        : order.status === "CANCELED"
                          ? "Cancelado"
                          : "Aberto"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
