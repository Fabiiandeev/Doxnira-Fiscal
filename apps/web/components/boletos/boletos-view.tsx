"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Banknote,
  Barcode,
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileDown,
  FileText,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Upload,
  Webhook,
  XCircle,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { useCompanyContext } from "@/components/providers/company-provider";
import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  cancelBoleto,
  generateCnabRemessa,
  getBoletoBankConfig,
  getBoletoDetail,
  issueBoletos,
  listBoletos,
  listBoletoWebhookLogs,
  listCnabBatches,
  listReceivables,
  manualSettleBoleto,
  openBoletoPdf,
  processCnabRetorno,
  resendBoleto,
  saveBoletoBankConfig,
  simulateBoletoWebhook,
  type BoletoRecord,
  type BoletoStatus,
} from "@/lib/services/nfe-boleto-service";
import { listNfe } from "@/lib/services/nfe-service";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

type TabKey = "boletos" | "receivables" | "cnab" | "webhooks";

export const BOLETO_STATUS_META: Record<
  BoletoStatus,
  { label: string; variant: "neutral" | "warning" | "danger" | "success" | "info" | "dark" | "lime" }
> = {
  AGUARDANDO_EMISSAO: { label: "Aguardando emissão", variant: "neutral" },
  AGUARDANDO_REGISTRO: { label: "Aguardando registro bancário", variant: "warning" },
  REGISTRADO: { label: "Registrado / Autorizado", variant: "success" },
  EMITIDO: { label: "Emitido", variant: "info" },
  ENVIADO: { label: "Enviado", variant: "info" },
  VISUALIZADO: { label: "Visualizado", variant: "lime" },
  VENCIDO: { label: "Vencido", variant: "danger" },
  PAGO: { label: "Pago (aguardando liquidação)", variant: "warning" },
  LIQUIDADO: { label: "Liquidado", variant: "success" },
  CANCELADO: { label: "Cancelado", variant: "dark" },
  FALHA_NA_EMISSAO: { label: "Falha / Rejeitado", variant: "danger" },
};

const RECEIVABLE_STATUS_META: Record<
  string,
  { label: string; variant: "neutral" | "warning" | "danger" | "success" | "info" | "dark" | "lime" }
> = {
  OPEN: { label: "Em aberto", variant: "warning" },
  PAID: { label: "Pago", variant: "info" },
  SETTLED: { label: "Liquidado", variant: "success" },
  CANCELED: { label: "Cancelado", variant: "dark" },
};

function defaultDueDateInput() {
  const date = new Date(Date.now() + 7 * 86_400_000);
  return date.toISOString().slice(0, 10);
}

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

