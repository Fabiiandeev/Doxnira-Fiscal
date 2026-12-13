"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart2,
  Calculator,
  CheckCircle2,
  ExternalLink,
  FileText,
  Layers,
  RefreshCw,
  Search,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import {
  getCostingDetail,
  getModelCostingComparison,
  listCostings,
  listProductionOrders,
  listShoeModels,
  recalculateCosting,
  updateCostingOverrunReason,
  type ShoeCosting,
  type ShoeCostingItem,
} from "@/lib/services/fabrica-service";
import { formatCurrency, formatDate } from "@/lib/utils";

const INDUSTRY_BENCHMARKS: Array<{
  key: string;
  label: string;
  minPct: number;
  maxPct: number;
  barColor: string;
}> = [
  { key: "MATERIAL", label: "Material", minPct: 40, maxPct: 50, barColor: "bg-indigo-600" },
  { key: "MO", label: "Mão de Obra", minPct: 20, maxPct: 30, barColor: "bg-emerald-600" },
  { key: "BANCA", label: "Banca (Pesponto)", minPct: 0, maxPct: 20, barColor: "bg-sky-600" },
  { key: "PERDA", label: "Perda Couro", minPct: 8, maxPct: 12, barColor: "bg-amber-500" },
  { key: "OVERHEAD", label: "Overhead", minPct: 10, maxPct: 15, barColor: "bg-purple-600" },
  { key: "TOOLING", label: "Tooling", minPct: 5, maxPct: 10, barColor: "bg-rose-500" },
];

function isOverrun(costing: { alertaEstouro?: boolean; desvioPct?: number | string }): boolean {
  return Boolean(costing.alertaEstouro) || Number(costing.desvioPct ?? 0) > 10;
}

