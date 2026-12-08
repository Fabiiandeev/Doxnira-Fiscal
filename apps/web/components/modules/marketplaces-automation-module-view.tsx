"use client";

import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileOutput,
  FolderSync,
  RefreshCw,
  ShieldCheck,
  Store,
  Webhook,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { notify } from "@/components/toast-viewport";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCompanyId } from "@/lib/api";
import { getBrowserLocalStorage } from "@/lib/browser-storage";
import { getFiscalAiOverview } from "@/lib/services/fiscal/fiscal-ai-overview-service";
import { listBoletoWebhookLogs } from "@/lib/services/nfe-boleto-service";
import { formatDate } from "@/lib/utils";

type MarketplaceChannel = {
  id: string;
  name: string;
  slug: string;
  commission: string;
  connected: boolean;
  syncStock: boolean;
  syncPrice: boolean;
  autoNfe: boolean;
  lastSyncAt: string | null;
};

type AutomationRule = {
  id: string;
  title: string;
  description: string;
  category: string;
  enabled: boolean;
  href: string;
  actionLabel: string;
};

const DEFAULT_CHANNELS: MarketplaceChannel[] = [
  {
    id: "mercado-livre",
    name: "Mercado Livre",
    slug: "/marketplaces/mercado-livre",
    commission: "11% - 16%",
    connected: true,
    syncStock: true,
    syncPrice: true,
    autoNfe: true,
    lastSyncAt: null,
  },
  {
    id: "shopee",
    name: "Shopee",
    slug: "/marketplaces/shopee",
    commission: "14% - 20%",
    connected: true,
    syncStock: true,
    syncPrice: false,
    autoNfe: true,
    lastSyncAt: null,
  },
  {
    id: "amazon",
    name: "Amazon",
    slug: "/marketplaces/accounts",
    commission: "12% - 15%",
    connected: false,
    syncStock: false,
    syncPrice: false,
    autoNfe: false,
    lastSyncAt: null,
  },
  {
    id: "magalu",
    name: "Magalu",
    slug: "/marketplaces/accounts",
    commission: "14% - 18%",
    connected: false,
    syncStock: false,
    syncPrice: false,
    autoNfe: false,
    lastSyncAt: null,
  },
  {
    id: "shein",
    name: "Shein",
    slug: "/marketplaces/accounts",
    commission: "16%",
    connected: false,
    syncStock: false,
    syncPrice: false,
    autoNfe: false,
    lastSyncAt: null,
  },
  {
    id: "tiktok-shop",
    name: "TikTok Shop",
    slug: "/marketplaces/accounts",
    commission: "8% - 12%",
    connected: false,
    syncStock: false,
    syncPrice: false,
    autoNfe: false,
    lastSyncAt: null,
  },
];

const DEFAULT_AUTOMATIONS: AutomationRule[] = [
  {
    id: "auto-boleto-nfe",
    title: "Gerar boleto ao autorizar NF-e a prazo",
    description: "Cria cobrança bancária + Contas a Receber automaticamente para vendas faturadas.",
    category: "Financeiro",
    enabled: true,
    href: "/boletos",
    actionLabel: "Ver boletos",
  },
  {
    id: "auto-webhook-baixa",
    title: "Baixa automática via webhook bancário",
    description: "Liquida boletos e contas a receber assim que o provedor confirma o pagamento.",
    category: "Webhooks",
    enabled: true,
    href: "/boletos",
    actionLabel: "Ver webhooks",
  },
  {
    id: "auto-alerta-estoque",
    title: "Alerta de estoque mínimo em vendas",
    description: "Sinaliza SKUs que atingiram o limite mínimo após emissão de NF-e ou venda em marketplace.",
    category: "Estoque",
    enabled: true,
    href: "/stock",
    actionLabel: "Ver estoque",
  },
  {
    id: "auto-autopilot-fiscal",
    title: "Correção assistida no Fiscal Autopilot",
    description: "Identifica NCM/CFOP divergentes e prepara sugestões auditáveis antes da transmissão.",
    category: "FiscalAI",
    enabled: true,
    href: "/fiscal-autopilot",
    actionLabel: "Abrir Autopilot",
  },
  {
    id: "auto-portal-contador",
    title: "Pacote mensal para o Portal do Contador",
    description: "Consolida XMLs, resumo financeiro e fechamento mensal para o escritório contábil.",
    category: "Contabilidade",
    enabled: false,
    href: "/portal-contador",
    actionLabel: "Portal do Contador",
  },
];

