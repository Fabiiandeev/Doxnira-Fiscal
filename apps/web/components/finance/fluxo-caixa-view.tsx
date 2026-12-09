"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCompanyId } from "@/lib/api";
import { getCashFlow } from "@/lib/services/finance-service";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

function currentMonthValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function FluxoCaixaView() {
  const companyId = getCompanyId();
  const [month, setMonth] = useState(currentMonthValue());

  const cashFlowQuery = useQuery({
    queryKey: ["finance-cash-flow", companyId, month],
    queryFn: () => getCashFlow(month),
    enabled: Boolean(companyId),
  });

  const data = cashFlowQuery.data;
  const daily = data?.daily ?? [];
  const entries = useMemo(() => {
    const list = [...(data?.entries ?? [])];
    list.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    return list;
  }, [data?.entries]);

  const maxDailyValue = useMemo(() => {
    const max = daily.reduce(
      (acc, d) => Math.max(acc, Number(d.inflows || 0), Number(d.outflows || 0)),
      0,
    );
    return max > 0 ? max : 1;
  }, [daily]);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Financeiro"
        title="Fluxo de Caixa"
        description="Entradas (Contas a Receber liquidadas e NFC-e à vista) versus Saídas (Contas a Pagar pagas) por período."
        icon={Wallet}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              aria-label="Selecionar mês"
              className="h-10 rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink outline-none"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => cashFlowQuery.refetch()}
              disabled={cashFlowQuery.isFetching}
            >
              <RefreshCw
                className={cn("h-4 w-4", cashFlowQuery.isFetching && "animate-spin")}
              />
              Atualizar
            </Button>
          </div>
        }
      />

      {cashFlowQuery.isLoading ? (
        <div className="grid gap-3 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-muted/60" />
          ))}
        </div>
      ) : cashFlowQuery.isError ? (
        <Card className="p-8 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-500" />
          <p className="mt-2 text-sm font-bold text-ink">
            Não foi possível carregar o fluxo de caixa.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => cashFlowQuery.refetch()}
          >
            Tentar novamente
          </Button>
        </Card>
      ) : (
        <>
          {/* Cards de Resumo */}
          <div className="grid gap-3 md:grid-cols-3">
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                  Entradas
                </p>
                <ArrowUpCircle className="h-5 w-5 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-emerald-700">
                {formatCurrency(data?.totalInflows ?? 0)}
              </p>
              <p className="mt-1 text-[11px] text-subtle">
                Receivables pagos
                {data?.receivablesInflows != null
                  ? `: ${formatCurrency(data.receivablesInflows)}`
                  : ""}{" "}
                + NFC-e à vista
                {data?.nfceCashInflows != null
                  ? `: ${formatCurrency(data.nfceCashInflows)}`
                  : ""}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-rose-600">
                  Saídas
                </p>
                <ArrowDownCircle className="h-5 w-5 text-rose-600" />
              </div>
              <p className="mt-2 text-2xl font-extrabold text-rose-600">
                {formatCurrency(data?.totalOutflows ?? 0)}
              </p>
              <p className="mt-1 text-[11px] text-subtle">
                Contas a Pagar liquidadas no período
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-subtle">
                  Saldo do Período
                </p>
                <Wallet className="h-5 w-5 text-ink" />
              </div>
              <p
                className={cn(
                  "mt-2 text-2xl font-extrabold",
                  (data?.netBalance ?? 0) >= 0 ? "text-emerald-700" : "text-rose-600",
                )}
              >
                {formatCurrency(data?.netBalance ?? 0)}
              </p>
              <p className="mt-1 text-[11px] text-subtle">Mês de referência: {month}</p>
            </Card>
          </div>

          {/* Gráfico simples de barras diárias */}
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-ink">
                  Movimentação Diária (Entradas vs Saídas)
                </h2>
                <p className="text-xs text-subtle">
                  Comparativo visual por dia do mês selecionado.
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                  Entradas
                </span>
                <span className="inline-flex items-center gap-1.5 text-rose-600">
                  <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
                  Saídas
                </span>
              </div>
            </div>

            {daily.length === 0 ? (
              <p className="py-8 text-center text-xs text-subtle">
                Nenhuma movimentação registrada neste mês.
              </p>
            ) : (
              <div className="overflow-x-auto pb-2">
                <div className="flex min-w-[540px] items-end gap-2 h-48 pt-4">
                  {daily.map((bucket) => {
                    const inPct = Math.round((Number(bucket.inflows || 0) / maxDailyValue) * 100);
                    const outPct = Math.round((Number(bucket.outflows || 0) / maxDailyValue) * 100);
                    const dayLabel =
                      bucket.day != null
                        ? String(bucket.day).padStart(2, "0")
                        : bucket.date.slice(8, 10) || bucket.date;
                    return (
                      <div
                        key={bucket.date || dayLabel}
                        className="flex flex-1 min-w-[20px] flex-col items-center gap-1"
                        title={`${bucket.date}: Entradas ${formatCurrency(bucket.inflows)} | Saídas ${formatCurrency(bucket.outflows)}`}
                      >
                        <div className="flex h-36 w-full items-end justify-center gap-0.5">
                          <div
                            className="w-2.5 rounded-t bg-emerald-500 transition-all"
                            style={{ height: `${Math.max(inPct, bucket.inflows > 0 ? 6 : 0)}%` }}
                          />
                          <div
                            className="w-2.5 rounded-t bg-rose-500 transition-all"
                            style={{ height: `${Math.max(outPct, bucket.outflows > 0 ? 6 : 0)}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-bold text-subtle">{dayLabel}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>

          {/* Tabela cronológica de lançamentos */}
          <Card className="overflow-hidden">
            <div className="border-b border-line px-5 py-3.5">
              <h2 className="text-sm font-extrabold text-ink">
                Lançamentos Cronológicos ({entries.length})
              </h2>
            </div>
            {entries.length === 0 ? (
              <p className="p-8 text-center text-xs text-subtle">
                Nenhum lançamento liquidado no período {month}.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                    <tr>
                      <th className="px-4 py-3">Data</th>
                      <th className="px-4 py-3">Tipo</th>
                      <th className="px-4 py-3">Descrição</th>
                      <th className="px-4 py-3">Origem / Forma</th>
                      <th className="px-4 py-3 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {entries.map((entry) => {
                      const isIn =
                        entry.type.toUpperCase() === "IN" ||
                        entry.type.toUpperCase() === "INCOME" ||
                        entry.type.toUpperCase() === "ENTRADA";
                      return (
                        <tr key={entry.id} className="bg-white hover:bg-muted/20">
                          <td className="px-4 py-3 whitespace-nowrap font-bold text-ink">
                            {entry.date ? formatDate(entry.date) : "—"}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge variant={isIn ? "success" : "danger"}>
                              {isIn ? "Entrada" : "Saída"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-ink">{entry.description}</p>
                            {entry.counterparty && (
                              <p className="text-[11px] text-subtle">{entry.counterparty}</p>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-subtle">
                            {[entry.source, entry.category, entry.paymentMethod]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </td>
                          <td
                            className={cn(
                              "px-4 py-3 whitespace-nowrap text-right font-extrabold",
                              isIn ? "text-emerald-700" : "text-rose-600",
                            )}
                          >
                            {isIn ? "+" : "-"} {formatCurrency(Math.abs(Number(entry.amount)))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
