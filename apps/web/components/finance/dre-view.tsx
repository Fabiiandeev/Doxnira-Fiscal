"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCompanyId } from "@/lib/api";
import { getDre } from "@/lib/services/finance-service";
import { cn, formatCurrency } from "@/lib/utils";

function currentMonthValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function DreView() {
  const companyId = getCompanyId();
  const [month, setMonth] = useState(currentMonthValue());

  const dreQuery = useQuery({
    queryKey: ["finance-dre", companyId, month],
    queryFn: () => getDre(month),
    enabled: Boolean(companyId),
  });

  const data = dreQuery.data;
  const grossRevenue = data?.grossRevenue ?? 0;
  const totalExpenses = data?.totalExpenses ?? 0;
  const netResult = data?.netResult ?? 0;
  const marginPercent = data?.marginPercent ?? 0;
  const isProfit = netResult >= 0;
  const maxBarBase = Math.max(grossRevenue, totalExpenses, Math.abs(netResult), 1);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Financeiro"
        title="DRE — Demonstrativo de Resultados"
        description="Receita bruta (NF-e, CT-e a receber e outras receitas) menos despesas por categoria = Resultado Líquido e Margem."
        icon={BarChart3}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              aria-label="Selecionar mês do DRE"
              className="h-10 rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink outline-none"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => dreQuery.refetch()}
              disabled={dreQuery.isFetching}
            >
              <RefreshCw
                className={cn("h-4 w-4", dreQuery.isFetching && "animate-spin")}
              />
              Atualizar
            </Button>
          </div>
        }
      />

      {dreQuery.isLoading ? (
        <div className="grid gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-muted/60" />
          ))}
        </div>
      ) : dreQuery.isError ? (
        <Card className="p-8 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
          <p className="mt-2 text-sm font-bold text-ink">
            Não foi possível carregar o DRE do período.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => dreQuery.refetch()}
          >
            Tentar novamente
          </Button>
        </Card>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                Receita Bruta
              </p>
              <p className="mt-2 text-2xl font-extrabold text-emerald-700">
                {formatCurrency(grossRevenue)}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-rose-600">
                (-) Despesas Totais
              </p>
              <p className="mt-2 text-2xl font-extrabold text-rose-600">
                {formatCurrency(totalExpenses)}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-subtle">
                  (=) Resultado Líquido
                </p>
                {isProfit ? (
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                ) : (
                  <TrendingDown className="h-4 w-4 text-rose-600" />
                )}
              </div>
              <p
                className={cn(
                  "mt-2 text-2xl font-extrabold",
                  isProfit ? "text-emerald-700" : "text-rose-600",
                )}
              >
                {formatCurrency(netResult)}
              </p>
              <Badge variant={isProfit ? "success" : "danger"} className="mt-1">
                {isProfit ? "Lucro" : "Prejuízo"}
              </Badge>
            </Card>

            <Card className="p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-subtle">
                Margem Líquida
              </p>
              <p
                className={cn(
                  "mt-2 text-2xl font-extrabold",
                  marginPercent >= 0 ? "text-ink" : "text-rose-600",
                )}
              >
                {marginPercent.toFixed(1)}%
              </p>
              <p className="mt-1 text-[11px] text-subtle">Mês {month}</p>
            </Card>
          </div>

          {/* Barras Comparativas Visuais */}
          <Card className="p-5 space-y-4">
            <h2 className="text-sm font-extrabold text-ink">
              Comparativo Visual (Receitas × Despesas × Resultado)
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <div className="mb-1 flex justify-between font-bold">
                  <span>Receita Bruta</span>
                  <span className="text-emerald-700">{formatCurrency(grossRevenue)}</span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${Math.min(100, (grossRevenue / maxBarBase) * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between font-bold">
                  <span>Despesas Operacionais</span>
                  <span className="text-rose-600">{formatCurrency(totalExpenses)}</span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-rose-500 transition-all"
                    style={{ width: `${Math.min(100, (totalExpenses / maxBarBase) * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-1 flex justify-between font-bold">
                  <span>Resultado Líquido ({isProfit ? "Lucro" : "Prejuízo"})</span>
                  <span className={isProfit ? "text-emerald-700" : "text-rose-600"}>
                    {formatCurrency(netResult)} ({marginPercent.toFixed(1)}%)
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      isProfit ? "bg-indigo-600" : "bg-rose-700",
                    )}
                    style={{
                      width: `${Math.min(100, (Math.abs(netResult) / maxBarBase) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* Demonstrativo Estruturado */}
          <Card className="overflow-hidden">
            <div className="border-b border-line px-5 py-3.5">
              <h2 className="text-sm font-extrabold text-ink">
                Demonstrativo Estruturado — {month}
              </h2>
            </div>
            <div className="divide-y divide-line text-xs">
              <div className="flex items-center justify-between bg-emerald-50/40 px-5 py-3 font-extrabold text-emerald-800">
                <span>(+) Receita Bruta</span>
                <span>{formatCurrency(grossRevenue)}</span>
              </div>
              {data?.nfeRevenue != null && (
                <div className="flex items-center justify-between px-8 py-2.5 text-subtle">
                  <span>Receitas de NF-e</span>
                  <span className="font-bold text-ink">{formatCurrency(data.nfeRevenue)}</span>
                </div>
              )}
              {data?.cteRevenue != null && (
                <div className="flex items-center justify-between px-8 py-2.5 text-subtle">
                  <span>Receitas de CT-e a Receber</span>
                  <span className="font-bold text-ink">{formatCurrency(data.cteRevenue)}</span>
                </div>
              )}
              {data?.otherRevenue != null && (
                <div className="flex items-center justify-between px-8 py-2.5 text-subtle">
                  <span>Outras Receitas</span>
                  <span className="font-bold text-ink">{formatCurrency(data.otherRevenue)}</span>
                </div>
              )}

              <div className="flex items-center justify-between bg-rose-50/40 px-5 py-3 font-extrabold text-rose-700">
                <span>(-) Despesas por Categoria</span>
                <span>- {formatCurrency(totalExpenses)}</span>
              </div>

              {(data?.expensesByCategory ?? []).length === 0 ? (
                <div className="px-8 py-3 text-subtle">
                  Nenhuma despesa registrada no período.
                </div>
              ) : (
                (data?.expensesByCategory ?? []).map((cat) => (
                  <div key={cat.category} className="px-8 py-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-ink">
                        {cat.category}
                        {cat.count != null ? ` (${cat.count})` : ""}
                      </span>
                      <span className="font-bold text-rose-600">
                        - {formatCurrency(cat.amount)}
                        {cat.percentage != null ? ` (${cat.percentage.toFixed(1)}%)` : ""}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-rose-400"
                        style={{
                          width: `${Math.min(100, cat.percentage ?? 0)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))
              )}

              <div
                className={cn(
                  "flex items-center justify-between px-5 py-4 text-sm font-extrabold",
                  isProfit
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-rose-50 text-rose-800",
                )}
              >
                <span>
                  (=) Resultado Líquido ({isProfit ? "Lucro" : "Prejuízo"}) · Margem{" "}
                  {marginPercent.toFixed(1)}%
                </span>
                <span>{formatCurrency(netResult)}</span>
              </div>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
