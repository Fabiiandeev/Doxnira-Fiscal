"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Banknote,
  Barcode,
  CheckCircle2,
  FileText,
  RefreshCw,
  Search,
  Truck,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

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
  cancelReceivable,
  generateBoletoFromReceivable,
  listReceivables,
  PAYMENT_METHODS,
  settleReceivable,
  type ReceivableRecord,
} from "@/lib/services/finance-service";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

const STATUS_FILTERS = [
  { key: "ALL", label: "Todas" },
  { key: "OPEN", label: "Aberta" },
  { key: "SETTLED", label: "Paga" },
  { key: "OVERDUE", label: "Vencida" },
  { key: "PARTIAL", label: "Parcial" },
  { key: "CANCELED", label: "Cancelada" },
] as const;

type StatusFilter = (typeof STATUS_FILTERS)[number]["key"];

function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

function getEffectiveStatus(item: ReceivableRecord): string {
  const s = String(item.status || "OPEN").toUpperCase();
  if (s === "PAID") return "SETTLED";
  if (s === "OPEN" || s === "PARTIAL") {
    const dueMs = new Date(item.dueDate).getTime();
    if (!Number.isNaN(dueMs) && dueMs < Date.now() - 86_400_000) {
      return s === "PARTIAL" ? "PARTIAL" : "OVERDUE";
    }
  }
  return s;
}

function isOverdue(item: ReceivableRecord): boolean {
  const s = String(item.status || "OPEN").toUpperCase();
  if (s === "OVERDUE") return true;
  if (s === "SETTLED" || s === "PAID" || s === "CANCELED") return false;
  const dueMs = new Date(item.dueDate).getTime();
  return !Number.isNaN(dueMs) && dueMs < Date.now() - 86_400_000;
}

function getRemainingAmount(item: ReceivableRecord): number {
  if (item.remainingAmount != null) return Math.max(0, Number(item.remainingAmount));
  return Math.max(0, Number(item.amount) - Number(item.paidAmount ?? 0));
}

function receivableStatusMeta(status: string): {
  label: string;
  variant: "success" | "warning" | "danger" | "info" | "neutral";
} {
  switch (status.toUpperCase()) {
    case "SETTLED":
    case "PAID":
      return { label: "Paga", variant: "success" };
    case "OVERDUE":
      return { label: "Vencida", variant: "danger" };
    case "PARTIAL":
      return { label: "Parcial", variant: "info" };
    case "CANCELED":
      return { label: "Cancelada", variant: "neutral" };
    default:
      return { label: "Aberta", variant: "warning" };
  }
}

