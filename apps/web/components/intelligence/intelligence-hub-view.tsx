"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Brain,
  CheckCircle2,
  Compass,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Target,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  getFiscalAiOverview,
  type FiscalAiOverview,
} from "@/lib/services/fiscal/fiscal-ai-overview-service";

export type IntelligenceMode = "fiscal" | "commerce" | "insights" | "decisions" | "benchmark";

const MODE_META: Record<
  IntelligenceMode,
  { title: string; subtitle: string; icon: typeof Brain }
> = {
  fiscal: {
    title: "Inteligência Fiscal",
    subtitle: "Carga tributária efetiva, impostos estimados, rejeições SEFAZ e prontidão para o SPED.",
    icon: Brain,
  },
  commerce: {
    title: "Inteligência Comercial",
    subtitle: "Faturamento apurado nos XMLs, ticket médio, volume documental e principais contrapartes.",
    icon: ShoppingBag,
  },
  insights: {
    title: "Doxnira Insights",
    subtitle: "Diagnósticos priorizados em tempo real a partir dos dados fiscais da empresa.",
    icon: Sparkles,
  },
  decisions: {
    title: "Central de Decisões",
    subtitle: "Fila acionável de decisões recomendadas com prioridade e atalho direto para execução.",
    icon: Compass,
  },
  benchmark: {
    title: "Benchmark Fiscal",
    subtitle: "Comparativo da operação da empresa frente às metas de excelência tributária.",
    icon: Target,
  },
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number.isFinite(value) ? value : 0);
}

