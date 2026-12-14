"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  FileText,
  Plus,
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
  cancelPayable,
  createPayable,
  listPayables,
  PAYABLE_CATEGORIES,
  PAYMENT_METHODS,
  payPayable,
  type PayableRecord,
} from "@/lib/services/finance-service";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

const STATUS_FILTERS = [
  { key: "ALL", label: "Todas" },
  { key: "OPEN", label: "Aberta" },
  { key: "PAID", label: "Paga" },
  { key: "OVERDUE", label: "Vencida" },
  { key: "CANCELED", label: "Cancelada" },
] as const;

type StatusFilter = (typeof STATUS_FILTERS)[number]["key"];

function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

function isPayableOverdue(item: PayableRecord): boolean {
  const s = String(item.status || "OPEN").toUpperCase();
  if (s === "OVERDUE") return true;
  if (s === "PAID" || s === "CANCELED") return false;
  const dueMs = new Date(item.dueDate).getTime();
  return !Number.isNaN(dueMs) && dueMs < Date.now() - 86_400_000;
}

function payableStatusMeta(item: PayableRecord): {
  label: string;
  variant: "success" | "warning" | "danger" | "neutral";
} {
  const s = String(item.status || "OPEN").toUpperCase();
  if (s === "PAID") return { label: "Paga", variant: "success" };
  if (s === "CANCELED") return { label: "Cancelada", variant: "neutral" };
  if (isPayableOverdue(item)) return { label: "Vencida", variant: "danger" };
  return { label: "Aberta", variant: "warning" };
}

