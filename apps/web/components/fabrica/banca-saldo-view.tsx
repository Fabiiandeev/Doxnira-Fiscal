"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CircleDollarSign, RefreshCw, Truck } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import { getWorkshopBalances, type WorkshopBalanceRow } from "@/lib/services/fabrica-service";
import { formatCurrency } from "@/lib/utils";

export function BancaSaldoView() {
  const balancesQuery = useQuery({
    queryKey: ["fabrica", "banca", "saldo"],
    queryFn: () => getWorkshopBalances(),
  });

  const rows = balancesQuery.data ?? [];

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        saldo: acc.saldo + (r.saldoNaBanca || 0),
        valor: acc.valor + (Number(r.valorPendente) || 0),
        atrasadas: acc.atrasadas + (r.remessasAtrasadas || 0),
      }),
      { saldo: 0, valor: 0, atrasadas: 0 },
    );
  }, [rows]);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <CircleDollarSign className="h-4 w-4" />
            <span>Fábrica de Calçado · Terceirização</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Saldo nas Bancas de Pesponto
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Consolidado de pares em poder das bancas, valores pendentes e alertas em vermelho para remessas atrasadas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => balancesQuery.refetch()}
            disabled={balancesQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${balancesQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button asChild size="sm">
            <Link href="/fabrica/banca/remessas/novo">
              <Truck className="h-4 w-4" />
              Nova Remessa
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-bold uppercase text-subtle">Total de Pares nas Bancas</p>
          <p className="mt-1 text-3xl font-extrabold text-ink">{totals.saldo} pares</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-bold uppercase text-subtle">Valor Pendente Estimado</p>
          <p className="mt-1 text-3xl font-extrabold text-ink">{formatCurrency(totals.valor)}</p>
        </Card>
        <Card className={`p-5 ${totals.atrasadas > 0 ? "border-red-300 bg-red-50" : ""}`}>
          <p className={`text-xs font-bold uppercase ${totals.atrasadas > 0 ? "text-red-700" : "text-subtle"}`}>
            Remessas Atrasadas
          </p>
          <p className={`mt-1 text-3xl font-extrabold ${totals.atrasadas > 0 ? "text-red-700" : "text-emerald-700"}`}>
            {totals.atrasadas}
          </p>
        </Card>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        {balancesQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-subtle">Carregando saldos...</div>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center text-sm text-subtle">
            Nenhum saldo em aberto nas bancas.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Banca</th>
                  <th className="py-3 px-3 text-right">Remessas Abertas</th>
                  <th className="py-3 px-3 text-right">Enviado / Retornado</th>
                  <th className="py-3 px-3 text-right">Saldo na Banca</th>
                  <th className="py-3 px-3 text-right">Valor Pendente</th>
                  <th className="py-3 px-3">Atrasos</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r: WorkshopBalanceRow) => {
                  const hasDelay = (r.remessasAtrasadas || 0) > 0;
                  return (
                    <tr
                      key={r.bancaId}
                      className={hasDelay ? "bg-red-50/70 hover:bg-red-50" : "hover:bg-muted/40"}
                    >
                      <td className="py-3 pr-3">
                        <p className={`font-extrabold ${hasDelay ? "text-red-800" : "text-ink"}`}>
                          {r.bancaNome}
                        </p>
                        {r.telefone && <p className="text-xs text-subtle">{r.telefone}</p>}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-ink">{r.remessasAbertas}</td>
                      <td className="py-3 px-3 text-right font-mono text-xs text-subtle">
                        {r.totalEnviado} / {r.totalRetornado}
                      </td>
                      <td className="py-3 px-3 text-right font-extrabold text-ink">
                        {r.saldoNaBanca} pares
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-ink">
                        {formatCurrency(Number(r.valorPendente || 0))}
                      </td>
                      <td className="py-3 px-3">
                        {hasDelay ? (
                          <Badge variant="danger" className="gap-1">
                            <AlertTriangle className="h-3 w-3" />
                            {r.remessasAtrasadas} em atraso
                          </Badge>
                        ) : (
                          <Badge variant="success">Em dia</Badge>
                        )}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            viewHref={`/fabrica/banca/remessas?bancaId=${r.bancaId}`}
                            viewTitle="Ver remessas desta banca"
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
