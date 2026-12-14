"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CircleDollarSign,
  Package,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { notify } from "@/components/toast-viewport";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getCompanyId } from "@/lib/api";
import type { Product } from "@/lib/product-types";
import { listProducts } from "@/lib/services/product-service";
import { formatCurrency } from "@/lib/utils";

type CatalogMode =
  | "stock"
  | "products"
  | "pricing"
  | "margins"
  | "listings"
  | "competition"
  | "opportunities";

const MODE_COPY: Record<CatalogMode, { eyebrow: string; title: string; description: string }> = {
  stock: {
    eyebrow: "Operação de Estoque",
    title: "Controle de Estoque & Curva ABC",
    description: "Saldos reais, alertas de estoque mínimo, valorização do inventário e classificação ABC por produto.",
  },
  products: {
    eyebrow: "Commerce · Catálogo",
    title: "Produtos para Marketplace",
    description: "Catálogo real da empresa com prontidão fiscal (NCM/CST), estoque disponível e margem por item.",
  },
  pricing: {
    eyebrow: "Commerce · Precificação",
    title: "Formação de Preços & Simulador",
    description: "Simule meta de margem e comissão de marketplace sobre o custo real dos produtos cadastrados.",
  },
  margins: {
    eyebrow: "Commerce · Rentabilidade",
    title: "Análise de Margens",
    description: "Acompanhe lucro unitário, markup e margem líquida estimada por produto cadastrado.",
  },
  listings: {
    eyebrow: "Commerce · Anúncios",
    title: "Anúncios & Publicações",
    description: "Produtos elegíveis para publicação nos marketplaces com estoque ativo e cadastro fiscal validado.",
  },
  competition: {
    eyebrow: "Commerce · Mercado",
    title: "Monitoramento de Concorrência",
    description: "Compare o preço praticado com preço competitivo sugerido e preserve sua margem mínima.",
  },
  opportunities: {
    eyebrow: "Commerce · Inteligência",
    title: "Oportunidades Comerciais",
    description: "Produtos com alta margem ou necessidade de reposição prioritária detectados no catálogo real.",
  },
};

function computeProductMetrics(product: Product, targetMarginPct: number, marketplaceFeePct: number) {
  const price = Number(product.price ?? 0);
  const cost = Number(product.costPrice ?? 0);
  const stock = Number(product.stock ?? 0);
  const stockMin = product.stockMin != null ? Number(product.stockMin) : 5;
  const stockValue = Math.max(0, stock) * price;
  const grossProfit = price - cost;
  const marginPct = price > 0 ? (grossProfit / price) * 100 : 0;
  const denom = 1 - (targetMarginPct + marketplaceFeePct) / 100;
  const suggestedPrice = cost > 0 && denom > 0.05 ? cost / denom : price;
  const isCritical = stock <= stockMin;
  const isNegative = stock < 0;

  return {
    price,
    cost,
    stock,
    stockMin,
    stockValue,
    grossProfit,
    marginPct,
    suggestedPrice,
    isCritical,
    isNegative,
  };
}