export function ContasPagarView() {
  const companyId = getCompanyId();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [viewTarget, setViewTarget] = useState<PayableRecord | null>(null);
  const [payTarget, setPayTarget] = useState<PayableRecord | null>(null);
  const [cancelTarget, setCancelTarget] = useState<PayableRecord | null>(null);

  // Create form
  const [supplierName, setSupplierName] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(todayInput());
  const [category, setCategory] = useState<string>("Fornecedor");
  const [costCenter, setCostCenter] = useState("");
  const [notes, setNotes] = useState("");

  // Pay form
  const [paidAt, setPaidAt] = useState(todayInput());
  const [paymentMethod, setPaymentMethod] = useState("PIX");
  const [bankAccount, setBankAccount] = useState("");
  const [receiptUrl, setReceiptUrl] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  const payablesQuery = useQuery({
    queryKey: ["finance-payables", companyId, statusFilter, categoryFilter],
    queryFn: () =>
      listPayables({
        status: statusFilter === "ALL" ? undefined : statusFilter,
        category: categoryFilter === "ALL" ? undefined : categoryFilter,
      }),
    enabled: Boolean(companyId),
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["finance-payables"] });
    queryClient.invalidateQueries({ queryKey: ["finance-summary"] });
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const numericAmount = Number(String(amount).replace(",", "."));
      if (!supplierName.trim()) throw new Error("Informe o fornecedor.");
      if (!numericAmount || numericAmount <= 0) throw new Error("Informe um valor válido.");
      if (!dueDate) throw new Error("Informe a data de vencimento.");
      return createPayable({
        supplierName: supplierName.trim(),
        description: description.trim() || `${category} - ${supplierName.trim()}`,
        amount: numericAmount,
        dueDate,
        category,
        costCenter: costCenter.trim() || undefined,
        notes: notes.trim() || undefined,
        source: "MANUAL",
      });
    },
    onSuccess: () => {
      notify({ title: "Conta a pagar criada", tone: "success" });
      setCreateOpen(false);
      setSupplierName("");
      setDescription("");
      setAmount("");
      setDueDate(todayInput());
      setCategory("Fornecedor");
      setCostCenter("");
      setNotes("");
      refreshAll();
    },
    onError: (err: Error) => {
      notify({
        title: "Erro ao criar conta a pagar",
        description: err.message || "Verifique os dados informados.",
        tone: "error",
      });
    },
  });

  const payMutation = useMutation({
    mutationFn: (id: string) =>
      payPayable(id, {
        paidAt,
        paymentMethod,
        bankAccount: bankAccount.trim() || undefined,
        receiptUrl: receiptUrl.trim() || undefined,
      }),
    onSuccess: () => {
      notify({ title: "Pagamento registrado com sucesso", tone: "success" });
      setPayTarget(null);
      refreshAll();
    },
    onError: (err: Error) => {
      notify({
        title: "Erro ao registrar pagamento",
        description: err.message || "Tente novamente.",
        tone: "error",
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      cancelPayable(id, reason),
    onSuccess: () => {
      notify({ title: "Conta a pagar cancelada", tone: "success" });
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

  const items = payablesQuery.data?.data ?? [];

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const s = String(item.status || "OPEN").toUpperCase();
      if (statusFilter === "PAID" && s !== "PAID") return false;
      if (statusFilter === "CANCELED" && s !== "CANCELED") return false;
      if (statusFilter === "OVERDUE" && !isPayableOverdue(item)) return false;
      if (statusFilter === "OPEN" && (s === "PAID" || s === "CANCELED" || isPayableOverdue(item))) {
        return false;
      }
      if (categoryFilter !== "ALL" && (item.category || "Outros") !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.supplierName,
        item.supplierCnpj,
        item.description,
        item.category,
        item.costCenter,
        item.cteNumber,
        item.nfeNumber,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, search, statusFilter, categoryFilter]);

  const totals = useMemo(() => {
    return filteredItems.reduce(
      (acc, item) => {
        const s = String(item.status || "OPEN").toUpperCase();
        const val = Number(item.amount || 0);
        acc.total += val;
        if (s === "PAID") acc.paid += val;
        else if (s !== "CANCELED") {
          acc.open += val;
          if (isPayableOverdue(item)) acc.overdue += val;
        }
        return acc;
      },
      { total: 0, open: 0, overdue: 0, paid: 0 },
    );
  }, [filteredItems]);

  function openPayModal(item: PayableRecord) {
    setPayTarget(item);
    setPaidAt(todayInput());
    setPaymentMethod(item.paymentMethod || "PIX");
    setBankAccount(item.bankAccount || "");
    setReceiptUrl(item.receiptUrl || "");
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Financeiro"
        title="Contas a Pagar"
        description="Gerencie pagamentos a fornecedores, fretes de CT-e, NF-e de entrada e despesas operacionais."
        icon={CreditCard}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refreshAll()}
              disabled={payablesQuery.isFetching}
            >
              <RefreshCw
                className={cn("h-4 w-4", payablesQuery.isFetching && "animate-spin")}
              />
              Atualizar
            </Button>
            <Button variant="lime" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Nova Conta a Pagar
            </Button>
          </div>
        }
      />

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-subtle">A Pagar</p>
          <p className="mt-1 text-xl font-extrabold text-ink">{formatCurrency(totals.open)}</p>
        </Card>
        <Card className={cn("p-4", totals.overdue > 0 && "border-rose-300 bg-rose-50/40")}>
          <p className="text-[11px] font-bold uppercase tracking-wide text-rose-600">Vencidas</p>
          <p className="mt-1 text-xl font-extrabold text-rose-600">
            {formatCurrency(totals.overdue)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">Pagas</p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700">
            {formatCurrency(totals.paid)}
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

      {/* Filtros + Categoria + Busca */}
      <Card className="p-4 space-y-3">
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
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filtrar por categoria"
              className="h-10 rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink outline-none"
            >
              <option value="ALL">Todas as categorias</option>
              {PAYABLE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar fornecedor, CT-e..."
                className="pl-9"
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Tabela */}
      <Card className="overflow-hidden">
        {payablesQuery.isLoading ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-muted/60" />
            ))}
          </div>
        ) : payablesQuery.isError ? (
          <div className="p-8 text-center">
            <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
            <p className="mt-2 text-sm font-bold text-ink">
              Não foi possível carregar contas a pagar.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => payablesQuery.refetch()}
            >
              Tentar novamente
            </Button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center">
            <CreditCard className="mx-auto h-10 w-10 text-subtle" />
            <p className="mt-3 text-base font-extrabold text-ink">
              Nenhuma conta a pagar encontrada
            </p>
            <p className="mt-1 text-xs text-subtle">
              Crie uma conta manual ou importe uma NF-e de entrada / CT-e de frete.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                <tr>
                  <th className="px-4 py-3">Vencimento</th>
                  <th className="px-4 py-3">Fornecedor</th>
                  <th className="px-4 py-3">Documento</th>
                  <th className="px-4 py-3">Valor</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredItems.map((item) => {
                  const overdue = isPayableOverdue(item);
                  const meta = payableStatusMeta(item);
                  const isPaid = String(item.status || "").toUpperCase() === "PAID";
                  const isCanceled = String(item.status || "").toUpperCase() === "CANCELED";

                  const extraActions: TabelaAcaoExtra[] = [];
                  if (!isPaid && !isCanceled) {
                    extraActions.push({
                      label: "Pagar",
                      icon: CheckCircle2,
                      onClick: () => openPayModal(item),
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
                          <span className="mt-0.5 block text-[10px] font-extrabold text-rose-600">
                            Vencida!
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-ink">
                          {item.supplierName || "Fornecedor não informado"}
                        </p>
                        {item.description && (
                          <p className="max-w-[220px] truncate text-[11px] text-subtle">
                            {item.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {item.cteEntryId ? (
                          <Link
                            href={`/cte/${item.cteEntryId}`}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-800 hover:bg-amber-100"
                          >
                            <Truck className="h-3 w-3" />
                            CT-e {item.cteNumber || "frete"}
                          </Link>
                        ) : item.nfeEntryId ? (
                          <Link
                            href={`/documents/incoming`}
                            className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-extrabold text-indigo-700 hover:bg-indigo-100"
                          >
                            <FileText className="h-3 w-3" />
                            NF-e Entrada {item.nfeNumber || ""}
                          </Link>
                        ) : (
                          <Badge variant="neutral">Manual</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-extrabold text-ink">
                        {formatCurrency(Number(item.amount))}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant="outline">{item.category || "Outros"}</Badge>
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

      {/* Modal Nova Conta a Pagar */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogTitle>Nova Conta a Pagar</DialogTitle>
          <DialogDescription>
            Cadastre uma despesa ou título manual para controle financeiro.
          </DialogDescription>
          <div className="mt-4 space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-bold text-subtle">Fornecedor *</label>
              <Input
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Ex.: Transportadora ABC Ltda"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-subtle">Descrição</label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex.: Aluguel galpão mês atual"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-subtle">Valor (R$) *</label>
                <Input
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0,00"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-subtle">Vencimento *</label>
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-bold text-subtle">Categoria</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs outline-none"
                >
                  {PAYABLE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-subtle">Centro de custo</label>
                <Input
                  value={costCenter}
                  onChange={(e) => setCostCenter(e.target.value)}
                  placeholder="Ex.: Logística, Administrativo"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-bold text-subtle">Observações</label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Informações adicionais"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancelar
              </Button>
              <Button
                variant="lime"
                disabled={createMutation.isPending}
                onClick={() => createMutation.mutate()}
              >
                {createMutation.isPending ? "Salvando..." : "Salvar Conta"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Ver Detalhes */}
      <Dialog open={Boolean(viewTarget)} onOpenChange={(open) => !open && setViewTarget(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogTitle>Detalhes da Conta a Pagar</DialogTitle>
          <DialogDescription>Dados do fornecedor, documento e comprovante.</DialogDescription>
          {viewTarget && (
            <div className="mt-4 space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-[10px] font-bold uppercase text-subtle">Fornecedor</p>
                  <p className="mt-1 font-extrabold text-ink">
                    {viewTarget.supplierName || "—"}
                  </p>
                </div>
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-[10px] font-bold uppercase text-subtle">Valor</p>
                  <p className="mt-1 text-base font-extrabold text-ink">
                    {formatCurrency(Number(viewTarget.amount))}
                  </p>
                </div>
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-[10px] font-bold uppercase text-subtle">Vencimento</p>
                  <p className="mt-1 font-extrabold text-ink">
                    {formatDate(viewTarget.dueDate)}
                  </p>
                </div>
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-[10px] font-bold uppercase text-subtle">Categoria / CC</p>
                  <p className="mt-1 font-extrabold text-ink">
                    {viewTarget.category || "Outros"}
                    {viewTarget.costCenter ? ` · ${viewTarget.costCenter}` : ""}
                  </p>
                </div>
              </div>
              {viewTarget.notes && (
                <div className="rounded-xl border border-line p-3">
                  <p className="font-bold text-subtle">Observações</p>
                  <p className="mt-1 text-ink">{viewTarget.notes}</p>
                </div>
              )}
              {viewTarget.paidAt && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-emerald-900">
                  <p className="font-extrabold">
                    Paga em {formatDate(viewTarget.paidAt, true)}
                  </p>
                  {viewTarget.paymentMethod && <p>Forma: {viewTarget.paymentMethod}</p>}
                  {viewTarget.bankAccount && <p>Conta: {viewTarget.bankAccount}</p>}
                  {viewTarget.receiptUrl && (
                    <a
                      href={viewTarget.receiptUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-block font-bold underline"
                    >
                      Abrir comprovante
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Dar Baixa / Pagar */}
      <Dialog open={Boolean(payTarget)} onOpenChange={(open) => !open && setPayTarget(null)}>
        <DialogContent>
          <DialogTitle>Dar Baixa / Pagar Conta</DialogTitle>
          <DialogDescription>
            Informe os dados do pagamento para{" "}
            <strong className="text-ink">{payTarget?.supplierName || "fornecedor"}</strong> (
            {payTarget ? formatCurrency(Number(payTarget.amount)) : ""}).
          </DialogDescription>
          {payTarget && (() => {
            const alreadyPaid = String(payTarget.status || "").toUpperCase() === "PAID";
            return (
              <div className="mt-4 space-y-3 text-xs">
                {alreadyPaid && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 font-bold text-amber-900">
                    Esta conta já está marcada como PAGA. Não é permitido pagar duas vezes.
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-bold text-subtle">
                      Data do pagamento *
                    </label>
                    <Input
                      type="date"
                      value={paidAt}
                      onChange={(e) => setPaidAt(e.target.value)}
                      disabled={alreadyPaid}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-subtle">
                      Forma de pagamento *
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      disabled={alreadyPaid}
                      className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs outline-none disabled:opacity-50"
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm.value} value={pm.value}>
                          {pm.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-subtle">Conta bancária</label>
                  <Input
                    value={bankAccount}
                    onChange={(e) => setBankAccount(e.target.value)}
                    placeholder="Ex.: Banco do Brasil CC 9876-5"
                    disabled={alreadyPaid}
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-subtle">
                    URL do comprovante (opcional)
                  </label>
                  <Input
                    value={receiptUrl}
                    onChange={(e) => setReceiptUrl(e.target.value)}
                    placeholder="https://..."
                    disabled={alreadyPaid}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setPayTarget(null)}>
                    Cancelar
                  </Button>
                  <Button
                    variant="lime"
                    disabled={alreadyPaid || payMutation.isPending}
                    onClick={() => payMutation.mutate(payTarget.id)}
                  >
                    {payMutation.isPending ? "Registrando..." : "Confirmar Pagamento"}
                  </Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Modal Cancelar */}
      <Dialog open={Boolean(cancelTarget)} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <DialogContent>
          <DialogTitle>Cancelar Conta a Pagar</DialogTitle>
          <DialogDescription>
            Informe o motivo do cancelamento para{" "}
            <strong className="text-ink">{cancelTarget?.supplierName}</strong>.
          </DialogDescription>
          <div className="mt-4 space-y-3 text-xs">
            <Input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Ex.: CT-e cancelado ou lançamento duplicado"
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