function formatPct(val: number | string | undefined | null): string {
  const n = Number(val ?? 0);
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(1)}%`;
}

// ============================================================================
// 1. LISTA DE CUSTEIO REAL POR PAR (/fabrica/custeio)
// ============================================================================

export function CusteioListView() {
  const [search, setSearch] = useState("");
  const [modeloId, setModeloId] = useState("");
  const [talaoId, setTalaoId] = useState("");

  const modelsQuery = useQuery({
    queryKey: ["fabrica", "modelos"],
    queryFn: () => listShoeModels(),
  });

  const ordersQuery = useQuery({
    queryKey: ["fabrica", "ordens"],
    queryFn: () => listProductionOrders(),
  });

  const costingsQuery = useQuery({
    queryKey: ["fabrica", "custeio", modeloId, talaoId],
    queryFn: () =>
      listCostings({
        modeloId: modeloId || undefined,
        talaoId: talaoId || undefined,
      }),
  });

  const filtered = useMemo(() => {
    const list = costingsQuery.data?.items ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter((c) =>
      [
        c.talao?.talaoNumero,
        c.productionOrder?.talaoNumero,
        c.talao?.modeloNomeSnapshot,
        c.productionOrder?.modeloNomeSnapshot,
        c.model?.nomeModelo,
        c.motivoEstouro,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [costingsQuery.data, search]);

  const totalEstouros = useMemo(
    () => filtered.filter((c) => isOverrun(c)).length,
    [filtered],
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <Calculator className="h-4 w-4" />
            <span>Fábrica de Calçado · Controladoria Industrial</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Custeio Real por Par
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Comparativo entre custo teórico (BOM) e custo real apurado por talão, com alertas de estouro acima de 10%.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => costingsQuery.refetch()}
            disabled={costingsQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${costingsQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button asChild size="sm" variant="lime">
            <Link href="/financeiro/dre">
              <BarChart2 className="h-4 w-4" />
              Ver no DRE
            </Link>
          </Button>
        </div>
      </div>

      {totalEstouros > 0 && (
        <div className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-semibold text-red-800">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            {totalEstouros} talão(ões) com estouro de custo acima de 10% em relação ao teórico. Clique no talão para revisar os componentes e registrar o motivo.
          </span>
        </div>
      )}

      <Card className="min-w-0 space-y-4 p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por talão, modelo ou motivo..."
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

          <select
            value={talaoId}
            onChange={(e) => setTalaoId(e.target.value)}
            aria-label="Filtrar por talão"
            className="h-11 rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink"
          >
            <option value="">Todos os talões</option>
            {(ordersQuery.data ?? []).map((op) => (
              <option key={op.id} value={op.id}>
                {op.talaoNumero} — {op.modeloNomeSnapshot}
              </option>
            ))}
          </select>
        </div>

        {costingsQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-subtle">Carregando custeios...</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-semibold text-ink">
              Nenhum custeio real calculado para os filtros selecionados.
            </p>
            <p className="mt-1 text-xs text-subtle">
              Acesse um talão existente para iniciar o cálculo de custeio real.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Talão</th>
                  <th className="py-3 px-3">Modelo</th>
                  <th className="py-3 px-3 text-right">Teórico/par</th>
                  <th className="py-3 px-3 text-right">Real/par</th>
                  <th className="py-3 px-3 text-right">Desvio</th>
                  <th className="py-3 px-3">Alerta</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((c: ShoeCosting) => {
                  const order = c.talao ?? c.productionOrder;
                  const resolvedTalaoId = c.productionOrderId || order?.id || c.id;
                  const resolvedModelId = c.model?.id || order?.modelId;
                  const overrun = isOverrun(c);
                  const teorico = Number(c.custoTeoricoPar ?? 0);
                  const real = Number(c.custoRealPar ?? 0);
                  const desvioPar = Number(c.desvioPar ?? real - teorico);
                  const desvioPct = Number(c.desvioPct ?? 0);

                  return (
                    <tr key={c.id} className={overrun ? "bg-red-50/40 hover:bg-red-50/70" : "hover:bg-muted/40"}>
                      <td className="py-3 pr-3">
                        <Link
                          href={`/fabrica/custeio/${resolvedTalaoId}`}
                          className="font-extrabold text-ink hover:underline"
                        >
                          {order?.talaoNumero || resolvedTalaoId.slice(0, 8)}
                        </Link>
                        {order?.qtdTotalPares ? (
                          <p className="text-xs text-subtle">{order.qtdTotalPares} pares</p>
                        ) : null}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-ink">
                          {c.model?.nomeModelo || order?.modeloNomeSnapshot || "—"}
                        </p>
                        {order?.corSnapshot && (
                          <p className="text-xs text-subtle">{order.corSnapshot}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-bold text-subtle">
                        {formatCurrency(teorico)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-extrabold text-ink">
                        {formatCurrency(real)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs">
                        <span className={overrun ? "font-extrabold text-red-700" : "font-bold text-emerald-700"}>
                          {formatCurrency(desvioPar)} ({formatPct(desvioPct)})
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        {overrun ? (
                          <Badge variant="danger">Estouro &gt; 10%</Badge>
                        ) : (
                          <Badge variant="success">Dentro da faixa</Badge>
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            viewHref={`/fabrica/custeio/${resolvedTalaoId}`}
                            viewTitle="Detalhar Custeio"
                            extraActions={[
                              ...(resolvedModelId
                                ? [
                                    {
                                      label: "Comparar Lotes do Modelo",
                                      href: `/fabrica/custeio/modelo/${resolvedModelId}`,
                                      icon: Layers,
                                    },
                                  ]
                                : []),
                              {
                                label: "Ver Talão",
                                href: `/fabrica/ordens/${resolvedTalaoId}`,
                                icon: FileText,
                              },
                              {
                                label: "Ver no DRE",
                                href: "/financeiro/dre",
                                icon: BarChart2,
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
    </div>
  );
}

// ============================================================================
// 2. DETALHE DO CUSTEIO REAL (/fabrica/custeio/[talaoId])
// ============================================================================

export function CusteioDetailView({ talaoId }: { talaoId: string }) {
  const queryClient = useQueryClient();

  const detailQuery = useQuery({
    queryKey: ["fabrica", "custeio", "detail", talaoId],
    queryFn: () => getCostingDetail(talaoId),
    enabled: Boolean(talaoId),
  });

  const [overheadPct, setOverheadPct] = useState("12");
  const [toolingTotal, setToolingTotal] = useState("0");
  const [margemAlertaPct, setMargemAlertaPct] = useState("10");
  const [motivoEstouro, setMotivoEstouro] = useState("");

  useEffect(() => {
    const c = detailQuery.data?.costing;
    if (!c) return;
    if (c.overheadPct !== undefined && c.overheadPct !== null) {
      setOverheadPct(String(c.overheadPct));
    }
    if (c.toolingTotal !== undefined && c.toolingTotal !== null) {
      setToolingTotal(String(c.toolingTotal));
    }
    if (c.margemAlertaPct !== undefined && c.margemAlertaPct !== null) {
      setMargemAlertaPct(String(c.margemAlertaPct));
    }
    if (c.motivoEstouro) {
      setMotivoEstouro(c.motivoEstouro);
    }
  }, [detailQuery.data]);

  const recalcMutation = useMutation({
    mutationFn: () =>
      recalculateCosting(talaoId, {
        overheadPct: Number(overheadPct) || 0,
        toolingTotal: Number(toolingTotal) || 0,
        margemAlertaPct: Number(margemAlertaPct) || 10,
        motivoEstouro: motivoEstouro.trim() || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "custeio"] });
      notify({ title: "Custeio recalculado com sucesso", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao recalcular custeio", description: err.message, tone: "error" });
    },
  });

  const motivoMutation = useMutation({
    mutationFn: () => updateCostingOverrunReason(talaoId, motivoEstouro.trim()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "custeio"] });
      notify({ title: "Motivo do estouro salvo", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao salvar motivo", description: err.message, tone: "error" });
    },
  });

  if (detailQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Calculando custeio do talão...</div>;
  }

  if (detailQuery.isError || !detailQuery.data?.costing) {
    return (
      <Card className="space-y-4 p-6">
        <p className="text-sm font-semibold text-red-700">
          {(detailQuery.error as Error)?.message || "Custeio não encontrado para este talão."}
        </p>
        <Button asChild variant="outline" size="sm">
          <Link href="/fabrica/custeio">Voltar para Custeio Real</Link>
        </Button>
      </Card>
    );
  }

  const { costing, items, talao, model, alertas, dreLink } = detailQuery.data;
  const resolvedOrder = talao ?? costing.talao ?? costing.productionOrder;
  const overrun = isOverrun(costing);
  const teoricoPar = Number(costing.custoTeoricoPar ?? 0);
  const realPar = Number(costing.custoRealPar ?? 0);
  const desvioPar = Number(costing.desvioPar ?? realPar - teoricoPar);
  const desvioPct = Number(costing.desvioPct ?? 0);

  const componentTotals: Record<string, number> = {
    MATERIAL: Number(costing.custoMaterialReal ?? 0),
    MO: Number(costing.custoMaoObra ?? 0),
    BANCA: Number(costing.custoBanca ?? 0),
    PERDA: Number(costing.custoPerdaCorte ?? 0),
    OVERHEAD: Number(costing.custoOverhead ?? 0),
    TOOLING: Number(costing.custoTooling ?? 0),
  };

  const totalRealLote = Object.values(componentTotals).reduce((a, b) => a + b, 0);

  const breakdownRows = INDUSTRY_BENCHMARKS.map((b) => {
    const valor = componentTotals[b.key] ?? 0;
    const pct = totalRealLote > 0 ? (valor / totalRealLote) * 100 : 0;
    const acima = b.maxPct > 0 && pct > b.maxPct;
    const abaixo = b.minPct > 0 && pct > 0 && pct < b.minPct;
    return { ...b, valor, pct, acima, abaixo };
  });

  const resolvedModelId = model?.id || resolvedOrder?.modelId;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/fabrica/custeio"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Custeio Real
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">
              Custeio · {resolvedOrder?.talaoNumero || talaoId.slice(0, 8)}
            </h1>
            {overrun ? (
              <Badge variant="danger">Estouro {formatPct(desvioPct)}</Badge>
            ) : (
              <Badge variant="success">Dentro do Previsto</Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-subtle">
            {model?.nomeModelo || resolvedOrder?.modeloNomeSnapshot || "Modelo"} ·{" "}
            {resolvedOrder?.qtdTotalPares || 0} pares
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {resolvedModelId && (
            <Button asChild size="sm" variant="outline">
              <Link href={`/fabrica/custeio/modelo/${resolvedModelId}`}>
                <Layers className="h-4 w-4" />
                Lote × Lote do Modelo
              </Link>
            </Button>
          )}
          <Button asChild size="sm" variant="lime">
            <Link href={dreLink || "/financeiro/dre"}>
              <BarChart2 className="h-4 w-4" />
              Ver no DRE
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Alertas de Estouro */}
      {(overrun || (alertas && alertas.length > 0)) && (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-900">
          <div className="flex items-center gap-2 font-extrabold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Atenção: Estouro de Custo Identificado</span>
          </div>
          {overrun && (
            <p>
              Custo real por par ({formatCurrency(realPar)}) superou o teórico (
              {formatCurrency(teoricoPar)}) em{" "}
              <strong>
                {formatCurrency(desvioPar)} ({formatPct(desvioPct)})
              </strong>
              .
            </p>
          )}
          {Array.isArray(alertas) &&
            alertas.map((a, idx) => (
              <p key={idx}>
                • {typeof a === "string" ? a : a.mensagem || a.message || JSON.stringify(a)}
              </p>
            ))}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Custo Teórico / Par</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{formatCurrency(teoricoPar)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Custo Real / Par</p>
          <p className={`mt-1 text-2xl font-extrabold ${overrun ? "text-red-700" : "text-emerald-700"}`}>
            {formatCurrency(realPar)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Desvio / Par</p>
          <p className={`mt-1 text-2xl font-extrabold ${overrun ? "text-red-700" : "text-ink"}`}>
            {formatCurrency(desvioPar)}
          </p>
          <p className="text-xs text-subtle">{formatPct(desvioPct)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Custo Total do Lote</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{formatCurrency(totalRealLote)}</p>
        </Card>
      </div>

      {/* Breakdown Visual em Barras vs Faixas de Referência da Indústria */}
      <Card className="min-w-0 space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <TrendingUp className="h-4 w-4" />
              Composição do Custo Real vs Referências da Indústria
            </h2>
            <p className="text-xs text-subtle">
              Referências: Material 40–50% · Mão de Obra 20–30% · Tooling 5–10% · Overhead 10–15% · Perda Couro 8–12%
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {breakdownRows.map((row) => (
            <div key={row.key} className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-ink">{row.label}</span>
                  <span className="text-subtle">
                    (Ref.: {row.minPct}–{row.maxPct}%)
                  </span>
                  {row.acima && <Badge variant="danger">Acima da referência</Badge>}
                </div>
                <div className="font-mono font-bold text-ink">
                  {formatCurrency(row.valor)} · {row.pct.toFixed(1)}%
                </div>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full transition-all ${row.acima ? "bg-red-600" : row.barColor}`}
                  style={{ width: `${Math.min(100, Math.max(row.pct > 0 ? 2 : 0, row.pct))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Formulário de Recálculo & Motivo de Estouro */}
      <Card className="min-w-0 space-y-4 p-5">
        <h2 className="text-base font-extrabold text-ink">
          Parâmetros de Recálculo &amp; Justificativa de Estouro
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">
              Overhead (%)
            </label>
            <Input
              type="number"
              step="0.1"
              min="0"
              value={overheadPct}
              onChange={(e) => setOverheadPct(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">
              Tooling Total do Lote (R$)
            </label>
            <Input
              type="number"
              step="0.01"
              min="0"
              value={toolingTotal}
              onChange={(e) => setToolingTotal(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">
              Margem de Alerta (%)
            </label>
            <Input
              type="number"
              step="0.5"
              min="1"
              value={margemAlertaPct}
              onChange={(e) => setMargemAlertaPct(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold uppercase text-subtle">
            Motivo do Estouro / Observação de Controladoria
          </label>
          <Input
            value={motivoEstouro}
            onChange={(e) => setMotivoEstouro(e.target.value)}
            placeholder="Ex.: Reajuste emergencial do couro ou retrabalho extra na banca..."
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!motivoEstouro.trim() || motivoMutation.isPending}
            onClick={() => motivoMutation.mutate()}
          >
            <CheckCircle2 className="h-4 w-4" />
            {motivoMutation.isPending ? "Salvando..." : "Salvar Motivo"}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={recalcMutation.isPending}
            onClick={() => recalcMutation.mutate()}
          >
            <RefreshCw className={`h-4 w-4 ${recalcMutation.isPending ? "animate-spin" : ""}`} />
            {recalcMutation.isPending ? "Recalculando..." : "Recalcular Custeio"}
          </Button>
        </div>
      </Card>

      {/* Itens Detalhados do Custeio */}
      <Card className="min-w-0 space-y-3 p-5">
        <h2 className="text-base font-extrabold text-ink">
          Memória de Cálculo ({items.length} item(ns))
        </h2>
        {items.length === 0 ? (
          <p className="text-xs text-subtle">Nenhum item analítico detalhado disponível.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-line font-bold uppercase text-subtle">
                  <th className="py-2 pr-3">Componente</th>
                  <th className="py-2 px-3">Descrição</th>
                  <th className="py-2 px-3 text-right">Qtd</th>
                  <th className="py-2 px-3 text-right">Unitário</th>
                  <th className="py-2 pl-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((item: ShoeCostingItem) => (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-3">
                      <Badge variant="neutral">{item.componente}</Badge>
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-ink">{item.descricao}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-subtle">
                      {Number(item.qtd).toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-subtle">
                      {formatCurrency(Number(item.precoUnit))}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono font-bold text-ink">
                      {formatCurrency(Number(item.total))}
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
// 3. COMPARAÇÃO LOTE × LOTE POR MODELO (/fabrica/custeio/modelo/[modeloId])
// ============================================================================

export function CusteioModeloView({ modeloId }: { modeloId: string }) {
  const comparisonQuery = useQuery({
    queryKey: ["fabrica", "custeio", "modelo", modeloId],
    queryFn: () => getModelCostingComparison(modeloId),
    enabled: Boolean(modeloId),
  });

  if (comparisonQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Carregando comparação de lotes...</div>;
  }

  if (comparisonQuery.isError || !comparisonQuery.data) {
    return (
      <Card className="space-y-4 p-6">
        <p className="text-sm font-semibold text-red-700">
          {(comparisonQuery.error as Error)?.message || "Não foi possível carregar os lotes do modelo."}
        </p>
        <Button asChild variant="outline" size="sm">
          <Link href="/fabrica/custeio">Voltar para Custeio Real</Link>
        </Button>
      </Card>
    );
  }

  const { model, lotes, mediaRealPar, mediaTeoricoPar } = comparisonQuery.data;
  const mediaDesvioPct =
    mediaTeoricoPar > 0 ? ((mediaRealPar - mediaTeoricoPar) / mediaTeoricoPar) * 100 : 0;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/fabrica/custeio"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Custeio Real
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Comparação Lote × Lote · {model?.nomeModelo || "Modelo"}
          </h1>
          <p className="mt-1 text-sm text-subtle">
            {model?.code ? `${model.code} · ` : ""}
            {model?.corNome || ""} · {lotes.length} lote(s) analisado(s)
          </p>
        </div>

        <Button asChild size="sm" variant="lime">
          <Link href="/financeiro/dre">
            <BarChart2 className="h-4 w-4" />
            Ver no DRE
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Média Teórico / Par</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{formatCurrency(mediaTeoricoPar)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Média Real / Par</p>
          <p
            className={`mt-1 text-2xl font-extrabold ${
              mediaDesvioPct > 10 ? "text-red-700" : "text-emerald-700"
            }`}
          >
            {formatCurrency(mediaRealPar)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Desvio Médio</p>
          <p
            className={`mt-1 text-2xl font-extrabold ${
              mediaDesvioPct > 10 ? "text-red-700" : "text-ink"
            }`}
          >
            {formatPct(mediaDesvioPct)}
          </p>
        </Card>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        {lotes.length === 0 ? (
          <p className="py-8 text-center text-sm text-subtle">
            Nenhum lote com custeio registrado para este modelo ainda.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Talão</th>
                  <th className="py-3 px-3 text-right">Pares</th>
                  <th className="py-3 px-3 text-right">Teórico/par</th>
                  <th className="py-3 px-3 text-right">Real/par</th>
                  <th className="py-3 px-3 text-right">Desvio</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {lotes.map((lote, idx) => {
                  const id = lote.talaoId || lote.productionOrderId || lote.talao?.id || String(idx);
                  const teorico = Number(lote.custoTeoricoPar ?? 0);
                  const real = Number(lote.custoRealPar ?? 0);
                  const desvioPct =
                    lote.desvioPct !== undefined
                      ? Number(lote.desvioPct)
                      : teorico > 0
                        ? ((real - teorico) / teorico) * 100
                        : 0;
                  const overrun = Boolean(lote.alertaEstouro) || desvioPct > 10;

                  return (
                    <tr key={id} className={overrun ? "bg-red-50/40" : ""}>
                      <td className="py-3 pr-3">
                        <Link
                          href={`/fabrica/custeio/${id}`}
                          className="font-extrabold text-ink hover:underline"
                        >
                          {lote.talaoNumero || lote.talao?.talaoNumero || id.slice(0, 8)}
                        </Link>
                        {lote.updatedAt && (
                          <p className="text-xs text-subtle">{formatDate(lote.updatedAt)}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-bold">
                        {lote.qtdTotalPares ?? lote.talao?.qtdTotalPares ?? "—"}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-subtle">
                        {formatCurrency(teorico)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-extrabold text-ink">
                        {formatCurrency(real)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-bold">
                        <span className={overrun ? "text-red-700" : "text-emerald-700"}>
                          {formatPct(desvioPct)}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <Badge variant={overrun ? "danger" : "success"}>
                          {overrun ? "Estouro" : "OK"}
                        </Badge>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            viewHref={`/fabrica/custeio/${id}`}
                            viewTitle="Ver Custeio"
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
    </div>
  );
}