export function IntelligenceHubView({ mode }: { mode: IntelligenceMode }) {
  const [overview, setOverview] = useState<FiscalAiOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getFiscalAiOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os dados de inteligência.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const meta = MODE_META[mode];
  const HeaderIcon = meta.icon;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-lime-400/15 text-lime-500">
            <HeaderIcon className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold">{meta.title}</h1>
            <p className="text-sm text-subtle">{meta.subtitle}</p>
          </div>
        </div>
        <Button variant="outline" onClick={() => void loadOverview()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Atualizar dados
        </Button>
      </div>

      {loading ? (
        <Card className="p-10 text-center text-sm text-subtle">
          Consolidando indicadores reais da empresa...
        </Card>
      ) : error ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <AlertTriangle className="h-8 w-8 text-amber-500" />
          <p className="font-semibold">Erro ao carregar inteligência</p>
          <p className="text-sm text-subtle">{error}</p>
          <Button variant="lime" onClick={() => void loadOverview()}>
            Tentar novamente
          </Button>
        </Card>
      ) : !overview ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <BarChart3 className="h-8 w-8 text-subtle" />
          <p className="font-semibold">Nenhuma empresa selecionada</p>
          <p className="text-sm text-subtle">
            Selecione uma empresa ativa no cabeçalho para visualizar os indicadores em tempo real.
          </p>
        </Card>
      ) : (
        <>
          {mode === "fiscal" ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="p-4">
                  <p className="text-xs font-semibold uppercase text-subtle">Carga Tributária Efetiva</p>
                  <p className="mt-2 text-2xl font-extrabold">
                    {overview.intelligence.fiscal.effectiveTaxRate.toFixed(2)}%
                  </p>
                  <p className="mt-1 text-xs text-subtle">
                    Total estimado: {formatCurrency(overview.intelligence.fiscal.estimatedTaxes.total)}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-semibold uppercase text-subtle">Total de Saídas</p>
                  <p className="mt-2 text-2xl font-extrabold">
                    {formatCurrency(overview.intelligence.fiscal.outboundTotal)}
                  </p>
                  <p className="mt-1 text-xs text-subtle">
                    Entradas: {formatCurrency(overview.intelligence.fiscal.inboundTotal)}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-semibold uppercase text-subtle">Notas Rejeitadas SEFAZ</p>
                  <p className="mt-2 text-2xl font-extrabold">
                    {overview.intelligence.fiscal.rejectedNotesCount}
                  </p>
                  <Link href="/rejections" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-lime-500 hover:underline">
                    Abrir rejeições <ArrowRight className="h-3 w-3" />
                  </Link>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-semibold uppercase text-subtle">Prontidão SPED</p>
                  <p className="mt-2 text-2xl font-extrabold">
                    {overview.intelligence.fiscal.spedReadinessPct}%
                  </p>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-lime-400 transition-all"
                      style={{ width: `${overview.intelligence.fiscal.spedReadinessPct}%` }}
                    />
                  </div>
                </Card>
              </div>

              <Card className="p-5">
                <h2 className="text-base font-bold">Composição de Impostos Estimados</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: "ICMS", value: overview.intelligence.fiscal.estimatedTaxes.icms },
                    { label: "IPI", value: overview.intelligence.fiscal.estimatedTaxes.ipi },
                    { label: "PIS", value: overview.intelligence.fiscal.estimatedTaxes.pis },
                    { label: "COFINS", value: overview.intelligence.fiscal.estimatedTaxes.cofins },
                  ].map((tax) => (
                    <div key={tax.label} className="rounded-lg border border-line p-3">
                      <p className="text-xs font-semibold text-subtle">{tax.label}</p>
                      <p className="mt-1 text-lg font-bold">{formatCurrency(tax.value)}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/monthly-closing">
                    <Button variant="outline" size="sm">Fechamento Mensal</Button>
                  </Link>
                  <Link href="/sped">
                    <Button variant="outline" size="sm">SPED Fiscal</Button>
                  </Link>
                  <Link href="/emitir-nota">
                    <Button variant="lime" size="sm">Emitir Nota</Button>
                  </Link>
                </div>
              </Card>
            </div>
          ) : null}

          {mode === "commerce" ? (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <Card className="p-4">
                  <p className="text-xs font-semibold uppercase text-subtle">Faturamento do Período</p>
                  <p className="mt-2 text-2xl font-extrabold">
                    {formatCurrency(overview.intelligence.commerce.revenueTotal)}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-semibold uppercase text-subtle">Ticket Médio</p>
                  <p className="mt-2 text-2xl font-extrabold">
                    {formatCurrency(overview.intelligence.commerce.averageTicket)}
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs font-semibold uppercase text-subtle">Volume de Documentos</p>
                  <p className="mt-2 text-2xl font-extrabold">
                    {overview.intelligence.commerce.documentsCount}
                  </p>
                </Card>
              </div>

              <Card className="p-5">
                <h2 className="text-base font-bold">Principais Emissores / Destinatários</h2>
                {overview.intelligence.commerce.topCounterparties.length === 0 ? (
                  <p className="mt-3 text-sm text-subtle">
                    Nenhum documento fiscal encontrado para ranking de contrapartes.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-line">
                    {overview.intelligence.commerce.topCounterparties.map((cp) => (
                      <div key={cp.name} className="flex items-center justify-between py-3">
                        <div>
                          <p className="font-semibold">{cp.name}</p>
                          <p className="text-xs text-subtle">{cp.documentsCount} documento(s)</p>
                        </div>
                        <p className="font-bold">{formatCurrency(cp.totalAmount)}</p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          ) : null}

          {mode === "insights" ? (
            <div className="grid gap-4">
              {overview.intelligence.insights.map((insight) => (
                <Card key={insight.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          insight.impact === "ALTO"
                            ? "destructive"
                            : insight.impact === "MEDIO"
                              ? "warning"
                              : "success"
                        }
                      >
                        Impacto {insight.impact}
                      </Badge>
                      <Badge variant="outline">{insight.category}</Badge>
                    </div>
                    <h3 className="text-base font-bold">{insight.title}</h3>
                    <p className="text-sm text-subtle">{insight.description}</p>
                  </div>
                  <Link href={insight.actionHref}>
                    <Button variant="lime" size="sm">
                      {insight.actionLabel}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </Card>
              ))}
            </div>
          ) : null}

          {mode === "decisions" ? (
            <div className="grid gap-4">
              {overview.intelligence.decisions.map((decision) => (
                <Card key={decision.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          decision.priority === "ALTA"
                            ? "destructive"
                            : decision.priority === "MEDIA"
                              ? "warning"
                              : "secondary"
                        }
                      >
                        Prioridade {decision.priority}
                      </Badge>
                      {decision.estimatedSavings > 0 ? (
                        <span className="text-xs font-semibold text-emerald-500">
                          Risco evitável: {formatCurrency(decision.estimatedSavings)}
                        </span>
                      ) : null}
                    </div>
                    <h3 className="text-base font-bold">{decision.title}</h3>
                    <p className="text-sm text-subtle">{decision.rationale}</p>
                  </div>
                  <Link href={decision.actionHref}>
                    <Button variant="lime" size="sm">
                      {decision.actionLabel}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </Card>
              ))}
            </div>
          ) : null}

          {mode === "benchmark" ? (
            <div className="space-y-4">
              <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div>
                  <p className="text-xs font-semibold uppercase text-subtle">Score Fiscal Atual vs Meta de Excelência</p>
                  <p className="mt-1 text-3xl font-extrabold">
                    {overview.intelligence.benchmark.overallScore}{" "}
                    <span className="text-base font-normal text-subtle">
                      / {overview.intelligence.benchmark.targetScore} pts
                    </span>
                  </p>
                </div>
                <Badge variant={overview.score.value >= 85 ? "success" : overview.score.value >= 70 ? "warning" : "destructive"}>
                  {overview.score.classification}
                </Badge>
              </Card>

              <div className="grid gap-4 md:grid-cols-2">
                {overview.intelligence.benchmark.metrics.map((metric) => {
                  const pct = metric.lowerIsBetter
                    ? metric.companyValue === 0
                      ? 100
                      : Math.max(10, 100 - metric.companyValue * 20)
                    : Math.min(100, Math.round((metric.companyValue / Math.max(1, metric.targetValue)) * 100));

                  return (
                    <Card key={metric.id} className="p-4">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold">{metric.label}</p>
                        <Badge
                          variant={
                            metric.status === "ATINGIDO"
                              ? "success"
                              : metric.status === "ATENCAO"
                                ? "warning"
                                : "destructive"
                          }
                        >
                          {metric.status === "ATINGIDO" ? (
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" /> Atingido
                            </span>
                          ) : (
                            metric.status
                          )}
                        </Badge>
                      </div>
                      <div className="mt-2 flex items-baseline justify-between text-sm">
                        <span className="font-bold">
                          Empresa: {metric.companyValue} {metric.unit}
                        </span>
                        <span className="text-subtle">
                          Meta: {metric.lowerIsBetter ? "≤" : "≥"} {metric.targetValue} {metric.unit}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-lime-400 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
