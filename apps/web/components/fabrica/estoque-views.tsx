"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Barcode,
  Lock,
  Package,
  RefreshCw,
  Search,
  Unlock,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import {
  getGradeFuradaAlerts,
  getShoeStockSku,
  listShoeModels,
  listShoeStock,
  registerStockEntry,
  registerStockExit,
  releaseShoeStock,
  reserveShoeStock,
  scanShoeBarcode,
  type ShoeStockItem,
  type ShoeStockMove,
} from "@/lib/services/fabrica-service";
import { formatDate } from "@/lib/utils";

type QuickActionKind = "ENTRADA" | "RESERVA" | "LIBERACAO" | "SAIDA";

function moveTypeBadge(tipo: string) {
  const t = (tipo || "").toUpperCase();
  if (t === "ENTRADA") return <Badge variant="success">ENTRADA</Badge>;
  if (t === "RESERVA") return <Badge variant="warning">RESERVA</Badge>;
  if (t === "LIBERACAO") return <Badge variant="info">LIBERAÇÃO</Badge>;
  if (t === "SAIDA") return <Badge variant="danger">SAÍDA</Badge>;
  return <Badge variant="neutral">{t || "—"}</Badge>;
}

// ============================================================================
// MODAL DE AÇÃO RÁPIDA (ENTRADA / RESERVA / LIBERAÇÃO / SAÍDA)
// ============================================================================

