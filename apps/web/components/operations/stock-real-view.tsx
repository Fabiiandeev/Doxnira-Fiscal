"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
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
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import { getCompanyId } from "@/lib/api";
import {
  createStockMovement,
  getStockOverview,
  type StockProductItem,
} from "@/lib/services/fase2-service";
import { formatCurrency, formatDate } from "@/lib/utils";

const STATUS_FILTERS = [
  { key: "ALL", label: "Todos" },
  { key: "OK", label: "Normal" },
  { key: "LOW", label: "Estoque baixo" },
  { key: "OUT", label: "Sem estoque" },
] as const;

export function StockRealView() {
  const companyId = getCompanyId();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [modalOpen, setModalOpen] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState("");
  const [movementType, setMovementType] = useState<"IN" | "OUT" | "ADJUSTMENT">("IN");
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState("");

  const stockQuery = useQuery({
    queryKey: ["operations-stock", companyId, search, statusFilter],
    queryFn: () => getStockOverview({ search, status: statusFilter }, companyId!),
    enabled: Boolean(companyId),
  });

  const movementMutation = useMutation({
    mutationFn: () =>
      createStockMovement(
        {
          productId: selectedProductId,
          type: movementType,
          quantity: Number(quantity),
          reason: reason.trim() || undefined,
        },
        companyId!,
      ),
    onSuccess: (res) => {
      notify({
        title: "Movimentação registrada",
        description: res.message || "Saldo de estoque atualizado com sucesso.",
      });
      setModalOpen(false);
      setQuantity("1");
      setReason("");
      queryClient.invalidateQueries({ queryKey: ["operations-stock", companyId] });
      queryClient.invalidateQueries({ queryKey: ["commerce-overview", companyId] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao movimentar estoque", description: err.message, tone: "error" });
    },
  });

  const products = stockQuery.data?.products ?? [];
  const movements = stockQuery.data?.movements ?? [];
  const summary = stockQuery.data?.summary ?? {
    totalProducts: 0,
    okCount: 0,
    lowCount: 0,
    outCount: 0,
    totalUnits: 0,
    inventoryValue: 0,
  };

  const openMovementForProduct = (
    product?: StockProductItem,
    type: "IN" | "OUT" | "ADJUSTMENT" = "IN",
  ) => {
    setSelectedProductId(product?.id ?? products[0]?.id ?? "");
    setMovementType(type);
    setQuantity(type === "ADJUSTMENT" ? String(product?.stock ?? 0) : "1");
    setReason("");
    setModalOpen(true);
  };

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        eyebrow="Operações • Inventário"
        title="Controle de Estoque"
        description="Saldo real por produto, alertas de estoque mínimo e histórico completo de entradas, saídas e ajustes."
        icon={Boxes}
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => stockQuery.refetch()}
              disabled={stockQuery.isFetching}
            >
              <RefreshCw className="h-4 w-4" />
              Atualizar
            </Button>
            <Button
              variant="lime"
              size="sm"
              onClick={() => openMovementForProduct(undefined, "IN")}
              disabled={products.length === 0}
            >
              <Plus className="h-4 w-4" />
              Nova Movimentação
            </Button>
          </div>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">
            Produtos Ativos
          </p>
          <p className="mt-2 text-2xl font-extrabold text-ink">{summary.totalProducts}</p>
          <p className="mt-1 text-[11px] text-subtle">{summary.totalUnits} unidades no total</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">
            Estoque Baixo
          </p>
          <p className="mt-2 text-2xl font-extrabold text-amber-700">{summary.lowCount}</p>
          <p className="mt-1 text-[11px] text-subtle">Abaixo ou no mínimo</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">
            Sem Estoque
          </p>
          <p className="mt-2 text-2xl font-extrabold text-red-600">{summary.outCount}</p>
          <p className="mt-1 text-[11px] text-subtle">Saldo zerado</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">
            Valor em Estoque
          </p>
          <p className="mt-2 truncate text-xl font-extrabold text-ink sm:text-2xl">
            {formatCurrency(summary.inventoryValue)}
          </p>
        </Card>
      </div>

      {/* Product Stock Table */}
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
              placeholder="Buscar produto ou código..."
              className="h-9 pl-9 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                <th className="px-4 py-3">Produto</th>
                <th className="px-4 py-3 text-right">Saldo Atual</th>
                <th className="px-4 py-3 text-right">Mínimo</th>
                <th className="px-4 py-3 text-right">Preço Unit.</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {stockQuery.isLoading && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-subtle">
                    Carregando saldos de estoque...
                  </td>
                </tr>
              )}
              {!stockQuery.isLoading && products.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-subtle">
                    Nenhum produto encontrado.{" "}
                    <Link href="/products" className="font-bold text-ink underline">
                      Cadastrar produtos
                    </Link>
                  </td>
                </tr>
              )}
              {products.map((product) => (
                <tr key={product.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="font-extrabold text-ink">{product.name}</div>
                    <div className="text-[10px] text-subtle">
                      Cód.: {product.code || "—"} • Un.: {product.unit || "UN"}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-extrabold text-ink">
                    {product.stock}
                  </td>
                  <td className="px-4 py-3 text-right text-subtle">{product.stockMin}</td>
                  <td className="px-4 py-3 text-right font-medium text-ink">
                    {formatCurrency(product.price)}
                  </td>
                  <td className="px-4 py-3">
                    {product.status === "OUT" ? (
                      <Badge variant="danger">Sem estoque</Badge>
                    ) : product.status === "LOW" ? (
                      <Badge variant="warning">
                        <AlertTriangle className="mr-1 h-3 w-3" />
                        Estoque baixo
                      </Badge>
                    ) : (
                      <Badge variant="success">Normal</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end">
                      <TabelaAcoes
                        extraActions={[
                          {
                            label: "Registrar Entrada",
                            icon: ArrowUpCircle,
                            onClick: () => openMovementForProduct(product, "IN"),
                          },
                          {
                            label: "Registrar Saída",
                            icon: ArrowDownCircle,
                            onClick: () => openMovementForProduct(product, "OUT"),
                          },
                          {
                            label: "Ajustar Saldo",
                            icon: SlidersHorizontal,
                            onClick: () => openMovementForProduct(product, "ADJUSTMENT"),
                          },
                        ]}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Movement History */}
      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-extrabold text-ink">Histórico Recente de Movimentações</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                <th className="px-4 py-3">Data</th>
                <th className="px-4 py-3">Produto</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3 text-right">Qtd.</th>
                <th className="px-4 py-3 text-right">Saldo Ant. → Novo</th>
                <th className="px-4 py-3">Motivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {movements.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-subtle">
                    Nenhuma movimentação registrada ainda.
                  </td>
                </tr>
              )}
              {movements.map((mov) => {
                const isIn = mov.movementType === "IN";
                const isOut = mov.movementType === "OUT";
                return (
                  <tr key={mov.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 text-subtle">
                      {mov.createdAt ? formatDate(mov.createdAt, true) : "—"}
                    </td>
                    <td className="px-4 py-3 font-bold text-ink">
                      {mov.productName || mov.productId}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={isIn ? "success" : isOut ? "danger" : "info"}>
                        {isIn ? "Entrada" : isOut ? "Saída" : "Ajuste"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-ink">
                      {mov.quantity}
                    </td>
                    <td className="px-4 py-3 text-right text-subtle">
                      {mov.previousStock ?? "—"} → <strong>{mov.newStock ?? "—"}</strong>
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-3 text-subtle">
                      {mov.reason || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal Nova Movimentação */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogTitle>Nova Movimentação de Estoque</DialogTitle>
          <DialogDescription>
            Registre uma entrada, saída ou ajuste direto no saldo do produto.
          </DialogDescription>

          <div className="mt-5 space-y-4">
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Produto *</span>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
              >
                <option value="">Selecione um produto...</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Saldo atual: {p.stock})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-3 gap-2">
              {[
                { key: "IN" as const, label: "Entrada" },
                { key: "OUT" as const, label: "Saída" },
                { key: "ADJUSTMENT" as const, label: "Ajuste" },
              ].map((opt) => (
                <Button
                  key={opt.key}
                  type="button"
                  size="sm"
                  variant={movementType === opt.key ? "default" : "outline"}
                  onClick={() => setMovementType(opt.key)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>

            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">
                {movementType === "ADJUSTMENT" ? "Novo Saldo Final *" : "Quantidade *"}
              </span>
              <Input
                type="number"
                min={movementType === "ADJUSTMENT" ? "0" : "1"}
                step="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Motivo / Observação</span>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex.: Inventário mensal, avaria, reposição manual"
              />
            </label>
          </div>

          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="lime"
              disabled={
                movementMutation.isPending ||
                !selectedProductId ||
                (movementType === "ADJUSTMENT" ? Number(quantity) < 0 : Number(quantity) <= 0)
              }
              onClick={() => movementMutation.mutate()}
            >
              {movementMutation.isPending ? "Salvando..." : "Confirmar Movimentação"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
