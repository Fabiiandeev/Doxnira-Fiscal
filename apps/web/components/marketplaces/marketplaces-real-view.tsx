"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ExternalLink,
  Link2,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Unlink,
  Webhook,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { PageHeader } from "@/components/page-header";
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
import { TabelaAcoes, type TabelaAcaoExtra } from "@/components/ui/tabela-acoes";
import { getCompanyId } from "@/lib/api";
import {
  connectMarketplace,
  disconnectMarketplace,
  listMarketplaceAccounts,
  listMarketplaceOrders,
  listMarketplaceSyncLogs,
  simulateMarketplaceWebhook,
  syncMarketplace,
  type MarketplaceProvider,
} from "@/lib/services/fase2-service";
import { formatCurrency, formatDate } from "@/lib/utils";

type KnownProvider =
  | "MERCADO_LIVRE"
  | "SHOPEE"
  | "AMAZON"
  | "MAGALU"
  | "SHEIN"
  | "TIKTOK_SHOP";

type FocusChannel = "ALL" | KnownProvider;
type ViewTab = "overview" | "orders" | "logs" | "webhooks";

interface ChannelDescriptor {
  provider: KnownProvider;
  label: string;
  short: string;
  description: string;
  comingSoonDemo: boolean;
  highlightNote?: string;
}

const CHANNEL_INFO: ChannelDescriptor[] = [
  {
    provider: "MERCADO_LIVRE",
    label: "Mercado Livre",
    short: "ML",
    description: "Integração de anúncios, pedidos e baixa automática no financeiro.",
    comingSoonDemo: false,
  },
  {
    provider: "SHOPEE",
    label: "Shopee",
    short: "Shopee",
    description: "Importação de pedidos Shopee com lançamento em Contas a Receber.",
    comingSoonDemo: false,
  },
  {
    provider: "AMAZON",
    label: "Amazon",
    short: "Amazon",
    description: "Integração SP-API para pedidos Amazon Brasil, estoque, NF-e e financeiro.",
    comingSoonDemo: true,
  },
  {
    provider: "MAGALU",
    label: "Magalu",
    short: "Magalu",
    description: "Conexão Magalu Marketplace para importação de pedidos, NF-e e recebíveis.",
    comingSoonDemo: true,
  },
  {
    provider: "SHEIN",
    label: "Shein",
    short: "Shein",
    description: "Importação de pedidos Shein Marketplace com controle de estoque e faturamento.",
    comingSoonDemo: true,
  },
  {
    provider: "TIKTOK_SHOP",
    label: "TikTok Shop",
    short: "TikTok Shop",
    description: "Gestão de pedidos TikTok Shop integrada a Estoque, NF-e e Contas a Receber.",
    comingSoonDemo: true,
    highlightNote:
      "Preparado para UGC / Carrinho Laranja no futuro — foco atual em Pedido, Estoque, NF-e e Financeiro",
  },
];

function providerLabel(provider: string): string {
  const normalized = String(provider || "").toUpperCase();
  const found = CHANNEL_INFO.find((c) => c.provider === normalized);
  return found ? found.label : provider;
}

function orderStatusMeta(status: string): {
  label: string;
  variant: "success" | "warning" | "danger" | "info" | "neutral";
} {
  switch (String(status || "").toUpperCase()) {
    case "PAID":
      return { label: "Pago", variant: "success" };
    case "CANCELED":
      return { label: "Cancelado", variant: "danger" };
    case "IMPORTED":
      return { label: "Importado", variant: "info" };
    default:
      return { label: status || "Importado", variant: "neutral" };
  }
}