export function BoletosView() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const { activeCompanyId } = useCompanyContext();

  const initialTab = (() => {
    const t = searchParams?.get("tab");
    if (t === "receivables" || t === "cnab" || t === "webhooks" || t === "boletos") {
      return t;
    }
    return "boletos";
  })();

  const [tab, setTab] = useState<TabKey>(initialTab);

  useEffect(() => {
    const t = searchParams?.get("tab");
    if (t === "receivables" || t === "cnab" || t === "webhooks" || t === "boletos") {
      setTab(t);
    }
  }, [searchParams]);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Modais
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BoletoRecord | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [settleTarget, setSettleTarget] = useState<BoletoRecord | null>(null);
  const [settlePaidAt, setSettlePaidAt] = useState(todayInput());
  const [settleAmount, setSettleAmount] = useState("");
  const [settleMethod, setSettleMethod] = useState("PIX_DIRETO");
  const [settleReason, setSettleReason] = useState("");

  // Form Novo Boleto Avulso
  const [newNfeId, setNewNfeId] = useState("");
  const [newClientName, setNewClientName] = useState("");
  const [newClientDoc, setNewClientDoc] = useState("");
  const [newClientEmail, setNewClientEmail] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newDueDate, setNewDueDate] = useState(defaultDueDateInput());
  const [newInstallments, setNewInstallments] = useState("1");
  const [newInterestRate, setNewInterestRate] = useState("1");
  const [newFineRate, setNewFineRate] = useState("2");
  const [newInstructions, setNewInstructions] = useState("Pagável em qualquer banco até o vencimento.");

  // Form Configuração Bancária & CNAB
  const [bankCode, setBankCode] = useState("001");
  const [cnabLayout, setCnabLayout] = useState("240");
  const [agency, setAgency] = useState("0001");
  const [account, setAccount] = useState("000001");
  const [accountDv, setAccountDv] = useState("0");
  const [wallet, setWallet] = useState("17");
  const [agreement, setAgreement] = useState("");
  const [beneficiaryCode, setBeneficiaryCode] = useState("");
  const [nextNossoNumero, setNextNossoNumero] = useState("1");
  const [nextRemessaNumber, setNextRemessaNumber] = useState("1");

  const boletosQuery = useQuery({
    queryKey: ["boletos", activeCompanyId, statusFilter, search, fromDate, toDate],
    queryFn: () =>
      listBoletos({
        status: statusFilter || undefined,
        q: search.trim() || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
      }),
    enabled: Boolean(activeCompanyId),
  });

  const receivablesQuery = useQuery({
    queryKey: ["receivables", activeCompanyId],
    queryFn: () => listReceivables(),
    enabled: Boolean(activeCompanyId) && tab === "receivables",
  });

  const webhookLogsQuery = useQuery({
    queryKey: ["boleto-webhook-logs", activeCompanyId],
    queryFn: () => listBoletoWebhookLogs(),
    enabled: Boolean(activeCompanyId) && tab === "webhooks",
  });

  const bankConfigQuery = useQuery({
    queryKey: ["boleto-bank-config", activeCompanyId],
    queryFn: () => getBoletoBankConfig(),
    enabled: Boolean(activeCompanyId) && tab === "cnab",
  });

  const cnabBatchesQuery = useQuery({
    queryKey: ["boleto-cnab-batches", activeCompanyId],
    queryFn: () => listCnabBatches(),
    enabled: Boolean(activeCompanyId) && tab === "cnab",
  });

  useEffect(() => {
    const cfg = bankConfigQuery.data?.data;
    if (!cfg) return;
    setBankCode(cfg.bankCode || "001");
    setCnabLayout(cfg.cnabLayout || "240");
    setAgency(cfg.agency || "0001");
    setAccount(cfg.account || "000001");
    setAccountDv(cfg.accountDv || "");
    setWallet(cfg.wallet || "17");
    setAgreement(cfg.agreement || "");
    setBeneficiaryCode(cfg.beneficiaryCode || "");
    setNextNossoNumero(String(cfg.nextNossoNumero ?? 1));
    setNextRemessaNumber(String(cfg.nextRemessaNumber ?? 1));
  }, [bankConfigQuery.data]);

  const detailQuery = useQuery({
    queryKey: ["boleto-detail", activeCompanyId, detailId],
    queryFn: () => getBoletoDetail(detailId!),
    enabled: Boolean(activeCompanyId && detailId),
  });

  const nfeOptionsQuery = useQuery({
    queryKey: ["nfe-options-for-boleto", activeCompanyId],
    queryFn: () =>
      listNfe({
        page: 1,
        limit: 30,
        filters: {
          search: "",
          status: "",
          startDate: "",
          endDate: "",
          environment: "",
          customer: "",
          number: "",
          series: "",
          accessKey: "",
          value: "",
          minValue: "",
          maxValue: "",
          uf: "",
          operationType: "",
        },
      }),
    enabled: Boolean(activeCompanyId && newModalOpen),
  });

  function refreshAll() {
    queryClient.invalidateQueries({ queryKey: ["boletos"] });
    queryClient.invalidateQueries({ queryKey: ["receivables"] });
    queryClient.invalidateQueries({ queryKey: ["boleto-webhook-logs"] });
    queryClient.invalidateQueries({ queryKey: ["boleto-bank-config"] });
    queryClient.invalidateQueries({ queryKey: ["boleto-cnab-batches"] });
    queryClient.invalidateQueries({ queryKey: ["boleto-detail"] });
    queryClient.invalidateQueries({ queryKey: ["alerts"] });
    queryClient.invalidateQueries({ queryKey: ["boleto-liquidation-alerts"] });
  }

  function downloadTextFile(fileName: string, content: string) {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  const saveBankConfigMutation = useMutation({
    mutationFn: saveBoletoBankConfig,
    onSuccess: (res) => {
      notify({
        title: "Configuração bancária salva",
        description: `${res.data.bankName} · Layout CNAB ${res.data.cnabLayout}.`,
        tone: "success",
      });
      refreshAll();
    },
    onError: (error) => {
      notify({ title: "Erro ao salvar configuração bancária", description: (error as Error).message, tone: "error" });
    },
  });

  const remessaMutation = useMutation({
    mutationFn: () => generateCnabRemessa({ bankCode, layout: cnabLayout }),
    onSuccess: (res) => {
      downloadTextFile(res.fileName, res.content);
      notify({
        title: `Remessa CNAB ${res.layout} gerada`,
        description: `${res.fileName} (${res.boletosCount} boleto(s) · ${res.lineLength} chars/linha).`,
        tone: "success",
      });
      refreshAll();
    },
    onError: (error) => {
      notify({ title: "Erro ao gerar remessa CNAB", description: (error as Error).message, tone: "error" });
    },
  });

  const retornoMutation = useMutation({
    mutationFn: processCnabRetorno,
    onSuccess: (res) => {
      notify({
        title: `Retorno CNAB ${res.summary.layout} processado`,
        description: `Autorizados: ${res.summary.authorizedCount} · Liquidados: ${res.summary.settledCount} · Rejeitados: ${res.summary.rejectedCount} · Baixados: ${res.summary.canceledCount}.`,
        tone: "success",
      });
      refreshAll();
    },
    onError: (error) => {
      notify({ title: "Erro ao processar retorno CNAB", description: (error as Error).message, tone: "error" });
    },
  });

  const issueMutation = useMutation({
    mutationFn: issueBoletos,
    onSuccess: (result) => {
      notify({
        title: result.count > 1 ? `${result.count} boletos emitidos` : "Boleto emitido",
        description: "Código de barras, linha digitável, PIX e conta a receber gerados com sucesso.",
        tone: "success",
      });
      setNewModalOpen(false);
      setNewNfeId("");
      setNewClientName("");
      setNewClientDoc("");
      setNewClientEmail("");
      setNewAmount("");
      setNewInstallments("1");
      refreshAll();
    },
    onError: (error) => {
      notify({ title: "Erro ao emitir boleto", description: (error as Error).message, tone: "error" });
    },
  });

  const resendMutation = useMutation({
    mutationFn: (boleto: BoletoRecord) => resendBoleto(boleto.id, { email: boleto.clientEmail || undefined, channel: "email" }),
    onSuccess: () => {
      notify({ title: "Boleto reenviado", description: "Reenvio registrado na linha do tempo.", tone: "success" });
      refreshAll();
    },
    onError: (error) => {
      notify({ title: "Falha ao reenviar", description: (error as Error).message, tone: "error" });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ boletoId, reason }: { boletoId: string; reason: string }) => cancelBoleto(boletoId, reason),
    onSuccess: () => {
      notify({ title: "Boleto cancelado", description: "Boleto e conta a receber cancelados.", tone: "success" });
      setCancelTarget(null);
      setCancelReason("");
      refreshAll();
    },
    onError: (error) => {
      notify({ title: "Falha ao cancelar", description: (error as Error).message, tone: "error" });
    },
  });

  const settleMutation = useMutation({
    mutationFn: ({
      boletoId,
      payload,
    }: {
      boletoId: string;
      payload: { paidAt: string; amount: number; paymentMethod: string; reason: string };
    }) => manualSettleBoleto(boletoId, payload),
    onSuccess: () => {
      notify({
        title: "Baixa manual concluída",
        description: "Boleto liquidado, conta a receber baixada e alerta de liquidação criado.",
        tone: "success",
      });
      setSettleTarget(null);
      setSettleReason("");
      refreshAll();
    },
    onError: (error) => {
      notify({ title: "Falha na baixa manual", description: (error as Error).message, tone: "error" });
    },
  });

  const simulateMutation = useMutation({
    mutationFn: ({
      boletoId,
      eventType,
    }: {
      boletoId: string;
      eventType: "boleto_registrado" | "boleto_pago" | "boleto_liquidado";
    }) => simulateBoletoWebhook(boletoId, eventType),
    onSuccess: (result) => {
      notify({
        title:
          result.eventType === "boleto_registrado"
            ? "Boleto autorizado pelo banco"
            : result.eventType === "boleto_liquidado"
              ? "Webhook de liquidação processado"
              : "Webhook de pagamento processado",
        description:
          result.eventType === "boleto_registrado"
            ? "Boleto registrado e liberado para envio ao cliente."
            : result.eventType === "boleto_liquidado"
              ? "Boleto liquidado, conta a receber baixada automaticamente e alerta disparado!"
              : "Boleto marcado como PAGO (aguardando liquidação para baixa do financeiro).",
        tone: "success",
      });
      refreshAll();
    },
    onError: (error) => {
      notify({ title: "Erro ao simular webhook", description: (error as Error).message, tone: "error" });
    },
  });

  async function copyText(value: string | null | undefined, label: string) {
    if (!value) {
      notify({ title: `${label} indisponível`, tone: "info" });
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      notify({ title: `${label} copiado`, description: "Conteúdo copiado para a área de transferência.", tone: "success" });
    } catch {
      notify({ title: "Não foi possível copiar", tone: "error" });
    }
  }

  function handleSelectNfe(nfeId: string) {
    setNewNfeId(nfeId);
    const found = nfeOptionsQuery.data?.data.find((n) => n.id === nfeId);
    if (found) {
      if (found.customerName) setNewClientName(found.customerName);
      if (found.customerDocument) setNewClientDoc(found.customerDocument);
      if (found.value != null && Number(found.value) > 0) setNewAmount(String(found.value));
    }
  }

  function handleIssueSubmit(event: React.FormEvent) {
    event.preventDefault();
    const numericAmount = Number(String(newAmount).replace(",", "."));
    if (!newClientName.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      notify({ title: "Preencha cliente e valor válidos", tone: "error" });
      return;
    }
    issueMutation.mutate({
      nfeDocumentId: newNfeId || undefined,
      clientName: newClientName.trim(),
      clientDocument: newClientDoc.trim() || undefined,
      clientEmail: newClientEmail.trim() || undefined,
      amount: numericAmount,
      dueDate: newDueDate,
      installments: Math.min(Math.max(Number(newInstallments) || 1, 1), 12),
      interestRate: newInterestRate ? Number(newInterestRate.replace(",", ".")) : null,
      fineRate: newFineRate ? Number(newFineRate.replace(",", ".")) : null,
      instructions: newInstructions.trim() || undefined,
    });
  }

  const boletos = boletosQuery.data?.data ?? [];
  const summary = boletosQuery.data?.summary ?? {
    total: 0,
    settledTodayCount: 0,
    settledTodayAmount: 0,
    overdueCount: 0,
    overdueAmount: 0,
    toReceiveCount: 0,
    toReceiveAmount: 0,
  };

  return (
    <>
      <PageHeader
        eyebrow="Cobrança & Liquidação Bancária"
        title="Boletos, Contas a Receber e Webhooks"
        description="Emita boletos vinculados à NF-e ou avulsos, acompanhe os 9 status em tempo real e automatize a baixa financeira via webhook."
        icon={Barcode}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={refreshAll}>
              <RefreshCw className={cn("h-4 w-4", boletosQuery.isFetching && "animate-spin")} />
              Atualizar
            </Button>
            <Button variant="lime" onClick={() => setNewModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Novo Boleto Avulso
            </Button>
          </div>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-subtle">Liquidados Hoje</p>
              <p className="mt-2 text-2xl font-extrabold text-emerald-700">{summary.settledTodayCount}</p>
              <p className="mt-0.5 text-xs font-semibold text-subtle">{formatCurrency(summary.settledTodayAmount)}</p>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-subtle">A Receber</p>
              <p className="mt-2 text-2xl font-extrabold text-ink">{summary.toReceiveCount}</p>
              <p className="mt-0.5 text-xs font-semibold text-subtle">{formatCurrency(summary.toReceiveAmount)}</p>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-blue-50 text-blue-700">
              <Banknote className="h-5 w-5" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-subtle">Vencidos</p>
              <p className="mt-2 text-2xl font-extrabold text-red-600">{summary.overdueCount}</p>
              <p className="mt-0.5 text-xs font-semibold text-subtle">{formatCurrency(summary.overdueAmount)}</p>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-red-50 text-red-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-subtle">Total de Boletos</p>
              <p className="mt-2 text-2xl font-extrabold text-ink">{summary.total}</p>
              <p className="mt-0.5 text-xs font-semibold text-subtle">Ciclo completo 9 status</p>
            </div>
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-muted text-ink">
              <CreditCard className="h-5 w-5" />
            </div>
          </div>
        </Card>
      </div>

      {/* Abas */}
      <div className="mb-4 flex flex-wrap gap-2">
        {[
          { key: "boletos" as const, label: "Boletos", icon: Barcode },
          { key: "receivables" as const, label: "Contas a Receber", icon: Banknote },
          { key: "cnab" as const, label: "Configuração Bancária & CNAB", icon: Building2 },
          { key: "webhooks" as const, label: "Logs de Webhook", icon: Webhook },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={cn(
                "inline-flex max-w-full items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition sm:gap-2 sm:px-4 sm:py-2.5",
                active
                  ? "border-ink bg-lime text-ink shadow-sm"
                  : "border-line bg-white text-subtle hover:bg-muted hover:text-ink",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === "boletos" && (
        <Card className="overflow-hidden">
          <div className="grid gap-3 border-b border-line p-4 md:grid-cols-4">
            <div className="relative min-w-0 md:col-span-2">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 w-full rounded-xl pl-10"
                placeholder="Buscar por cliente, CNPJ/CPF, NF-e, pedido ou linha digitável..."
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 w-full min-w-0 rounded-xl border border-line bg-white px-3 text-xs font-bold outline-none"
            >
              <option value="">Todos os status (9)</option>
              {Object.entries(BOLETO_STATUS_META).map(([key, meta]) => (
                <option key={key} value={key}>
                  {meta.label}
                </option>
              ))}
            </select>
            <div className="grid min-w-0 grid-cols-2 gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-10 w-full min-w-0 rounded-xl border border-line bg-white px-2 text-xs outline-none"
                title="Vencimento inicial"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-10 w-full min-w-0 rounded-xl border border-line bg-white px-2 text-xs outline-none"
                title="Vencimento final"
              />
            </div>
          </div>

          {boletosQuery.isLoading ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-muted/70" />
              ))}
            </div>
          ) : boletos.length === 0 ? (
            <div className="p-12 text-center">
              <Barcode className="mx-auto h-10 w-10 text-subtle" />
              <h3 className="mt-3 text-base font-extrabold text-ink">Nenhum boleto encontrado</h3>
              <p className="mt-1 text-xs text-subtle">
                Emita um boleto vinculado a uma NF-e ou clique em Novo Boleto Avulso para começar.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1160px] text-left">
                <thead className="bg-muted/50 text-[10px] font-extrabold uppercase tracking-[0.08em] text-subtle">
                  <tr>
                    <th className="px-4 py-3">Pagador / Vínculo</th>
                    <th className="px-4 py-3">Parcela</th>
                    <th className="px-4 py-3">Valor</th>
                    <th className="px-4 py-3">Vencimento / Datas</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-xs">
                  {boletos.map((boleto) => {
                    const meta = BOLETO_STATUS_META[boleto.status] || { label: boleto.status, variant: "neutral" as const };
                    const isFinal = boleto.status === "LIQUIDADO" || boleto.status === "CANCELADO";
                    return (
                      <tr key={boleto.id} className="bg-white hover:bg-muted/20">
                        <td className="px-4 py-3">
                          <p className="font-bold text-ink">{boleto.clientName || "Sem cliente"}</p>
                          <p className="mt-0.5 text-[10px] text-subtle">
                            {boleto.clientDocument || "Sem doc."}
                            {boleto.orderId ? ` · Pedido ${boleto.orderId}` : ""}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                            {/* Vínculo 1: NF-e ou CT-e */}
                            {boleto.nfeDocumentId || boleto.nfeNumber ? (
                              <Link
                                href={boleto.nfeDocumentId ? `/emitir-nota?id=${boleto.nfeDocumentId}` : "/emitir-nota"}
                                className="inline-flex items-center rounded-md bg-indigo-50 px-1.5 py-0.5 text-indigo-700 hover:bg-indigo-100"
                              >
                                [NF-e nº {boleto.nfeNumber || "—"}]
                              </Link>
                            ) : boleto.cteEntryId || boleto.cteNumber ? (
                              <Link
                                href={boleto.cteEntryId ? `/cte/${boleto.cteEntryId}` : "/cte"}
                                className="inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-800 hover:bg-amber-100"
                              >
                                [CT-e nº {boleto.cteNumber || "—"}]
                              </Link>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-rose-50 px-1.5 py-0.5 font-extrabold text-rose-600">
                                Documento: Sem vínculo - ERRO
                              </span>
                            )}

                            {/* Vínculo 2: Conta a Receber */}
                            {boleto.receivable ? (
                              <Link
                                href="/financeiro/contas-receber"
                                className="inline-flex items-center rounded-md bg-emerald-50 px-1.5 py-0.5 text-emerald-700 hover:bg-emerald-100"
                              >
                                [Conta a Receber {formatCurrency(Number(boleto.receivable.amount ?? boleto.amount))}]
                              </Link>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-rose-50 px-1.5 py-0.5 font-extrabold text-rose-600">
                                Conta a Receber: Sem vínculo - ERRO
                              </span>
                            )}

                            {/* Vínculo 3: Cliente */}
                            {boleto.clientName?.trim() ? (
                              <Link
                                href="/customers"
                                className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-700 hover:bg-slate-200"
                              >
                                [Cliente {boleto.clientName}]
                              </Link>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-rose-50 px-1.5 py-0.5 font-extrabold text-rose-600">
                                Cliente: Sem vínculo - ERRO
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold">
                          {boleto.installmentNumber}/{boleto.totalInstallments}
                        </td>
                        <td className="px-4 py-3 font-extrabold text-ink">
                          {formatCurrency(boleto.amount)}
                          {boleto.paidAmount != null && boleto.paidAmount !== boleto.amount && (
                            <p className="text-[10px] font-normal text-emerald-700">
                              Pago: {formatCurrency(boleto.paidAmount)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-ink">Venc: {formatDate(boleto.dueDate)}</p>
                          <p className="mt-0.5 text-[10px] text-subtle">
                            Emissão: {formatDate(boleto.issuedAt)}
                            {boleto.settledAt ? ` · Liq: ${formatDate(boleto.settledAt)}` : boleto.paidAt ? ` · Pago: ${formatDate(boleto.paidAt)}` : ""}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <Button size="sm" variant="outline" title="Visualizar + Linha do Tempo" onClick={() => setDetailId(boleto.id)}>
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              title="Baixar / Imprimir PDF"
                              onClick={() => void openBoletoPdf(boleto.id).catch((e) => notify({ title: "Erro ao abrir PDF", description: (e as Error).message, tone: "error" }))}
                            >
                              <FileDown className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              title="Copiar linha digitável"
                              onClick={() => void copyText(boleto.digitableLine, "Linha digitável")}
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              title="Copiar PIX copia e cola"
                              onClick={() => void copyText(boleto.pixCopyPaste, "PIX copia e cola")}
                            >
                              <QrCode className="h-3.5 w-3.5" />
                            </Button>
                            {!isFinal && (
                              <>
                                {boleto.status === "AGUARDANDO_REGISTRO" && (
                                  <Button
                                    size="sm"
                                    variant="lime"
                                    title="Simular autorização pelo banco (boleto_registrado)"
                                    onClick={() =>
                                      simulateMutation.mutate({ boletoId: boleto.id, eventType: "boleto_registrado" })
                                    }
                                    disabled={simulateMutation.isPending}
                                  >
                                    <ShieldCheck className="h-3.5 w-3.5" />
                                    <span className="hidden xl:inline">Autorizar</span>
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="outline"
                                  title={
                                    boleto.status === "AGUARDANDO_REGISTRO" || boleto.status === "FALHA_NA_EMISSAO"
                                      ? "Envio bloqueado até autorização do banco"
                                      : "Enviar / Reenviar boleto"
                                  }
                                  onClick={() => resendMutation.mutate(boleto)}
                                  disabled={
                                    resendMutation.isPending ||
                                    boleto.status === "AGUARDANDO_REGISTRO" ||
                                    boleto.status === "FALHA_NA_EMISSAO"
                                  }
                                >
                                  <Send className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  title="Dar baixa manual"
                                  onClick={() => {
                                    setSettleTarget(boleto);
                                    setSettleAmount(String(boleto.amount));
                                    setSettlePaidAt(todayInput());
                                    setSettleMethod("PIX_DIRETO");
                                    setSettleReason("");
                                  }}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  title="Simular webhook de pago"
                                  onClick={() => simulateMutation.mutate({ boletoId: boleto.id, eventType: "boleto_pago" })}
                                  disabled={simulateMutation.isPending}
                                >
                                  <Clock className="h-3.5 w-3.5 text-amber-600" />
                                  <span className="hidden xl:inline">Pago</span>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="lime"
                                  title="Simular webhook de liquidado"
                                  onClick={() => simulateMutation.mutate({ boletoId: boleto.id, eventType: "boleto_liquidado" })}
                                  disabled={simulateMutation.isPending}
                                >
                                  <Zap className="h-3.5 w-3.5" />
                                  <span className="hidden xl:inline">Liquidar</span>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  title="Cancelar boleto"
                                  onClick={() => {
                                    setCancelTarget(boleto);
                                    setCancelReason("");
                                  }}
                                >
                                  <XCircle className="h-3.5 w-3.5 text-red-500" />
                                </Button>
                              </>
                            )}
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
      )}

      {tab === "receivables" && (
        <Card className="overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-xs font-bold text-subtle">
            Vínculo NF-e ↔ Boleto ↔ Pedido · {receivablesQuery.data?.summary.openCount ?? 0} em aberto (
            {formatCurrency(receivablesQuery.data?.summary.openAmount ?? 0)}) ·{" "}
            {receivablesQuery.data?.summary.settledCount ?? 0} liquidados (
            {formatCurrency(receivablesQuery.data?.summary.settledAmount ?? 0)})
          </div>
          {receivablesQuery.isLoading ? (
            <div className="p-6 text-xs text-subtle">Carregando contas a receber...</div>
          ) : (receivablesQuery.data?.data.length ?? 0) === 0 ? (
            <div className="p-10 text-center text-xs text-subtle">Nenhuma conta a receber registrada ainda.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="bg-muted/50 text-[10px] font-extrabold uppercase tracking-[0.08em] text-subtle">
                  <tr>
                    <th className="px-4 py-3">Descrição / Cliente</th>
                    <th className="px-4 py-3">Vínculos</th>
                    <th className="px-4 py-3">Vencimento</th>
                    <th className="px-4 py-3">Valor</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Liquidação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {receivablesQuery.data!.data.map((rec) => {
                    const meta = RECEIVABLE_STATUS_META[rec.status] || { label: rec.status, variant: "neutral" as const };
                    return (
                      <tr key={rec.id} className="bg-white hover:bg-muted/20">
                        <td className="px-4 py-3">
                          <p className="font-bold text-ink">{rec.description}</p>
                          <p className="text-[10px] text-subtle">{rec.clientName}</p>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-subtle">
                          {rec.boleto?.nfeNumber ? `NF-e ${rec.boleto.nfeNumber}` : rec.nfeDocumentId ? "NF-e vinculada" : "Avulso"}
                          {rec.orderId ? ` · Pedido ${rec.orderId}` : ""}
                          {rec.boletoId ? ` · Boleto ${rec.boletoId.slice(0, 8)}` : ""}
                        </td>
                        <td className="px-4 py-3 font-semibold">{formatDate(rec.dueDate)}</td>
                        <td className="px-4 py-3 font-extrabold text-ink">{formatCurrency(rec.amount)}</td>
                        <td className="px-4 py-3">
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-subtle">
                          {rec.settledAt ? `${formatDate(rec.settledAt, true)} (${rec.settlementMethod || "—"})` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "cnab" && (
        <div className="space-y-4">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-ink">Configuração Bancária & Layout CNAB 240 / 400</h3>
                <p className="text-xs text-subtle">
                  Configure convênio, carteira e layout do banco. Caixa (104) exige CNAB 240 automaticamente.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="lime"
                  disabled={remessaMutation.isPending}
                  onClick={() => remessaMutation.mutate()}
                >
                  <Download className="h-4 w-4" />
                  {remessaMutation.isPending ? "Gerando..." : `Gerar Remessa CNAB ${cnabLayout}`}
                </Button>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-extrabold text-ink hover:bg-muted">
                  <Upload className="h-4 w-4" />
                  Importar Retorno CNAB (.RET)
                  <input
                    type="file"
                    accept=".ret,.txt,.cnab"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        retornoMutation.mutate({
                          fileName: file.name,
                          content: String(reader.result || ""),
                        });
                      };
                      reader.readAsText(file);
                      e.target.value = "";
                    }}
                  />
                </label>
                <Button
                  variant="outline"
                  disabled={retornoMutation.isPending}
                  onClick={() => retornoMutation.mutate({ generateSample: true, occurrenceCode: "02" })}
                >
                  <ShieldCheck className="h-4 w-4" />
                  Retorno de Teste (Autorizar 02)
                </Button>
                <Button
                  variant="outline"
                  disabled={retornoMutation.isPending}
                  onClick={() => retornoMutation.mutate({ generateSample: true, occurrenceCode: "06" })}
                >
                  <Zap className="h-4 w-4" />
                  Retorno de Teste (Liquidar 06)
                </Button>
              </div>
            </div>

            {(() => {
              const catalog = bankConfigQuery.data?.catalog ?? [
                { code: "001", name: "Banco do Brasil", allowedLayouts: ["240", "400"], defaultLayout: "240", defaultWallet: "17" },
                { code: "033", name: "Santander", allowedLayouts: ["240", "400"], defaultLayout: "240", defaultWallet: "101" },
                { code: "104", name: "Caixa Econômica Federal", allowedLayouts: ["240"], defaultLayout: "240", defaultWallet: "14" },
                { code: "237", name: "Bradesco", allowedLayouts: ["240", "400"], defaultLayout: "400", defaultWallet: "09" },
                { code: "341", name: "Itaú Unibanco", allowedLayouts: ["240", "400"], defaultLayout: "400", defaultWallet: "109" },
                { code: "748", name: "Sicredi", allowedLayouts: ["240", "400"], defaultLayout: "240", defaultWallet: "01" },
                { code: "756", name: "Sicoob", allowedLayouts: ["240", "400"], defaultLayout: "240", defaultWallet: "01" },
              ];
              const selectedBank = catalog.find((b) => b.code === bankCode) || catalog[0];
              const layoutInvalid = selectedBank && !selectedBank.allowedLayouts.includes(cnabLayout);

              return (
                <form
                  className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveBankConfigMutation.mutate({
                      bankCode,
                      cnabLayout,
                      agency,
                      account,
                      accountDv,
                      wallet,
                      agreement,
                      beneficiaryCode,
                      nextNossoNumero: Number(nextNossoNumero) || 1,
                      nextRemessaNumber: Number(nextRemessaNumber) || 1,
                    });
                  }}
                >
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-bold text-subtle">Banco</label>
                    <select
                      value={bankCode}
                      onChange={(e) => {
                        const code = e.target.value;
                        setBankCode(code);
                        const found = catalog.find((b) => b.code === code);
                        if (found) {
                          if (!found.allowedLayouts.includes(cnabLayout)) {
                            setCnabLayout(found.defaultLayout);
                          }
                          setWallet(found.defaultWallet);
                        }
                      }}
                      className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-bold outline-none"
                    >
                      {catalog.map((b) => (
                        <option key={b.code} value={b.code}>
                          {b.code} — {b.name} (CNAB {b.allowedLayouts.join("/")})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-subtle">Layout CNAB</label>
                    <select
                      value={cnabLayout}
                      onChange={(e) => setCnabLayout(e.target.value)}
                      className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-bold outline-none"
                    >
                      <option value="240">CNAB 240 (FEBRABAN)</option>
                      <option value="400" disabled={selectedBank && !selectedBank.allowedLayouts.includes("400")}>
                        CNAB 400 {selectedBank && !selectedBank.allowedLayouts.includes("400") ? "(Não suportado)" : ""}
                      </option>
                    </select>
                    {layoutInvalid && (
                      <p className="mt-1 text-[10px] font-bold text-red-600">
                        {selectedBank.name} aceita apenas CNAB {selectedBank.allowedLayouts.join("/")}.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-subtle">Carteira</label>
                    <Input value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="17" />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-subtle">Agência</label>
                    <Input value={agency} onChange={(e) => setAgency(e.target.value)} placeholder="0001" />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-subtle">Conta</label>
                    <Input value={account} onChange={(e) => setAccount(e.target.value)} placeholder="000001" />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-subtle">DV Conta</label>
                    <Input value={accountDv} onChange={(e) => setAccountDv(e.target.value)} placeholder="0" maxLength={4} />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-subtle">Convênio</label>
                    <Input value={agreement} onChange={(e) => setAgreement(e.target.value)} placeholder="Número do convênio" />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-subtle">Código Beneficiário</label>
                    <Input value={beneficiaryCode} onChange={(e) => setBeneficiaryCode(e.target.value)} placeholder="Código beneficiário" />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-subtle">Nosso Número Inicial</label>
                    <Input type="number" min={1} value={nextNossoNumero} onChange={(e) => setNextNossoNumero(e.target.value)} />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-subtle">Próxima Remessa nº</label>
                    <Input type="number" min={1} value={nextRemessaNumber} onChange={(e) => setNextRemessaNumber(e.target.value)} />
                  </div>
                  <div className="flex items-end">
                    <Button type="submit" variant="lime" className="w-full" disabled={saveBankConfigMutation.isPending || Boolean(layoutInvalid)}>
                      {saveBankConfigMutation.isPending ? "Salvando..." : "Salvar Configuração Bancária"}
                    </Button>
                  </div>
                </form>
              );
            })()}
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b border-line px-5 py-3 text-xs font-extrabold text-ink">
              Histórico de Remessas (.REM) e Retornos (.RET)
            </div>
            {cnabBatchesQuery.isLoading ? (
              <div className="p-6 text-xs text-subtle">Carregando lotes CNAB...</div>
            ) : (cnabBatchesQuery.data?.data.length ?? 0) === 0 ? (
              <div className="p-8 text-center text-xs text-subtle">
                Nenhuma remessa ou retorno CNAB processado ainda.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[800px] text-left text-xs">
                  <thead className="bg-muted/50 text-[10px] font-extrabold uppercase tracking-[0.08em] text-subtle">
                    <tr>
                      <th className="px-4 py-3">Data / Hora</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3">Banco / Layout</th>
                      <th className="px-4 py-3">Sequência</th>
                      <th className="px-4 py-3">Arquivo</th>
                      <th className="px-4 py-3">Boletos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {cnabBatchesQuery.data!.data.map((batch) => (
                      <tr key={batch.id} className="bg-white hover:bg-muted/20">
                        <td className="px-4 py-3">{formatDate(batch.createdAt, true)}</td>
                        <td className="px-4 py-3">
                          <Badge variant={batch.direction === "REMESSA" ? "info" : "success"}>
                            {batch.direction}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-bold">
                          Banco {batch.bankCode} · CNAB {batch.layout}
                        </td>
                        <td className="px-4 py-3 font-mono">#{batch.sequenceNumber}</td>
                        <td className="px-4 py-3 font-mono text-[11px]">{batch.fileName}</td>
                        <td className="px-4 py-3 font-bold">{batch.boletosCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "webhooks" && (
        <Card className="overflow-hidden">
          <div className="border-b border-line px-5 py-3 text-xs font-bold text-subtle">
            Endpoint público de webhook: <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-ink">POST /api/webhooks/boleto</code>
          </div>
          {webhookLogsQuery.isLoading ? (
            <div className="p-6 text-xs text-subtle">Carregando logs de webhook...</div>
          ) : (webhookLogsQuery.data?.data.length ?? 0) === 0 ? (
            <div className="p-10 text-center text-xs text-subtle">Nenhum evento de webhook recebido ainda.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="bg-muted/50 text-[10px] font-extrabold uppercase tracking-[0.08em] text-subtle">
                  <tr>
                    <th className="px-4 py-3">Data / Hora</th>
                    <th className="px-4 py-3">Event ID</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Provedor</th>
                    <th className="px-4 py-3">Assinatura</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {webhookLogsQuery.data!.data.map((log) => (
                    <tr key={log.id} className="bg-white hover:bg-muted/20">
                      <td className="px-4 py-3">{formatDate(log.createdAt, true)}</td>
                      <td className="px-4 py-3 font-mono text-[11px]">{log.eventId}</td>
                      <td className="px-4 py-3 font-bold">{log.eventType}</td>
                      <td className="px-4 py-3 text-subtle">{log.provider}</td>
                      <td className="px-4 py-3">
                        <Badge variant={log.signatureValid ? "success" : "danger"}>
                          {log.signatureValid ? "Válida" : "Inválida"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={log.status === "PROCESSED" ? "success" : log.status === "DUPLICATE" ? "warning" : "danger"}>
                          {log.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Modal Novo Boleto Avulso */}
      <Dialog open={newModalOpen} onOpenChange={setNewModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogTitle>Novo Boleto Avulso (ou vinculado à NF-e)</DialogTitle>
          <DialogDescription>
            Gera código de barras FEBRABAN, linha digitável, PIX copia e cola e conta a receber automaticamente.
          </DialogDescription>
          <form onSubmit={handleIssueSubmit} className="mt-4 space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-bold text-subtle">Vincular a uma NF-e existente (opcional)</label>
              <select
                value={newNfeId}
                onChange={(e) => handleSelectNfe(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs outline-none"
              >
                <option value="">Boleto avulso (sem NF-e)</option>
                {(nfeOptionsQuery.data?.data ?? []).map((nfe) => (
                  <option key={nfe.id} value={nfe.id}>
                    NF-e {nfe.number || "Rascunho"} · {nfe.customerName || "Sem destinatário"} · {formatCurrency(Number(nfe.value || 0))}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-subtle">Nome do pagador *</label>
                <Input value={newClientName} onChange={(e) => setNewClientName(e.target.value)} required placeholder="Razão social ou nome" />
              </div>
              <div>
                <label className="mb-1 block font-bold text-subtle">CNPJ / CPF</label>
                <Input value={newClientDoc} onChange={(e) => setNewClientDoc(e.target.value)} placeholder="Somente números" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-subtle">E-mail do cliente (envio automático)</label>
                <Input type="email" value={newClientEmail} onChange={(e) => setNewClientEmail(e.target.value)} placeholder="financeiro@cliente.com.br" />
              </div>
              <div>
                <label className="mb-1 block font-bold text-subtle">Valor total (R$) *</label>
                <Input value={newAmount} onChange={(e) => setNewAmount(e.target.value)} required placeholder="1500.00" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block font-bold text-subtle">1º Vencimento *</label>
                <Input type="date" value={newDueDate} onChange={(e) => setNewDueDate(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block font-bold text-subtle">Parcelas (1-12)</label>
                <select
                  value={newInstallments}
                  onChange={(e) => setNewInstallments(e.target.value)}
                  className="h-10 w-full rounded-xl border border-line bg-white px-2 text-xs outline-none"
                >
                  {[1, 2, 3, 4, 6, 10, 12].map((n) => (
                    <option key={n} value={String(n)}>
                      {n}x
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-subtle">Juros % a.m.</label>
                <Input value={newInterestRate} onChange={(e) => setNewInterestRate(e.target.value)} placeholder="1.0" />
              </div>
              <div>
                <label className="mb-1 block font-bold text-subtle">Multa %</label>
                <Input value={newFineRate} onChange={(e) => setNewFineRate(e.target.value)} placeholder="2.0" />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-bold text-subtle">Instruções</label>
              <Input value={newInstructions} onChange={(e) => setNewInstructions(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setNewModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="lime" disabled={issueMutation.isPending}>
                {issueMutation.isPending ? "Emitindo..." : "Emitir Boleto"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Detalhe + Linha do Tempo */}
      <Dialog open={Boolean(detailId)} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent className="max-w-2xl">
          <DialogTitle>Detalhes do Boleto e Linha do Tempo</DialogTitle>
          <DialogDescription>Histórico auditável de emissão, envio, webhooks e liquidação.</DialogDescription>
          {detailQuery.isLoading ? (
            <p className="py-6 text-xs text-subtle">Carregando detalhes...</p>
          ) : detailQuery.data?.data ? (
            <div className="mt-4 space-y-4 text-xs">
              {(() => {
                const b = detailQuery.data.data;
                const meta = BOLETO_STATUS_META[b.status] || { label: b.status, variant: "neutral" as const };
                return (
                  <>
                    <div className="grid gap-3 rounded-xl border border-line bg-surface p-3 sm:grid-cols-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase text-subtle">Pagador / Cliente</p>
                        {b.clientName?.trim() ? (
                          <p className="mt-0.5 font-bold text-ink">[Cliente {b.clientName}]</p>
                        ) : (
                          <p className="mt-0.5 font-extrabold text-rose-600">Sem vínculo - ERRO</p>
                        )}
                        <p className="text-[10px] text-subtle">{b.clientEmail || "Sem e-mail"}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase text-subtle">Documento Fiscal</p>
                        {b.nfeDocumentId || b.nfeNumber ? (
                          <Link
                            href={b.nfeDocumentId ? `/emitir-nota?id=${b.nfeDocumentId}` : "/emitir-nota"}
                            className="mt-0.5 inline-block font-bold text-indigo-700 hover:underline"
                          >
                            [NF-e nº {b.nfeNumber || "—"}]
                          </Link>
                        ) : b.cteEntryId || b.cteNumber ? (
                          <Link
                            href={b.cteEntryId ? `/cte/${b.cteEntryId}` : "/cte"}
                            className="mt-0.5 inline-block font-bold text-amber-700 hover:underline"
                          >
                            [CT-e nº {b.cteNumber || "—"}]
                          </Link>
                        ) : (
                          <p className="mt-0.5 font-extrabold text-rose-600">Sem vínculo - ERRO</p>
                        )}
                        <p className="mt-1 text-[10px] font-bold uppercase text-subtle">Conta a Receber</p>
                        {b.receivable ? (
                          <Link
                            href="/financeiro/contas-receber"
                            className="font-bold text-emerald-700 hover:underline"
                          >
                            [Conta a Receber {formatCurrency(Number(b.receivable.amount ?? b.amount))}]
                          </Link>
                        ) : (
                          <p className="font-extrabold text-rose-600">Sem vínculo - ERRO</p>
                        )}
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase text-subtle">Valor / Status</p>
                        <p className="mt-0.5 font-extrabold text-ink">{formatCurrency(b.amount)}</p>
                        <p className="text-[10px] text-subtle">Venc: {formatDate(b.dueDate)}</p>
                        <div className="mt-1">
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </div>
                      </div>
                    </div>

                    {b.bankAuthorizedAt ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs font-semibold text-emerald-900">
                        Autorizado pelo banco em {formatDate(b.bankAuthorizedAt, true)} · Protocolo {b.bankProtocol || "—"} · Layout CNAB {b.cnabLayout || "240"} · Remessa nº {b.remessaNumber ?? "—"}
                      </div>
                    ) : b.bankRejectionReason ? (
                      <div className="rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs font-semibold text-red-900">
                        Rejeitado pelo banco: {b.bankRejectionReason}
                      </div>
                    ) : b.status === "AGUARDANDO_REGISTRO" ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs font-semibold text-amber-900">
                        Aguardando autorização bancária (Layout CNAB {b.cnabLayout || "240"} · Remessa nº {b.remessaNumber ?? "Pendente"}). O envio ao cliente fica bloqueado até a confirmação do banco.
                      </div>
                    ) : null}

                    <div className="space-y-2 rounded-xl border border-line p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-subtle">Linha digitável</span>
                        <Button size="sm" variant="outline" onClick={() => void copyText(b.digitableLine, "Linha digitável")}>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar
                        </Button>
                      </div>
                      <p className="break-all rounded-lg bg-muted p-2 font-mono text-[11px]">{b.digitableLine || "—"}</p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="font-bold text-subtle">PIX Copia e Cola</span>
                        <Button size="sm" variant="outline" onClick={() => void copyText(b.pixCopyPaste, "PIX copia e cola")}>
                          <QrCode className="h-3.5 w-3.5" />
                          Copiar PIX
                        </Button>
                      </div>
                      <p className="break-all rounded-lg bg-muted p-2 font-mono text-[10px]">{b.pixCopyPaste || "—"}</p>
                    </div>

                    <div>
                      <h4 className="mb-2 flex items-center gap-1.5 font-extrabold text-ink">
                        <FileText className="h-4 w-4" />
                        Linha do Tempo ({b.events?.length ?? 0} eventos)
                      </h4>
                      <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                        {(b.events ?? []).map((ev) => (
                          <div key={ev.id} className="rounded-xl border border-line bg-white p-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-extrabold text-ink">{ev.eventType}</span>
                              <span className="text-[10px] text-subtle">{formatDate(ev.createdAt, true)}</span>
                            </div>
                            <p className="mt-1 text-subtle">{ev.description}</p>
                            {ev.actor && <p className="mt-0.5 text-[10px] text-subtle">Ator: {ev.actor}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Modal Cancelamento */}
      <Dialog open={Boolean(cancelTarget)} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <DialogContent>
          <DialogTitle>Cancelar Boleto</DialogTitle>
          <DialogDescription>
            O cancelamento exige motivo e também cancelará a conta a receber vinculada.
          </DialogDescription>
          <div className="mt-4 space-y-3 text-xs">
            <label className="block font-bold text-subtle">Motivo do cancelamento *</label>
            <Input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Ex.: Pedido cancelado ou valor corrigido"
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setCancelTarget(null)}>
                Voltar
              </Button>
              <Button
                variant="danger"
                disabled={!cancelReason.trim() || cancelMutation.isPending}
                onClick={() => cancelTarget && cancelMutation.mutate({ boletoId: cancelTarget.id, reason: cancelReason.trim() })}
              >
                {cancelMutation.isPending ? "Cancelando..." : "Confirmar Cancelamento"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Baixa Manual */}
      <Dialog open={Boolean(settleTarget)} onOpenChange={(open) => !open && setSettleTarget(null)}>
        <DialogContent>
          <DialogTitle>Dar Baixa Manual no Boleto</DialogTitle>
          <DialogDescription>
            Atualiza o boleto para LIQUIDADO, baixa a conta a receber e gera alerta de liquidação com auditoria.
          </DialogDescription>
          <div className="mt-4 space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-subtle">Data do pagamento</label>
                <Input type="date" value={settlePaidAt} onChange={(e) => setSettlePaidAt(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block font-bold text-subtle">Valor recebido (R$)</label>
                <Input value={settleAmount} onChange={(e) => setSettleAmount(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-bold text-subtle">Forma de pagamento</label>
              <select
                value={settleMethod}
                onChange={(e) => setSettleMethod(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs outline-none"
              >
                <option value="PIX_DIRETO">PIX direto na conta</option>
                <option value="TRANSFERENCIA_TED">Transferência / TED</option>
                <option value="DINHEIRO">Dinheiro</option>
                <option value="BOLETO_COMPENSADO">Compensação bancária</option>
                <option value="CARTAO">Cartão</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold text-subtle">Motivo / Observação</label>
              <Input
                value={settleReason}
                onChange={(e) => setSettleReason(e.target.value)}
                placeholder="Ex.: Cliente enviou comprovante de pagamento"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setSettleTarget(null)}>
                Cancelar
              </Button>
              <Button
                variant="lime"
                disabled={settleMutation.isPending}
                onClick={() =>
                  settleTarget &&
                  settleMutation.mutate({
                    boletoId: settleTarget.id,
                    payload: {
                      paidAt: settlePaidAt,
                      amount: Number(String(settleAmount).replace(",", ".")) || settleTarget.amount,
                      paymentMethod: settleMethod,
                      reason: settleReason.trim() || "Baixa manual registrada pelo operador",
                    },
                  })
                }
              >
                {settleMutation.isPending ? "Liquidando..." : "Confirmar Baixa Manual"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
