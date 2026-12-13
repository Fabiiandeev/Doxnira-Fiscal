"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  Factory,
  Filter,
  Handshake,
  Layers,
  Package,
  RefreshCw,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useCompanyContext } from "@/components/providers/company-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  getFactoryDashboard,
  type FactoryDashboardPeriodo,
} from "@/lib/services/fabrica-fase4-service";
import { cn, formatCurrency } from "@/lib/utils";

const PERIOD_OPTIONS: Array<{ value: FactoryDashboardPeriodo; label: string }> = [
  { value: "hoje", label: "Hoje" },
  { value: "7d", label: "7 dias" },
  { value: "30d", label: "30 dias" },
  { value: "mes_atual", label: "Mês atual" },
  { value: "custom", label: "Personalizado" },
];

function formatNumber(value?: number | null) {
  return Number(value || 0).toLocaleString("pt-BR");
}

function formatPct(value?: number | null, digits = 1) {
  return `${Number(value || 0).toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`;
}

function clampPct(value?: number | null) {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

export function DashboardFabricaView() {
  const { activeCompany } = useCompanyContext();
  const [periodo, setPeriodo] = useState<FactoryDashboardPeriodo>("30d");
  const [modeloId, setModeloId] = useState("");
  const [cor, setCor] = useState("");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");

  const dashboardQuery = useQuery({
    queryKey: [
      "fabrica",
      "dashboard",
      activeCompany?.id ?? "",
      periodo,
      modeloId,
      cor,
      periodo === "custom" ? inicio : "",
      periodo === "custom" ? fim : "",
    ],
    queryFn: () =>
      getFactoryDashboard(
        {
          periodo,
          modeloId: modeloId || undefined,
          cor: cor || undefined,
          inicio: periodo === "custom" ? inicio || undefined : undefined,
          fim: periodo === "custom" ? fim || undefined : undefined,
        },
        activeCompany?.id,
      ),
    enabled: Boolean(activeCompany?.id),
  });

  const data = dashboardQuery.data;
  const filtros = data?.filtros;
  const cards = data?.cards;

  const producao = cards?.producao ?? {
    programado_pares: 0,
    produzido_pares: 0,
    a_produzir_pares: 0,
    pct_conclusao: 0,
    ops_ativas: 0,
    ops_atrasadas: 0,
    variacao_pct: 0,
  };

  const estoque = cards?.estoque ?? {
    total_pares_estoque: 0,
    total_pares_reservado: 0,
    total_pares_disponivel: 0,
    modelos_com_grade_furada: 0,
    lista_grade_furada: [],
  };

  const qualidade = cards?.qualidade ?? {
    total_inspecoes: 0,
    aprovados: 0,
    retrabalho: 0,
    segunda_linha: 0,
    sucata: 0,
    pct_aprovacao: 0,
    pct_retrabalho: 0,
    defeito_mais_comum: null,
  };

  const custeio = cards?.custeio ?? {
    custo_teorico_medio_par: 0,
    custo_real_medio_par: 0,
    desvio_medio_pct: 0,
    total_alertas_estouro: 0,
    lote_com_maior_desvio: null,
  };

  const vendasRep = cards?.vendas_representante ?? {
    pedidos_rep_total: 0,
    pares_vendidos_rep: 0,
    valor_vendido_rep: 0,
    ticket_medio_par: 0,
    top_representante: null,
    top3: [],
  };

  const marketplace = cards?.marketplace ?? {
    pedidos_marketplace_total: 0,
    pares_vendidos_mkt: 0,
    valor_vendido_mkt: 0,
    por_canal: {},
    devolucoes_pares: 0,
    pct_devolucao: 0,
    top3: [],
  };

  const financeiro = cards?.financeiro_fabrica ?? {
    a_receber_fabrica: 0,
    vencido_fabrica: 0,
    a_pagar_banca: 0,
    custo_producao_total_periodo: 0,
    margem_estimada: 0,
    aviso: null,
  };

  const desvioEstourado = Number(custeio.desvio_medio_pct || 0) > 10;
  const gradeFuradaAlerta = Number(estoque.modelos_com_grade_furada || 0) > 0;
  const opsAtrasadasAlerta = Number(producao.ops_atrasadas || 0) > 0;
  const qualidadeBoa = Number(qualidade.pct_aprovacao || 0) >= 95 || qualidade.total_inspecoes === 0;
  const devolucaoAlta = Number(marketplace.pct_devolucao || 0) > 5;
  const margemPositiva = Number(financeiro.margem_estimada || 0) >= 0;

  return (
    <div className="min-w-0 space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <Factory className="h-4 w-4 shrink-0" />
            <span className="truncate">Fábrica de Calçado · Visão Consolidada</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Dashboard Fábrica
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Produção, estoque por par, qualidade AQL, custeio real, representantes, marketplaces e financeiro em um único painel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => dashboardQuery.refetch()}
            disabled={dashboardQuery.isFetching}
          >
            <RefreshCw className={cn("h-4 w-4", dashboardQuery.isFetching && "animate-spin")} />
            Atualizar
          </Button>
        </div>
      </div>

      {/* Barra de Filtros */}
      <Card className="p-4">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <Filter className="h-3.5 w-3.5" />
            <span>Filtros do Painel</span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            {/* Período */}
            <div className="min-w-0 space-y-1">
              <label htmlFor="dash-periodo" className="block text-[11px] font-bold text-subtle">
                Período
              </label>
              <select
                id="dash-periodo"
                value={periodo}
                onChange={(e) => setPeriodo(e.target.value as FactoryDashboardPeriodo)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-ink/15"
              >
                {PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Modelo */}
            <div className="min-w-0 space-y-1">
              <label htmlFor="dash-modelo" className="block text-[11px] font-bold text-subtle">
                Modelo
              </label>
              <select
                id="dash-modelo"
                value={modeloId}
                onChange={(e) => setModeloId(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-ink/15"
              >
                <option value="">Todos os modelos</option>
                {(filtros?.modelosDisponiveis ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nomeModelo}
                    {m.corNome ? ` · ${m.corNome}` : ""}
                  </option>
                ))}
              </select>
            </div>

            {/* Cor */}
            <div className="min-w-0 space-y-1">
              <label htmlFor="dash-cor" className="block text-[11px] font-bold text-subtle">
                Cor
              </label>
              <select
                id="dash-cor"
                value={cor}
                onChange={(e) => setCor(e.target.value)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-ink/15"
              >
                <option value="">Todas as cores</option>
                {(filtros?.coresDisponiveis ?? []).map((corOpt) => (
                  <option key={corOpt} value={corOpt}>
                    {corOpt}
                  </option>
                ))}
              </select>
            </div>

            {/* Datas personalizadas */}
            {periodo === "custom" && (
              <>
                <div className="min-w-0 space-y-1">
                  <label htmlFor="dash-inicio" className="block text-[11px] font-bold text-subtle">
                    Início
                  </label>
                  <Input
                    id="dash-inicio"
                    type="date"
                    value={inicio}
                    onChange={(e) => setInicio(e.target.value)}
                    className="h-10 w-full text-xs"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <label htmlFor="dash-fim" className="block text-[11px] font-bold text-subtle">
                    Fim
                  </label>
                  <Input
                    id="dash-fim"
                    type="date"
                    value={fim}
                    onChange={(e) => setFim(e.target.value)}
                    className="h-10 w-full text-xs"
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </Card>

      {/* Estado de erro */}
      {dashboardQuery.isError && (
        <Card className="border-red-200 bg-red-50/70 p-4 text-sm text-red-700">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <p className="font-bold">Não foi possível carregar o Dashboard da Fábrica.</p>
              <p className="mt-0.5 text-xs">
                {dashboardQuery.error instanceof Error
                  ? dashboardQuery.error.message
                  : "Tente atualizar novamente em alguns instantes."}
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Grid dos 7 Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {/* 1. PRODUÇÃO */}
        <Link href="/fabrica/pcp" className="group block min-w-0 focus:outline-none">
          <Card className="flex h-full flex-col justify-between gap-4 p-5 transition hover:border-ink/30 hover:shadow-md">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                    <Factory className="h-4 w-4" />
                  </span>
                  <h2 className="truncate text-sm font-extrabold text-ink">Produção</h2>
                </div>
                <Badge variant={producao.variacao_pct >= 0 ? "success" : "danger"}>
                  <span className="inline-flex items-center gap-1">
                    {producao.variacao_pct >= 0 ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : (
                      <TrendingDown className="h-3 w-3" />
                    )}
                    {producao.variacao_pct >= 0 ? "+" : ""}
                    {formatPct(producao.variacao_pct)}
                  </span>
                </Badge>
              </div>

              <div>
                <p className="text-3xl font-extrabold tracking-tight text-ink">
                  {formatNumber(producao.produzido_pares)}{" "}
                  <span className="text-sm font-semibold text-subtle">pares</span>
                </p>
                <p className="mt-0.5 text-xs text-subtle">
                  Programado: <strong className="text-ink">{formatNumber(producao.programado_pares)}</strong> · A produzir:{" "}
                  <strong className="text-ink">{formatNumber(producao.a_produzir_pares)}</strong>
                </p>
              </div>

              {/* Barra Programado x Produzido */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-subtle">Conclusão do plano</span>
                  <span className="text-emerald-700">{formatPct(producao.pct_conclusao)}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${clampPct(producao.pct_conclusao)}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className="rounded-lg bg-surface px-2.5 py-1 font-semibold text-ink">
                  OPs ativas: <strong>{formatNumber(producao.ops_ativas)}</strong>
                </span>
                <span
                  className={cn(
                    "rounded-lg px-2.5 py-1 font-semibold",
                    opsAtrasadasAlerta
                      ? "bg-red-100 text-red-700"
                      : "bg-emerald-50 text-emerald-700",
                  )}
                >
                  Atrasadas: <strong>{formatNumber(producao.ops_atrasadas)}</strong>
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-line pt-3 text-xs font-bold text-ink">
              <span className="text-subtle group-hover:text-ink">Ver detalhe</span>
              <ArrowRight className="h-4 w-4 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </div>
          </Card>
        </Link>

        {/* 2. ESTOQUE POR PAR */}
        <Link href="/fabrica/estoque" className="group block min-w-0 focus:outline-none">
          <Card
            className={cn(
              "flex h-full flex-col justify-between gap-4 p-5 transition hover:border-ink/30 hover:shadow-md",
              gradeFuradaAlerta && "border-red-300",
            )}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={cn(
                      "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                      gradeFuradaAlerta
                        ? "bg-red-100 text-red-700"
                        : "bg-indigo-100 text-indigo-700",
                    )}
                  >
                    <Package className="h-4 w-4" />
                  </span>
                  <h2 className="truncate text-sm font-extrabold text-ink">Estoque por Par</h2>
                </div>
                <Badge variant={gradeFuradaAlerta ? "danger" : "success"}>
                  {gradeFuradaAlerta
                    ? `${estoque.modelos_com_grade_furada} grade(s) furada(s)`
                    : "Grade íntegra"}
                </Badge>
              </div>

              <div>
                <p className="text-3xl font-extrabold tracking-tight text-ink">
                  {formatNumber(estoque.total_pares_disponivel)}{" "}
                  <span className="text-sm font-semibold text-subtle">disponíveis</span>
                </p>
                <p className="mt-0.5 text-xs text-subtle">
                  Saldo total: <strong className="text-ink">{formatNumber(estoque.total_pares_estoque)}</strong> · Reservado:{" "}
                  <strong className="text-ink">{formatNumber(estoque.total_pares_reservado)}</strong>
                </p>
              </div>

              {gradeFuradaAlerta ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-800 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Alerta de Grade Furada
                  </p>
                  <ul className="space-y-0.5 text-[11px]">
                    {(estoque.lista_grade_furada ?? []).slice(0, 3).map((item) => (
                      <li key={item.modelId} className="truncate">
                        <span className="font-semibold">{item.nomeModelo}</span>
                        {item.corNome ? ` (${item.corNome})` : ""}:{" "}
                        {Array.isArray(item.buracos) && item.buracos.length > 0
                          ? item.buracos.map((b) => `#${b}`).join(", ")
                          : "buracos detectados"}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="rounded-xl bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Nenhum modelo com buraco de grade.
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-line pt-3 text-xs font-bold text-ink">
              <span className="text-subtle group-hover:text-ink">Ver detalhe</span>
              <ArrowRight className="h-4 w-4 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </div>
          </Card>
        </Link>

        {/* 3. QUALIDADE (AQL) */}
        <Link href="/fabrica/qualidade" className="group block min-w-0 focus:outline-none">
          <Card className="flex h-full flex-col justify-between gap-4 p-5 transition hover:border-ink/30 hover:shadow-md">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={cn(
                      "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                      qualidadeBoa
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-red-100 text-red-700",
                    )}
                  >
                    <ClipboardCheck className="h-4 w-4" />
                  </span>
                  <h2 className="truncate text-sm font-extrabold text-ink">Qualidade (AQL)</h2>
                </div>
                <Badge variant={qualidadeBoa ? "success" : "danger"}>
                  {qualidadeBoa ? "Dentro AQL" : "Atenção AQL"}
                </Badge>
              </div>

              <div>
                <p
                  className={cn(
                    "text-3xl font-extrabold tracking-tight",
                    qualidadeBoa ? "text-emerald-700" : "text-red-700",
                  )}
                >
                  {formatPct(qualidade.pct_aprovacao)}
                </p>
                <p className="mt-0.5 text-xs text-subtle">
                  {formatNumber(qualidade.total_inspecoes)} inspeções · Retrabalho:{" "}
                  <strong className={qualidade.pct_retrabalho > 5 ? "text-red-700" : "text-ink"}>
                    {formatPct(qualidade.pct_retrabalho)}
                  </strong>
                </p>
              </div>

              {/* Barra Aprovação vs Retrabalho */}
              <div className="space-y-1">
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${clampPct(qualidade.pct_aprovacao)}%` }}
                  />
                  <div
                    className="h-full bg-red-500"
                    style={{ width: `${clampPct(qualidade.pct_retrabalho)}%` }}
                  />
                </div>
                <div className="flex flex-wrap justify-between gap-1 text-[11px] text-subtle">
                  <span>Aprovados: {formatNumber(qualidade.aprovados)}</span>
                  <span>Retrabalho: {formatNumber(qualidade.retrabalho)}</span>
                </div>
              </div>

              <div className="rounded-xl bg-surface px-3 py-2 text-xs">
                <span className="text-subtle">Defeito mais comum: </span>
                <strong className="text-ink">
                  {qualidade.defeito_mais_comum || "Nenhum registrado"}
                </strong>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-line pt-3 text-xs font-bold text-ink">
              <span className="text-subtle group-hover:text-ink">Ver detalhe</span>
              <ArrowRight className="h-4 w-4 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </div>
          </Card>
        </Link>

        {/* 4. CUSTEIO REAL */}
        <Link href="/fabrica/custeio" className="group block min-w-0 focus:outline-none">
          <Card
            className={cn(
              "flex h-full flex-col justify-between gap-4 p-5 transition hover:border-ink/30 hover:shadow-md",
              desvioEstourado && "border-red-300",
            )}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={cn(
                      "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                      desvioEstourado
                        ? "bg-red-100 text-red-700"
                        : "bg-emerald-100 text-emerald-700",
                    )}
                  >
                    <Calculator className="h-4 w-4" />
                  </span>
                  <h2 className="truncate text-sm font-extrabold text-ink">Custeio Real</h2>
                </div>
                <Badge variant={desvioEstourado ? "danger" : "success"}>
                  {custeio.desvio_medio_pct >= 0 ? "+" : ""}
                  {formatPct(custeio.desvio_medio_pct)}
                </Badge>
              </div>

              <div>
                <p
                  className={cn(
                    "text-3xl font-extrabold tracking-tight",
                    desvioEstourado ? "text-red-700" : "text-ink",
                  )}
                >
                  {formatCurrency(custeio.custo_real_medio_par)}
                </p>
                <p className="mt-0.5 text-xs text-subtle">
                  Teórico médio/par:{" "}
                  <strong className="text-ink">
                    {formatCurrency(custeio.custo_teorico_medio_par)}
                  </strong>
                </p>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-surface px-2.5 py-1.5">
                  <span className="text-subtle">Alertas de estouro</span>
                  <strong
                    className={
                      custeio.total_alertas_estouro > 0 ? "text-red-700" : "text-emerald-700"
                    }
                  >
                    {formatNumber(custeio.total_alertas_estouro)}
                  </strong>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-surface px-2.5 py-1.5 gap-2">
                  <span className="text-subtle shrink-0">Maior desvio</span>
                  <strong className="truncate text-ink">
                    {custeio.lote_com_maior_desvio
                      ? `${custeio.lote_com_maior_desvio.talaoNumero} (${formatPct(custeio.lote_com_maior_desvio.desvioPct)})`
                      : "—"}
                  </strong>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-line pt-3 text-xs font-bold text-ink">
              <span className="text-subtle group-hover:text-ink">Ver detalhe</span>
              <ArrowRight className="h-4 w-4 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </div>
          </Card>
        </Link>

        {/* 5. VENDAS REPRESENTANTE */}
        <Link
          href="/vendas/pedidos-representante"
          className="group block min-w-0 focus:outline-none"
        >
          <Card className="flex h-full flex-col justify-between gap-4 p-5 transition hover:border-ink/30 hover:shadow-md">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                    <Handshake className="h-4 w-4" />
                  </span>
                  <h2 className="truncate text-sm font-extrabold text-ink">
                    Vendas Representante
                  </h2>
                </div>
                <Badge variant="neutral">
                  {formatNumber(vendasRep.pedidos_rep_total)} pedidos
                </Badge>
              </div>

              <div>
                <p className="text-3xl font-extrabold tracking-tight text-ink">
                  {formatCurrency(vendasRep.valor_vendido_rep)}
                </p>
                <p className="mt-0.5 text-xs text-subtle">
                  <strong className="text-ink">{formatNumber(vendasRep.pares_vendidos_rep)}</strong> pares · Ticket médio/par:{" "}
                  <strong className="text-ink">{formatCurrency(vendasRep.ticket_medio_par)}</strong>
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">
                  Top 3 Representantes
                </p>
                {(vendasRep.top3 ?? []).length === 0 ? (
                  <p className="text-xs text-subtle">Sem vendas de representantes no período.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {vendasRep.top3.slice(0, 3).map((rep, idx) => (
                      <li
                        key={`${rep.nome}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-surface px-2.5 py-1"
                      >
                        <span className="truncate font-semibold text-ink">
                          {idx + 1}. {rep.nome}
                        </span>
                        <span className="shrink-0 text-[11px] font-bold text-emerald-700">
                          {formatCurrency(rep.valor)} ({formatNumber(rep.pares)}p)
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-line pt-3 text-xs font-bold text-ink">
              <span className="text-subtle group-hover:text-ink">Ver detalhe</span>
              <ArrowRight className="h-4 w-4 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </div>
          </Card>
        </Link>

        {/* 6. MARKETPLACE (5 CANAIS) */}
        <Link href="/marketplaces" className="group block min-w-0 focus:outline-none">
          <Card className="flex h-full flex-col justify-between gap-4 p-5 transition hover:border-ink/30 hover:shadow-md">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
                    <ShoppingCart className="h-4 w-4" />
                  </span>
                  <h2 className="truncate text-sm font-extrabold text-ink">
                    Marketplace (5 Canais)
                  </h2>
                </div>
                <Badge variant={devolucaoAlta ? "danger" : "success"}>
                  Dev. {formatPct(marketplace.pct_devolucao)}
                </Badge>
              </div>

              <div>
                <p className="text-3xl font-extrabold tracking-tight text-ink">
                  {formatCurrency(marketplace.valor_vendido_mkt)}
                </p>
                <p className="mt-0.5 text-xs text-subtle">
                  <strong className="text-ink">{formatNumber(marketplace.pares_vendidos_mkt)}</strong> pares ·{" "}
                  <strong className="text-ink">{formatNumber(marketplace.pedidos_marketplace_total)}</strong> pedidos ·{" "}
                  Devol.: <strong className={devolucaoAlta ? "text-red-700" : "text-ink"}>{formatNumber(marketplace.devolucoes_pares)}p</strong>
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">
                  Top 3 Canais
                </p>
                {(marketplace.top3 ?? []).length === 0 ? (
                  <p className="text-xs text-subtle">Sem pedidos de marketplace no período.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {marketplace.top3.slice(0, 3).map((canal, idx) => (
                      <li
                        key={`${canal.canal}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-surface px-2.5 py-1"
                      >
                        <span className="truncate font-semibold text-ink">
                          {idx + 1}. {canal.label || canal.canal}
                        </span>
                        <span className="shrink-0 text-[11px] font-bold text-indigo-700">
                          {formatCurrency(canal.valor)} ({formatNumber(canal.pares)}p)
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-line pt-3 text-xs font-bold text-ink">
              <span className="text-subtle group-hover:text-ink">Ver detalhe</span>
              <ArrowRight className="h-4 w-4 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </div>
          </Card>
        </Link>

        {/* 7. FINANCEIRO FÁBRICA */}
        <Link href="/financeiro/dre" className="group block min-w-0 focus:outline-none">
          <Card className="flex h-full flex-col justify-between gap-4 p-5 transition hover:border-ink/30 hover:shadow-md">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={cn(
                      "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                      margemPositiva
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-red-100 text-red-700",
                    )}
                  >
                    <CircleDollarSign className="h-4 w-4" />
                  </span>
                  <h2 className="truncate text-sm font-extrabold text-ink">Financeiro Fábrica</h2>
                </div>
                <Badge variant={margemPositiva ? "success" : "danger"}>
                  {margemPositiva ? "Margem +" : "Margem -"}
                </Badge>
              </div>

              <div>
                <p
                  className={cn(
                    "text-3xl font-extrabold tracking-tight",
                    margemPositiva ? "text-emerald-700" : "text-red-700",
                  )}
                >
                  {formatCurrency(financeiro.margem_estimada)}
                </p>
                <p className="mt-0.5 text-xs text-subtle">
                  Margem estimada · Custo prod.:{" "}
                  <strong className="text-ink">
                    {formatCurrency(financeiro.custo_producao_total_periodo)}
                  </strong>
                </p>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-surface px-2.5 py-1.5">
                  <span className="text-subtle">A Receber</span>
                  <strong className="text-emerald-700">
                    {formatCurrency(financeiro.a_receber_fabrica)}
                  </strong>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-surface px-2.5 py-1.5">
                  <span className="text-subtle">Vencido</span>
                  <strong
                    className={
                      financeiro.vencido_fabrica > 0 ? "text-red-700" : "text-ink"
                    }
                  >
                    {formatCurrency(financeiro.vencido_fabrica)}
                  </strong>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-surface px-2.5 py-1.5">
                  <span className="text-subtle">A Pagar Banca</span>
                  <strong className="text-ink">
                    {formatCurrency(financeiro.a_pagar_banca)}
                  </strong>
                </div>
              </div>

              {financeiro.aviso && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 flex items-start gap-1.5">
                  <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{financeiro.aviso}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-line pt-3 text-xs font-bold text-ink">
              <span className="text-subtle group-hover:text-ink">Ver detalhe</span>
              <ArrowRight className="h-4 w-4 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </div>
          </Card>
        </Link>
      </div>
    </div>
  );
}
