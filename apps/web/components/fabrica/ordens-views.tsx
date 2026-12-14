"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Scissors,
  Search,
  ShoppingCart,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import {
  confirmOrderSequence,
  createProductionOrder,
  getCostingDetail,
  getGradeFuradaAlerts,
  getProductionOrder,
  listProductionOrders,
  listShoeModels,
  releaseCutting,
  type BlockedSizeItem,
  type ReleaseCuttingResponse,
  type ShoeModel,
  type ShoeProductionOrder,
} from "@/lib/services/fabrica-service";
import { formatCurrency, formatDate } from "@/lib/utils";

function statusVariant(status: string): "success" | "warning" | "info" | "danger" | "neutral" {
  const s = status.toLowerCase();
  if (s.includes("conclu") || s.includes("exped")) return "success";
  if (s.includes("bloq")) return "danger";
  if (s.includes("corte") || s.includes("banca") || s.includes("mont") || s.includes("acab"))
    return "info";
  if (s.includes("prog")) return "warning";
  return "neutral";
}

// ============================================================================
// LISTA DE ORDENS / TALÕES
// ============================================================================

export function OrdensListView() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("TODOS");

  const ordersQuery = useQuery({
    queryKey: ["fabrica", "ordens", statusFilter],
    queryFn: () =>
      listProductionOrders(statusFilter !== "TODOS" ? { statusPcp: statusFilter } : undefined),
  });

  const filtered = useMemo(() => {
    const list = ordersQuery.data ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter((o) =>
      [o.talaoNumero, o.modeloNomeSnapshot, o.corSnapshot, o.cicloPbc, o.pedidoId]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [ordersQuery.data, search]);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <FileText className="h-4 w-4" />
            <span>Fábrica de Calçado · Chão de Fábrica</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Ordens de Produção &amp; Talões
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Emissão de talões com ficha congelada, QR por kit, liberação de corte por tamanho e contadores por etapa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => ordersQuery.refetch()}
            disabled={ordersQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${ordersQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button asChild size="sm">
            <Link href="/fabrica/ordens/novo">
              <Plus className="h-4 w-4" />
              Nova Ordem / Talão
            </Link>
          </Button>
        </div>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por talão (TAL-2026-001), modelo, cor ou ciclo..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["TODOS", "Programado", "Em Corte", "Na Banca", "Em Montagem", "Concluído"].map((st) => (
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
        </div>

        {ordersQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-subtle">Carregando ordens...</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-semibold text-ink">Nenhuma ordem de produção encontrada.</p>
            <Button asChild size="sm" className="mt-3">
              <Link href="/fabrica/ordens/novo">
                <Plus className="h-4 w-4" />
                Criar primeiro Talão
              </Link>
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Talão</th>
                  <th className="py-3 px-3">Modelo / Cor</th>
                  <th className="py-3 px-3 text-right">Total Pares</th>
                  <th className="py-3 px-3">Progresso (C / B / M / A / E)</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((op: ShoeProductionOrder) => (
                  <tr key={op.id} className="hover:bg-muted/40">
                    <td className="py-3 pr-3">
                      <Link
                        href={`/fabrica/ordens/${op.id}`}
                        className="font-extrabold text-ink hover:underline"
                      >
                        {op.talaoNumero}
                      </Link>
                      <p className="text-xs text-subtle">
                        {op.cicloPbc ? `Ciclo ${op.cicloPbc}` : formatDate(op.createdAt)}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-semibold text-ink">{op.modeloNomeSnapshot}</p>
                      <p className="text-xs text-subtle">
                        {op.corSnapshot} · Ficha v{op.fichaVersaoCongelada}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-extrabold text-ink">
                      {op.qtdTotalPares}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-ink">
                      {op.cortados} / {op.naBanca} / {op.montados} / {op.acabados} / {op.expedidos}
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant={statusVariant(op.statusPcp)}>{op.statusPcp}</Badge>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="flex justify-end">
                        <TabelaAcoes
                          viewHref={`/fabrica/ordens/${op.id}`}
                          viewTitle="Ver Talão"
                          extraActions={[
                            {
                              label: "Apontar QR",
                              href: `/fabrica/apontamento?talaoId=${op.id}`,
                              icon: QrCode,
                            },
                            {
                              label: "Enviar para Banca",
                              href: `/fabrica/banca/remessas/novo?talaoId=${op.id}`,
                              icon: Truck,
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
        )}
      </Card>
    </div>
  );
}

// ============================================================================
// FORMULÁRIO NOVA ORDEM / TALÃO
// ============================================================================

export function OrdemFormView() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const modelsQuery = useQuery({
    queryKey: ["fabrica", "modelos"],
    queryFn: () => listShoeModels(),
  });

  const [modelId, setModelId] = useState("");
  const [cicloPbc, setCicloPbc] = useState("SEM-2026-W50");
  const [pedidoId, setPedidoId] = useState("");
  const [qtdTotalPares, setQtdTotalPares] = useState("24");
  const [grade, setGrade] = useState<Record<string, number>>({});
  const [quantidadeFormas, setQuantidadeFormas] = useState("12");
  const [dataPrevistaEntrega, setDataPrevistaEntrega] = useState("");
  const [talaoAuxiliarAviamento, setTalaoAuxiliarAviamento] = useState("");
  const [excecaoGradeMinima, setExcecaoGradeMinima] = useState(false);
  const [excecaoAprovador, setExcecaoAprovador] = useState("");
  const [excecaoMotivo, setExcecaoMotivo] = useState("");

  useEffect(() => {
    if (!modelId && (modelsQuery.data ?? []).length > 0) {
      setModelId(modelsQuery.data![0].id);
    }
  }, [modelsQuery.data, modelId]);

  const selectedModel: ShoeModel | undefined = useMemo(
    () => (modelsQuery.data ?? []).find((m) => m.id === modelId),
    [modelsQuery.data, modelId],
  );

  const gradeFuradaQuery = useQuery({
    queryKey: ["fabrica", "estoque", "grade-furada", modelId],
    queryFn: () => getGradeFuradaAlerts({ modeloId: modelId }),
    enabled: Boolean(modelId),
    retry: false,
  });

  const modelGradeFurada = useMemo(() => {
    const list = gradeFuradaQuery.data?.modelos ?? [];
    return list.find((m) => m.modelId === modelId) ?? list[0] ?? null;
  }, [gradeFuradaQuery.data, modelId]);

  const sizes = useMemo(() => {
    const start = selectedModel?.gradeInicio ?? 37;
    const end = selectedModel?.gradeFim ?? 44;
    const arr: number[] = [];
    for (let s = start; s <= end; s += 1) arr.push(s);
    return arr;
  }, [selectedModel]);

  useEffect(() => {
    if (sizes.length === 0) return;
    const next: Record<string, number> = {};
    sizes.forEach((s) => {
      next[String(s)] = 3;
    });
    setGrade(next);
    setQtdTotalPares(String(sizes.length * 3));
  }, [modelId, sizes.length]);

  const somaGrade = useMemo(
    () => Object.values(grade).reduce((acc, n) => acc + (Number(n) || 0), 0),
    [grade],
  );

  const totalInformado = Number(qtdTotalPares) || 0;
  const somaDivergente = somaGrade !== totalInformado;
  const abaixoMinimo = somaGrade < 12;

  const validationError = useMemo(() => {
    if (!modelId) return "Selecione um modelo.";
    if (somaGrade <= 0) return "Informe a quantidade de pares por numeração.";
    if (somaDivergente) {
      return `A soma da grade (${somaGrade} pares) deve ser igual ao total informado (${totalInformado} pares).`;
    }
    if (abaixoMinimo && !excecaoGradeMinima) {
      return "Grade mínima padrão é 12 pares. Marque a exceção com aprovador e motivo para prosseguir.";
    }
    if (abaixoMinimo && excecaoGradeMinima && (!excecaoAprovador.trim() || !excecaoMotivo.trim())) {
      return "Para exceção abaixo de 12 pares, informe o aprovador e o motivo.";
    }
    return null;
  }, [modelId, somaGrade, somaDivergente, totalInformado, abaixoMinimo, excecaoGradeMinima, excecaoAprovador, excecaoMotivo]);

  const mutation = useMutation({
    mutationFn: () =>
      createProductionOrder({
        modelId,
        cicloPbc: cicloPbc.trim() || null,
        pedidoId: pedidoId.trim() || null,
        qtdTotalPares: somaGrade,
        qtdPorNumeracaoJson: grade,
        quantidadeFormas: Number(quantidadeFormas) || 0,
        dataPrevistaEntrega: dataPrevistaEntrega || null,
        talaoAuxiliarAviamento: talaoAuxiliarAviamento.trim() || null,
        excecaoGradeMinima: abaixoMinimo && excecaoGradeMinima,
        excecaoAprovador: abaixoMinimo && excecaoGradeMinima ? excecaoAprovador.trim() : null,
        excecaoMotivo: abaixoMinimo && excecaoGradeMinima ? excecaoMotivo.trim() : null,
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "ordens"] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "pcp"] });
      notify({
        title: `Talão ${created.talaoNumero} criado`,
        description: `Ficha v${created.fichaVersaoCongelada} congelada e QR codes por kit gerados.`,
        tone: "success",
      });
      router.push(`/fabrica/ordens/${created.id}`);
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao criar ordem", description: err.message, tone: "error" });
    },
  });

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <Link
          href="/fabrica/ordens"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para Ordens / Talões
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
          Nova Ordem de Produção / Talão
        </h1>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (validationError) {
            notify({ title: "Validação da OP", description: validationError, tone: "error" });
            return;
          }
          mutation.mutate();
        }}
        className="space-y-5"
      >
        <Card className="p-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2 lg:col-span-1">
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">Modelo *</label>
            <select
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
              required
            >
              <option value="">Selecione...</option>
              {(modelsQuery.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.nomeModelo} ({m.corNome})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">Ciclo PBC</label>
            <Input
              value={cicloPbc}
              onChange={(e) => setCicloPbc(e.target.value)}
              placeholder="Ex.: SEM-2026-W50"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">Pedido (opcional)</label>
            <Input
              value={pedidoId}
              onChange={(e) => setPedidoId(e.target.value)}
              placeholder="Ex.: PED-1042"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">Total de Pares *</label>
            <Input
              type="number"
              min="1"
              value={qtdTotalPares}
              onChange={(e) => setQtdTotalPares(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">Qtd. Formas Alocadas</label>
            <Input
              type="number"
              min="0"
              value={quantidadeFormas}
              onChange={(e) => setQuantidadeFormas(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">Entrega Prevista</label>
            <Input
              type="date"
              value={dataPrevistaEntrega}
              onChange={(e) => setDataPrevistaEntrega(e.target.value)}
            />
          </div>
        </Card>

        {gradeFuradaQuery.data?.alerta && modelGradeFurada && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <div>
              <p className="font-extrabold text-red-800">
                Alerta &quot;Grade Furada&quot; em Estoque — {modelGradeFurada.nomeModelo} ({modelGradeFurada.corNome})
              </p>
              <p className="mt-0.5">
                Numerações zeradas (buracos):{" "}
                <strong>{(modelGradeFurada.buracos ?? []).join(", ") || "—"}</strong>. Considere priorizar esses tamanhos na grade desta ordem.
              </p>
            </div>
          </div>
        )}

        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-ink">Grade por Numeração</h2>
              <p className="text-xs text-subtle">
                A soma das numerações deve bater exatamente com o Total de Pares ({totalInformado}).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={somaDivergente ? "danger" : "success"}>
                Soma: {somaGrade} / {totalInformado} pares
              </Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setQtdTotalPares(String(somaGrade))}
              >
                Igualar Total à Soma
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
                  value={grade[String(size)] ?? 0}
                  onChange={(e) =>
                    setGrade((prev) => ({
                      ...prev,
                      [String(size)]: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="mt-1 h-9 text-center font-bold"
                />
              </div>
            ))}
          </div>

          {abaixoMinimo && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3 text-xs text-amber-900">
              <div className="flex items-center gap-2 font-extrabold">
                <AlertTriangle className="h-4 w-4" />
                Grade abaixo do mínimo padrão (12 pares)
              </div>
              <label className="flex cursor-pointer items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={excecaoGradeMinima}
                  onChange={(e) => setExcecaoGradeMinima(e.target.checked)}
                />
                Autorizar exceção de grade mínima (&lt; 12 pares)
              </label>
              {excecaoGradeMinima && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    value={excecaoAprovador}
                    onChange={(e) => setExcecaoAprovador(e.target.value)}
                    placeholder="Nome do aprovador *"
                  />
                  <Input
                    value={excecaoMotivo}
                    onChange={(e) => setExcecaoMotivo(e.target.value)}
                    placeholder="Motivo da exceção (ex.: reposição urgente) *"
                  />
                </div>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">
              Talão Auxiliar de Aviamentos / Observações
            </label>
            <Input
              value={talaoAuxiliarAviamento}
              onChange={(e) => setTalaoAuxiliarAviamento(e.target.value)}
              placeholder="Ex.: Cadarço 120cm preto + ilhós níquel"
            />
          </div>
        </Card>

        {validationError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-semibold text-red-700">
            {validationError}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="outline" asChild>
            <Link href="/fabrica/ordens">Cancelar</Link>
          </Button>
          <Button type="submit" disabled={mutation.isPending || Boolean(validationError)}>
            {mutation.isPending ? "Emitindo Talão..." : "Emitir Ordem / Talão"}
          </Button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// DETALHE DO TALÃO (CONTADORES, QR KITS, LIBERAR CORTE, IMPRIMIR)
// ============================================================================

export function OrdemDetailView({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const [cuttingResult, setCuttingResult] = useState<ReleaseCuttingResponse | null>(null);

  const orderQuery = useQuery({
    queryKey: ["fabrica", "ordens", id],
    queryFn: () => getProductionOrder(id),
    enabled: Boolean(id),
  });

  const costingQuery = useQuery({
    queryKey: ["fabrica", "custeio", "detail", id],
    queryFn: () => getCostingDetail(id),
    enabled: Boolean(id),
    retry: false,
  });

  const confirmSeqMutation = useMutation({
    mutationFn: () => confirmOrderSequence(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "ordens", id] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "pcp"] });
      notify({ title: "Sequenciamento confirmado", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao confirmar", description: err.message, tone: "error" });
    },
  });

  const releaseMutation = useMutation({
    mutationFn: () => releaseCutting(id),
    onSuccess: (res) => {
      setCuttingResult(res);
      queryClient.invalidateQueries({ queryKey: ["fabrica", "ordens", id] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "pcp"] });
      notify({
        title: "Verificação de corte concluída",
        description:
          res.tamanhosBloqueados.length > 0
            ? `${res.tamanhosLiberados.length} tamanho(s) liberado(s) e ${res.tamanhosBloqueados.length} bloqueado(s).`
            : "Todos os tamanhos foram liberados para corte!",
        tone: res.tamanhosBloqueados.length > 0 ? "info" : "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao liberar corte", description: err.message, tone: "error" });
    },
  });

  const order = orderQuery.data;

  if (orderQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Carregando talão...</div>;
  }

  if (orderQuery.isError || !order) {
    return (
      <Card className="p-6">
        <p className="text-sm font-semibold text-red-700">
          {(orderQuery.error as Error)?.message || "Talão não encontrado."}
        </p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href="/fabrica/ordens">Voltar</Link>
        </Button>
      </Card>
    );
  }

  const hasPhoto = Boolean(order.fotoModeloSnapshot);
  const blockedSizes: BlockedSizeItem[] =
    cuttingResult?.tamanhosBloqueados ??
    (Array.isArray(order.corteBloqueadoTamanhos) ? order.corteBloqueadoTamanhos : []);
  const releasedSizes: number[] =
    cuttingResult?.tamanhosLiberados ??
    (Array.isArray(order.corteLiberadoTamanhos) ? order.corteLiberadoTamanhos : []);

  const counters = [
    { label: "Cortados", value: order.cortados, color: "text-ink" },
    { label: "Na Banca", value: order.naBanca, color: "text-indigo-700" },
    { label: "Retornados", value: order.retornados, color: "text-blue-700" },
    { label: "Montados", value: order.montados, color: "text-amber-700" },
    { label: "Acabados", value: order.acabados, color: "text-emerald-700" },
    { label: "Expedidos", value: order.expedidos, color: "text-emerald-800" },
  ];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/fabrica/ordens"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Ordens / Talões
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">
              {order.talaoNumero}
            </h1>
            <Badge variant={statusVariant(order.statusPcp)}>{order.statusPcp}</Badge>
            <Badge variant="dark">Ficha v{order.fichaVersaoCongelada} congelada</Badge>
          </div>
          <p className="mt-1 text-sm text-subtle">
            {order.modeloNomeSnapshot} · {order.corSnapshot} · {order.qtdTotalPares} pares
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!order.sequenciaConfirmada && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => confirmSeqMutation.mutate()}
              disabled={confirmSeqMutation.isPending}
            >
              <CheckCircle2 className="h-4 w-4" />
              Confirmar Sequenciamento
            </Button>
          )}
          <Button
            size="sm"
            variant="lime"
            onClick={() => releaseMutation.mutate()}
            disabled={releaseMutation.isPending}
          >
            <Scissors className="h-4 w-4" />
            {releaseMutation.isPending ? "Verificando..." : "Liberar Corte"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!hasPhoto}
            title={
              hasPhoto
                ? "Imprimir Talão com foto Golden Sample"
                : "Impressão bloqueada: modelo sem foto Golden Sample"
            }
            onClick={() => window.print()}
          >
            <Printer className="h-4 w-4" />
            Imprimir Talão
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href={`/fabrica/qualidade/novo?talaoId=${order.id}`}>
              <ClipboardCheck className="h-4 w-4" />
              Nova Inspeção
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link href={`/fabrica/banca/remessas/novo?talaoId=${order.id}`}>
              <Truck className="h-4 w-4" />
              Enviar para Banca
            </Link>
          </Button>
        </div>
      </div>

      {!hasPhoto && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-extrabold">Impressão de Talão Desabilitada</p>
            <p className="mt-0.5">
              Este talão não possui foto Golden Sample congelada. Cadastre a foto no modelo antes de imprimir.
            </p>
          </div>
        </div>
      )}

      {/* Contadores numéricos por etapa */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {counters.map((c) => (
          <Card key={c.label} className="p-4 text-center">
            <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">{c.label}</p>
            <p className={`mt-1 text-2xl font-extrabold ${c.color}`}>{c.value}</p>
            <p className="text-[11px] text-subtle">de {order.qtdTotalPares}</p>
          </Card>
        ))}
      </div>

      {/* Card Resumo Custeio Real por Par */}
      {(() => {
        const c = costingQuery.data?.costing;
        const teoricoPar =
          c !== undefined
            ? Number(c.custoTeoricoPar ?? 0)
            : order.qtdTotalPares > 0
              ? Number(order.custoTeoricoTotal || 0) / order.qtdTotalPares
              : 0;
        const realPar = c !== undefined ? Number(c.custoRealPar ?? 0) : null;
        const desvioPct = c !== undefined ? Number(c.desvioPct ?? 0) : null;
        const overrun = Boolean(c?.alertaEstouro) || (desvioPct !== null && desvioPct > 10);

        return (
          <Card
            className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${
              overrun ? "border-red-300 bg-red-50/50" : ""
            }`}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
                <Calculator className="h-4 w-4" />
                <span>Custeio Real por Par</span>
                {overrun && <Badge variant="danger">Estouro &gt; 10%</Badge>}
              </div>
              <p className="mt-1 text-sm font-extrabold text-ink">
                Custo Teórico {formatCurrency(teoricoPar)} | Custo Real{" "}
                {realPar !== null ? formatCurrency(realPar) : "Pendente"} | Desvio{" "}
                {desvioPct !== null
                  ? `${desvioPct > 0 ? "+" : ""}${desvioPct.toFixed(1)}%`
                  : "—"}
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href={`/fabrica/custeio/${order.id}`}>
                <Calculator className="h-4 w-4" />
                Ver Custeio Detalhado
              </Link>
            </Button>
          </Card>
        );
      })()}

      {/* Resultado da Liberação de Corte */}
      {(releasedSizes.length > 0 || blockedSizes.length > 0) && (
        <Card className="p-5 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Scissors className="h-4 w-4" />
            Status da Liberação de Corte por Tamanho
          </h2>

          {releasedSizes.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-bold uppercase text-emerald-700">
                Tamanhos Liberados ({releasedSizes.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {releasedSizes.map((s) => (
                  <Badge key={s} variant="success">
                    Tam {s} · Liberado
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {blockedSizes.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase text-red-700">
                  Tamanhos Bloqueados por Falta de Insumo ({blockedSizes.length})
                </p>
                <Button asChild size="sm" variant="danger">
                  <Link href="/purchases">
                    <ShoppingCart className="h-4 w-4" />
                    Gerar compra
                  </Link>
                </Button>
              </div>
              <div className="space-y-1.5">
                {blockedSizes.map((b, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800"
                  >
                    <span>
                      {b.motivo ||
                        `Falta ${b.categoria || "sola"} ${b.tamanho}: precisa ${b.precisa ?? "?"}, tem ${b.tem ?? 0}`}
                    </span>
                    <Badge variant="danger">Tam {b.tamanho}</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Dados do Talão + Foto */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2 space-y-4">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-subtle">
            Grade &amp; Metadados do Talão
          </h2>
          <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-subtle">Ciclo PBC</p>
              <p className="font-bold text-ink">{order.cicloPbc || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-subtle">Formas</p>
              <p className="font-bold text-ink">{order.quantidadeFormas}</p>
            </div>
            <div>
              <p className="text-xs text-subtle">Entrega Prev.</p>
              <p className="font-bold text-ink">
                {order.dataPrevistaEntrega ? formatDate(order.dataPrevistaEntrega) : "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-subtle">Custo Teórico</p>
              <p className="font-bold text-ink">
                {formatCurrency(Number(order.custoTeoricoTotal || 0))}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-bold uppercase text-subtle">Grade por Numeração</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(order.qtdPorNumeracaoJson || {}).map(([tam, qtd]) => (
                <div
                  key={tam}
                  className="rounded-xl border border-line bg-muted/30 px-3 py-2 text-center"
                >
                  <p className="text-[10px] font-bold text-subtle">Tam {tam}</p>
                  <p className="text-sm font-extrabold text-ink">{qtd}p</p>
                </div>
              ))}
            </div>
          </div>
        </Card>

        <Card className="flex flex-col items-center justify-center p-5 text-center">
          <p className="mb-2 text-xs font-bold uppercase text-subtle">Foto Congelada no Talão</p>
          {order.fotoModeloSnapshot ? (
            <img
              src={order.fotoModeloSnapshot}
              alt={order.modeloNomeSnapshot}
              className="max-h-40 w-full rounded-xl border border-line object-contain"
            />
          ) : (
            <p className="text-xs text-amber-700">Sem foto Golden Sample</p>
          )}
        </Card>
      </div>

      {/* QR por Kit */}
      <Card className="min-w-0 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <QrCode className="h-4 w-4" />
            QR Codes por Kit ({(order.qrKitsJson ?? []).length})
          </h2>
          <Button asChild size="sm" variant="outline">
            <Link href={`/fabrica/apontamento?talaoId=${order.id}`}>
              <QrCode className="h-4 w-4" />
              Ir para Apontamento (QR)
            </Link>
          </Button>
        </div>

        {(order.qrKitsJson ?? []).length === 0 ? (
          <p className="text-xs text-subtle">Nenhum QR de kit gerado.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {(order.qrKitsJson ?? []).map((kit, idx) => (
              <div
                key={kit.qrCode || idx}
                className="rounded-xl border border-line bg-muted/20 p-3 text-xs"
              >
                <p className="font-mono font-extrabold text-ink break-all">{kit.qrCode}</p>
                <p className="mt-1 text-subtle">
                  Tam <strong>{kit.tamanho}</strong> · <strong>{kit.pares}</strong> pares
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
