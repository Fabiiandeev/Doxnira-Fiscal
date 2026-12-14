"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  CheckCircle2,
  Factory,
  Plus,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import {
  confirmOrderSequence,
  getPcpOverview,
  type ShoeProductionOrder,
} from "@/lib/services/fabrica-service";
import { formatDate } from "@/lib/utils";

function pcpStatusVariant(status: string): "success" | "warning" | "info" | "neutral" | "danger" {
  const s = status.toLowerCase();
  if (s.includes("conclu") || s.includes("exped")) return "success";
  if (s.includes("bloq") || s.includes("atras")) return "danger";
  if (s.includes("corte") || s.includes("banca") || s.includes("mont")) return "info";
  if (s.includes("prog")) return "warning";
  return "neutral";
}

export function PcpView() {
  const queryClient = useQueryClient();

  const pcpQuery = useQuery({
    queryKey: ["fabrica", "pcp"],
    queryFn: () => getPcpOverview(),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: string) => confirmOrderSequence(id),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "pcp"] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "ordens"] });
      notify({
        title: "Sequenciamento confirmado",
        description: `Talão ${updated.talaoNumero} confirmado no plano do PCP.`,
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({
        title: "Erro ao confirmar sequenciamento",
        description: err.message,
        tone: "error",
      });
    },
  });

  const data = pcpQuery.data;
  const kpis = data?.kpis ?? {
    programadoPares: 0,
    produzidoPares: 0,
    aProduzirPares: 0,
    totalOrdens: 0,
  };
  const ordens = data?.ordens ?? [];
  const porCiclo = data?.porCiclo ?? [];
  const porGargalo = data?.porGargalo ?? [];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <CalendarDays className="h-4 w-4" />
            <span>Fábrica de Calçado · Planejamento &amp; Controle</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            PCP — Mapa de Produção
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Acompanhe Programado × Produzido × A Produzir por ciclo, gargalos e confirme o sequenciamento das OPs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => pcpQuery.refetch()}
            disabled={pcpQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${pcpQuery.isFetching ? "animate-spin" : ""}`} />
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

      {/* KPIs Programado x Produzido x A Produzir */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Programado</p>
          <p className="mt-1 text-3xl font-extrabold text-ink">
            {kpis.programadoPares.toLocaleString("pt-BR")}{" "}
            <span className="text-sm font-semibold text-subtle">pares</span>
          </p>
          <p className="mt-1 text-xs text-subtle">{kpis.totalOrdens} ordens no mapa</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Produzido</p>
          <p className="mt-1 text-3xl font-extrabold text-emerald-700">
            {kpis.produzidoPares.toLocaleString("pt-BR")}{" "}
            <span className="text-sm font-semibold text-subtle">pares</span>
          </p>
          <p className="mt-1 text-xs text-subtle">Acabados / Expedidos</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">A Produzir</p>
          <p className="mt-1 text-3xl font-extrabold text-amber-700">
            {kpis.aProduzirPares.toLocaleString("pt-BR")}{" "}
            <span className="text-sm font-semibold text-subtle">pares</span>
          </p>
          <p className="mt-1 text-xs text-subtle">
            {kpis.gargaloPrincipal ? `Gargalo principal: ${kpis.gargaloPrincipal}` : "Saldo em aberto"}
          </p>
        </Card>
      </div>

      {/* Ciclos & Gargalos */}
      {(porCiclo.length > 0 || porGargalo.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="p-5">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-subtle">
              Por Ciclo PBC
            </h2>
            {porCiclo.length === 0 ? (
              <p className="mt-3 text-xs text-subtle">Sem ciclos agrupados.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {porCiclo.map((c) => (
                  <div
                    key={c.ciclo}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3 text-xs"
                  >
                    <div>
                      <p className="font-extrabold text-ink">{c.ciclo}</p>
                      <p className="text-subtle">{c.ordens} OPs</p>
                    </div>
                    <div className="flex gap-3 font-bold">
                      <span>Prog: {c.programado}</span>
                      <span className="text-emerald-700">Prod: {c.produzido}</span>
                      <span className="text-amber-700">Falta: {c.aProduzir}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-subtle">
              Mapa de Gargalos
            </h2>
            {porGargalo.length === 0 ? (
              <p className="mt-3 text-xs text-subtle">Nenhum gargalo apontado.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {porGargalo.map((g) => (
                  <div
                    key={g.gargalo}
                    className="flex items-center justify-between rounded-xl border border-line p-3 text-xs"
                  >
                    <span className="font-extrabold capitalize text-ink">{g.gargalo}</span>
                    <span className="font-bold text-subtle">
                      {g.ordens} OPs · {g.pares} pares
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Mapa de OPs */}
      <Card className="min-w-0 p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <Factory className="h-4 w-4" />
            Ordens de Produção no PCP ({ordens.length})
          </h2>
        </div>

        {pcpQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-subtle">Carregando mapa do PCP...</div>
        ) : pcpQuery.isError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {(pcpQuery.error as Error)?.message || "Erro ao carregar PCP."}
          </div>
        ) : ordens.length === 0 ? (
          <div className="py-10 text-center text-sm text-subtle">
            Nenhuma OP programada ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Talão / Ciclo</th>
                  <th className="py-3 px-3">Modelo / Cor</th>
                  <th className="py-3 px-3 text-right">Pares</th>
                  <th className="py-3 px-3">Gargalo</th>
                  <th className="py-3 px-3">Entrega Prev.</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Sequenciamento</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {ordens.map((op: ShoeProductionOrder) => (
                  <tr key={op.id} className="hover:bg-muted/40">
                    <td className="py-3 pr-3">
                      <Link
                        href={`/fabrica/ordens/${op.id}`}
                        className="font-extrabold text-ink hover:underline"
                      >
                        {op.talaoNumero}
                      </Link>
                      <p className="text-xs text-subtle">{op.cicloPbc || "Sem ciclo"}</p>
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
                    <td className="py-3 px-3 text-xs font-semibold capitalize text-ink">
                      {op.gargaloSugerido || "—"}
                    </td>
                    <td className="py-3 px-3 text-xs text-subtle">
                      {op.dataPrevistaEntrega ? formatDate(op.dataPrevistaEntrega) : "—"}
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant={pcpStatusVariant(op.statusPcp)}>{op.statusPcp}</Badge>
                    </td>
                    <td className="py-3 px-3">
                      {op.sequenciaConfirmada ? (
                        <Badge variant="success">Confirmado</Badge>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => confirmMutation.mutate(op.id)}
                          disabled={confirmMutation.isPending}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirmar Sequenciamento
                        </Button>
                      )}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="flex justify-end">
                        <TabelaAcoes
                          viewHref={`/fabrica/ordens/${op.id}`}
                          viewTitle="Ver Talão"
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
