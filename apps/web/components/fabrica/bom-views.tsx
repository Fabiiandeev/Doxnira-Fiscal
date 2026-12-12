"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  ClipboardList,
  Package,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import {
  calculateBom,
  createBom,
  getBom,
  listBoms,
  listMaterialStocks,
  listShoeModels,
  saveMaterialStock,
  updateBom,
  type BomCalculationResult,
  type ShoeBom,
  type ShoeBomItem,
  type ShoeModel,
} from "@/lib/services/fabrica-service";
import { formatCurrency } from "@/lib/utils";

const CATEGORIAS_INSUMO = [
  "cabedal",
  "forro",
  "sola",
  "palmilha",
  "aviamento",
  "adesivo",
  "embalagem",
  "geral",
] as const;

const UNIDADES_CANONICAS = ["m2", "par", "metro", "kg", "litro", "unidade"] as const;

function buildGradeSizes(model?: ShoeModel): number[] {
  const start = model?.gradeInicio ?? 37;
  const end = model?.gradeFim ?? 44;
  const sizes: number[] = [];
  for (let s = start; s <= end; s += 1) sizes.push(s);
  return sizes;
}

function makeEmptyBomItem(sizes: number[]): ShoeBomItem {
  const consumoPorTamanhoJson: Record<string, number> = {};
  sizes.forEach((s) => {
    consumoPorTamanhoJson[String(s)] = 0.22;
  });
  return {
    material: "",
    categoriaInsumo: "cabedal",
    espessuraGramatura: "",
    corPantone: "",
    fornecedorId: null,
    unidadeCanonica: "m2",
    consumoPorParBase: 0.22,
    consumoPorTamanhoJson,
    perdaPct: 10,
    custoUnitario: 0,
    materialSubstituto: "",
    equivalenciaInsumoJson: null,
  };
}

function formatQty(val: number): string {
  return val.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });
}

// ============================================================================
// LISTA DE BOMs + ESTOQUE DE INSUMOS POR TAMANHO
// ============================================================================