export function MarketplacesRealView({
  focusChannel = "ALL",
  initialTab = "overview",
}: {
  focusChannel?: FocusChannel;
  initialTab?: ViewTab;
}) {
  const companyId = getCompanyId();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<ViewTab>(initialTab);
  const [providerFilter, setProviderFilter] = useState<FocusChannel>(focusChannel);
  const [connectModal, setConnectModal] = useState<MarketplaceProvider | null>(null);
  const [shopName, setShopName] = useState("");
  const [sellerId, setSellerId] = useState("");

  // Webhook simulator state
  const [whProvider, setWhProvider] = useState<MarketplaceProvider>(
    focusChannel === "ALL" ? "MERCADO_LIVRE" : focusChannel,
  );
  const [whEventType, setWhEventType] = useState<
    "order_created" | "payment_confirmed" | "order_canceled"
  >("order_created");
  const [whExternalOrderId, setWhExternalOrderId] = useState(
    () => `MKT-${Date.now().toString().slice(-6)}`,
  );
  const [whBuyerName, setWhBuyerName] = useState("Cliente Marketplace");
  const [whTotalAmount, setWhTotalAmount] = useState("199.90");

  useEffect(() => {
    setProviderFilter(focusChannel);
    if (focusChannel !== "ALL") {
      setWhProvider(focusChannel);
    }
  }, [focusChannel]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const accountsQuery = useQuery({
    queryKey: ["marketplaces-accounts", companyId],
    queryFn: () => listMarketplaceAccounts(companyId!),
    enabled: Boolean(companyId),
  });

  const ordersQuery = useQuery({
    queryKey: ["marketplaces-orders", companyId, providerFilter],
    queryFn: () => listMarketplaceOrders({ provider: providerFilter }, companyId!),
    enabled: Boolean(companyId),
  });

  const logsQuery = useQuery({
    queryKey: ["marketplaces-logs", companyId, providerFilter],
    queryFn: () => listMarketplaceSyncLogs({ provider: providerFilter }, companyId!),
    enabled: Boolean(companyId),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["marketplaces-accounts", companyId] });
    queryClient.invalidateQueries({ queryKey: ["marketplaces-orders", companyId] });
    queryClient.invalidateQueries({ queryKey: ["marketplaces-logs", companyId] });
    queryClient.invalidateQueries({ queryKey: ["operations-sales", companyId] });
    queryClient.invalidateQueries({ queryKey: ["commerce-overview", companyId] });
    queryClient.invalidateQueries({ queryKey: ["finance-receivables"] });
  };

  const connectMutation = useMutation({
    mutationFn: () =>
      connectMarketplace(
        {
          provider: connectModal!,
          shopName: shopName.trim() || undefined,
          sellerId: sellerId.trim() || undefined,
        },
        companyId!,
      ),
    onSuccess: (res) => {
      notify({
        title: "Conta conectada",
        description: res.message || "Marketplace conectado com sucesso.",
      });
      setConnectModal(null);
      setShopName("");
      setSellerId("");
      invalidateAll();
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao conectar conta", description: err.message, tone: "error" });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: (accountId: string) => disconnectMarketplace(accountId, companyId!),
    onSuccess: (res) => {
      notify({
        title: "Conta desconectada",
        description: res.message || "Integração removida.",
      });
      invalidateAll();
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao desconectar", description: err.message, tone: "error" });
    },
  });

  const syncMutation = useMutation({
    mutationFn: (provider?: MarketplaceProvider) =>
      syncMarketplace(provider ? { provider } : {}, companyId!),
    onSuccess: (res) => {
      notify({
        title: "Sincronização concluída",
        description:
          res.message ||
          "Pedidos importados e lançados em Vendas e Contas a Receber.",
      });
      invalidateAll();
    },
    onError: (err: Error) => {
      notify({ title: "Erro na sincronização", description: err.message, tone: "error" });
    },
  });

  const webhookMutation = useMutation({
    mutationFn: () =>
      simulateMarketplaceWebhook(
        {
          provider: whProvider,
          eventType: whEventType,
          externalOrderId: whExternalOrderId.trim(),
          buyerName: whBuyerName.trim() || undefined,
          totalAmount: Number(whTotalAmount || 100),
        },
        companyId!,
      ),
    onSuccess: (res) => {
      notify({
        title: "Webhook processado",
        description: res.message || "Evento aplicado ao pedido e ao financeiro.",
      });
      if (whEventType === "order_created") {
        setWhExternalOrderId(`MKT-${Date.now().toString().slice(-6)}`);
      }
      invalidateAll();
    },
    onError: (err: Error) => {
      notify({ title: "Erro no webhook", description: err.message, tone: "error" });
    },
  });

  const accounts = accountsQuery.data?.accounts ?? [];
  const oauthMap: Record<KnownProvider, boolean> = {
    MERCADO_LIVRE: accountsQuery.data?.hasMlOAuth ?? false,
    SHOPEE: accountsQuery.data?.hasShopeeOAuth ?? false,
    AMAZON: accountsQuery.data?.hasAmazonOAuth ?? false,
    MAGALU: accountsQuery.data?.hasMagaluOAuth ?? false,
    SHEIN: accountsQuery.data?.hasSheinOAuth ?? false,
    TIKTOK_SHOP: accountsQuery.data?.hasTiktokOAuth ?? false,
  };
  const hasAnyOAuth = Object.values(oauthMap).some(Boolean);
  const orders = ordersQuery.data ?? [];
  const logs = logsQuery.data ?? [];

  const focusedDescriptor =
    focusChannel !== "ALL" ? CHANNEL_INFO.find((c) => c.provider === focusChannel) : null;

  const visibleChannels =
    providerFilter === "ALL"
      ? CHANNEL_INFO
      : CHANNEL_INFO.filter((c) => c.provider === providerFilter);

  const title = focusedDescriptor
    ? focusedDescriptor.label
    : initialTab === "webhooks"
      ? "Webhooks de Marketplaces"
      : initialTab === "logs"
        ? "Sincronização de Marketplaces"
        : "Marketplaces — 6 Canais Integrados";

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        eyebrow="Integrações • Canais de Venda"
        title={title}
        description="Conecte contas de Mercado Livre, Shopee, Amazon, Magalu, Shein e TikTok Shop, sincronize pedidos com Vendas e Contas a Receber e simule eventos de webhook."
        icon={Store}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={hasAnyOAuth ? "success" : "warning"}>
              {hasAnyOAuth ? "OAuth Produção" : "Modo Demonstração"}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => invalidateAll()}
              disabled={accountsQuery.isFetching || ordersQuery.isFetching}
            >
              <RefreshCw className="h-4 w-4" />
              Atualizar
            </Button>
            <Button
              variant="lime"
              size="sm"
              disabled={syncMutation.isPending || accounts.length === 0}
              onClick={() =>
                syncMutation.mutate(providerFilter === "ALL" ? undefined : providerFilter)
              }
            >
              <PlugZap className="h-4 w-4" />
              {syncMutation.isPending ? "Sincronizando..." : "Sincronizar & Importar Pedido"}
            </Button>
          </div>
        }
      />

      {/* OAuth / Demo Mode Banner */}
      <Card
        className={
          hasAnyOAuth
            ? "flex flex-col gap-3 border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between"
            : "flex flex-col gap-3 border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between"
        }
      >
        <div className="flex items-start gap-3">
          {hasAnyOAuth ? (
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          )}
          <div className="min-w-0">
            <p
              className={
                hasAnyOAuth
                  ? "text-xs font-extrabold text-emerald-900"
                  : "text-xs font-extrabold text-amber-900"
              }
            >
              {hasAnyOAuth
                ? "OAuth Produção configurado"
                : "Modo Demonstração ativo (sem credenciais OAuth de produção configuradas)"}
            </p>
            <p
              className={
                hasAnyOAuth
                  ? "mt-0.5 text-[11px] text-emerald-800"
                  : "mt-0.5 text-[11px] text-amber-800"
              }
            >
              Canais ativos: Mercado Livre, Shopee, Amazon, Magalu, Shein e TikTok Shop. Todas as
              importações e webhooks gravam pedidos reais em banco e geram Contas a Receber.
            </p>
          </div>
        </div>
      </Card>

      {/* Destaque TikTok Shop quando em foco */}
      {providerFilter === "TIKTOK_SHOP" && (
        <Card className="border-indigo-200 bg-indigo-50 p-4">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-indigo-700" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-indigo-950">
                TikTok Shop • Arquitetura preparada para Social Commerce
              </p>
              <p className="mt-0.5 text-[11px] text-indigo-900">
                Preparado para UGC / Carrinho Laranja no futuro — foco atual em Pedido, Estoque,
                NF-e e Financeiro.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Channel Connection Cards */}
      <div
        className={
          visibleChannels.length === 1
            ? "grid gap-4 md:grid-cols-1"
            : "grid gap-4 md:grid-cols-2 xl:grid-cols-3"
        }
      >
        {visibleChannels.map((ch) => {
          const account = accounts.find((a) => a.provider === ch.provider);
          const isOAuth = oauthMap[ch.provider];
          return (
            <Card key={ch.provider} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-ink">{ch.label}</h2>
                    <p className="mt-1 text-xs text-subtle">{ch.description}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={account ? "success" : "neutral"}>
                      {account ? "Conectada" : "Desconectada"}
                    </Badge>
                    {isOAuth ? (
                      <Badge variant="info">OAuth</Badge>
                    ) : ch.comingSoonDemo ? (
                      <Badge variant="warning">Em breve • Modo Demonstração</Badge>
                    ) : (
                      <Badge variant="warning">Demo</Badge>
                    )}
                  </div>
                </div>

                {ch.highlightNote && (
                  <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3 py-2 text-[11px] font-semibold text-indigo-900">
                    {ch.highlightNote}
                  </div>
                )}

                {account && (
                  <div className="mt-4 rounded-2xl bg-muted/60 p-3 text-xs">
                    <p className="font-extrabold text-ink">{account.shopName}</p>
                    <p className="mt-0.5 text-[11px] text-subtle">
                      Seller ID: {account.sellerId || "—"} • Itens sincronizados:{" "}
                      <strong>{account.syncedItems}</strong>
                    </p>
                    <p className="text-[11px] text-subtle">
                      Última sincronização:{" "}
                      {account.lastSyncAt ? formatDate(account.lastSyncAt, true) : "Ainda não"}
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {account ? (
                  <>
                    <Button
                      size="sm"
                      variant="lime"
                      disabled={syncMutation.isPending}
                      onClick={() => syncMutation.mutate(ch.provider)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Sincronizar & Importar Pedido
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setWhProvider(ch.provider);
                        setActiveTab("webhooks");
                      }}
                    >
                      <Webhook className="h-3.5 w-3.5" />
                      Simular Webhook
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={disconnectMutation.isPending}
                      onClick={() => disconnectMutation.mutate(account.id)}
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      Desconectar
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="lime"
                      onClick={() => {
                        setConnectModal(ch.provider);
                        setShopName("");
                        setSellerId("");
                      }}
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Conectar Conta {ch.short}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setWhProvider(ch.provider);
                        setActiveTab("webhooks");
                      }}
                    >
                      <Webhook className="h-3.5 w-3.5" />
                      Simular Webhook
                    </Button>
                  </>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: "overview" as const, label: `Pedidos Importados (${orders.length})` },
            { key: "webhooks" as const, label: "Simular Webhook" },
            { key: "logs" as const, label: `Logs de Sincronização (${logs.length})` },
          ].map((t) => (
            <Button
              key={t.key}
              size="sm"
              variant={activeTab === t.key ? "default" : "outline"}
              onClick={() => setActiveTab(t.key)}
            >
              {t.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(["ALL", ...CHANNEL_INFO.map((c) => c.provider)] as FocusChannel[]).map((p) => (
            <Button
              key={p}
              size="sm"
              variant={providerFilter === p ? "lime" : "ghost"}
              onClick={() => setProviderFilter(p)}
            >
              {p === "ALL" ? "Todos os canais" : providerLabel(p)}
            </Button>
          ))}
        </div>
      </div>

      {/* Webhook Simulator Panel */}
      {activeTab === "webhooks" && (
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <Webhook className="h-5 w-5 text-ink" />
            <div>
              <h2 className="text-sm font-extrabold text-ink">
                Simulador de Webhooks (Novo Pedido / Pago / Cancelado)
              </h2>
              <p className="text-xs text-subtle">
                Dispare eventos reais contra a API de webhooks para testar importação, liquidação de
                recebível e cancelamento em qualquer um dos 6 marketplaces.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Canal</span>
              <select
                value={whProvider}
                onChange={(e) => setWhProvider(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs text-ink"
              >
                {CHANNEL_INFO.map((ch) => (
                  <option key={ch.provider} value={ch.provider}>
                    {ch.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Evento</span>
              <select
                value={whEventType}
                onChange={(e) =>
                  setWhEventType(
                    e.target.value as "order_created" | "payment_confirmed" | "order_canceled",
                  )
                }
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs text-ink"
              >
                <option value="order_created">Novo Pedido (order_created)</option>
                <option value="payment_confirmed">Pedido Pago (payment_confirmed)</option>
                <option value="order_canceled">Pedido Cancelado (order_canceled)</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">ID Externo do Pedido *</span>
              <Input
                value={whExternalOrderId}
                onChange={(e) => setWhExternalOrderId(e.target.value)}
                className="h-10 text-xs"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Comprador</span>
              <Input
                value={whBuyerName}
                onChange={(e) => setWhBuyerName(e.target.value)}
                className="h-10 text-xs"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Valor Total (R$)</span>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                value={whTotalAmount}
                onChange={(e) => setWhTotalAmount(e.target.value)}
                className="h-10 text-xs"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button
              variant="lime"
              size="sm"
              disabled={webhookMutation.isPending || !whExternalOrderId.trim()}
              onClick={() => webhookMutation.mutate()}
            >
              <Webhook className="h-4 w-4" />
              {webhookMutation.isPending ? "Disparando..." : "Simular Webhook"}
            </Button>
          </div>
        </Card>
      )}

      {/* Imported Orders Table */}
      {(activeTab === "overview" || activeTab === "orders" || activeTab === "webhooks") && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-ink" />
              <h2 className="text-sm font-extrabold text-ink">Pedidos Importados</h2>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/financeiro/contas-receber">
                Ir para Contas a Receber
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                  <th className="px-4 py-3">ID Externo</th>
                  <th className="px-4 py-3">Canal</th>
                  <th className="px-4 py-3">Comprador</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-subtle">
                      Nenhum pedido importado ainda. Conecte uma conta e clique em{" "}
                      <strong>Sincronizar & Importar Pedido</strong> ou use o simulador de webhook.
                    </td>
                  </tr>
                )}
                {orders.map((order) => {
                  const st = orderStatusMeta(order.status);
                  const extraActions: TabelaAcaoExtra[] = [];
                  if (order.receivableId) {
                    extraActions.push({
                      label: "Ver Conta a Receber",
                      icon: ExternalLink,
                      href: "/financeiro/contas-receber",
                    });
                  }
                  if (order.status !== "PAID" && order.status !== "CANCELED") {
                    extraActions.push({
                      label: "Simular Pagamento",
                      icon: Webhook,
                      onClick: () => {
                        simulateMarketplaceWebhook(
                          {
                            provider: order.provider,
                            eventType: "payment_confirmed",
                            externalOrderId: order.externalOrderId,
                          },
                          companyId!,
                        )
                          .then((res) => {
                            notify({
                              title: "Pagamento confirmado",
                              description: res.message || "Pedido marcado como pago.",
                            });
                            invalidateAll();
                          })
                          .catch((err: Error) =>
                            notify({ title: "Erro", description: err.message, tone: "error" }),
                          );
                      },
                    });
                    extraActions.push({
                      label: "Simular Cancelamento",
                      icon: Webhook,
                      danger: true,
                      onClick: () => {
                        simulateMarketplaceWebhook(
                          {
                            provider: order.provider,
                            eventType: "order_canceled",
                            externalOrderId: order.externalOrderId,
                          },
                          companyId!,
                        )
                          .then((res) => {
                            notify({
                              title: "Pedido cancelado",
                              description: res.message || "Pedido cancelado.",
                            });
                            invalidateAll();
                          })
                          .catch((err: Error) =>
                            notify({ title: "Erro", description: err.message, tone: "error" }),
                          );
                      },
                    });
                  }

                  return (
                    <tr key={order.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-extrabold text-ink">{order.externalOrderId}</td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">{providerLabel(order.provider)}</Badge>
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">{order.buyerName}</td>
                      <td className="px-4 py-3 text-subtle">
                        {order.createdAt ? formatDate(order.createdAt, true) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-ink">
                        {formatCurrency(order.totalAmount)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={st.variant}>{st.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            viewHref={
                              order.receivableId ? "/financeiro/contas-receber" : undefined
                            }
                            viewTitle="Ver Conta a Receber"
                            extraActions={extraActions}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Sync Logs Table */}
      {(activeTab === "logs" || activeTab === "overview") && (
        <Card className="overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-extrabold text-ink">Logs de Sincronização & Webhooks</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Canal</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3 text-right">Itens</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Mensagem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-subtle">
                      Nenhum log registrado ainda.
                    </td>
                  </tr>
                )}
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 text-subtle">
                      {log.createdAt ? formatDate(log.createdAt, true) : "—"}
                    </td>
                    <td className="px-4 py-3 font-bold text-ink">{providerLabel(log.provider)}</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{log.syncType}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-ink">{log.itemsAffected}</td>
                    <td className="px-4 py-3">
                      <Badge variant={log.status === "SUCCESS" ? "success" : "danger"}>
                        {log.status}
                      </Badge>
                    </td>
                    <td className="max-w-[280px] truncate px-4 py-3 text-subtle">
                      {log.message || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Connect Account Modal */}
      <Dialog open={Boolean(connectModal)} onOpenChange={(open) => !open && setConnectModal(null)}>
        <DialogContent>
          <DialogTitle>
            Conectar {connectModal ? providerLabel(connectModal) : "Marketplace"}
          </DialogTitle>
          <DialogDescription>
            Informe o nome da loja para ativar a integração. Sem credenciais OAuth de produção no
            servidor, a conta opera em Modo Demonstração com persistência real.
          </DialogDescription>
          <div className="mt-5 space-y-4">
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Nome da Loja</span>
              <Input
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="Ex.: Minha Loja Oficial"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">
                Seller ID (opcional)
              </span>
              <Input
                value={sellerId}
                onChange={(e) => setSellerId(e.target.value)}
                placeholder="Gerado automaticamente se vazio"
              />
            </label>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConnectModal(null)}>
              Cancelar
            </Button>
            <Button
              variant="lime"
              disabled={connectMutation.isPending}
              onClick={() => connectMutation.mutate()}
            >
              {connectMutation.isPending ? "Conectando..." : "Conectar Conta"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