export function CatalogStockModuleView({ mode }: { mode: CatalogMode }) {
  const companyId = getCompanyId();
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<"ALL" | "CRITICAL" | "LOW_MARGIN" | "OK">("ALL");
  const [abcFilter, setAbcFilter] = useState<"ALL" | "A" | "B" | "C">("ALL");
  const [targetMarginPct, setTargetMarginPct] = useState(30);
  const [marketplaceFeePct, setMarketplaceFeePct] = useState(14);

  const productsQuery = useQuery({
    queryKey: ["module-catalog-products", companyId],
    queryFn: () => listProducts(),
    enabled: Boolean(companyId),
    retry: false,
  });

  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);

  const enriched = useMemo(() => {
    const items = products.map((product) => ({
      product,
      metrics: computeProductMetrics(product, targetMarginPct, marketplaceFeePct),
    }));

    const sortedByValue = [...items].sort((a, b) => b.metrics.stockValue - a.metrics.stockValue);
    const totalValue = sortedByValue.reduce((sum, item) => sum + item.metrics.stockValue, 0);
    let cumulative = 0;
    const abcMap = new Map<string, "A" | "B" | "C">();

    sortedByValue.forEach((item) => {
      cumulative += item.metrics.stockValue;
      const ratio = totalValue > 0 ? cumulative / totalValue : 1;
      const cls: "A" | "B" | "C" = ratio <= 0.7 ? "A" : ratio <= 0.9 ? "B" : "C";
      abcMap.set(item.product.id, cls);
    });

    return items.map((item) => ({
      ...item,
      abcClass: abcMap.get(item.product.id) ?? "C",
    }));
  }, [products, targetMarginPct, marketplaceFeePct]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter(({ product, metrics, abcClass }) => {
      if (q) {
        const hay = `${product.name} ${product.code} ${product.ncm ?? ""} ${product.brand ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (stockFilter === "CRITICAL" && !metrics.isCritical) return false;
      if (stockFilter === "LOW_MARGIN" && metrics.marginPct >= 20) return false;
      if (stockFilter === "OK" && (metrics.isCritical || metrics.marginPct < 20)) return false;
      if (abcFilter !== "ALL" && abcClass !== abcFilter) return false;
      return true;
    });
  }, [enriched, search, stockFilter, abcFilter]);

  const totals = useMemo(() => {
    const totalStockValue = enriched.reduce((sum, item) => sum + item.metrics.stockValue, 0);
    const criticalCount = enriched.filter((item) => item.metrics.isCritical).length;
    const avgMargin =
      enriched.length > 0
        ? enriched.reduce((sum, item) => sum + item.metrics.marginPct, 0) / enriched.length
        : 0;
    const classACount = enriched.filter((item) => item.abcClass === "A").length;
    return { totalStockValue, criticalCount, avgMargin, classACount };
  }, [enriched]);

  const copy = MODE_COPY[mode];
  const HeaderIcon =
    mode === "pricing"
      ? Calculator
      : mode === "margins"
        ? CircleDollarSign
        : mode === "opportunities"
          ? Sparkles
          : mode === "competition"
            ? TrendingUp
            : Package;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        icon={HeaderIcon}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                productsQuery.refetch();
                notify({ title: "Catálogo atualizado" });
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Atualizar
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/emitir-nota">Emitir NF-e</Link>
            </Button>
            <Button variant="lime" size="sm" asChild>
              <Link href="/products">
                <Plus className="h-3.5 w-3.5" />
                Novo Produto
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Produtos Cadastrados</p>
          <p className="mt-1.5 text-2xl font-extrabold text-ink">{products.length}</p>
          <p className="mt-1 text-xs text-subtle">Curva A: {totals.classACount} item(ns)</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Valor em Estoque</p>
          <p className="mt-1.5 text-2xl font-extrabold text-ink">
            {formatCurrency(totals.totalStockValue)}
          </p>
          <p className="mt-1 text-xs text-subtle">Preço de venda × saldo atual</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Alertas de Estoque Mínimo</p>
          <p className="mt-1.5 text-2xl font-extrabold text-amber-600">{totals.criticalCount}</p>
          <p className="mt-1 text-xs text-subtle">Itens no limite ou zerados</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Margem Média Estimada</p>
          <p className="mt-1.5 text-2xl font-extrabold text-emerald-700">
            {totals.avgMargin.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-subtle">Sobre preço de venda cadastrado</p>
        </Card>
      </div>

      {(mode === "pricing" || mode === "margins" || mode === "competition") && (
        <Card className="p-4">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-[11px] font-bold text-subtle">
                Meta de margem líquida (%)
              </label>
              <Input
                type="number"
                min={5}
                max={75}
                value={targetMarginPct}
                onChange={(e) => setTargetMarginPct(Math.max(5, Math.min(75, Number(e.target.value) || 0)))}
                className="mt-1 w-32"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-subtle">
                Comissão marketplace (%)
              </label>
              <Input
                type="number"
                min={0}
                max={35}
                value={marketplaceFeePct}
                onChange={(e) => setMarketplaceFeePct(Math.max(0, Math.min(35, Number(e.target.value) || 0)))}
                className="mt-1 w-32"
              />
            </div>
            <p className="text-xs text-subtle">
              Preço sugerido = Custo ÷ (1 − {(targetMarginPct + marketplaceFeePct).toFixed(0)}%)
            </p>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, código, NCM ou marca..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["ALL", "Todos"],
                ["CRITICAL", "Estoque crítico"],
                ["LOW_MARGIN", "Margem < 20%"],
                ["OK", "Saudáveis"],
              ] as const
            ).map(([key, label]) => (
              <Button
                key={key}
                size="sm"
                variant={stockFilter === key ? "default" : "outline"}
                onClick={() => setStockFilter(key)}
              >
                {label}
              </Button>
            ))}
            {(["ALL", "A", "B", "C"] as const).map((cls) => (
              <Button
                key={cls}
                size="sm"
                variant={abcFilter === cls ? "lime" : "outline"}
                onClick={() => setAbcFilter(cls)}
              >
                {cls === "ALL" ? "ABC: Todos" : `Curva ${cls}`}
              </Button>
            ))}
          </div>
        </div>

        {productsQuery.isLoading ? (
          <div className="p-8 text-center text-xs text-subtle">Carregando produtos da empresa...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <AlertTriangle className="mx-auto h-7 w-7 text-amber-500" />
            <p className="mt-3 text-sm font-bold text-ink">Nenhum produto encontrado.</p>
            <p className="mt-1 text-xs text-subtle">
              Cadastre produtos com NCM, custo e estoque para ativar a inteligência comercial e de estoque.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              {(search || stockFilter !== "ALL" || abcFilter !== "ALL") && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setStockFilter("ALL");
                    setAbcFilter("ALL");
                  }}
                >
                  Limpar filtros
                </Button>
              )}
              <Button variant="lime" size="sm" asChild>
                <Link href="/products">Cadastrar produto</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="bg-muted/70 text-[11px] font-extrabold text-subtle">
                <tr>
                  <th className="px-4 py-2.5">Produto</th>
                  <th className="px-3 py-2.5">NCM</th>
                  <th className="px-3 py-2.5">Curva</th>
                  <th className="px-3 py-2.5">Estoque</th>
                  <th className="px-3 py-2.5">Custo</th>
                  <th className="px-3 py-2.5">Preço</th>
                  <th className="px-3 py-2.5">Margem</th>
                  <th className="px-3 py-2.5">Preço Sugerido</th>
                  <th className="px-4 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ product, metrics, abcClass }) => (
                  <tr key={product.id} className="border-t border-line">
                    <td className="px-4 py-3">
                      <p className="font-extrabold text-ink">{product.name}</p>
                      <p className="text-[10px] text-subtle">SKU {product.code} · {product.unit}</p>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px]">{product.ncm || "Sem NCM"}</td>
                    <td className="px-3 py-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          abcClass === "A"
                            ? "bg-emerald-50 text-emerald-700"
                            : abcClass === "B"
                              ? "bg-blue-50 text-blue-700"
                              : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        Curva {abcClass}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`font-extrabold ${
                          metrics.isNegative
                            ? "text-red-600"
                            : metrics.isCritical
                              ? "text-amber-600"
                              : "text-ink"
                        }`}
                      >
                        {metrics.stock}
                      </span>
                      <span className="ml-1 text-[10px] text-subtle">(mín {metrics.stockMin})</span>
                    </td>
                    <td className="px-3 py-3">{formatCurrency(metrics.cost)}</td>
                    <td className="px-3 py-3 font-bold">{formatCurrency(metrics.price)}</td>
                    <td className="px-3 py-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          metrics.marginPct < 15
                            ? "bg-red-50 text-red-700"
                            : metrics.marginPct < 25
                              ? "bg-amber-50 text-amber-700"
                              : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {metrics.marginPct.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-3 py-3 font-bold text-blue-700">
                      {formatCurrency(metrics.suggestedPrice)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          href={`/products/${product.id}/stock`}
                          className="font-bold text-subtle hover:text-ink hover:underline"
                        >
                          Estoque
                        </Link>
                        <Link
                          href={`/products/${product.id}/edit`}
                          className="inline-flex items-center gap-0.5 font-bold text-blue-600 hover:underline"
                        >
                          Editar <ArrowRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