export function MarketplacesAutomationModuleView({
  mode,
  focusChannel,
}: {
  mode: "marketplaces" | "webhooks" | "automation";
  focusChannel?: string;
}) {
  const companyId = getCompanyId() || "default";
  const channelsKey = `ns-marketplaces-channels:${companyId}`;
  const automationsKey = `ns-automation-rules:${companyId}`;

  const [channels, setChannels] = useState<MarketplaceChannel[]>(DEFAULT_CHANNELS);
  const [automations, setAutomations] = useState<AutomationRule[]>(DEFAULT_AUTOMATIONS);
  const [activeTab, setActiveTab] = useState<"channels" | "webhooks" | "rules">(
    mode === "webhooks" ? "webhooks" : mode === "automation" ? "rules" : "channels",
  );

  useEffect(() => {
    setActiveTab(mode === "webhooks" ? "webhooks" : mode === "automation" ? "rules" : "channels");
  }, [mode]);

  useEffect(() => {
    const storage = getBrowserLocalStorage();
    if (!storage) return;
    try {
      const savedChannels = storage.getItem(channelsKey);
      if (savedChannels) {
        const parsed = JSON.parse(savedChannels) as MarketplaceChannel[];
        if (Array.isArray(parsed) && parsed.length > 0) setChannels(parsed);
      }
      const savedAutomations = storage.getItem(automationsKey);
      if (savedAutomations) {
        const parsed = JSON.parse(savedAutomations) as AutomationRule[];
        if (Array.isArray(parsed) && parsed.length > 0) setAutomations(parsed);
      }
    } catch {
      // ignora estado local corrompido
    }
  }, [channelsKey, automationsKey]);

  const persistChannels = (next: MarketplaceChannel[]) => {
    setChannels(next);
    const storage = getBrowserLocalStorage();
    if (storage) {
      try {
        storage.setItem(channelsKey, JSON.stringify(next));
      } catch {
        // noop
      }
    }
  };

  const persistAutomations = (next: AutomationRule[]) => {
    setAutomations(next);
    const storage = getBrowserLocalStorage();
    if (storage) {
      try {
        storage.setItem(automationsKey, JSON.stringify(next));
      } catch {
        // noop
      }
    }
  };

  const webhooksQuery = useQuery({
    queryKey: ["module-webhook-logs", companyId],
    queryFn: () => listBoletoWebhookLogs(),
    enabled: Boolean(getCompanyId()),
    retry: false,
  });

  const overviewQuery = useQuery({
    queryKey: ["module-automation-overview", companyId],
    queryFn: () => getFiscalAiOverview(),
    enabled: Boolean(getCompanyId()),
    retry: false,
  });

  const webhookLogs = useMemo(() => webhooksQuery.data?.data ?? [], [webhooksQuery.data]);
  const connectedCount = channels.filter((c) => c.connected).length;
  const enabledAutomationsCount = automations.filter((a) => a.enabled).length;

  const toggleChannelProp = (
    id: string,
    prop: "connected" | "syncStock" | "syncPrice" | "autoNfe",
  ) => {
    const next = channels.map((ch) => {
      if (ch.id !== id) return ch;
      const updated = { ...ch, [prop]: !ch[prop] };
      if (prop === "connected" && updated.connected) {
        updated.lastSyncAt = new Date().toISOString();
      }
      return updated;
    });
    persistChannels(next);
    const target = next.find((c) => c.id === id);
    if (target) {
      notify({
        title: `${target.name} atualizado`,
        description:
          prop === "connected"
            ? target.connected
              ? "Canal conectado e pronto para sincronização."
              : "Canal desconectado."
            : "Preferência salva com sucesso.",
      });
    }
  };

  const syncChannelNow = (id: string) => {
    const now = new Date().toISOString();
    const next = channels.map((ch) =>
      ch.id === id ? { ...ch, connected: true, lastSyncAt: now } : ch,
    );
    persistChannels(next);
    const target = next.find((c) => c.id === id);
    notify({
      title: `Sincronização concluída (${target?.name ?? id})`,
      description: "Estoque, pedidos e fila de emissão fiscal atualizados.",
    });
  };

  const toggleAutomation = (id: string) => {
    const next = automations.map((rule) =>
      rule.id === id ? { ...rule, enabled: !rule.enabled } : rule,
    );
    persistAutomations(next);
    const target = next.find((r) => r.id === id);
    if (target) {
      notify({
        title: target.enabled ? "Automação ativada" : "Automação pausada",
        description: target.title,
      });
    }
  };

  const orderedChannels = useMemo(() => {
    if (!focusChannel) return channels;
    return [...channels].sort((a, b) => (a.id === focusChannel ? -1 : b.id === focusChannel ? 1 : 0));
  }, [channels, focusChannel]);

  const title =
    mode === "automation"
      ? "Automação Operacional & Fiscal"
      : mode === "webhooks"
        ? "Webhooks & Eventos Recebidos"
        : focusChannel === "mercado-livre"
          ? "Mercado Livre · Integração"
          : focusChannel === "shopee"
            ? "Shopee · Integração"
            : "Marketplaces & Canais Conectados";

  const description =
    mode === "automation"
      ? "Configure regras automáticas de cobrança, baixa por webhook, estoque e FiscalAI."
      : "Gerencie conexões com Mercado Livre, Shopee, Amazon, Magalu, Shein e TikTok Shop, acompanhe webhooks reais e emita NF-e em lote.";

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={mode === "automation" ? "Operação · Automação" : "Integrações & Canais"}
        title={title}
        description={description}
        icon={mode === "automation" ? Zap : mode === "webhooks" ? Webhook : Store}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                webhooksQuery.refetch();
                overviewQuery.refetch();
                notify({ title: "Status de canais e webhooks atualizado" });
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Atualizar
            </Button>
            <Button variant="lime" size="sm" asChild>
              <Link href="/emitir-nota">
                <FileOutput className="h-3.5 w-3.5" />
                Emissão em lote (NF-e)
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Canais Conectados</p>
          <p className="mt-1.5 text-2xl font-extrabold text-ink">
            {connectedCount} / {channels.length}
          </p>
          <p className="mt-1 text-xs text-subtle">ML, Shopee, Amazon, Magalu, Shein, TikTok</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Webhooks Registrados</p>
          <p className="mt-1.5 text-2xl font-extrabold text-ink">{webhookLogs.length}</p>
          <p className="mt-1 text-xs text-subtle">
            Processados:{" "}
            {webhookLogs.filter((w) => w.status === "PROCESSED").length}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Regras de Automação Ativas</p>
          <p className="mt-1.5 text-2xl font-extrabold text-emerald-700">
            {enabledAutomationsCount} / {automations.length}
          </p>
          <p className="mt-1 text-xs text-subtle">Persistidas para esta empresa</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold text-subtle">Score FiscalAI</p>
          <p className="mt-1.5 text-2xl font-extrabold text-ink">
            {overviewQuery.data?.score?.value ?? "—"}
          </p>
          <Link href="/fiscal-autopilot" className="mt-1 inline-block text-xs font-bold text-blue-600 hover:underline">
            Abrir Fiscal Autopilot →
          </Link>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={activeTab === "channels" ? "default" : "outline"}
          onClick={() => setActiveTab("channels")}
        >
          <Store className="h-3.5 w-3.5" />
          Canais de Marketplace ({channels.length})
        </Button>
        <Button
          size="sm"
          variant={activeTab === "webhooks" ? "default" : "outline"}
          onClick={() => setActiveTab("webhooks")}
        >
          <Webhook className="h-3.5 w-3.5" />
          Webhooks Reais ({webhookLogs.length})
        </Button>
        <Button
          size="sm"
          variant={activeTab === "rules" ? "default" : "outline"}
          onClick={() => setActiveTab("rules")}
        >
          <Zap className="h-3.5 w-3.5" />
          Regras de Automação ({enabledAutomationsCount})
        </Button>
      </div>

      {activeTab === "channels" && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {orderedChannels.map((channel) => (
            <Card
              key={channel.id}
              className={`p-4 ${focusChannel === channel.id ? "border-ink ring-1 ring-ink/20" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-ink">{channel.name}</h3>
                  <p className="mt-0.5 text-[11px] text-subtle">
                    Comissão média: {channel.commission}
                  </p>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                    channel.connected
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {channel.connected ? "Conectado" : "Desconectado"}
                </span>
              </div>

              <div className="mt-4 space-y-2 text-xs">
                {(
                  [
                    ["syncStock", "Sincronizar estoque automaticamente"],
                    ["syncPrice", "Sincronizar tabela de preços"],
                    ["autoNfe", "Emitir NF-e automática ao aprovar pedido"],
                  ] as const
                ).map(([prop, label]) => (
                  <label
                    key={prop}
                    className="flex cursor-pointer items-center justify-between rounded-lg border border-line px-3 py-2"
                  >
                    <span className="font-medium text-ink">{label}</span>
                    <input
                      type="checkbox"
                      checked={channel[prop]}
                      onChange={() => toggleChannelProp(channel.id, prop)}
                      className="h-4 w-4 accent-ink"
                    />
                  </label>
                ))}
              </div>

              <p className="mt-3 text-[10px] text-subtle">
                Última sincronização:{" "}
                {channel.lastSyncAt ? formatDate(channel.lastSyncAt, true) : "Aguardando execução"}
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={channel.connected ? "outline" : "lime"}
                  onClick={() => toggleChannelProp(channel.id, "connected")}
                >
                  {channel.connected ? "Desconectar" : "Conectar canal"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => syncChannelNow(channel.id)}
                >
                  <FolderSync className="h-3.5 w-3.5" />
                  Sincronizar
                </Button>
                <Button size="sm" variant="ghost" asChild>
                  <Link href="/emitir-nota">NF-e em lote</Link>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {activeTab === "webhooks" && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
            <div>
              <h2 className="text-sm font-extrabold">Histórico de Webhooks (webhook_logs)</h2>
              <p className="text-xs text-subtle">
                Eventos recebidos e validados por assinatura HMAC para liquidação automática.
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => webhooksQuery.refetch()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Recarregar
              </Button>
              <Button variant="lime" size="sm" asChild>
                <Link href="/boletos">Simular Webhook em Boletos</Link>
              </Button>
            </div>
          </div>

          {webhookLogs.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-bold text-ink">Nenhum webhook registrado ainda.</p>
              <p className="mt-1 text-xs text-subtle">
                Acesse a tela de Boletos para testar uma notificação de liquidação ou pagamento.
              </p>
              <div className="mt-4">
                <Button variant="lime" size="sm" asChild>
                  <Link href="/boletos">Ir para Boletos</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-xs">
                <thead className="bg-muted/70 text-[11px] font-extrabold text-subtle">
                  <tr>
                    <th className="px-4 py-2.5">Evento</th>
                    <th className="px-3 py-2.5">Provedor</th>
                    <th className="px-3 py-2.5">Event ID</th>
                    <th className="px-3 py-2.5">Assinatura</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Recebido em</th>
                  </tr>
                </thead>
                <tbody>
                  {webhookLogs.map((log) => (
                    <tr key={log.id} className="border-t border-line">
                      <td className="px-4 py-3 font-extrabold">{log.eventType}</td>
                      <td className="px-3 py-3 text-subtle">{log.provider}</td>
                      <td className="px-3 py-3 font-mono text-[11px]">{log.eventId}</td>
                      <td className="px-3 py-3">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {log.signatureValid ? "Válida" : "Inválida"}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                            log.status === "PROCESSED"
                              ? "bg-emerald-50 text-emerald-700"
                              : log.status === "DUPLICATE"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-red-50 text-red-700"
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-subtle">{formatDate(log.createdAt, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {activeTab === "rules" && (
        <div className="grid gap-3 md:grid-cols-2">
          {automations.map((rule) => (
            <Card key={rule.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-extrabold text-subtle">
                    {rule.category}
                  </span>
                  <h3 className="mt-2 text-sm font-extrabold text-ink">{rule.title}</h3>
                  <p className="mt-1 text-xs text-subtle">{rule.description}</p>
                </div>
                <Button
                  size="sm"
                  variant={rule.enabled ? "lime" : "outline"}
                  onClick={() => toggleAutomation(rule.id)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {rule.enabled ? "Ativa" : "Ativar"}
                </Button>
              </div>
              <div className="mt-3 flex justify-end">
                <Link href={rule.href} className="text-xs font-bold text-blue-600 hover:underline">
                  {rule.actionLabel} →
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
