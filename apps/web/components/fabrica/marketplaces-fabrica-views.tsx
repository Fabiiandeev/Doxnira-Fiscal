"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileOutput,
  Layers,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  ShoppingCart,
  Trash2,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import {
  approveMarketplaceReturn,
  createMarketplaceOrder,
  createMarketplaceReturn,
  generateBatchNfe,
  getMarketplaceOrder,
  listMarketplaceChannels,
  listMarketplaceOrders,
  listMarketplaceReturns,
  type BatchNfeResponse,
  type MarketplaceCanalCode,
  type MarketplaceChannelSummary,
  type ShoeMarketplaceOrder,
  type ShoeMarketplaceReturn,
} from "@/lib/services/fabrica-fase3-service";
import { getShoeModel, listShoeModels } from "@/lib/services/fabrica-service";
import { formatCurrency, formatDate } from "@/lib/utils";

const FIVE_CHANNELS: Array<{
  canal: MarketplaceCanalCode;
  nome: string;
  badgeClass: string;
  accentClass: string;
}> = [
  {
    canal: "MERCADO_LIVRE",
    nome: "Mercado Livre",
    badgeClass: "bg-amber-100 text-amber-900 border border-amber-200",
    accentClass: "border-t-4 border-t-amber-400",
  },
  {
    canal: "SHOPEE",
    nome: "Shopee",
    badgeClass: "bg-orange-100 text-orange-800 border border-orange-200",
    accentClass: "border-t-4 border-t-orange-500",
  },
  {
    canal: "SHEIN",
    nome: "Shein",
    badgeClass: "bg-slate-900 text-white border border-slate-900",
    accentClass: "border-t-4 border-t-slate-900",
  },
  {
    canal: "TIKTOK_SHOP",
    nome: "TikTok Shop",
    badgeClass: "bg-indigo-100 text-indigo-800 border border-indigo-200",
    accentClass: "border-t-4 border-t-indigo-600",
  },
  {
    canal: "AMAZON",
    nome: "Amazon",
    badgeClass: "bg-sky-100 text-sky-900 border border-sky-200",
    accentClass: "border-t-4 border-t-sky-500",
  },
];

function getChannelMeta(canal: string) {
  const norm = (canal || "").toUpperCase();
  return (
    FIVE_CHANNELS.find((c) => c.canal === norm) ?? {
      canal: norm,
      nome: canal || "Marketplace",
      badgeClass: "bg-muted text-ink border border-line",
      accentClass: "border-t-4 border-t-ink",
    }
  );
}