export function ContasReceberView() {
  const companyId = getCompanyId();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [viewTarget, setViewTarget] = useState<ReceivableRecord | null>(null);
  const [settleTarget, setSettleTarget] = useState<ReceivableRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ReceivableRecord | null>(null);

  const [settleDate, setSettleDate] = useState(todayInput());
  const [settleMethod, setSettleMethod] = useState("PIX");
  const [settleBankAccount, setSettleBankAccount] = useState("");
  const [settleAmount, setSettleAmount] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  const receivablesQuery = useQuery({
    queryKey: ["finance-receivables", companyId, statusFilter],
    queryFn: () =>
      listReceivables({
        status: statusFilter === "ALL" ? undefined : statusFilter,
      }),
    enabled: Boolean(companyId),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["finance-receivables"] });
    queryClient.invalidateQueries({ queryKey: ["finance-summary"] });
    queryClient.invalidateQueries({ queryKey: ["boletos"] });
  };

  const generateBoletoMutation = useMutation({
    mutationFn: ({ id, amount }: { id: string; amount?: number }) =>
      generateBoletoFromReceivable(id, amount != null ? { amount } : undefined),
    onSuccess: () => {
      notify({ title: "Boleto gerado com sucesso", tone: "success" });
      refreshAll();
    },
    onError: (err: Error) => {
      notify({
        title: "Erro ao gerar boleto",
        description: err.message || "Não foi possível emitir o boleto para esta conta.",
        tone: "error",
      });
    },
  });

  const settleMutation = useMutation({
    mutationFn: ({
      id,
      amount,
      paidAt,
      paymentMethod,
      bankAccount,
    }: {
      id: string;
      amount: number;
      paidAt: string;
      paymentMethod: string;
      bankAccount?: string;
    }) =>
      settleReceivable(id, {
        amount,
        paidAmount: amount,
        paidAt,
        settledAt: paidAt,
        paymentMethod,
        settlementMethod: paymentMethod,
        bankAccount: bankAccount?.trim() || undefined,
      }),
    onSuccess: () => {
      notify({ title: "Baixa registrada com sucesso", tone: "success" });
      setSettleTarget(null);
      refreshAll();
    },
    onError: (err: Error) => {
      notify({
        title: "Erro ao baixar conta",
        description: err.message || "Tente novamente.",
        tone: "error",
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      cancelReceivable(id, reason),
    onSuccess: () => {
      notify({ title: "Conta a receber cancelada", tone: "success" });
      setCancelTarget(null);
      setCancelReason("");
      refreshAll();
    },
    onError: (err: Error) => {
      notify({
        title: "Erro ao cancelar conta",
        description: err.message || "Tente novamente.",
        tone: "error",
      });
    },
  });

  const items = receivablesQuery.data?.data ?? [];

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "ALL") {
        const eff = getEffectiveStatus(item);
        if (statusFilter === "SETTLED") {
          if (eff !== "SETTLED" && eff !== "PAID") return false;
        } else if (statusFilter === "OVERDUE") {
          if (!isOverdue(item)) return false;
        } else if (eff !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      const haystack = [
        item.clientName,
        item.description,
        item.nfeNumber,
        item.cteNumber,
        item.orderId,
        item.boleto?.nossoNumero,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, search, statusFilter]);

  const totals = useMemo(() => {
    return filteredItems.reduce(
      (acc, item) => {
        const eff = getEffectiveStatus(item);
        const remaining = getRemainingAmount(item);
        acc.total += Number(item.amount || 0);
        if (eff === "SETTLED") acc.settled += Number(item.amount || 0);
        else if (eff !== "CANCELED") {
          acc.open += remaining;
          if (isOverdue(item)) acc.overdue += remaining;
        }
        return acc;
      },
      { total: 0, open: 0, overdue: 0, settled: 0 },
    );
  }, [filteredItems]);

  function openSettleModal(item: ReceivableRecord) {
    setSettleTarget(item);
    setSettleDate(todayInput());
    setSettleMethod(item.paymentMethod || "PIX");
    setSettleBankAccount(item.bankAccount || "");
    setSettleAmount(String(getRemainingAmount(item).toFixed(2)));
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Financeiro"
        title="Contas a Receber"
        description="Acompanhe recebíveis vinculados a NF-e, CT-e e boletos bancários, com baixa parcial ou total."
        icon={Banknote}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refreshAll()}
              disabled={receivablesQuery.isFetching}
            >
              <RefreshCw
                className={cn("h-4 w-4", receivablesQuery.isFetching && "animate-spin")}
              />
              Atualizar
            </Button>
            <Link href="/boletos">
              <Button variant="lime" size="sm">
                <Barcode className="h-4 w-4" />
                Boletos
              </Button>
            </Link>
          </div>
        }
      />

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-subtle">Em Aberto</p>
          <p className="mt-1 text-xl font-extrabold text-ink">{formatCurrency(totals.open)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-rose-600">Vencidas</p>
          <p className="mt-1 text-xl font-extrabold text-rose-600">
            {formatCurrency(totals.overdue)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
            Recebidas
          </p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700">
            {formatCurrency(totals.settled)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-subtle">
            Total Filtrado
          </p>
          <p className="mt-1 text-xl font-extrabold text-ink">
            {formatCurrency(totals.total)}{" "}
            <span className="text-xs font-semibold text-subtle">({filteredItems.length})</span>
          </p>
        </Card>
      </div>

      {/* Filtros + Busca */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((f) => (
              <Button
                key={f.key}
                size="sm"
                variant={statusFilter === f.key ? "default" : "outline"}
                onClick={() => setStatusFilter(f.key)}
              >
                {f.label}
              </Button>
            ))}
          </div>
          <div className="relative w-full lg:max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente, NF-e, CT-e..."
              className="pl-9"
            />
          </div>
        </div>
      </Card>

      {/* Tabela */}
      <Card className="overflow-hidden">
        {receivablesQuery.isLoading ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-muted/60" />
            ))}
          </div>
        ) : receivablesQuery.isError ? (
          <div className="p-8 text-center">
            <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
            <p className="mt-2 text-sm font-bold text-ink">
              Não foi possível carregar contas a receber.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => receivablesQuery.refetch()}
            >
              Tentar novamente
            </Button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center">
            <Banknote className="mx-auto h-10 w-10 text-subtle" />
            <p className="mt-3 text-base font-extrabold text-ink">
              Nenhuma conta a receber encontrada
            </p>
            <p className="mt-1 text-xs text-subtle">
              Contas são geradas automaticamente ao autorizar NF-e a prazo ou CT-e a receber.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                <tr>
                  <th className="px-4 py-3">Vencimento</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Documento</th>
                  <th className="px-4 py-3">Valor</th>
                  <th className="px-4 py-3">Boleto</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredItems.map((item) => {
                  const effStatus = getEffectiveStatus(item);
                  const meta = receivableStatusMeta(effStatus);
                  const overdue = isOverdue(item);
                  const remaining = getRemainingAmount(item);
                  const isFinal = effStatus === "SETTLED" || effStatus === "CANCELED";

                  const extraActions: TabelaAcaoExtra[] = [];
                  if (!isFinal && (!item.boletoId || effStatus === "PARTIAL")) {
                    extraActions.push({
                      label:
                        effStatus === "PARTIAL"
                          ? "Gerar Boleto (Saldo)"
                          : "Gerar Boleto",
                      icon: Barcode,
                      disabled: generateBoletoMutation.isPending,
                      onClick: () =>
                        generateBoletoMutation.mutate({
                          id: item.id,
                          amount: effStatus === "PARTIAL" ? remaining : undefined,
                        }),
                    });
                  }
                  if (!isFinal) {
                    extraActions.push({
                      label: "Baixar",
                      icon: CheckCircle2,
                      onClick: () => openSettleModal(item),
                    });
                    extraActions.push({
                      label: "Cancelar",
                      icon: XCircle,
                      danger: true,
                      onClick: () => {
                        setCancelTarget(item);
                        setCancelReason("");
                      },
                    });
                  }

                  return (
                    <tr key={item.id} className="bg-white hover:bg-muted/20">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={cn(
                            "font-bold",
                            overdue ? "text-rose-600" : "text-ink",
                          )}
                        >
                          {formatDate(item.dueDate)}
                        </span>
                        {overdue && (
                          <span className="mt-0.5 block text-[10px] font-bold text-rose-600">
                            Vencida
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-ink">{item.clientName}</p>
                        <p className="max-w-[220px] truncate text-[11px] text-subtle">
                          {item.description}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {item.nfeDocumentId ? (
                          <Link
                            href={`/emitir-nota?id=${item.nfeDocumentId}`}
                            className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-extrabold text-indigo-700 hover:bg-indigo-100"
                          >
                            <FileText className="h-3 w-3" />
                            NF-e {item.nfeNumber || "vinculada"}
                          </Link>
                        ) : item.cteEntryId ? (
                          <Link
                            href={`/cte/${item.cteEntryId}`}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-800 hover:bg-amber-100"
                          >
                            <Truck className="h-3 w-3" />
                            CT-e {item.cteNumber || "vinculado"}
                          </Link>
                        ) : (
                          <Badge variant="neutral">Manual</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-extrabold text-ink">
                          {formatCurrency(Number(item.amount))}
                        </p>
                        {effStatus === "PARTIAL" && (
                          <p className="text-[10px] font-bold text-indigo-700">
                            Restante: {formatCurrency(remaining)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {item.boleto ? (
                          <Link href="/boletos">
                            <Badge variant="info">{item.boleto.status}</Badge>
                          </Link>
                        ) : item.boletoId ? (
                          <Link href="/boletos">
                            <Badge variant="outline">Vinculado</Badge>
                          </Link>
                        ) : (
                          <span className="text-[11px] text-subtle">Sem boleto</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            onView={() => setViewTarget(item)}
                            viewTitle="Ver detalhes da conta"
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
        )}
      </Card>

      {/* Modal Ver Detalhes */}
      <Dialog open={Boolean(viewTarget)} onOpenChange={(open) => !open && setViewTarget(null)}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogTitle>Detalhes da Conta a Receber</DialogTitle>
          <DialogDescription>
            Vínculos fiscais, boleto bancário e histórico de recebimento.
          </DialogDescription>
          {viewTarget && (() => {
            const effStatus = getEffectiveStatus(viewTarget);
            const meta = receivableStatusMeta(effStatus);
            const remaining = getRemainingAmount(viewTarget);
            return (
              <div className="mt-4 space-y-4 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl bg-muted/60 p-3">
                    <p className="text-[10px] font-bold uppercase text-subtle">Cliente</p>
                    <p className="mt-1 font-extrabold text-ink">{viewTarget.clientName}</p>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-3">
                    <p className="text-[10px] font-bold uppercase text-subtle">Status</p>
                    <div className="mt-1">
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </div>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-3">
                    <p className="text-[10px] font-bold uppercase text-subtle">Valor Total</p>
                    <p className="mt-1 text-base font-extrabold text-ink">
                      {formatCurrency(Number(viewTarget.amount))}
                    </p>
                    {Number(viewTarget.paidAmount ?? 0) > 0 && (
                      <p className="mt-0.5 text-[11px] text-emerald-700">
                        Pago: {formatCurrency(Number(viewTarget.paidAmount))} · Saldo:{" "}
                        {formatCurrency(remaining)}
                      </p>
                    )}
                  </div>
                  <div className="rounded-xl bg-muted/60 p-3">
                    <p className="text-[10px] font-bold uppercase text-subtle">Vencimento</p>
                    <p className="mt-1 font-extrabold text-ink">
                      {formatDate(viewTarget.dueDate)}
                    </p>
                  </div>
                </div>

                {/* Vínculo Fiscal */}
                <div className="rounded-xl border border-line p-3 space-y-2">
                  <p className="font-extrabold text-ink">Documento Fiscal Vinculado</p>
                  {viewTarget.nfeDocumentId ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        NF-e nº <strong>{viewTarget.nfeNumber || "—"}</strong>
                      </span>
                      <Link
                        href={`/emitir-nota?id=${viewTarget.nfeDocumentId}`}
                        className="font-bold text-indigo-700 hover:underline"
                      >
                        Abrir NF-e →
                      </Link>
                    </div>
                  ) : viewTarget.cteEntryId ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        CT-e nº <strong>{viewTarget.cteNumber || "—"}</strong>
                      </span>
                      <Link
                        href={`/cte/${viewTarget.cteEntryId}`}
                        className="font-bold text-amber-700 hover:underline"
                      >
                        Abrir CT-e →
                      </Link>
                    </div>
                  ) : (
                    <p className="text-subtle">Lançamento manual (sem documento fiscal vinculado).</p>
                  )}
                </div>

                {/* Vínculo Boleto */}
                <div className="rounded-xl border border-line p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-extrabold text-ink">Boleto Vinculado</p>
                    {viewTarget.boletoId && (
                      <Link href="/boletos" className="font-bold text-emerald-700 hover:underline">
                        Ver em Boletos →
                      </Link>
                    )}
                  </div>
                  {viewTarget.boleto ? (
                    <div className="space-y-1 text-subtle">
                      <p>
                        Status: <strong className="text-ink">{viewTarget.boleto.status}</strong>
                        {viewTarget.boleto.nossoNumero
                          ? ` · Nosso nº ${viewTarget.boleto.nossoNumero}`
                          : ""}
                      </p>
                      {viewTarget.boleto.digitableLine && (
                        <p className="break-all rounded bg-muted p-2 font-mono text-[10px] text-ink">
                          {viewTarget.boleto.digitableLine}
                        </p>
                      )}
                    </div>
                  ) : viewTarget.boletoId ? (
                    <p className="text-subtle">Boleto #{viewTarget.boletoId} vinculado.</p>
                  ) : (
                    <p className="text-subtle">Nenhum boleto emitido para esta conta.</p>
                  )}

                  {effStatus === "PARTIAL" && remaining > 0 && (
                    <Button
                      size="sm"
                      variant="lime"
                      disabled={generateBoletoMutation.isPending}
                      onClick={() =>
                        generateBoletoMutation.mutate({
                          id: viewTarget.id,
                          amount: remaining,
                        })
                      }
                    >
                      <Barcode className="h-3.5 w-3.5" />
                      Gerar novo boleto do saldo restante ({formatCurrency(remaining)})
                    </Button>
                  )}
                </div>

                {/* Histórico */}
                <div className="rounded-xl border border-line p-3 space-y-1.5">
                  <p className="font-extrabold text-ink">Histórico</p>
                  <p className="text-subtle">
                    Criada em: <strong className="text-ink">{formatDate(viewTarget.createdAt, true)}</strong>
                  </p>
                  {viewTarget.settledAt && (
                    <p className="text-emerald-700">
                      Baixada em: <strong>{formatDate(viewTarget.settledAt, true)}</strong>
                      {viewTarget.settledViaWebhook ? " (via webhook bancário)" : ""}
                      {viewTarget.settlementMethod || viewTarget.paymentMethod
                        ? ` · Forma: ${viewTarget.settlementMethod || viewTarget.paymentMethod}`
                        : ""}
                    </p>
                  )}
                  {viewTarget.bankAccount && (
                    <p className="text-subtle">
                      Conta bancária: <strong className="text-ink">{viewTarget.bankAccount}</strong>
                    </p>
                  )}
                  {viewTarget.canceledAt && (
                    <p className="text-rose-600">
                      Cancelada em: <strong>{formatDate(viewTarget.canceledAt, true)}</strong>
                      {viewTarget.cancelReason ? ` · Motivo: ${viewTarget.cancelReason}` : ""}
                    </p>
                  )}
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Modal Baixar */}
      <Dialog open={Boolean(settleTarget)} onOpenChange={(open) => !open && setSettleTarget(null)}>
        <DialogContent>
          <DialogTitle>Baixar Conta a Receber</DialogTitle>
          <DialogDescription>
            Registre recebimento parcial ou total para{" "}
            <strong className="text-ink">{settleTarget?.clientName}</strong>.
          </DialogDescription>
          {settleTarget && (
            <div className="mt-4 space-y-3 text-xs">
              {settleTarget.settledViaWebhook && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p className="font-bold">
                    Já baixado via webhook em{" "}
                    {settleTarget.settledAt
                      ? formatDate(settleTarget.settledAt, true)
                      : "data registrada"}
                    . A baixa manual está desabilitada.
                  </p>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-subtle">Data do recebimento</label>
                  <Input
                    type="date"
                    value={settleDate}
                    onChange={(e) => setSettleDate(e.target.value)}
                    disabled={Boolean(settleTarget.settledViaWebhook)}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-subtle">
                    Valor recebido (R$) — saldo {formatCurrency(getRemainingAmount(settleTarget))}
                  </label>
                  <Input
                    value={settleAmount}
                    onChange={(e) => setSettleAmount(e.target.value)}
                    placeholder="0,00"
                    disabled={Boolean(settleTarget.settledViaWebhook)}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-subtle">Forma de pagamento</label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value)}
                  disabled={Boolean(settleTarget.settledViaWebhook)}
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs outline-none disabled:opacity-50"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm.value} value={pm.value}>
                      {pm.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-bold text-subtle">Conta bancária</label>
                <Input
                  value={settleBankAccount}
                  onChange={(e) => setSettleBankAccount(e.target.value)}
                  placeholder="Ex.: Itaú CC 12345-6"
                  disabled={Boolean(settleTarget.settledViaWebhook)}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setSettleTarget(null)}>
                  Cancelar
                </Button>
                <Button
                  variant="lime"
                  disabled={Boolean(settleTarget.settledViaWebhook) || settleMutation.isPending}
                  onClick={() => {
                    const numeric = Number(String(settleAmount).replace(",", "."));
                    if (!numeric || numeric <= 0) {
                      notify({ title: "Informe um valor válido", tone: "error" });
                      return;
                    }
                    settleMutation.mutate({
                      id: settleTarget.id,
                      amount: numeric,
                      paidAt: settleDate,
                      paymentMethod: settleMethod,
                      bankAccount: settleBankAccount,
                    });
                  }}
                >
                  {settleMutation.isPending ? "Salvando..." : "Confirmar Baixa"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Cancelar */}
      <Dialog open={Boolean(cancelTarget)} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <DialogContent>
          <DialogTitle>Cancelar Conta a Receber</DialogTitle>
          <DialogDescription>
            Informe o motivo do cancelamento para{" "}
            <strong className="text-ink">{cancelTarget?.clientName}</strong>.
          </DialogDescription>
          <div className="mt-4 space-y-3 text-xs">
            <Input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Ex.: NF-e cancelada ou lançamento duplicado"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setCancelTarget(null)}>
                Voltar
              </Button>
              <Button
                variant="danger"
                disabled={cancelMutation.isPending}
                onClick={() =>
                  cancelTarget &&
                  cancelMutation.mutate({
                    id: cancelTarget.id,
                    reason: cancelReason.trim() || undefined,
                  })
                }
              >
                {cancelMutation.isPending ? "Cancelando..." : "Confirmar Cancelamento"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
