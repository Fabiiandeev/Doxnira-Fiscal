"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Barcode,
  CheckCircle2,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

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
  createSalesOrder,
  getStockOverview,
  invoiceSalesOrder,
  listSalesOrders,
  type OrderItemLine,
  type SalesOrderRecord,
} from "@/lib/services/fase2-service";
import { formatCurrency, formatDate } from "@/lib/utils";

const STATUS_FILTERS = [
  { key: "ALL", label: "Todos" },
  { key: "OPEN", label: "Abertos" },
  { key: "INVOICED", label: "Faturados" },
] as const;

function defaultDueDate(): string {
  return new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function SalesRealView() {
  const companyId = getCompanyId();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [invoiceTarget, setInvoiceTarget] = useState<SalesOrderRecord | null>(null);
  const [generateBoleto, setGenerateBoleto] = useState(true);
  const [detailOrder, setDetailOrder] = useState<SalesOrderRecord | null>(null);

  const [clientName, setClientName] = useState("");
  const [clientDoc, setClientDoc] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("BOLETO");
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [discount, setDiscount] = useState("0");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<OrderItemLine[]>([
    { productId: "", description: "", quantity: 1, unitPrice: 0 },
  ]);

  const ordersQuery = useQuery({
    queryKey: ["operations-sales", companyId, statusFilter, search],
    queryFn: () => listSalesOrders({ status: statusFilter, search }, companyId!),
    enabled: Boolean(companyId),
  });

  const productsQuery = useQuery({
    queryKey: ["operations-stock-products", companyId],
    queryFn: () => getStockOverview({}, companyId!),
    enabled: Boolean(companyId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createSalesOrder(
        {
          clientName: clientName.trim(),
          clientDoc: clientDoc.trim() || undefined,
          paymentMethod,
          dueDate: dueDate || undefined,
          discount: Number(discount || 0),
          notes: notes.trim() || undefined,
          items: items
            .filter((i) => i.description.trim() && Number(i.quantity) > 0)
            .map((i) => ({
              productId: i.productId || null,
              description: i.description.trim(),
              quantity: Number(i.quantity),
              unitPrice: Number(i.unitPrice),
            })),
        },
        companyId!,
      ),
    onSuccess: (res) => {
      notify({
        title: "Pedido de venda criado",
        description: res.message || "Pedido salvo em aberto.",
      });
      setCreateOpen(false);
      setClientName("");
      setClientDoc("");
      setDiscount("0");
      setNotes("");
      setDueDate(defaultDueDate());
      setItems([{ productId: "", description: "", quantity: 1, unitPrice: 0 }]);
      queryClient.invalidateQueries({ queryKey: ["operations-sales", companyId] });
      queryClient.invalidateQueries({ queryKey: ["commerce-overview", companyId] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao criar venda", description: err.message, tone: "error" });
    },
  });

  const invoiceMutation = useMutation({
    mutationFn: ({ id, withBoleto }: { id: string; withBoleto: boolean }) =>
      invoiceSalesOrder(id, { generateBoleto: withBoleto }, companyId!),
    onSuccess: (res) => {
      notify({
        title: "Venda faturada!",
        description:
          res.message ||
          "Conta a Receber gerada e baixa de estoque executada com sucesso.",
      });
      setInvoiceTarget(null);
      queryClient.invalidateQueries({ queryKey: ["operations-sales", companyId] });
      queryClient.invalidateQueries({ queryKey: ["operations-stock", companyId] });
      queryClient.invalidateQueries({ queryKey: ["commerce-overview", companyId] });
      queryClient.invalidateQueries({ queryKey: ["finance-receivables"] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao faturar venda", description: err.message, tone: "error" });
    },
  });

  const orders = ordersQuery.data?.items ?? [];
  const summary = ordersQuery.data?.summary ?? {
    total: 0,
    openCount: 0,
    invoicedCount: 0,
    totalAmount: 0,
  };
  const products = productsQuery.data?.products ?? [];

  const updateItem = (idx: number, patch: Partial<OrderItemLine>) => {
    setItems((prev) => prev.map((line, i) => (i === idx ? { ...line, ...patch } : line)));
  };

  const selectProductForLine = (idx: number, productId: string) => {
    const found = products.find((p) => p.id === productId);
    if (!found) {
      updateItem(idx, { productId: "" });
      return;
    }
    updateItem(idx, {
      productId: found.id,
      description: found.name,
      unitPrice: Number(found.price ?? 0),
    });
  };

  const draftSubtotal = items.reduce(
    (acc, line) => acc + Number(line.quantity || 0) * Number(line.unitPrice || 0),
    0,
  );
  const draftTotal = Math.max(0, draftSubtotal - Number(discount || 0));

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        eyebrow="Operações • Comercial"
        title="Pedidos de Venda"
        description="Gerencie pedidos de venda e fature gerando Conta a Receber, baixa automática no Estoque e boleto opcional."
        icon={ShoppingCart}
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => ordersQuery.refetch()}
              disabled={ordersQuery.isFetching}
            >
              <RefreshCw className="h-4 w-4" />
              Atualizar
            </Button>
            <Button variant="lime" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Novo Pedido de Venda
            </Button>
          </div>
        }
      />

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">Total</p>
          <p className="mt-2 text-2xl font-extrabold text-ink">{summary.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">Em Aberto</p>
          <p className="mt-2 text-2xl font-extrabold text-amber-700">{summary.openCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">Faturados</p>
          <p className="mt-2 text-2xl font-extrabold text-emerald-700">{summary.invoicedCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">Valor Total</p>
          <p className="mt-2 truncate text-xl font-extrabold text-ink sm:text-2xl">
            {formatCurrency(summary.totalAmount)}
          </p>
        </Card>
      </div>

      {/* Table */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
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
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nº ou cliente..."
              className="h-9 pl-9 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                <th className="px-4 py-3">Pedido</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Canal / Pagto</th>
                <th className="px-4 py-3">Vencimento</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ordersQuery.isLoading && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-subtle">
                    Carregando pedidos de venda...
                  </td>
                </tr>
              )}
              {!ordersQuery.isLoading && orders.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-subtle">
                    Nenhum pedido de venda registrado ainda.
                  </td>
                </tr>
              )}
              {orders.map((order) => {
                const isOpen = order.status === "OPEN";
                const extraActions: TabelaAcaoExtra[] = [];
                if (isOpen) {
                  extraActions.push({
                    label: "Faturar Venda",
                    icon: CheckCircle2,
                    onClick: () => {
                      setInvoiceTarget(order);
                      setGenerateBoleto(order.paymentMethod === "BOLETO");
                    },
                  });
                }
                if (order.receivableId) {
                  extraActions.push({
                    label: "Ver Conta a Receber",
                    icon: ExternalLink,
                    href: "/financeiro/contas-receber",
                  });
                }
                if (order.boletoId) {
                  extraActions.push({
                    label: "Ver Boleto",
                    icon: Barcode,
                    href: "/boletos",
                  });
                }

                return (
                  <tr key={order.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-extrabold text-ink">{order.number}</td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-ink">{order.clientName}</div>
                      {order.clientDoc && (
                        <div className="text-[10px] text-subtle">{order.clientDoc}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{order.channel}</Badge>
                      <span className="ml-1.5 text-[10px] text-subtle">{order.paymentMethod}</span>
                    </td>
                    <td className="px-4 py-3 text-subtle">
                      {order.dueDate ? formatDate(order.dueDate) : "—"}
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
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {isOpen && (
                          <Button
                            size="sm"
                            variant="lime"
                            className="hidden h-8 px-2.5 text-[11px] md:inline-flex"
                            onClick={() => {
                              setInvoiceTarget(order);
                              setGenerateBoleto(order.paymentMethod === "BOLETO");
                            }}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Faturar Venda
                          </Button>
                        )}
                        <TabelaAcoes
                          onView={() => setDetailOrder(order)}
                          viewTitle="Ver pedido"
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

      {/* Modal Criar Venda */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogTitle>Novo Pedido de Venda</DialogTitle>
          <DialogDescription>
            Crie um pedido de venda vinculado aos produtos do estoque para faturamento rápido.
          </DialogDescription>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-extrabold">Cliente *</span>
              <Input
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ex.: Comércio Alpha Ltda"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">CPF / CNPJ</span>
              <Input
                value={clientDoc}
                onChange={(e) => setClientDoc(e.target.value)}
                placeholder="00.000.000/0001-00"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Forma de Pagamento</span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
              >
                <option value="BOLETO">Boleto Bancário</option>
                <option value="PIX">PIX</option>
                <option value="CARTAO_CREDITO">Cartão de Crédito</option>
                <option value="TED">Transferência / TED</option>
                <option value="DINHEIRO">Dinheiro</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Vencimento</span>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Desconto (R$)</span>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
            </label>
          </div>

          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-ink">Itens do Pedido *</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { productId: "", description: "", quantity: 1, unitPrice: 0 },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Adicionar Item
              </Button>
            </div>

            {items.map((line, idx) => (
              <div
                key={idx}
                className="grid gap-2 rounded-2xl border border-line bg-muted/30 p-3 sm:grid-cols-12"
              >
                {products.length > 0 && (
                  <div className="sm:col-span-12">
                    <select
                      value={line.productId || ""}
                      onChange={(e) => selectProductForLine(idx, e.target.value)}
                      className="h-9 w-full rounded-lg border border-line bg-white px-2.5 text-xs text-ink"
                    >
                      <option value="">Selecionar produto do estoque (opcional)...</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatCurrency(p.price)} (Saldo: {p.stock})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="sm:col-span-6">
                  <Input
                    value={line.description}
                    onChange={(e) => updateItem(idx, { description: e.target.value })}
                    placeholder="Descrição do item"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    type="number"
                    min="1"
                    value={line.quantity}
                    onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) })}
                    placeholder="Qtd"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={line.unitPrice}
                    onChange={(e) => updateItem(idx, { unitPrice: Number(e.target.value) })}
                    placeholder="Preço unit."
                    className="h-9 text-xs"
                  />
                </div>
                <div className="flex items-center justify-end sm:col-span-1">
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                      aria-label="Remover item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <label className="mt-4 block">
            <span className="mb-1 block text-[11px] font-extrabold">Observações</span>
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detalhes do pedido..."
            />
          </label>

          <div className="mt-4 flex items-center justify-between rounded-2xl bg-muted p-3 text-xs">
            <span className="font-bold text-subtle">Total Líquido</span>
            <span className="text-base font-extrabold text-ink">{formatCurrency(draftTotal)}</span>
          </div>

          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="lime"
              disabled={
                createMutation.isPending ||
                !clientName.trim() ||
                !items.some((i) => i.description.trim() && Number(i.quantity) > 0)
              }
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? "Salvando..." : "Criar Pedido de Venda"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Faturar Venda */}
      <Dialog
        open={Boolean(invoiceTarget)}
        onOpenChange={(open) => !open && setInvoiceTarget(null)}
      >
        <DialogContent>
          <DialogTitle>Faturar Pedido {invoiceTarget?.number}</DialogTitle>
          <DialogDescription>
            Esta ação vai gerar uma Conta a Receber no valor de{" "}
            <strong>{formatCurrency(invoiceTarget?.totalAmount ?? 0)}</strong> e realizar a baixa
            automática no estoque dos produtos vinculados.
          </DialogDescription>

          <label className="mt-5 flex cursor-pointer items-center gap-3 rounded-2xl border border-line p-4">
            <input
              type="checkbox"
              checked={generateBoleto}
              onChange={(e) => setGenerateBoleto(e.target.checked)}
              className="h-4 w-4 rounded border-line accent-ink"
            />
            <div>
              <p className="text-xs font-extrabold text-ink">Gerar Boleto Bancário vinculado</p>
              <p className="text-[11px] text-subtle">
                Emite automaticamente o boleto para a conta a receber gerada.
              </p>
            </div>
          </label>

          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setInvoiceTarget(null)}>
              Cancelar
            </Button>
            <Button
              variant="lime"
              disabled={invoiceMutation.isPending}
              onClick={() =>
                invoiceTarget &&
                invoiceMutation.mutate({ id: invoiceTarget.id, withBoleto: generateBoleto })
              }
            >
              {invoiceMutation.isPending ? "Faturando..." : "Confirmar Faturamento"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Detalhes */}
      <Dialog open={Boolean(detailOrder)} onOpenChange={(open) => !open && setDetailOrder(null)}>
        <DialogContent className="max-w-xl">
          <DialogTitle>Pedido de Venda {detailOrder?.number}</DialogTitle>
          <DialogDescription>
            Cliente: {detailOrder?.clientName} • Canal: {detailOrder?.channel}
          </DialogDescription>
          {detailOrder && (
            <div className="mt-4 space-y-4 text-xs">
              <div className="flex flex-wrap gap-2">
                <Badge variant={detailOrder.status === "INVOICED" ? "success" : "warning"}>
                  {detailOrder.status === "INVOICED" ? "Faturado" : "Aberto"}
                </Badge>
                {detailOrder.stockDeducted && <Badge variant="info">Estoque baixado</Badge>}
                {detailOrder.boletoId && <Badge variant="outline">Boleto gerado</Badge>}
              </div>
              <div className="divide-y divide-line rounded-2xl border border-line">
                {detailOrder.items.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between px-4 py-2.5">
                    <div>
                      <p className="font-bold text-ink">{item.description}</p>
                      <p className="text-[10px] text-subtle">
                        {item.quantity} × {formatCurrency(item.unitPrice)}
                      </p>
                    </div>
                    <p className="font-extrabold text-ink">
                      {formatCurrency(item.total ?? item.quantity * item.unitPrice)}
                    </p>
                  </div>
                ))}
              </div>
              <div className="flex justify-between font-extrabold text-ink">
                <span>Total</span>
                <span>{formatCurrency(detailOrder.totalAmount)}</span>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {detailOrder.receivableId && (
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/financeiro/contas-receber">
                      <ExternalLink className="h-3.5 w-3.5" />
                      Ver Conta a Receber
                    </Link>
                  </Button>
                )}
                {detailOrder.boletoId && (
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/boletos">
                      <Barcode className="h-3.5 w-3.5" />
                      Ver Boleto
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