function ChannelBadge({ canal }: { canal: string }) {
  const meta = getChannelMeta(canal);
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${meta.badgeClass}`}
    >
      {meta.nome}
    </span>
  );
}

function mpStatusVariant(
  status: string,
): "success" | "warning" | "danger" | "info" | "neutral" {
  const s = (status || "").toUpperCase();
  if (s === "FATURADO" || s === "ENVIADO" || s === "ENTREGUE" || s === "APROVADA") return "success";
  if (s === "NOVO" || s === "SOLICITADA") return "warning";
  if (s === "SEPARADO") return "info";
  if (s === "DEVOLVIDO" || s === "CANCELADO" || s === "REJEITADA") return "danger";
  return "neutral";
}

// ============================================================================
// 1. PAINEL 5 CANAIS (/marketplaces)
// ============================================================================

export function MarketplacesCanaisView() {
  const channelsQuery = useQuery({
    queryKey: ["fabrica", "marketplaces", "canais"],
    queryFn: () => listMarketplaceChannels(),
  });

  const mergedChannels: MarketplaceChannelSummary[] = useMemo(() => {
    const apiList = channelsQuery.data ?? [];
    const byCode = new Map(apiList.map((c) => [String(c.canal).toUpperCase(), c]));
    return FIVE_CHANNELS.map((def) => {
      const found = byCode.get(def.canal);
      return {
        canal: def.canal,
        nome: found?.nome || def.nome,
        totalPedidos: Number(found?.totalPedidos || 0),
        faturados: Number(found?.faturados || 0),
        devolvidos: Number(found?.devolvidos || 0),
        valorTotal: Number(found?.valorTotal || 0),
      };
    });
  }, [channelsQuery.data]);

  const totals = useMemo(() => {
    return mergedChannels.reduce(
      (acc, c) => ({
        pedidos: acc.pedidos + c.totalPedidos,
        faturados: acc.faturados + c.faturados,
        devolvidos: acc.devolvidos + c.devolvidos,
        valor: acc.valor + c.valorTotal,
      }),
      { pedidos: 0, faturados: 0, devolvidos: 0, valor: 0 },
    );
  }, [mergedChannels]);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <Layers className="h-4 w-4" />
            <span>Fábrica de Calçado · Omnichannel</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Marketplaces — 5 Canais
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Operação nativa para Mercado Livre, Shopee, Shein, TikTok Shop e Amazon com NF-e em lote e devoluções.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => channelsQuery.refetch()}
            disabled={channelsQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${channelsQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/marketplaces/pedidos">
              <ClipboardList className="h-4 w-4" />
              Pedidos
            </Link>
          </Button>
          <Button asChild variant="lime" size="sm">
            <Link href="/marketplaces/nota-lote">
              <FileOutput className="h-4 w-4" />
              NF-e em Lote
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/marketplaces/devolucoes">
              <RotateCcw className="h-4 w-4" />
              Devoluções
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Pedidos (5 Canais)</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{totals.pedidos}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Faturados (NF-e)</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700">{totals.faturados}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Devoluções</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-700">{totals.devolvidos}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Volume Total</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{formatCurrency(totals.valor)}</p>
        </Card>
      </div>

      {channelsQuery.isError && (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {(channelsQuery.error as Error)?.message || "Erro ao carregar resumo dos canais."}
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {mergedChannels.map((ch) => {
          const meta = getChannelMeta(ch.canal);
          return (
            <Card key={ch.canal} className={`flex flex-col justify-between p-5 ${meta.accentClass}`}>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <ChannelBadge canal={ch.canal} />
                  <Badge variant="success">Ativo</Badge>
                </div>
                <h2 className="mt-3 text-lg font-extrabold text-ink">{ch.nome}</h2>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-surface p-2.5">
                    <p className="text-[10px] font-bold uppercase text-subtle">Pedidos</p>
                    <p className="mt-0.5 text-base font-extrabold text-ink">{ch.totalPedidos}</p>
                  </div>
                  <div className="rounded-xl bg-surface p-2.5">
                    <p className="text-[10px] font-bold uppercase text-subtle">Faturados</p>
                    <p className="mt-0.5 text-base font-extrabold text-emerald-700">
                      {ch.faturados}
                    </p>
                  </div>
                  <div className="rounded-xl bg-surface p-2.5">
                    <p className="text-[10px] font-bold uppercase text-subtle">Devolvidos</p>
                    <p className="mt-0.5 text-base font-extrabold text-amber-700">
                      {ch.devolvidos}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="text-subtle">Valor acumulado</span>
                  <span className="font-extrabold text-ink">{formatCurrency(ch.valorTotal)}</span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2 pt-3 border-t border-line">
                <Button asChild size="sm" className="flex-1">
                  <Link href={`/marketplaces/pedidos?canal=${ch.canal}`}>Ver Pedidos</Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href="/marketplaces/nota-lote">NF Lote</Link>
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// 2. LISTA DE PEDIDOS MARKETPLACE (/marketplaces/pedidos)
// ============================================================================

const MP_STATUS_OPTIONS = ["TODOS", "NOVO", "SEPARADO", "FATURADO", "DEVOLVIDO"] as const;

interface DraftMpItem {
  skuId: string;
  skuLabel: string;
  numeracao: number;
  qtdPares: number;
  precoPar: number;
}

export function MarketplacePedidosListView() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const [canalFilter, setCanalFilter] = useState(searchParams?.get("canal") ?? "");
  const [statusFilter, setStatusFilter] = useState<string>("TODOS");
  const [importOpen, setImportOpen] = useState(false);

  // Import form state
  const [canal, setCanal] = useState<MarketplaceCanalCode>("MERCADO_LIVRE");
  const [pedidoExternoId, setPedidoExternoId] = useState("");
  const [clienteNome, setClienteNome] = useState("");
  const [clienteDoc, setClienteDoc] = useState("");
  const [endereco, setEndereco] = useState("");
  const [frete, setFrete] = useState("0");
  const [desconto, setDesconto] = useState("0");
  const [selectedModelId, setSelectedModelId] = useState("");
  const [selectedSkuId, setSelectedSkuId] = useState("");
  const [itemQtd, setItemQtd] = useState("1");
  const [itemPreco, setItemPreco] = useState("129.90");
  const [draftItems, setDraftItems] = useState<DraftMpItem[]>([]);

  useEffect(() => {
    const c = searchParams?.get("canal");
    if (c) setCanalFilter(c);
  }, [searchParams]);

  const ordersQuery = useQuery({
    queryKey: ["fabrica", "marketplaces", "pedidos", canalFilter, statusFilter],
    queryFn: () =>
      listMarketplaceOrders({
        canal: canalFilter || undefined,
        status: statusFilter !== "TODOS" ? statusFilter : undefined,
      }),
  });

  const modelsQuery = useQuery({
    queryKey: ["fabrica", "modelos", "mp-import"],
    queryFn: () => listShoeModels(),
    enabled: importOpen,
  });

  const modelDetailQuery = useQuery({
    queryKey: ["fabrica", "modelos", selectedModelId],
    queryFn: () => getShoeModel(selectedModelId),
    enabled: importOpen && Boolean(selectedModelId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createMarketplaceOrder({
        canal,
        pedidoExternoId: pedidoExternoId.trim(),
        clienteNome: clienteNome.trim(),
        clienteDoc: clienteDoc.trim() || undefined,
        endereco: endereco.trim() || undefined,
        frete: Number(frete || 0),
        desconto: Number(desconto || 0),
        itens: draftItems.map((it) => ({
          skuId: it.skuId,
          numeracao: it.numeracao,
          qtdPares: it.qtdPares,
          precoPar: it.precoPar,
        })),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "marketplaces", "pedidos"] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "marketplaces", "canais"] });
      setImportOpen(false);
      setPedidoExternoId("");
      setClienteNome("");
      setClienteDoc("");
      setEndereco("");
      setFrete("0");
      setDesconto("0");
      setDraftItems([]);
      notify({ title: "Pedido de marketplace importado", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao importar pedido", description: err.message, tone: "error" });
    },
  });

  function addDraftItem() {
    const sku = (modelDetailQuery.data?.skus ?? []).find((s) => s.id === selectedSkuId);
    if (!sku) {
      notify({ title: "Selecione um modelo e um SKU", tone: "error" });
      return;
    }
    const qtd = Math.max(1, Number(itemQtd || 1));
    const preco = Math.max(0, Number(itemPreco || 0));
    setDraftItems((prev) => [
      ...prev,
      {
        skuId: sku.id,
        skuLabel: `${sku.sku} (Tam. ${sku.tamanho})`,
        numeracao: sku.tamanho,
        qtdPares: qtd,
        precoPar: preco,
      },
    ]);
  }

  const orders = ordersQuery.data?.items ?? [];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <ShoppingCart className="h-4 w-4" />
            <span>Marketplaces · Pedidos</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Pedidos de Marketplace
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Importação unificada dos 5 canais com detecção de grade furada e emissão de NF-e em lote.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => ordersQuery.refetch()}
            disabled={ordersQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${ordersQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/marketplaces/nota-lote">
              <FileOutput className="h-4 w-4" />
              NF-e em Lote
            </Link>
          </Button>
          <Button size="sm" onClick={() => setImportOpen(true)}>
            <Plus className="h-4 w-4" />
            Importar Pedido
          </Button>
        </div>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="w-full lg:max-w-xs">
            <select
              value={canalFilter}
              onChange={(e) => setCanalFilter(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
            >
              <option value="">Todos os canais (5)</option>
              {FIVE_CHANNELS.map((c) => (
                <option key={c.canal} value={c.canal}>
                  {c.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {MP_STATUS_OPTIONS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  statusFilter === st
                    ? "bg-ink text-white"
                    : "border border-line bg-white text-ink hover:bg-muted"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {ordersQuery.isLoading ? (
          <div className="py-12 text-center text-sm text-subtle">Carregando pedidos...</div>
        ) : ordersQuery.isError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {(ordersQuery.error as Error)?.message || "Erro ao carregar pedidos."}
          </div>
        ) : orders.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-semibold text-ink">Nenhum pedido de marketplace encontrado.</p>
            <Button size="sm" className="mt-4" onClick={() => setImportOpen(true)}>
              <Plus className="h-4 w-4" />
              Importar Novo Pedido
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Canal</th>
                  <th className="py-3 px-3">Pedido Externo / Cliente</th>
                  <th className="py-3 px-3 text-right">Pares</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-3">Alertas</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {orders.map((order: ShoeMarketplaceOrder) => (
                  <tr key={order.id} className="hover:bg-muted/40">
                    <td className="py-3 pr-3">
                      <ChannelBadge canal={order.canal} />
                    </td>
                    <td className="py-3 px-3">
                      <Link
                        href={`/marketplaces/pedidos/${order.id}`}
                        className="font-mono text-xs font-extrabold text-ink hover:underline"
                      >
                        {order.pedidoExternoId}
                      </Link>
                      <p className="text-xs text-subtle">
                        {order.clienteNome} · {order.createdAt ? formatDate(order.createdAt, true) : ""}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-ink">{order.totalPares}</td>
                    <td className="py-3 px-3 text-right font-extrabold text-ink">
                      {formatCurrency(Number(order.total || 0))}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {order.gradeFurada && (
                          <Badge variant="warning">
                            <AlertTriangle className="mr-1 h-3 w-3" />
                            Grade Furada
                          </Badge>
                        )}
                        {order.nfId && <Badge variant="success">NF-e Emitida</Badge>}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant={mpStatusVariant(order.status)}>{order.status}</Badge>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="flex justify-end">
                        <TabelaAcoes
                          viewHref={`/marketplaces/pedidos/${order.id}`}
                          viewTitle="Ver pedido"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogTitle>Importar Pedido de Marketplace</DialogTitle>
          <DialogDescription>
            Registre um pedido de qualquer um dos 5 canais para controle de estoque, grade e NF-e em lote.
          </DialogDescription>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!pedidoExternoId.trim() || !clienteNome.trim() || draftItems.length === 0) {
                notify({
                  title: "Preencha pedido externo, cliente e adicione ao menos 1 item",
                  tone: "error",
                });
                return;
              }
              createMutation.mutate();
            }}
            className="mt-4 space-y-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Canal *</label>
                <select
                  value={canal}
                  onChange={(e) => setCanal(e.target.value)}
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
                >
                  {FIVE_CHANNELS.map((c) => (
                    <option key={c.canal} value={c.canal}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">ID Pedido Externo *</label>
                <Input
                  value={pedidoExternoId}
                  onChange={(e) => setPedidoExternoId(e.target.value)}
                  placeholder="Ex: MLB-2026-9981"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Nome do Cliente *</label>
                <Input
                  value={clienteNome}
                  onChange={(e) => setClienteNome(e.target.value)}
                  placeholder="Nome completo"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">CPF/CNPJ</label>
                <Input
                  value={clienteDoc}
                  onChange={(e) => setClienteDoc(e.target.value)}
                  placeholder="Opcional"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Endereço de Entrega</label>
              <Input
                value={endereco}
                onChange={(e) => setEndereco(e.target.value)}
                placeholder="Rua, número, cidade - UF"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Frete (R$)</label>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={frete}
                  onChange={(e) => setFrete(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Desconto (R$)</label>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={desconto}
                  onChange={(e) => setDesconto(e.target.value)}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-3 space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-wider text-subtle">
                Adicionar Itens (SKU / Numeração)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={selectedModelId}
                  onChange={(e) => {
                    setSelectedModelId(e.target.value);
                    setSelectedSkuId("");
                  }}
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs text-ink"
                >
                  <option value="">Selecione o modelo...</option>
                  {(modelsQuery.data ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {m.nomeModelo}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedSkuId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedSkuId(id);
                    const found = (modelDetailQuery.data?.skus ?? []).find((s) => s.id === id);
                    if (found?.precoVenda) setItemPreco(String(found.precoVenda));
                  }}
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs text-ink"
                  disabled={!selectedModelId}
                >
                  <option value="">Selecione o SKU / tamanho...</option>
                  {(modelDetailQuery.data?.skus ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      Tam. {s.tamanho} — {s.sku} (Est: {s.saldoPares})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Input
                  type="number"
                  min={1}
                  value={itemQtd}
                  onChange={(e) => setItemQtd(e.target.value)}
                  placeholder="Qtd"
                />
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={itemPreco}
                  onChange={(e) => setItemPreco(e.target.value)}
                  placeholder="Preço/Par"
                />
                <Button type="button" variant="outline" size="sm" onClick={addDraftItem}>
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar
                </Button>
              </div>

              {draftItems.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  {draftItems.map((it, idx) => (
                    <div
                      key={`${it.skuId}-${idx}`}
                      className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-ink">
                        {it.skuLabel} · {it.qtdPares} par(es) × {formatCurrency(it.precoPar)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-red-600 hover:text-red-800"
                        aria-label="Remover item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setImportOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Importando..." : "Salvar Pedido"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ============================================================================
// 3. DETALHE DO PEDIDO MARKETPLACE (/marketplaces/pedidos/[id])
// ============================================================================

export function MarketplacePedidoDetailView({ id }: { id: string }) {
  const detailQuery = useQuery({
    queryKey: ["fabrica", "marketplaces", "pedidos", id],
    queryFn: () => getMarketplaceOrder(id),
    enabled: Boolean(id),
  });

  if (detailQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Carregando pedido...</div>;
  }

  if (detailQuery.isError || !detailQuery.data?.order) {
    return (
      <Card className="p-6">
        <p className="text-sm font-semibold text-red-700">
          {(detailQuery.error as Error)?.message || "Pedido de marketplace não encontrado."}
        </p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href="/marketplaces/pedidos">Voltar para Pedidos</Link>
        </Button>
      </Card>
    );
  }

  const { order, items, nfe, returns } = detailQuery.data;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/marketplaces/pedidos"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Pedidos Marketplace
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">
              {order.pedidoExternoId}
            </h1>
            <ChannelBadge canal={order.canal} />
            <Badge variant={mpStatusVariant(order.status)}>{order.status}</Badge>
          </div>
          <p className="mt-1 text-sm text-subtle">
            Cliente: {order.clienteNome}
            {order.clienteDoc ? ` · ${order.clienteDoc}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!order.nfId && (
            <Button asChild variant="lime" size="sm">
              <Link href="/marketplaces/nota-lote">
                <FileOutput className="h-4 w-4" />
                Emitir em NF-e Lote
              </Link>
            </Button>
          )}
          <Button asChild variant="outline" size="sm">
            <Link href="/marketplaces/devolucoes">
              <RotateCcw className="h-4 w-4" />
              Gerenciar Devoluções
            </Link>
          </Button>
        </div>
      </div>

      {order.gradeFurada && (
        <Card className="border-amber-300 bg-amber-50 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-amber-900">
                Alerta de Grade Furada detectado neste pedido
              </p>
              <p className="mt-1 text-xs text-amber-800">
                Alguma numeração saiu de estoque ou deixou a grade do modelo incompleta. Avalie reposição no PCP.
              </p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Valores</p>
          <div className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-subtle">Total de Pares</span>
              <span className="font-bold text-ink">{order.totalPares}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-subtle">Frete</span>
              <span className="font-semibold text-ink">
                {formatCurrency(Number(order.frete || 0))}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-subtle">Desconto</span>
              <span className="font-semibold text-ink">
                {formatCurrency(Number(order.desconto || 0))}
              </span>
            </div>
            <div className="flex justify-between border-t border-line pt-2">
              <span className="font-bold text-ink">Total</span>
              <span className="text-base font-extrabold text-emerald-700">
                {formatCurrency(Number(order.total || 0))}
              </span>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Entrega</p>
          <p className="mt-3 text-sm font-semibold text-ink">
            {order.endereco || "Endereço não informado."}
          </p>
          <p className="mt-2 text-xs text-subtle">
            Criado em: {order.createdAt ? formatDate(order.createdAt, true) : "—"}
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">NF-e Vinculada</p>
          {nfe ? (
            <div className="mt-3 space-y-1.5 text-xs">
              <p className="text-sm font-extrabold text-emerald-700">
                NF-e #{nfe.invoiceNumber || nfe.id.slice(0, 8)}{" "}
                {nfe.series ? `Série ${nfe.series}` : ""}
              </p>
              <p className="text-subtle">Status: {nfe.status || "Autorizada"}</p>
              {nfe.accessKey && (
                <p className="break-all font-mono text-[11px] text-subtle">{nfe.accessKey}</p>
              )}
            </div>
          ) : (
            <p className="mt-3 text-xs text-subtle">
              Nenhuma NF-e vinculada ainda. Use NF-e em Lote para faturar.
            </p>
          )}
        </Card>
      </div>

      <Card className="min-w-0 p-5">
        <h2 className="mb-4 text-base font-extrabold text-ink">Itens ({items.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                <th className="py-2.5 pr-3">Numeração</th>
                <th className="py-2.5 px-3">SKU</th>
                <th className="py-2.5 px-3 text-right">Qtd</th>
                <th className="py-2.5 px-3 text-right">Preço/Par</th>
                <th className="py-2.5 pl-3 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((it, idx) => (
                <tr key={it.id || `${it.skuId}-${idx}`}>
                  <td className="py-2.5 pr-3 font-extrabold text-ink">{it.numeracao}</td>
                  <td className="py-2.5 px-3 font-mono text-xs text-subtle">
                    {it.sku || it.skuId.slice(0, 8)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-ink">{it.qtdPares}</td>
                  <td className="py-2.5 px-3 text-right text-ink">
                    {formatCurrency(Number(it.precoPar || 0))}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-extrabold text-ink">
                    {formatCurrency(
                      Number(it.totalItem ?? Number(it.qtdPares) * Number(it.precoPar || 0)),
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="min-w-0 p-5">
        <h2 className="mb-4 text-base font-extrabold text-ink">
          Devoluções ({returns.length})
        </h2>
        {returns.length === 0 ? (
          <p className="text-xs text-subtle">Nenhuma devolução registrada para este pedido.</p>
        ) : (
          <div className="space-y-2">
            {returns.map((ret) => (
              <div
                key={ret.id}
                className="flex flex-col gap-2 rounded-xl border border-line p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant={mpStatusVariant(ret.status)}>{ret.status}</Badge>
                    <span className="text-xs font-bold text-ink">
                      {ret.qtdPares} par(es) · Estorno {formatCurrency(Number(ret.estornoValor || 0))}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-subtle">Motivo: {ret.motivo}</p>
                </div>
                {ret.etiquetaUrl && (
                  <a
                    href={ret.etiquetaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"
                  >
                    Etiqueta <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ============================================================================
// 4. NF-E EM LOTE (/marketplaces/nota-lote)
// ============================================================================

export function MarketplaceNotaLoteView() {
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [report, setReport] = useState<BatchNfeResponse | null>(null);

  const ordersQuery = useQuery({
    queryKey: ["fabrica", "marketplaces", "pedidos", "nota-lote"],
    queryFn: () => listMarketplaceOrders(),
  });

  const eligibleOrders = useMemo(() => {
    const all = ordersQuery.data?.items ?? [];
    return all.filter((o) => {
      const s = (o.status || "").toUpperCase();
      return s === "NOVO" || s === "SEPARADO";
    });
  }, [ordersQuery.data?.items]);

  const batchMutation = useMutation({
    mutationFn: () => generateBatchNfe(selectedIds),
    onSuccess: (res) => {
      setReport(res);
      setSelectedIds([]);
      queryClient.invalidateQueries({ queryKey: ["fabrica", "marketplaces"] });
      notify({
        title: "Processamento de NF-e em lote concluído",
        description: `${res.sucessos.length} sucesso(s), ${res.pulados.length} pulado(s), ${res.falhas.length} falha(s).`,
        tone: res.falhas.length > 0 ? "info" : "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao gerar NF-e em lote", description: err.message, tone: "error" });
    },
  });

  function toggleOne(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function toggleAll() {
    if (selectedIds.length === eligibleOrders.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(eligibleOrders.map((o) => o.id));
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <FileOutput className="h-4 w-4" />
            <span>Marketplaces · Faturamento Fiscal</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Emissão de NF-e em Lote
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Selecione pedidos com status NOVO ou SEPARADO para faturar em lote com baixa de estoque e conta a receber.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => ordersQuery.refetch()}
            disabled={ordersQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${ordersQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button
            variant="lime"
            size="sm"
            disabled={selectedIds.length === 0 || batchMutation.isPending}
            onClick={() => batchMutation.mutate()}
          >
            <FileOutput className="h-4 w-4" />
            {batchMutation.isPending
              ? "Emitindo..."
              : `Gerar NF em Lote (${selectedIds.length})`}
          </Button>
        </div>
      </div>

      {report && (
        <Card className="p-5 space-y-4">
          <h2 className="text-base font-extrabold text-ink">Relatório do Lote Processado</h2>
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center">
              <p className="text-xs font-bold text-emerald-800">Sucessos</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-900">
                {report.sucessos.length}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
              <p className="text-xs font-bold text-amber-800">Pulados</p>
              <p className="mt-1 text-2xl font-extrabold text-amber-900">
                {report.pulados.length}
              </p>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-center">
              <p className="text-xs font-bold text-red-800">Falhas</p>
              <p className="mt-1 text-2xl font-extrabold text-red-900">
                {report.falhas.length}
              </p>
            </div>
          </div>

          {report.sucessos.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-extrabold uppercase text-emerald-700">Emitidas</p>
              {report.sucessos.map((item) => (
                <div
                  key={item.pedidoId}
                  className="flex items-center justify-between rounded-xl bg-emerald-50/70 px-3 py-2 text-xs"
                >
                  <span className="flex items-center gap-2 font-bold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4" />
                    Pedido {item.pedidoExternoId || item.pedidoId.slice(0, 8)}
                  </span>
                  <span className="font-mono text-emerald-800">
                    NF {item.invoiceNumber || item.nfId?.slice(0, 8) || "OK"}
                  </span>
                </div>
              ))}
            </div>
          )}

          {report.pulados.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-extrabold uppercase text-amber-700">Pulados</p>
              {report.pulados.map((item) => (
                <div
                  key={item.pedidoId}
                  className="flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900"
                >
                  <span className="font-bold">
                    Pedido {item.pedidoExternoId || item.pedidoId.slice(0, 8)}
                  </span>
                  <span>{item.motivo || "Já faturado ou inelegível"}</span>
                </div>
              ))}
            </div>
          )}

          {report.falhas.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-extrabold uppercase text-red-700">Falhas</p>
              {report.falhas.map((item) => (
                <div
                  key={item.pedidoId}
                  className="flex items-center justify-between rounded-xl bg-red-50 px-3 py-2 text-xs text-red-900"
                >
                  <span className="flex items-center gap-2 font-bold">
                    <XCircle className="h-4 w-4" />
                    Pedido {item.pedidoExternoId || item.pedidoId.slice(0, 8)}
                  </span>
                  <span>{item.motivo || item.error || "Erro ao faturar"}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card className="min-w-0 p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-extrabold text-ink">
            Pedidos Prontos para Faturamento ({eligibleOrders.length})
          </h2>
          {eligibleOrders.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              className="text-xs font-bold text-indigo-700 hover:underline"
            >
              {selectedIds.length === eligibleOrders.length
                ? "Desmarcar todos"
                : "Selecionar todos"}
            </button>
          )}
        </div>

        {ordersQuery.isLoading ? (
          <div className="py-12 text-center text-sm text-subtle">Carregando pedidos...</div>
        ) : eligibleOrders.length === 0 ? (
          <div className="py-12 text-center">
            <Package className="mx-auto h-8 w-8 text-subtle" />
            <p className="mt-2 text-sm font-semibold text-ink">
              Nenhum pedido NOVO ou SEPARADO pendente de NF-e.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3 w-10">
                    <input
                      type="checkbox"
                      checked={
                        eligibleOrders.length > 0 &&
                        selectedIds.length === eligibleOrders.length
                      }
                      onChange={toggleAll}
                      aria-label="Selecionar todos"
                      className="h-4 w-4 rounded border-line"
                    />
                  </th>
                  <th className="py-3 px-3">Canal</th>
                  <th className="py-3 px-3">Pedido Externo / Cliente</th>
                  <th className="py-3 px-3 text-right">Pares</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {eligibleOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-muted/40">
                    <td className="py-3 pr-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(order.id)}
                        onChange={() => toggleOne(order.id)}
                        aria-label={`Selecionar pedido ${order.pedidoExternoId}`}
                        className="h-4 w-4 rounded border-line"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <ChannelBadge canal={order.canal} />
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-mono text-xs font-extrabold text-ink">
                        {order.pedidoExternoId}
                      </p>
                      <p className="text-xs text-subtle">{order.clienteNome}</p>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-ink">{order.totalPares}</td>
                    <td className="py-3 px-3 text-right font-extrabold text-ink">
                      {formatCurrency(Number(order.total || 0))}
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant={mpStatusVariant(order.status)}>{order.status}</Badge>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="flex justify-end">
                        <TabelaAcoes
                          viewHref={`/marketplaces/pedidos/${order.id}`}
                          viewTitle="Ver pedido"
                        />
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

// ============================================================================
// 5. DEVOLUÇÕES MARKETPLACE (/marketplaces/devolucoes)
// ============================================================================

export function MarketplaceDevolucoesView() {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [orderId, setOrderId] = useState("");
  const [skuId, setSkuId] = useState("");
  const [qtdPares, setQtdPares] = useState("1");
  const [motivo, setMotivo] = useState("");

  const returnsQuery = useQuery({
    queryKey: ["fabrica", "marketplaces", "devolucoes"],
    queryFn: () => listMarketplaceReturns(),
  });

  const faturadosQuery = useQuery({
    queryKey: ["fabrica", "marketplaces", "pedidos", "FATURADO"],
    queryFn: () => listMarketplaceOrders({ status: "FATURADO" }),
    enabled: modalOpen,
  });

  const selectedOrderQuery = useQuery({
    queryKey: ["fabrica", "marketplaces", "pedidos", orderId],
    queryFn: () => getMarketplaceOrder(orderId),
    enabled: modalOpen && Boolean(orderId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createMarketplaceReturn({
        orderId,
        skuId,
        qtdPares: Math.max(1, Number(qtdPares || 1)),
        motivo: motivo.trim(),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "marketplaces", "devolucoes"] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "marketplaces", "canais"] });
      setModalOpen(false);
      setOrderId("");
      setSkuId("");
      setQtdPares("1");
      setMotivo("");
      notify({
        title: "Devolução registrada com etiqueta gerada",
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao registrar devolução", description: err.message, tone: "error" });
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => approveMarketplaceReturn(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "marketplaces", "devolucoes"] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "marketplaces", "canais"] });
      notify({
        title: "Devolução aprovada",
        description: "Estoque devolvido ao SKU e estorno financeiro registrado.",
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao aprovar devolução", description: err.message, tone: "error" });
    },
  });

  const returns = returnsQuery.data?.items ?? [];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <RotateCcw className="h-4 w-4" />
            <span>Marketplaces · Logística Reversa</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Devoluções de Marketplace
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Gere etiqueta reversa para pedidos faturados e aprove o retorno com recomposição de estoque e estorno financeiro.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => returnsQuery.refetch()}
            disabled={returnsQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${returnsQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Nova Devolução
          </Button>
        </div>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        {returnsQuery.isLoading ? (
          <div className="py-12 text-center text-sm text-subtle">Carregando devoluções...</div>
        ) : returnsQuery.isError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {(returnsQuery.error as Error)?.message || "Erro ao carregar devoluções."}
          </div>
        ) : returns.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-semibold text-ink">Nenhuma devolução registrada.</p>
            <Button size="sm" className="mt-4" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Registrar Devolução
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Pedido / Data</th>
                  <th className="py-3 px-3">Motivo</th>
                  <th className="py-3 px-3 text-right">Qtd</th>
                  <th className="py-3 px-3 text-right">Estorno</th>
                  <th className="py-3 px-3">Etiqueta</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {returns.map((ret: ShoeMarketplaceReturn) => {
                  const isApproved = (ret.status || "").toUpperCase() === "APROVADA";
                  return (
                    <tr key={ret.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-3">
                        <Link
                          href={`/marketplaces/pedidos/${ret.orderId}`}
                          className="font-mono text-xs font-extrabold text-ink hover:underline"
                        >
                          {ret.order?.pedidoExternoId || ret.pedidoExternoId || ret.orderId.slice(0, 8)}
                        </Link>
                        <p className="text-xs text-subtle">
                          {ret.createdAt ? formatDate(ret.createdAt, true) : "—"}
                        </p>
                      </td>
                      <td className="py-3 px-3 max-w-xs truncate text-xs text-ink">
                        {ret.motivo}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-ink">{ret.qtdPares}</td>
                      <td className="py-3 px-3 text-right font-bold text-ink">
                        {formatCurrency(Number(ret.estornoValor || 0))}
                      </td>
                      <td className="py-3 px-3">
                        {ret.etiquetaUrl ? (
                          <a
                            href={ret.etiquetaUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"
                          >
                            Etiqueta <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <Badge variant={mpStatusVariant(ret.status)}>{ret.status}</Badge>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {!isApproved && (
                            <Button
                              size="sm"
                              variant="lime"
                              onClick={() => approveMutation.mutate(ret.id)}
                              disabled={approveMutation.isPending}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Aprovar Devolução
                            </Button>
                          )}
                          <TabelaAcoes
                            viewHref={`/marketplaces/pedidos/${ret.orderId}`}
                            viewTitle="Ver pedido"
                            extraActions={
                              !isApproved
                                ? [
                                    {
                                      label: "Aprovar Devolução",
                                      icon: CheckCircle2,
                                      onClick: () => approveMutation.mutate(ret.id),
                                      disabled: approveMutation.isPending,
                                    },
                                  ]
                                : []
                            }
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogTitle>Registrar Devolução de Marketplace</DialogTitle>
          <DialogDescription>
            Selecione o pedido faturado, o SKU devolvido e o motivo para gerar a etiqueta reversa.
          </DialogDescription>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!orderId || !skuId || !motivo.trim()) {
                notify({ title: "Preencha pedido, SKU e motivo", tone: "error" });
                return;
              }
              createMutation.mutate();
            }}
            className="mt-4 space-y-4"
          >
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Pedido Faturado *</label>
              <select
                value={orderId}
                onChange={(e) => {
                  setOrderId(e.target.value);
                  setSkuId("");
                }}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
                required
              >
                <option value="">Selecione um pedido faturado...</option>
                {(faturadosQuery.data?.items ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    [{getChannelMeta(o.canal).nome}] {o.pedidoExternoId} — {o.clienteNome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">SKU do Pedido *</label>
              <select
                value={skuId}
                onChange={(e) => setSkuId(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
                disabled={!orderId}
                required
              >
                <option value="">Selecione o item...</option>
                {(selectedOrderQuery.data?.items ?? []).map((it) => (
                  <option key={it.id || it.skuId} value={it.skuId}>
                    Tam. {it.numeracao} — {it.sku || it.skuId.slice(0, 8)} (Qtd: {it.qtdPares})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Qtd Pares *</label>
                <Input
                  type="number"
                  min={1}
                  value={qtdPares}
                  onChange={(e) => setQtdPares(e.target.value)}
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-ink">Motivo *</label>
                <Input
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ex: Numeração apertada / defeito estético"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={createMutation.isPending}>
                {createMutation.isPending ? "Gerando..." : "Criar Devolução e Etiqueta"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