function StockActionModal({
  action,
  sku,
  onClose,
  onSuccess,
}: {
  action: QuickActionKind;
  sku: ShoeStockItem;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [qtdPares, setQtdPares] = useState("1");
  const [operadorId, setOperadorId] = useState("EST-01");
  const [pedidoId, setPedidoId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [codigoBarras, setCodigoBarras] = useState(sku.barcode || "");
  const [exigirBipagem, setExigirBipagem] = useState(false);

  const labels: Record<QuickActionKind, { title: string; submit: string }> = {
    ENTRADA: { title: "Registrar Entrada de Pares", submit: "Confirmar Entrada" },
    RESERVA: { title: "Reservar Pares para Pedido", submit: "Confirmar Reserva" },
    LIBERACAO: { title: "Liberar Pares Reservados", submit: "Confirmar Liberação" },
    SAIDA: { title: "Registrar Saída / Expedição", submit: "Confirmar Saída" },
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        skuId: sku.id,
        qtdPares: Math.max(1, Number(qtdPares) || 1),
        pedidoId: pedidoId.trim() || null,
        motivo: motivo.trim() || null,
        operadorId: operadorId.trim() || "EST-01",
        codigoBarras: codigoBarras.trim() || null,
        exigirBipagem: action === "SAIDA" ? exigirBipagem : undefined,
        idempotencyKey: `stk-${action.toLowerCase()}-${sku.id}-${Date.now()}`,
      };
      if (action === "ENTRADA") return registerStockEntry(payload);
      if (action === "RESERVA") return reserveShoeStock(payload);
      if (action === "LIBERACAO") return releaseShoeStock(payload);
      return registerStockExit(payload);
    },
    onSuccess: () => {
      notify({
        title: `${labels[action].title} concluída`,
        description: `${sku.sku} · ${qtdPares} par(es).`,
        tone: "success",
      });
      onSuccess();
      onClose();
    },
    onError: (err: Error) => {
      notify({ title: "Operação não concluída", description: err.message, tone: "error" });
    },
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
    >
      <Card className="w-full max-w-md space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-ink">{labels[action].title}</h2>
            <p className="text-xs text-subtle">
              SKU <strong className="font-mono text-ink">{sku.sku}</strong> · Tam {sku.tamanho} ·
              Saldo {sku.saldoPares} / Reservado {sku.reservado}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="rounded-lg p-1 text-subtle hover:bg-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Qtd. Pares *
              </label>
              <Input
                type="number"
                min="1"
                value={qtdPares}
                onChange={(e) => setQtdPares(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Operador *
              </label>
              <Input
                value={operadorId}
                onChange={(e) => setOperadorId(e.target.value)}
                placeholder="Ex.: EST-01"
                required
              />
            </div>
          </div>

          {(action === "RESERVA" || action === "LIBERACAO" || action === "SAIDA") && (
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Pedido (opcional)
              </label>
              <Input
                value={pedidoId}
                onChange={(e) => setPedidoId(e.target.value)}
                placeholder="Ex.: PED-2026-0091"
              />
            </div>
          )}

          {action === "SAIDA" && (
            <div className="space-y-2 rounded-xl border border-line bg-muted/20 p-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
                <input
                  type="checkbox"
                  checked={exigirBipagem}
                  onChange={(e) => setExigirBipagem(e.target.checked)}
                />
                Exigir conferência por bipagem GTIN/EAN na saída
              </label>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase text-subtle">
                  Código de Barras / GTIN
                </label>
                <Input
                  value={codigoBarras}
                  onChange={(e) => setCodigoBarras(e.target.value)}
                  placeholder="Bipe ou digite o código de barras..."
                  required={exigirBipagem}
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">
              Motivo / Observação
            </label>
            <Input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: Entrada do talão TAL-2026-001 ou expedição pedido..."
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={mutation.isPending}>
              {mutation.isPending ? "Processando..." : labels[action].submit}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

// ============================================================================
// 1. ESTOQUE POR PAR (/fabrica/estoque)
// ============================================================================

export function EstoqueListView() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [barcode, setBarcode] = useState("");
  const [scannedSku, setScannedSku] = useState<ShoeStockItem | null>(null);
  const [modeloId, setModeloId] = useState("");
  const [cor, setCor] = useState("");
  const [numeracao, setNumeracao] = useState("");
  const [search, setSearch] = useState("");
  const [modalState, setModalState] = useState<{
    action: QuickActionKind;
    sku: ShoeStockItem;
  } | null>(null);

  const modelsQuery = useQuery({
    queryKey: ["fabrica", "modelos"],
    queryFn: () => listShoeModels(),
  });

  const stockQuery = useQuery({
    queryKey: ["fabrica", "estoque", modeloId, cor, numeracao],
    queryFn: () =>
      listShoeStock({
        modeloId: modeloId || undefined,
        cor: cor.trim() || undefined,
        numeracao: numeracao.trim() || undefined,
      }),
  });

  const gradeFuradaQuery = useQuery({
    queryKey: ["fabrica", "estoque", "grade-furada", modeloId],
    queryFn: () => getGradeFuradaAlerts(modeloId ? { modeloId } : undefined),
  });

  const scanMutation = useMutation({
    mutationFn: (code: string) => scanShoeBarcode(code),
    onSuccess: (res) => {
      if (res?.sku) {
        setScannedSku(res.sku);
        notify({
          title: `SKU bipado: ${res.sku.sku}`,
          description: `Tam ${res.sku.tamanho} · Saldo ${res.sku.saldoPares} · Reservado ${res.sku.reservado}`,
          tone: "success",
        });
      }
    },
    onError: (err: Error) => {
      notify({ title: "Código de barras não encontrado", description: err.message, tone: "error" });
    },
  });

  const holeModelIds = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const m of gradeFuradaQuery.data?.modelos ?? []) {
      map.set(m.modelId, m.buracos ?? []);
    }
    return map;
  }, [gradeFuradaQuery.data]);

  const filtered = useMemo(() => {
    const list = stockQuery.data?.items ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter((item) =>
      [
        item.sku,
        item.barcode,
        item.model?.nomeModelo,
        item.nomeModelo,
        item.model?.corNome,
        item.corNome,
        String(item.tamanho),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [stockQuery.data, search]);

  const invalidateStock = () => {
    queryClient.invalidateQueries({ queryKey: ["fabrica", "estoque"] });
  };

  const resumo = stockQuery.data?.resumo;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <Package className="h-4 w-4" />
            <span>Fábrica de Calçado · Almoxarifado de Produto Acabado</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Estoque por Par (Grade &amp; SKU)
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Controle de saldo, reserva e expedição por numeração, bipagem GTIN e monitoramento de grade furada.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            stockQuery.refetch();
            gradeFuradaQuery.refetch();
          }}
          disabled={stockQuery.isFetching}
        >
          <RefreshCw className={`h-4 w-4 ${stockQuery.isFetching ? "animate-spin" : ""}`} />
          Atualizar
        </Button>
      </div>

      {/* Alerta Vermelho Grade Furada */}
      {gradeFuradaQuery.data?.alerta && (gradeFuradaQuery.data.modelos ?? []).length > 0 && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900"
        >
          <div className="flex items-center gap-2 font-extrabold text-red-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Alerta: Grade Furada detectada em {gradeFuradaQuery.data.modelos.length} modelo(s)</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {gradeFuradaQuery.data.modelos.map((m) => (
              <div
                key={m.modelId}
                className="rounded-lg border border-red-200 bg-white/80 px-3 py-2"
              >
                <p className="font-extrabold text-ink">
                  {m.nomeModelo} ({m.corNome})
                </p>
                <p className="mt-0.5 text-red-700">
                  Numerações zeradas (buracos):{" "}
                  <strong>{(m.buracos ?? []).join(", ") || "—"}</strong>
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Barra de Bipagem GTIN / Código de Barras */}
      <Card className="min-w-0 space-y-3 p-4 sm:p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!barcode.trim()) return;
            scanMutation.mutate(barcode.trim());
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <div className="relative min-w-0 flex-1">
            <Barcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="Bipar GTIN / EAN-13 ou código de barras do par..."
              className="pl-9 font-mono"
            />
          </div>
          <Button type="submit" size="sm" variant="lime" disabled={scanMutation.isPending || !barcode.trim()}>
            <Barcode className="h-4 w-4" />
            {scanMutation.isPending ? "Buscando..." : "Bipar SKU"}
          </Button>
        </form>

        {scannedSku && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs">
            <div>
              <p className="font-extrabold text-emerald-950">
                SKU Bipado: <span className="font-mono">{scannedSku.sku}</span> · Tam{" "}
                {scannedSku.tamanho}
              </p>
              <p className="text-emerald-800">
                Saldo: {scannedSku.saldoPares} · Reservado: {scannedSku.reservado} · Disponível:{" "}
                {Math.max(0, scannedSku.saldoPares - scannedSku.reservado)}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setModalState({ action: "ENTRADA", sku: scannedSku })}
              >
                Entrada
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setModalState({ action: "RESERVA", sku: scannedSku })}
              >
                Reservar
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setModalState({ action: "SAIDA", sku: scannedSku })}
              >
                Saída
              </Button>
              <Button
                size="sm"
                onClick={() => router.push(`/fabrica/estoque/${scannedSku.id}`)}
              >
                Ver Histórico
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* KPIs de Resumo */}
      {resumo && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="p-4">
            <p className="text-[11px] font-bold uppercase text-subtle">SKUs Ativos</p>
            <p className="mt-1 text-2xl font-extrabold text-ink">{resumo.totalSkus ?? filtered.length}</p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-bold uppercase text-subtle">Saldo Total</p>
            <p className="mt-1 text-2xl font-extrabold text-ink">{resumo.totalPares ?? 0}p</p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-bold uppercase text-subtle">Reservado</p>
            <p className="mt-1 text-2xl font-extrabold text-amber-700">{resumo.totalReservado ?? 0}p</p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-bold uppercase text-subtle">Disponível</p>
            <p className="mt-1 text-2xl font-extrabold text-emerald-700">
              {resumo.totalDisponivel ?? 0}p
            </p>
          </Card>
        </div>
      )}

      {/* Filtros + Tabela */}
      <Card className="min-w-0 space-y-4 p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar SKU, GTIN ou modelo..."
              className="pl-9"
            />
          </div>

          <select
            value={modeloId}
            onChange={(e) => setModeloId(e.target.value)}
            aria-label="Filtrar por modelo"
            className="h-11 rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink"
          >
            <option value="">Todos os modelos</option>
            {(modelsQuery.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} — {m.nomeModelo} ({m.corNome})
              </option>
            ))}
          </select>

          <Input
            value={cor}
            onChange={(e) => setCor(e.target.value)}
            placeholder="Filtrar por cor (ex.: Preto)"
          />

          <Input
            type="number"
            value={numeracao}
            onChange={(e) => setNumeracao(e.target.value)}
            placeholder="Filtrar por numeração (ex.: 40)"
          />
        </div>

        {stockQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-subtle">Carregando estoque por par...</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center text-sm text-subtle">
            Nenhum SKU encontrado para os filtros informados.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">SKU</th>
                  <th className="py-3 px-3">Modelo</th>
                  <th className="py-3 px-3">Cor</th>
                  <th className="py-3 px-3 text-center">Numeração</th>
                  <th className="py-3 px-3 text-right">Saldo</th>
                  <th className="py-3 px-3 text-right">Reservado</th>
                  <th className="py-3 px-3 text-right">Disponível</th>
                  <th className="py-3 px-3">Alerta</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((item: ShoeStockItem) => {
                  const disponivel =
                    typeof item.disponivel === "number"
                      ? item.disponivel
                      : Math.max(0, (item.saldoPares ?? 0) - (item.reservado ?? 0));
                  const holes = holeModelIds.get(item.modelId) ?? [];
                  const isHole = item.gradeFurada || holes.includes(item.tamanho) || disponivel === 0;

                  return (
                    <tr
                      key={item.id}
                      className={isHole ? "bg-red-50/30 hover:bg-red-50/60" : "hover:bg-muted/40"}
                    >
                      <td className="py-3 pr-3">
                        <Link
                          href={`/fabrica/estoque/${item.id}`}
                          className="font-mono text-xs font-extrabold text-ink hover:underline"
                        >
                          {item.sku}
                        </Link>
                        {item.barcode && (
                          <p className="font-mono text-[10px] text-subtle">{item.barcode}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 font-semibold text-ink">
                        {item.model?.nomeModelo || item.nomeModelo || "—"}
                      </td>
                      <td className="py-3 px-3 text-xs text-subtle">
                        {item.model?.corNome || item.corNome || "—"}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <Badge variant="dark">{item.tamanho}</Badge>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-bold text-ink">
                        {item.saldoPares}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-bold text-amber-700">
                        {item.reservado}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-extrabold text-emerald-700">
                        {disponivel}
                      </td>
                      <td className="py-3 px-3">
                        {isHole ? (
                          <Badge variant="danger">Grade Furada</Badge>
                        ) : (
                          <Badge variant="success">OK</Badge>
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            viewHref={`/fabrica/estoque/${item.id}`}
                            viewTitle="Ver Movimentações"
                            extraActions={[
                              {
                                label: "Registrar Entrada",
                                icon: ArrowDownLeft,
                                onClick: () => setModalState({ action: "ENTRADA", sku: item }),
                              },
                              {
                                label: "Reservar Pares",
                                icon: Lock,
                                onClick: () => setModalState({ action: "RESERVA", sku: item }),
                              },
                              {
                                label: "Liberar Reserva",
                                icon: Unlock,
                                onClick: () => setModalState({ action: "LIBERACAO", sku: item }),
                              },
                              {
                                label: "Registrar Saída",
                                icon: ArrowUpRight,
                                onClick: () => setModalState({ action: "SAIDA", sku: item }),
                                danger: true,
                              },
                            ]}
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

      {modalState && (
        <StockActionModal
          action={modalState.action}
          sku={modalState.sku}
          onClose={() => setModalState(null)}
          onSuccess={invalidateStock}
        />
      )}
    </div>
  );
}

// ============================================================================
// 2. DETALHE DO SKU POR PAR (/fabrica/estoque/[skuId])
// ============================================================================

export function EstoqueSkuDetailView({ skuId }: { skuId: string }) {
  const queryClient = useQueryClient();
  const [modalAction, setModalAction] = useState<QuickActionKind | null>(null);

  const detailQuery = useQuery({
    queryKey: ["fabrica", "estoque", "detail", skuId],
    queryFn: () => getShoeStockSku(skuId),
    enabled: Boolean(skuId),
  });

  if (detailQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Carregando SKU...</div>;
  }

  if (detailQuery.isError || !detailQuery.data?.sku) {
    return (
      <Card className="space-y-4 p-6">
        <p className="text-sm font-semibold text-red-700">
          {(detailQuery.error as Error)?.message || "SKU não encontrado no estoque."}
        </p>
        <Button asChild variant="outline" size="sm">
          <Link href="/fabrica/estoque">Voltar para Estoque por Par</Link>
        </Button>
      </Card>
    );
  }

  const { sku, model, saldoPares, reservado, disponivel, moves } = detailQuery.data;
  const resolvedModel = model ?? sku.model;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/fabrica/estoque"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Estoque por Par
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-extrabold tracking-tight text-ink">
              {sku.sku}
            </h1>
            <Badge variant="dark">Tam {sku.tamanho}</Badge>
            {sku.linha === "SEGUNDA" && (
              <Badge className="bg-purple-100 text-purple-700" variant="neutral">
                2ª Linha
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-subtle">
            {resolvedModel?.nomeModelo || "Modelo"}
            {resolvedModel?.corNome ? ` · ${resolvedModel.corNome}` : ""}
            {sku.barcode ? ` · GTIN ${sku.barcode}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="lime" onClick={() => setModalAction("ENTRADA")}>
            <ArrowDownLeft className="h-4 w-4" />
            Entrada
          </Button>
          <Button size="sm" variant="outline" onClick={() => setModalAction("RESERVA")}>
            <Lock className="h-4 w-4" />
            Reservar
          </Button>
          <Button size="sm" variant="outline" onClick={() => setModalAction("LIBERACAO")}>
            <Unlock className="h-4 w-4" />
            Liberar
          </Button>
          <Button size="sm" variant="danger" onClick={() => setModalAction("SAIDA")}>
            <ArrowUpRight className="h-4 w-4" />
            Saída
          </Button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Saldo Físico</p>
          <p className="mt-1 text-3xl font-extrabold text-ink">{saldoPares} pares</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Reservado</p>
          <p className="mt-1 text-3xl font-extrabold text-amber-700">{reservado} pares</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Disponível</p>
          <p
            className={`mt-1 text-3xl font-extrabold ${
              disponivel === 0 ? "text-red-700" : "text-emerald-700"
            }`}
          >
            {disponivel} pares
          </p>
        </Card>
      </div>

      {/* Histórico Completo de Movimentações */}
      <Card className="min-w-0 space-y-4 p-4 sm:p-5">
        <h2 className="text-base font-extrabold text-ink">
          Histórico de Movimentações ({moves.length})
        </h2>

        {moves.length === 0 ? (
          <p className="py-8 text-center text-sm text-subtle">
            Nenhuma movimentação registrada para este SKU ainda.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-line font-bold uppercase text-subtle">
                  <th className="py-2.5 pr-3">Data / Hora</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3 text-right">Qtd (pares)</th>
                  <th className="py-2.5 px-3">Pedido / Talão</th>
                  <th className="py-2.5 px-3">Operador</th>
                  <th className="py-2.5 pl-3">Motivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {moves.map((mv: ShoeStockMove) => (
                  <tr key={mv.id} className="hover:bg-muted/40">
                    <td className="py-2.5 pr-3 text-subtle">{formatDate(mv.createdAt, true)}</td>
                    <td className="py-2.5 px-3">{moveTypeBadge(mv.tipo)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-extrabold text-ink">
                      {mv.qtdPares}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-subtle">
                      {mv.pedidoId || (mv.talaoId ? `Talão ${mv.talaoId.slice(0, 8)}` : "—")}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-ink">{mv.operadorId}</td>
                    <td className="py-2.5 pl-3 text-ink">{mv.motivo || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {modalAction && (
        <StockActionModal
          action={modalAction}
          sku={{ ...sku, saldoPares, reservado }}
          onClose={() => setModalAction(null)}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ["fabrica", "estoque"] });
          }}
        />
      )}
    </div>
  );
}