export function BomListView() {
  const searchParams = useSearchParams();
  const modelIdParam = searchParams?.get("modelId") || "";
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<"TODOS" | "COMPLETA" | "INCOMPLETA">("TODOS");
  const [showStockForm, setShowStockForm] = useState(false);
  const [stockMaterial, setStockMaterial] = useState("");
  const [stockCategoria, setStockCategoria] = useState("sola");
  const [stockTamanho, setStockTamanho] = useState("38");
  const stockUnidade = "par";
  const [stockSaldo, setStockSaldo] = useState("20");

  const bomsQuery = useQuery({
    queryKey: ["fabrica", "bom", modelIdParam, statusFilter],
    queryFn: () =>
      listBoms({
        modelId: modelIdParam || undefined,
        status: statusFilter !== "TODOS" ? statusFilter : undefined,
      }),
  });

  const modelsQuery = useQuery({
    queryKey: ["fabrica", "modelos"],
    queryFn: () => listShoeModels(),
  });

  const stocksQuery = useQuery({
    queryKey: ["fabrica", "insumos", "estoque"],
    queryFn: () => listMaterialStocks(),
  });

  const modelMap = useMemo(() => {
    const map = new Map<string, ShoeModel>();
    (modelsQuery.data ?? []).forEach((m) => map.set(m.id, m));
    return map;
  }, [modelsQuery.data]);

  const stockMutation = useMutation({
    mutationFn: () =>
      saveMaterialStock({
        materialName: stockMaterial.trim(),
        categoria: stockCategoria,
        tamanho: stockTamanho ? Number(stockTamanho) : null,
        unidade: stockUnidade,
        saldo: Number(stockSaldo) || 0,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "insumos", "estoque"] });
      setStockMaterial("");
      setShowStockForm(false);
      notify({
        title: "Saldo de insumo atualizado",
        description: "O saldo foi registrado para validação de liberação de corte.",
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao salvar saldo", description: err.message, tone: "error" });
    },
  });

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <ClipboardList className="h-4 w-4" />
            <span>Fábrica de Calçado · Engenharia de Materiais</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            BOM por Grade &amp; Consumo
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Estrutura de materiais por numeração, % de perda obrigatória, equivalência sola/palmilha e simulador de compra.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              bomsQuery.refetch();
              stocksQuery.refetch();
            }}
          >
            <RefreshCw className="h-4 w-4" />
            Atualizar
          </Button>
          <Button asChild size="sm">
            <Link href={modelIdParam ? `/fabrica/bom/novo?modelId=${modelIdParam}` : "/fabrica/bom/novo"}>
              <Plus className="h-4 w-4" />
              Nova BOM
            </Link>
          </Button>
        </div>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(["TODOS", "COMPLETA", "INCOMPLETA"] as const).map((st) => (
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
          {modelIdParam && (
            <Link
              href="/fabrica/bom"
              className="text-xs font-bold text-indigo-700 hover:underline"
            >
              Limpar filtro de modelo
            </Link>
          )}
        </div>

        {bomsQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-subtle">Carregando BOMs...</div>
        ) : (bomsQuery.data ?? []).length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-semibold text-ink">Nenhuma BOM cadastrada.</p>
            <Button asChild size="sm" className="mt-3">
              <Link href="/fabrica/bom/novo">
                <Plus className="h-4 w-4" />
                Criar primeira BOM
              </Link>
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Modelo</th>
                  <th className="py-3 px-3">Versão Ficha</th>
                  <th className="py-3 px-3">Itens</th>
                  <th className="py-3 px-3">Status BOM</th>
                  <th className="py-3 px-3">Observações</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(bomsQuery.data ?? []).map((bom: ShoeBom) => {
                  const model = bom.model ?? modelMap.get(bom.modelId);
                  return (
                    <tr key={bom.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-3">
                        <Link
                          href={`/fabrica/bom/${bom.id}`}
                          className="font-bold text-ink hover:underline"
                        >
                          {model?.nomeModelo || bom.modeloNome || bom.modelId}
                        </Link>
                        <p className="text-xs text-subtle">
                          {model ? `${model.code} · Grade ${model.gradeInicio}–${model.gradeFim}` : ""}
                        </p>
                      </td>
                      <td className="py-3 px-3 font-semibold text-ink">v{bom.fichaVersao}</td>
                      <td className="py-3 px-3 font-semibold text-ink">{bom.items?.length ?? 0}</td>
                      <td className="py-3 px-3">
                        <Badge variant={bom.status === "COMPLETA" ? "success" : "warning"}>
                          {bom.status}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-xs text-subtle">
                        {bom.observacoes || "—"}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            viewHref={`/fabrica/bom/${bom.id}`}
                            viewTitle="Abrir BOM e Simulador"
                            extraActions={[
                              {
                                label: "Simular Compra",
                                href: `/fabrica/bom/${bom.id}#simulador`,
                                icon: Calculator,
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

      {/* Estoque de Insumos por Tamanho (Sola / Palmilha) */}
      <Card className="min-w-0 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Package className="h-4 w-4" />
              Saldo de Insumos por Tamanho (Sola / Palmilha)
            </h2>
            <p className="text-xs text-subtle">
              Usado pelo PCP na Liberação de Corte para verificar disponibilidade por numeração.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowStockForm((prev) => !prev)}
          >
            <Plus className="h-4 w-4" />
            {showStockForm ? "Fechar" : "Lançar Saldo"}
          </Button>
        </div>

        {showStockForm && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-muted/30 p-4 sm:grid-cols-6">
            <Input
              className="sm:col-span-2"
              placeholder="Nome do insumo (ex.: Sola TR Preta)"
              value={stockMaterial}
              onChange={(e) => setStockMaterial(e.target.value)}
            />
            <select
              value={stockCategoria}
              onChange={(e) => setStockCategoria(e.target.value)}
              className="h-11 rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
            >
              <option value="sola">Sola</option>
              <option value="palmilha">Palmilha</option>
              <option value="cabedal">Cabedal</option>
              <option value="aviamento">Aviamento</option>
            </select>
            <Input
              type="number"
              placeholder="Tamanho (ex.: 38)"
              value={stockTamanho}
              onChange={(e) => setStockTamanho(e.target.value)}
            />
            <Input
              type="number"
              step="0.01"
              placeholder="Saldo"
              value={stockSaldo}
              onChange={(e) => setStockSaldo(e.target.value)}
            />
            <Button
              size="sm"
              onClick={() => stockMutation.mutate()}
              disabled={!stockMaterial.trim() || stockMutation.isPending}
              className="h-11"
            >
              Salvar
            </Button>
          </div>
        )}

        {(stocksQuery.data ?? []).length === 0 ? (
          <p className="text-xs text-subtle">Nenhum saldo de insumo por tamanho lançado ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase text-subtle">
                  <th className="py-2 pr-3">Insumo</th>
                  <th className="py-2 px-3">Categoria</th>
                  <th className="py-2 px-3">Tamanho</th>
                  <th className="py-2 px-3 text-right">Saldo</th>
                  <th className="py-2 pl-3">Unidade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(stocksQuery.data ?? []).map((st) => (
                  <tr key={st.id}>
                    <td className="py-2 pr-3 font-semibold text-ink">{st.materialName}</td>
                    <td className="py-2 px-3 capitalize text-subtle">{st.categoria}</td>
                    <td className="py-2 px-3 font-bold text-ink">{st.tamanho ?? "Geral"}</td>
                    <td className="py-2 px-3 text-right font-extrabold text-ink">
                      {Number(st.saldo)}
                    </td>
                    <td className="py-2 pl-3 text-xs text-subtle">{st.unidade}</td>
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
// FORMULÁRIO NOVA BOM
// ============================================================================

export function BomFormView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const modelsQuery = useQuery({
    queryKey: ["fabrica", "modelos"],
    queryFn: () => listShoeModels(),
  });

  const [modelId, setModelId] = useState(searchParams?.get("modelId") || "");
  const [observacoes, setObservacoes] = useState("");
  const selectedModel = useMemo(
    () => (modelsQuery.data ?? []).find((m) => m.id === modelId),
    [modelsQuery.data, modelId],
  );
  const sizes = useMemo(() => buildGradeSizes(selectedModel), [selectedModel]);
  const [items, setItems] = useState<ShoeBomItem[]>(() => [makeEmptyBomItem(sizes)]);

  useEffect(() => {
    if (!modelId && (modelsQuery.data ?? []).length > 0) {
      setModelId(modelsQuery.data![0].id);
    }
  }, [modelsQuery.data, modelId]);

  const mutation = useMutation({
    mutationFn: () =>
      createBom({
        modelId,
        fichaVersao: selectedModel?.currentTechVersion ?? 1,
        observacoes: observacoes.trim() || null,
        items: items.map((it) => ({
          material: it.material.trim(),
          categoriaInsumo: it.categoriaInsumo,
          espessuraGramatura: it.espessuraGramatura || null,
          corPantone: it.corPantone || null,
          fornecedorId: it.fornecedorId || null,
          unidadeCanonica: it.unidadeCanonica,
          consumoPorParBase: Number(it.consumoPorParBase) || 0,
          consumoPorTamanhoJson: it.consumoPorTamanhoJson,
          perdaPct: Number(it.perdaPct) || 0,
          custoUnitario: Number(it.custoUnitario) || 0,
          materialSubstituto: it.materialSubstituto || null,
          equivalenciaInsumoJson: it.equivalenciaInsumoJson ?? null,
        })),
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "bom"] });
      notify({
        title: "BOM salva com sucesso",
        description: `Status da BOM: ${created.status}`,
        tone: "success",
      });
      router.push(`/fabrica/bom/${created.id}`);
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao criar BOM", description: err.message, tone: "error" });
    },
  });

  const hasInvalidPerda = items.some((it) => Number(it.perdaPct) < 0 || String(it.perdaPct) === "");
  const hasEmptyMaterial = items.some((it) => !it.material.trim());

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <Link
          href="/fabrica/bom"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para BOM por Grade
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
          Nova BOM por Grade
        </h1>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!modelId) {
            notify({ title: "Selecione um modelo", tone: "error" });
            return;
          }
          if (hasEmptyMaterial || hasInvalidPerda) {
            notify({
              title: "Revise os itens da BOM",
              description: "Todo material precisa de nome e % de perda informada.",
              tone: "error",
            });
            return;
          }
          mutation.mutate();
        }}
        className="space-y-5"
      >
        <Card className="p-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">Modelo *</label>
            <select
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
              required
            >
              <option value="">Selecione um modelo...</option>
              {(modelsQuery.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.nomeModelo} ({m.gradeInicio}–{m.gradeFim})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">Observações</label>
            <Input
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Ex.: BOM validada com piloto v1"
            />
          </div>
        </Card>

        <BomItemsEditor items={items} setItems={setItems} sizes={sizes} />

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button type="button" variant="outline" asChild>
            <Link href="/fabrica/bom">Cancelar</Link>
          </Button>
          <Button type="submit" disabled={mutation.isPending || hasEmptyMaterial || hasInvalidPerda}>
            <Save className="h-4 w-4" />
            {mutation.isPending ? "Salvando..." : "Salvar BOM"}
          </Button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// DETALHE / EDIÇÃO BOM + SIMULADOR DE COMPRA POR GRADE
// ============================================================================

export function BomDetailView({ id }: { id: string }) {
  const queryClient = useQueryClient();

  const bomQuery = useQuery({
    queryKey: ["fabrica", "bom", id],
    queryFn: () => getBom(id),
    enabled: Boolean(id),
  });

  const bom = bomQuery.data;
  const sizes = useMemo(() => buildGradeSizes(bom?.model), [bom?.model]);

  const [items, setItems] = useState<ShoeBomItem[]>([]);
  const [observacoes, setObservacoes] = useState("");
  const [simGrade, setSimGrade] = useState<Record<string, number>>({});
  const [calcResult, setCalcResult] = useState<BomCalculationResult | null>(null);

  useEffect(() => {
    if (bom) {
      setItems(bom.items ?? []);
      setObservacoes(bom.observacoes ?? "");
      const initialGrade: Record<string, number> = {};
      const gradeSizes = buildGradeSizes(bom.model);
      gradeSizes.forEach((s, idx) => {
        initialGrade[String(s)] = idx < 4 ? 3 : 3;
      });
      setSimGrade(initialGrade);
    }
  }, [bom]);

  const updateMutation = useMutation({
    mutationFn: () =>
      updateBom(id, {
        observacoes: observacoes.trim() || null,
        items: items.map((it) => ({
          material: it.material.trim(),
          categoriaInsumo: it.categoriaInsumo,
          espessuraGramatura: it.espessuraGramatura || null,
          corPantone: it.corPantone || null,
          fornecedorId: it.fornecedorId || null,
          unidadeCanonica: it.unidadeCanonica,
          consumoPorParBase: Number(it.consumoPorParBase) || 0,
          consumoPorTamanhoJson: it.consumoPorTamanhoJson,
          perdaPct: Number(it.perdaPct) || 0,
          custoUnitario: Number(it.custoUnitario) || 0,
          materialSubstituto: it.materialSubstituto || null,
          equivalenciaInsumoJson: it.equivalenciaInsumoJson ?? null,
        })),
      }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "bom", id] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "bom"] });
      notify({
        title: "BOM atualizada",
        description: `Status atual: ${updated.status}`,
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao atualizar BOM", description: err.message, tone: "error" });
    },
  });

  const calcMutation = useMutation({
    mutationFn: () => calculateBom(id, { qtdPorNumeracaoJson: simGrade }),
    onSuccess: (result) => {
      setCalcResult(result);
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao simular compra", description: err.message, tone: "error" });
    },
  });

  const totalSimPares = useMemo(
    () => Object.values(simGrade).reduce((acc, v) => acc + (Number(v) || 0), 0),
    [simGrade],
  );

  if (bomQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Carregando BOM...</div>;
  }

  if (bomQuery.isError || !bom) {
    return (
      <Card className="p-6">
        <p className="text-sm font-semibold text-red-700">
          {(bomQuery.error as Error)?.message || "BOM não encontrada."}
        </p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href="/fabrica/bom">Voltar</Link>
        </Button>
      </Card>
    );
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/fabrica/bom"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para BOM por Grade
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">
              BOM · {bom.model?.nomeModelo || bom.modeloNome || bom.modelId}
            </h1>
            <Badge variant={bom.status === "COMPLETA" ? "success" : "warning"}>
              {bom.status}
            </Badge>
          </div>
          <p className="text-xs text-subtle">Ficha Técnica v{bom.fichaVersao}</p>
        </div>

        <Button
          size="sm"
          onClick={() => updateMutation.mutate()}
          disabled={updateMutation.isPending}
        >
          <Save className="h-4 w-4" />
          {updateMutation.isPending ? "Salvando..." : "Salvar Alterações"}
        </Button>
      </div>

      {bom.status !== "COMPLETA" && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-bold">BOM INCOMPLETA</p>
            <p className="mt-0.5">
              Preencha consumo por tamanho, % de perda obrigatória e custo unitário em todos os materiais para marcar como COMPLETA.
            </p>
          </div>
        </div>
      )}

      <BomItemsEditor items={items} setItems={setItems} sizes={sizes} />

      {/* Simulador de Compra por Grade */}
      <Card id="simulador" className="min-w-0 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
              <Calculator className="h-5 w-5" />
              Simulador de Compra por Grade
            </h2>
            <p className="text-xs text-subtle">
              Informe a grade de pares (ex.: 24 pares) para ver o cálculo aberto com % de perda e custo teórico.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const preset: Record<string, number> = {};
                sizes.forEach((s, idx) => {
                  preset[String(s)] = idx < 4 ? 3 : 3;
                });
                const perSize = Math.max(1, Math.floor(24 / Math.max(1, sizes.length)));
                let remainder = 24 - perSize * sizes.length;
                sizes.forEach((s) => {
                  const extra = remainder > 0 ? 1 : 0;
                  if (remainder > 0) remainder -= 1;
                  preset[String(s)] = perSize + extra;
                });
                setSimGrade(preset);
              }}
            >
              Preset 24 pares
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => calcMutation.mutate()}
              disabled={calcMutation.isPending || totalSimPares <= 0}
            >
              <Calculator className="h-4 w-4" />
              {calcMutation.isPending ? "Calculando..." : `Calcular (${totalSimPares} pares)`}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
          {sizes.map((size) => (
            <div key={size} className="rounded-xl border border-line bg-muted/20 p-2 text-center">
              <label className="block text-[11px] font-extrabold text-subtle">Tam {size}</label>
              <Input
                type="number"
                min="0"
                value={simGrade[String(size)] ?? 0}
                onChange={(e) =>
                  setSimGrade((prev) => ({
                    ...prev,
                    [String(size)]: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="mt-1 h-9 text-center text-sm font-bold"
              />
            </div>
          ))}
        </div>

        {calcResult && (
          <div className="space-y-3 pt-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-muted/30 p-3">
                <p className="text-xs font-bold uppercase text-subtle">Total de Pares</p>
                <p className="text-xl font-extrabold text-ink">{calcResult.totalPares} pares</p>
              </div>
              <div className="rounded-xl border border-line bg-muted/30 p-3">
                <p className="text-xs font-bold uppercase text-subtle">Custo Teórico Total</p>
                <p className="text-xl font-extrabold text-ink">
                  {formatCurrency(calcResult.custoTotalTeorico)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-muted/30 p-3">
                <p className="text-xs font-bold uppercase text-subtle">Custo Médio / Par</p>
                <p className="text-xl font-extrabold text-emerald-700">
                  {formatCurrency(calcResult.custoMedioPorPar)}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs font-bold uppercase text-subtle">
                    <th className="py-2.5 pr-3">Material</th>
                    <th className="py-2.5 px-3">Categoria</th>
                    <th className="py-2.5 px-3">Cálculo Aberto (Líquido + Perda = Total)</th>
                    <th className="py-2.5 px-3 text-right">Custo Unit.</th>
                    <th className="py-2.5 pl-3 text-right">Custo Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {calcResult.itens.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 pr-3 font-bold text-ink">{row.material}</td>
                      <td className="py-2.5 px-3 capitalize text-xs text-subtle">
                        {row.categoriaInsumo}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs font-semibold text-ink">
                        {row.formulaTexto ||
                          `${formatQty(row.consumoLiquido)} ${row.unidadeCanonica} + ${row.perdaPct}% = ${formatQty(row.consumoComPerda)} ${row.unidadeCanonica}`}
                      </td>
                      <td className="py-2.5 px-3 text-right text-subtle">
                        {formatCurrency(row.custoUnitario)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-bold text-ink">
                        {formatCurrency(row.custoTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

// ============================================================================
// SUBCOMPONENTE: EDITOR DE MATERIAIS DA BOM
// ============================================================================

function BomItemsEditor({
  items,
  setItems,
  sizes,
}: {
  items: ShoeBomItem[];
  setItems: React.Dispatch<React.SetStateAction<ShoeBomItem[]>>;
  sizes: number[];
}) {
  const updateItem = (idx: number, patch: Partial<ShoeBomItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  return (
    <Card className="min-w-0 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <h2 className="text-base font-extrabold text-ink">
          Materiais &amp; Consumo por Tamanho ({items.length})
        </h2>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setItems((prev) => [...prev, makeEmptyBomItem(sizes)])}
        >
          <Plus className="h-4 w-4" />
          Adicionar Material
        </Button>
      </div>

      <div className="space-y-4">
        {items.map((item, idx) => (
          <div key={idx} className="rounded-xl border border-line bg-muted/20 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase text-subtle">
                Material #{idx + 1}
              </span>
              {items.length > 1 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                >
                  <Trash2 className="h-4 w-4 text-red-600" />
                  Remover
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-bold text-subtle">Material *</label>
                <Input
                  value={item.material}
                  onChange={(e) => updateItem(idx, { material: e.target.value })}
                  placeholder="Ex.: Couro Nobuck 1.8mm"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-subtle">Categoria</label>
                <select
                  value={item.categoriaInsumo}
                  onChange={(e) => updateItem(idx, { categoriaInsumo: e.target.value })}
                  className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
                >
                  {CATEGORIAS_INSUMO.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-subtle">Unidade Canônica</label>
                <select
                  value={item.unidadeCanonica}
                  onChange={(e) => updateItem(idx, { unidadeCanonica: e.target.value })}
                  className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
                >
                  {UNIDADES_CANONICAS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-subtle">% Perda Obrigatória *</label>
                <Input
                  type="number"
                  step="0.5"
                  min="0"
                  value={item.perdaPct}
                  onChange={(e) => updateItem(idx, { perdaPct: Number(e.target.value) })}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-subtle">Consumo Base / Par</label>
                <Input
                  type="number"
                  step="0.001"
                  min="0"
                  value={item.consumoPorParBase}
                  onChange={(e) => {
                    const base = Number(e.target.value) || 0;
                    const nextMap = { ...(item.consumoPorTamanhoJson || {}) };
                    sizes.forEach((s) => {
                      if (!nextMap[String(s)]) nextMap[String(s)] = base;
                    });
                    updateItem(idx, { consumoPorParBase: base, consumoPorTamanhoJson: nextMap });
                  }}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-subtle">Custo Unitário (R$)</label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={item.custoUnitario}
                  onChange={(e) => updateItem(idx, { custoUnitario: Number(e.target.value) })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-subtle">Espessura / Gramatura</label>
                <Input
                  value={item.espessuraGramatura ?? ""}
                  onChange={(e) => updateItem(idx, { espessuraGramatura: e.target.value })}
                  placeholder="Ex.: 1.8mm / 320g"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-subtle">Material Substituto</label>
                <Input
                  value={item.materialSubstituto ?? ""}
                  onChange={(e) => updateItem(idx, { materialSubstituto: e.target.value })}
                  placeholder="Opcional"
                />
              </div>
            </div>

            {/* Consumo por tamanho */}
            <div className="pt-1">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase text-subtle">
                  Consumo por Tamanho ({item.unidadeCanonica})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const filled: Record<string, number> = {};
                    sizes.forEach((s) => {
                      filled[String(s)] = Number(item.consumoPorParBase) || 0;
                    });
                    updateItem(idx, { consumoPorTamanhoJson: filled });
                  }}
                  className="text-xs font-bold text-indigo-700 hover:underline"
                >
                  Replicar consumo base para toda grade
                </button>
              </div>
              <div className="overflow-x-auto">
                <div className="flex gap-2 pb-1">
                  {sizes.map((s) => (
                    <div key={s} className="w-20 shrink-0 rounded-lg border border-line bg-white p-1.5 text-center">
                      <span className="block text-[10px] font-bold text-subtle">Tam {s}</span>
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        value={item.consumoPorTamanhoJson?.[String(s)] ?? item.consumoPorParBase ?? 0}
                        onChange={(e) =>
                          updateItem(idx, {
                            consumoPorTamanhoJson: {
                              ...(item.consumoPorTamanhoJson || {}),
                              [String(s)]: Number(e.target.value) || 0,
                            },
                          })
                        }
                        className="mt-1 w-full rounded border border-line px-1 py-0.5 text-center text-xs font-bold text-ink"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
