"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Factory,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShoppingCart,
  Users,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { TabelaAcoes } from "@/components/ui/tabela-acoes";
import { listClients } from "@/lib/services/cliente-service";
import {
  approveRepOrder,
  createRepOrder,
  createSalesRep,
  generateOpFromRepOrder,
  getClientFinancialPosition,
  getRepOrder,
  getSalesRep,
  listCatalog,
  listRepOrders,
  listSalesReps,
  rejectRepOrder,
  saveCatalogItem,
  updateSalesRep,
  type ShoeCatalogEntry,
  type ShoeRepOrder,
  type ShoeSalesRep,
} from "@/lib/services/fabrica-fase3-service";
import { getShoeModel, listShoeModels, type ShoeModelSku } from "@/lib/services/fabrica-service";
import { formatCurrency, formatDate } from "@/lib/utils";

function repOrderStatusVariant(
  status: string,
): "success" | "warning" | "danger" | "info" | "neutral" {
  const s = (status || "").toUpperCase();
  if (s === "APROVADO" || s === "CONCLUIDO" || s === "FATURADO") return "success";
  if (s === "AGUARDANDO_APROVACAO" || s === "PENDENTE") return "warning";
  if (s === "REJEITADO" || s === "CANCELADO") return "danger";
  if (s === "EM_PRODUCAO" || s === "OP_GERADA") return "info";
  return "neutral";
}

function repOrderStatusLabel(status: string): string {
  const map: Record<string, string> = {
    RASCUNHO: "Rascunho",
    AGUARDANDO_APROVACAO: "Aguardando Aprovação",
    APROVADO: "Aprovado",
    EM_PRODUCAO: "Em Produção",
    OP_GERADA: "OP Gerada",
    REJEITADO: "Rejeitado",
    CANCELADO: "Cancelado",
    FATURADO: "Faturado",
  };
  return map[(status || "").toUpperCase()] ?? status;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(100, Math.round(value));
}

// ============================================================================
// 1. LISTA DE REPRESENTANTES (/vendas/representantes)
// ============================================================================

export function RepresentantesListView() {
  const [search, setSearch] = useState("");

  const repsQuery = useQuery({
    queryKey: ["fabrica", "vendas", "representantes"],
    queryFn: () => listSalesReps(),
  });

  const sortedReps = useMemo(() => {
    const items = [...(repsQuery.data?.items ?? [])];
    items.sort((a, b) => Number(b.valorVendido || 0) - Number(a.valorVendido || 0));
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter((rep) =>
      [rep.nome, rep.regiao, rep.email, rep.telefone]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [repsQuery.data?.items, search]);

  const totals = useMemo(() => {
    const list = repsQuery.data?.items ?? [];
    return {
      ativos: list.filter((r) => r.ativo).length,
      pares: list.reduce((acc, r) => acc + Number(r.paresVendidos || 0), 0),
      valor: list.reduce((acc, r) => acc + Number(r.valorVendido || 0), 0),
    };
  }, [repsQuery.data?.items]);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <Users className="h-4 w-4" />
            <span>Vendas Fábrica · Força Comercial</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Representantes Comerciais
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Ranking por valor vendido, atingimento de metas mensais, comissão e índice de devolução.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => repsQuery.refetch()}
            disabled={repsQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${repsQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button asChild size="sm">
            <Link href="/vendas/representantes/novo">
              <Plus className="h-4 w-4" />
              Novo Representante
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Representantes Ativos</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{totals.ativos}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Total Pares Vendidos</p>
          <p className="mt-1 text-2xl font-extrabold text-ink">{totals.pares.toLocaleString("pt-BR")}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Valor Total Vendido</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700">
            {formatCurrency(totals.valor)}
          </p>
        </Card>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, região, e-mail ou telefone..."
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/vendas/catalogo">
                <BookOpen className="h-4 w-4" />
                Catálogo Digital
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/vendas/pedidos-representante">
                <ClipboardList className="h-4 w-4" />
                Pedidos
              </Link>
            </Button>
          </div>
        </div>

        {repsQuery.isLoading ? (
          <div className="py-12 text-center text-sm text-subtle">Carregando representantes...</div>
        ) : repsQuery.isError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {(repsQuery.error as Error)?.message || "Erro ao carregar representantes."}
          </div>
        ) : sortedReps.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-semibold text-ink">Nenhum representante encontrado.</p>
            <p className="mt-1 text-xs text-subtle">
              Cadastre representantes comerciais para acompanhar metas, comissões e pedidos por grade.
            </p>
            <Button asChild size="sm" className="mt-4">
              <Link href="/vendas/representantes/novo">
                <Plus className="h-4 w-4" />
                Novo Representante
              </Link>
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Rank</th>
                  <th className="py-3 px-3">Representante / Região</th>
                  <th className="py-3 px-3">Vendido (Pares / R$)</th>
                  <th className="py-3 px-3">Meta Atingida × Meta</th>
                  <th className="py-3 px-3 text-right">Comissão</th>
                  <th className="py-3 px-3 text-right">% Devolução</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sortedReps.map((rep: ShoeSalesRep, idx: number) => {
                  const pos = rep.rankingPosicao ?? idx + 1;
                  const metaValor = Number(rep.metaValorMensal || 0);
                  const valorVendido = Number(rep.valorVendido || 0);
                  const pctMeta = Number(
                    rep.atingimentoMetaPct ??
                      (metaValor > 0 ? (valorVendido / metaValor) * 100 : 0),
                  );
                  const barPct = clampPct(pctMeta);
                  const pctDev = Number(rep.pctDevolucao || 0);

                  return (
                    <tr key={rep.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold ${
                            pos === 1
                              ? "bg-amber-100 text-amber-800"
                              : pos === 2
                                ? "bg-slate-200 text-slate-800"
                                : pos === 3
                                  ? "bg-orange-100 text-orange-800"
                                  : "bg-muted text-subtle"
                          }`}
                        >
                          #{pos}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <Link
                          href={`/vendas/representantes/${rep.id}`}
                          className="font-bold text-ink hover:underline"
                        >
                          {rep.nome}
                        </Link>
                        <p className="text-xs text-subtle">
                          {rep.regiao || "Sem região"} · {rep.email}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-bold text-ink">{formatCurrency(valorVendido)}</p>
                        <p className="text-xs text-subtle">
                          {Number(rep.paresVendidos || 0).toLocaleString("pt-BR")} pares
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <div className="w-44">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className={pctMeta >= 100 ? "text-emerald-700" : "text-ink"}>
                              {pctMeta.toFixed(1)}%
                            </span>
                            <span className="text-subtle">
                              {metaValor > 0 ? formatCurrency(metaValor) : `${rep.metaParesMensal} pares`}
                            </span>
                          </div>
                          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full transition-all ${
                                pctMeta >= 100
                                  ? "bg-emerald-500"
                                  : pctMeta >= 60
                                    ? "bg-amber-500"
                                    : "bg-indigo-500"
                              }`}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-ink">
                        {Number(rep.comissaoPct || 0).toFixed(1)}%
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Badge variant={pctDev > 5 ? "danger" : pctDev > 2 ? "warning" : "success"}>
                          {pctDev.toFixed(1)}%
                        </Badge>
                      </td>
                      <td className="py-3 px-3">
                        <Badge variant={rep.ativo ? "success" : "neutral"}>
                          {rep.ativo ? "Ativo" : "Inativo"}
                        </Badge>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            viewHref={`/vendas/representantes/${rep.id}`}
                            viewTitle="Ver representante"
                            extraActions={[
                              {
                                label: "Novo Pedido",
                                icon: ShoppingCart,
                                href: `/vendas/pedidos-representante/novo?repId=${rep.id}`,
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
// 2. NOVO REPRESENTANTE (/vendas/representantes/novo)
// ============================================================================

export function RepresentanteFormView() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [nome, setNome] = useState("");
  const [regiao, setRegiao] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [comissaoPct, setComissaoPct] = useState("5");
  const [metaParesMensal, setMetaParesMensal] = useState("500");
  const [metaValorMensal, setMetaValorMensal] = useState("50000");
  const [validationError, setValidationError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      createSalesRep({
        nome: nome.trim(),
        regiao: regiao.trim() || undefined,
        telefone: telefone.trim(),
        email: email.trim(),
        comissaoPct: Number(comissaoPct),
        metaParesMensal: Number(metaParesMensal),
        metaValorMensal: Number(metaValorMensal),
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "representantes"] });
      notify({
        title: "Representante cadastrado",
        description: `${created.nome} foi adicionado à equipe comercial.`,
        tone: "success",
      });
      router.push(`/vendas/representantes/${created.id}`);
    },
    onError: (err: Error) => {
      notify({
        title: "Erro ao cadastrar representante",
        description: err.message,
        tone: "error",
      });
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);

    if (!nome.trim() || !telefone.trim() || !email.trim()) {
      setValidationError("Preencha nome, telefone e e-mail.");
      return;
    }
    const comissao = Number(comissaoPct);
    if (!Number.isFinite(comissao) || comissao < 0 || comissao > 30) {
      setValidationError("A comissão deve estar entre 0% e 30%.");
      return;
    }
    const metaPares = Number(metaParesMensal);
    const metaValor = Number(metaValorMensal);
    if (!Number.isFinite(metaPares) || metaPares < 0) {
      setValidationError("A meta mensal de pares deve ser maior ou igual a 0.");
      return;
    }
    if (!Number.isFinite(metaValor) || metaValor < 0) {
      setValidationError("A meta mensal em valor (R$) deve ser maior ou igual a 0.");
      return;
    }
    createMutation.mutate();
  }

  return (
    <div className="min-w-0 max-w-2xl space-y-6">
      <div>
        <Link
          href="/vendas/representantes"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para Representantes
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
          Novo Representante Comercial
        </h1>
        <p className="mt-1 text-sm text-subtle">
          Defina região de atuação, percentual de comissão (0% a 30%) e metas mensais.
        </p>
      </div>

      <Card className="p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          {validationError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
              {validationError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Nome completo *</label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Carlos Mendes"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Região</label>
              <Input
                value={regiao}
                onChange={(e) => setRegiao(e.target.value)}
                placeholder="Ex: Sul / SP Interior"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Telefone *</label>
              <Input
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                placeholder="(16) 99999-0000"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">E-mail *</label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="representante@empresa.com.br"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Comissão (%) *</label>
              <Input
                type="number"
                step="0.1"
                min={0}
                max={30}
                value={comissaoPct}
                onChange={(e) => setComissaoPct(e.target.value)}
                required
              />
              <p className="mt-1 text-[11px] text-subtle">Permitido: 0% a 30%</p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Meta Pares / Mês</label>
              <Input
                type="number"
                min={0}
                value={metaParesMensal}
                onChange={(e) => setMetaParesMensal(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Meta Valor / Mês (R$)</label>
              <Input
                type="number"
                step="0.01"
                min={0}
                value={metaValorMensal}
                onChange={(e) => setMetaValorMensal(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/vendas/representantes">Cancelar</Link>
            </Button>
            <Button type="submit" size="sm" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Salvando..." : "Cadastrar Representante"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

// ============================================================================
// 3. DETALHE DO REPRESENTANTE (/vendas/representantes/[id])
// ============================================================================

export function RepresentanteDetailView({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [nome, setNome] = useState("");
  const [regiao, setRegiao] = useState("");
  const [telefone, setTelefone] = useState("");
  const [comissaoPct, setComissaoPct] = useState("5");
  const [metaParesMensal, setMetaParesMensal] = useState("0");
  const [metaValorMensal, setMetaValorMensal] = useState("0");
  const [ativo, setAtivo] = useState(true);

  const repQuery = useQuery({
    queryKey: ["fabrica", "vendas", "representantes", id],
    queryFn: () => getSalesRep(id),
    enabled: Boolean(id),
  });

  const rep = repQuery.data?.rep;
  const pedidos = repQuery.data?.pedidos ?? [];

  useEffect(() => {
    if (rep) {
      setNome(rep.nome);
      setRegiao(rep.regiao ?? "");
      setTelefone(rep.telefone);
      setComissaoPct(String(rep.comissaoPct ?? 5));
      setMetaParesMensal(String(rep.metaParesMensal ?? 0));
      setMetaValorMensal(String(rep.metaValorMensal ?? 0));
      setAtivo(Boolean(rep.ativo));
    }
  }, [rep]);

  const updateMutation = useMutation({
    mutationFn: () =>
      updateSalesRep(id, {
        nome: nome.trim(),
        regiao: regiao.trim() || null,
        telefone: telefone.trim(),
        comissaoPct: Number(comissaoPct),
        metaParesMensal: Number(metaParesMensal),
        metaValorMensal: Number(metaValorMensal),
        ativo,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "representantes", id] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "representantes"] });
      setEditing(false);
      notify({ title: "Representante atualizado", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao atualizar", description: err.message, tone: "error" });
    },
  });

  if (repQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Carregando representante...</div>;
  }

  if (repQuery.isError || !rep) {
    return (
      <Card className="p-6">
        <p className="text-sm font-semibold text-red-700">
          {(repQuery.error as Error)?.message || "Representante não encontrado."}
        </p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href="/vendas/representantes">Voltar para Representantes</Link>
        </Button>
      </Card>
    );
  }

  const pctMeta = Number(rep.atingimentoMetaPct || 0);

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/vendas/representantes"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Representantes
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">{rep.nome}</h1>
            <Badge variant={rep.ativo ? "success" : "neutral"}>
              {rep.ativo ? "Ativo" : "Inativo"}
            </Badge>
            {rep.rankingPosicao ? (
              <Badge variant="lime">
                <Award className="mr-1 h-3 w-3" />
                #{rep.rankingPosicao} Ranking
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-subtle">
            {rep.regiao || "Sem região"} · {rep.email} · {rep.telefone}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditing((v) => !v)}>
            {editing ? "Cancelar Edição" : "Editar Dados"}
          </Button>
          <Button asChild size="sm">
            <Link href={`/vendas/pedidos-representante/novo?repId=${rep.id}`}>
              <ShoppingCart className="h-4 w-4" />
              Novo Pedido
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Valor Vendido</p>
          <p className="mt-1 text-xl font-extrabold text-emerald-700">
            {formatCurrency(Number(rep.valorVendido || 0))}
          </p>
          <p className="text-xs text-subtle">
            Meta: {formatCurrency(Number(rep.metaValorMensal || 0))}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Pares Vendidos</p>
          <p className="mt-1 text-xl font-extrabold text-ink">
            {Number(rep.paresVendidos || 0).toLocaleString("pt-BR")}
          </p>
          <p className="text-xs text-subtle">Meta: {rep.metaParesMensal} pares</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Atingimento Meta</p>
          <p className="mt-1 text-xl font-extrabold text-ink">{pctMeta.toFixed(1)}%</p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-emerald-500"
              style={{ width: `${clampPct(pctMeta)}%` }}
            />
          </div>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Comissão / Devolução</p>
          <p className="mt-1 text-xl font-extrabold text-ink">
            {Number(rep.comissaoPct || 0).toFixed(1)}%
          </p>
          <p className="text-xs text-subtle">
            Devolução: {Number(rep.pctDevolucao || 0).toFixed(1)}% · Prazo:{" "}
            {Number(rep.pctPrazo || 0).toFixed(1)}%
          </p>
        </Card>
      </div>

      {editing && (
        <Card className="p-5">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-subtle">
            Editar Representante
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Nome</label>
              <Input value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Região</label>
              <Input value={regiao} onChange={(e) => setRegiao(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Telefone</label>
              <Input value={telefone} onChange={(e) => setTelefone(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Comissão (0-30%)</label>
              <Input
                type="number"
                step="0.1"
                min={0}
                max={30}
                value={comissaoPct}
                onChange={(e) => setComissaoPct(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Meta Pares/Mês</label>
              <Input
                type="number"
                min={0}
                value={metaParesMensal}
                onChange={(e) => setMetaParesMensal(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Meta Valor/Mês (R$)</label>
              <Input
                type="number"
                step="0.01"
                min={0}
                value={metaValorMensal}
                onChange={(e) => setMetaValorMensal(e.target.value)}
              />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-ink">
              <input
                type="checkbox"
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
                className="h-4 w-4 rounded border-line"
              />
              Representante ativo
            </label>
            <Button
              size="sm"
              onClick={() => {
                const c = Number(comissaoPct);
                if (c < 0 || c > 30) {
                  notify({ title: "Comissão deve ficar entre 0% e 30%", tone: "error" });
                  return;
                }
                updateMutation.mutate();
              }}
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending ? "Salvando..." : "Salvar Alterações"}
            </Button>
          </div>
        </Card>
      )}

      <Card className="min-w-0 p-5">
        <h2 className="mb-4 text-base font-extrabold text-ink">
          Pedidos Vinculados ({pedidos.length})
        </h2>
        {pedidos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-8 text-center text-xs text-subtle">
            Nenhum pedido registrado para este representante ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-2.5 pr-3">Pedido</th>
                  <th className="py-2.5 px-3">Data</th>
                  <th className="py-2.5 px-3 text-right">Pares</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3">Modalidade</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pedidos.map((order) => (
                  <tr key={order.id} className="hover:bg-muted/30">
                    <td className="py-2.5 pr-3 font-mono text-xs font-bold text-ink">
                      {order.id.slice(0, 8)}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-subtle">
                      {order.createdAt ? formatDate(order.createdAt, true) : "—"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-ink">
                      {order.totalPares}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-ink">
                      {formatCurrency(Number(order.totalValor || 0))}
                    </td>
                    <td className="py-2.5 px-3">
                      <Badge variant={order.prontaEntrega ? "info" : "neutral"}>
                        {order.prontaEntrega ? "Pronta Entrega" : "Produção"}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-3">
                      <Badge variant={repOrderStatusVariant(order.status)}>
                        {repOrderStatusLabel(order.status)}
                      </Badge>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <div className="flex justify-end">
                        <TabelaAcoes
                          viewHref={`/vendas/pedidos-representante/${order.id}`}
                          viewTitle="Ver pedido"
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
// 4. CATÁLOGO DIGITAL (/vendas/catalogo)
// ============================================================================

export function CatalogoView() {
  const queryClient = useQueryClient();
  const [modeloIdFilter, setModeloIdFilter] = useState("");
  const [corFilter, setCorFilter] = useState("");
  const [numeracaoFilter, setNumeracaoFilter] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const [newModeloId, setNewModeloId] = useState("");
  const [newFotoUrl, setNewFotoUrl] = useState("");
  const [newDestaque, setNewDestaque] = useState(false);
  const [newOrdem, setNewOrdem] = useState("0");

  const modelsQuery = useQuery({
    queryKey: ["fabrica", "modelos", "catalogo-select"],
    queryFn: () => listShoeModels(),
  });

  const catalogQuery = useQuery({
    queryKey: ["fabrica", "vendas", "catalogo", modeloIdFilter, corFilter, numeracaoFilter],
    queryFn: () =>
      listCatalog({
        modeloId: modeloIdFilter || undefined,
        cor: corFilter.trim() || undefined,
        numeracao: numeracaoFilter.trim() || undefined,
      }),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      saveCatalogItem({
        modeloId: newModeloId,
        fotoUrl: newFotoUrl.trim(),
        destaque: newDestaque,
        ordem: Number(newOrdem || 0),
        ativo: true,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "catalogo"] });
      setModalOpen(false);
      setNewModeloId("");
      setNewFotoUrl("");
      setNewDestaque(false);
      setNewOrdem("0");
      notify({ title: "Modelo vinculado ao catálogo digital", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao salvar item do catálogo", description: err.message, tone: "error" });
    },
  });

  const items = catalogQuery.data?.items ?? [];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <BookOpen className="h-4 w-4" />
            <span>Vendas Fábrica · Vitrine ao Vivo</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Catálogo Digital por Grade
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Modelos ativos com foto e disponibilidade de estoque ao vivo por numeração.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => catalogQuery.refetch()}
            disabled={catalogQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${catalogQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Vincular Modelo ao Catálogo
          </Button>
        </div>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-subtle">Modelo</label>
            <select
              value={modeloIdFilter}
              onChange={(e) => setModeloIdFilter(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
            >
              <option value="">Todos os modelos</option>
              {(modelsQuery.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.nomeModelo}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-subtle">Cor</label>
            <Input
              value={corFilter}
              onChange={(e) => setCorFilter(e.target.value)}
              placeholder="Ex: Preto, Caramelo..."
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-subtle">Numeração</label>
            <Input
              type="number"
              value={numeracaoFilter}
              onChange={(e) => setNumeracaoFilter(e.target.value)}
              placeholder="Ex: 38"
            />
          </div>
        </div>
      </Card>

      {catalogQuery.isLoading ? (
        <div className="py-12 text-center text-sm text-subtle">Carregando catálogo digital...</div>
      ) : catalogQuery.isError ? (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {(catalogQuery.error as Error)?.message || "Erro ao carregar catálogo."}
        </Card>
      ) : items.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-sm font-bold text-ink">Nenhum modelo encontrado no catálogo.</p>
          <p className="mt-1 text-xs text-subtle">
            Vincule um modelo ativo da Fábrica para exibi-lo com foto e estoque por numeração.
          </p>
          <Button size="sm" className="mt-4" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Vincular Modelo
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item: ShoeCatalogEntry) => {
            const modeloId = item.modeloId || item.modelId || item.model?.id || "";
            const nome = item.nomeModelo || item.model?.nomeModelo || "Modelo";
            const cor = item.corNome || item.model?.corNome || "—";
            const gradeInicio = item.gradeInicio ?? item.model?.gradeInicio;
            const gradeFim = item.gradeFim ?? item.model?.gradeFim;
            const preco = item.precoVendaSugerido ?? item.model?.precoVendaSugerido;
            const foto = item.fotoUrl || item.model?.goldenSampleFoto;
            const estoque = item.estoquePorTamanho ?? [];

            return (
              <Card key={item.id || modeloId} className="flex flex-col overflow-hidden">
                <Link
                  href={`/fabrica/modelos/${modeloId}`}
                  className="relative block h-44 w-full bg-muted/40"
                >
                  {foto ? (
                    <img
                      src={foto}
                      alt={nome}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center text-subtle">
                      <Package className="h-8 w-8" />
                      <span className="mt-1 text-xs font-semibold">Sem foto</span>
                    </div>
                  )}
                  {item.destaque && (
                    <span className="absolute left-3 top-3 rounded-full bg-lime px-2.5 py-1 text-[10px] font-extrabold uppercase text-ink shadow-sm">
                      Destaque
                    </span>
                  )}
                </Link>

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/fabrica/modelos/${modeloId}`}
                        className="block truncate text-base font-extrabold text-ink hover:underline"
                      >
                        {nome}
                      </Link>
                      <p className="text-xs text-subtle">
                        {cor}
                        {gradeInicio && gradeFim ? ` · Grade ${gradeInicio}–${gradeFim}` : ""}
                      </p>
                    </div>
                    {preco ? (
                      <span className="shrink-0 text-sm font-extrabold text-emerald-700">
                        {formatCurrency(Number(preco))}
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-3">
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-subtle">
                      Estoque ao vivo por numeração
                    </p>
                    {estoque.length === 0 ? (
                      <p className="text-xs text-subtle">Sem SKUs cadastrados.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {estoque
                          .slice()
                          .sort((a, b) => a.tamanho - b.tamanho)
                          .map((sz) => {
                            const zero = Number(sz.disponivel || 0) <= 0;
                            return (
                              <span
                                key={sz.skuId || sz.tamanho}
                                className={`inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-bold ${
                                  zero
                                    ? "border-red-200 bg-red-50 text-red-700"
                                    : "border-emerald-200 bg-emerald-50 text-emerald-800"
                                }`}
                              >
                                {sz.tamanho}: {sz.disponivel}
                              </span>
                            );
                          })}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 pt-2">
                    <Button asChild variant="outline" size="sm" className="flex-1">
                      <Link href={`/fabrica/modelos/${modeloId}`}>Ver Modelo</Link>
                    </Button>
                    <Button asChild size="sm" className="flex-1">
                      <Link href={`/vendas/pedidos-representante/novo?modeloId=${modeloId}`}>
                        <ShoppingCart className="h-3.5 w-3.5" />
                        Novo Pedido
                      </Link>
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogTitle>Vincular Modelo ao Catálogo Digital</DialogTitle>
          <DialogDescription>
            Selecione um modelo da Fábrica e informe a URL da foto comercial.
          </DialogDescription>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newModeloId || !newFotoUrl.trim()) {
                notify({ title: "Selecione o modelo e informe a URL da foto", tone: "error" });
                return;
              }
              saveMutation.mutate();
            }}
            className="mt-4 space-y-4"
          >
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Modelo *</label>
              <select
                value={newModeloId}
                onChange={(e) => {
                  const id = e.target.value;
                  setNewModeloId(id);
                  const found = (modelsQuery.data ?? []).find((m) => m.id === id);
                  if (found?.goldenSampleFoto && !newFotoUrl) {
                    setNewFotoUrl(found.goldenSampleFoto);
                  }
                }}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
                required
              >
                <option value="">Selecione um modelo...</option>
                {(modelsQuery.data ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} — {m.nomeModelo} ({m.corNome})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">URL da Foto *</label>
              <Input
                value={newFotoUrl}
                onChange={(e) => setNewFotoUrl(e.target.value)}
                placeholder="https://.../foto-modelo.jpg"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Ordem de Exibição</label>
                <Input
                  type="number"
                  min={0}
                  value={newOrdem}
                  onChange={(e) => setNewOrdem(e.target.value)}
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-ink">
                  <input
                    type="checkbox"
                    checked={newDestaque}
                    onChange={(e) => setNewDestaque(e.target.checked)}
                    className="h-4 w-4 rounded border-line"
                  />
                  Destaque no catálogo
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Salvando..." : "Salvar no Catálogo"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ============================================================================
// 5. LISTA DE PEDIDOS REPRESENTANTE (/vendas/pedidos-representante)
// ============================================================================

const REP_ORDER_STATUSES = [
  "TODOS",
  "RASCUNHO",
  "AGUARDANDO_APROVACAO",
  "APROVADO",
  "EM_PRODUCAO",
  "REJEITADO",
] as const;

export function PedidosRepresentanteListView() {
  const [repIdFilter, setRepIdFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("TODOS");

  const repsQuery = useQuery({
    queryKey: ["fabrica", "vendas", "representantes"],
    queryFn: () => listSalesReps(),
  });

  const ordersQuery = useQuery({
    queryKey: ["fabrica", "vendas", "pedidos-representante", repIdFilter, statusFilter],
    queryFn: () =>
      listRepOrders({
        repId: repIdFilter || undefined,
        status: statusFilter !== "TODOS" ? statusFilter : undefined,
      }),
  });

  const orders = ordersQuery.data?.items ?? [];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <ClipboardList className="h-4 w-4" />
            <span>Vendas Fábrica · Pedidos B2B</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Pedidos de Representante
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Pedidos por grade, aprovação comercial, pronta entrega e geração direta de Ordem de Produção.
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
            <Link href="/vendas/pedidos-representante/novo">
              <Plus className="h-4 w-4" />
              Novo Pedido
            </Link>
          </Button>
        </div>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="w-full lg:max-w-xs">
            <select
              value={repIdFilter}
              onChange={(e) => setRepIdFilter(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
            >
              <option value="">Todos os representantes</option>
              {(repsQuery.data?.items ?? []).map((rep) => (
                <option key={rep.id} value={rep.id}>
                  {rep.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {REP_ORDER_STATUSES.map((st) => (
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
                {st === "TODOS" ? "Todos" : repOrderStatusLabel(st)}
              </button>
            ))}
          </div>
        </div>

        {ordersQuery.isLoading ? (
          <div className="py-12 text-center text-sm text-subtle">Carregando pedidos...</div>
        ) : ordersQuery.isError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {(ordersQuery.error as Error)?.message || "Erro ao carregar pedidos."}
          </div>
        ) : orders.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-semibold text-ink">Nenhum pedido encontrado.</p>
            <Button asChild size="sm" className="mt-4">
              <Link href="/vendas/pedidos-representante/novo">
                <Plus className="h-4 w-4" />
                Criar Primeiro Pedido
              </Link>
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Pedido / Data</th>
                  <th className="py-3 px-3">Representante / Cliente</th>
                  <th className="py-3 px-3 text-right">Pares</th>
                  <th className="py-3 px-3 text-right">Total</th>
                  <th className="py-3 px-3">Flags</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {orders.map((order: ShoeRepOrder) => (
                  <tr key={order.id} className="hover:bg-muted/40">
                    <td className="py-3 pr-3">
                      <Link
                        href={`/vendas/pedidos-representante/${order.id}`}
                        className="font-mono text-xs font-bold text-ink hover:underline"
                      >
                        #{order.id.slice(0, 8)}
                      </Link>
                      <p className="text-xs text-subtle">
                        {order.createdAt ? formatDate(order.createdAt, true) : "—"}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <p className="font-bold text-ink">
                        {order.rep?.nome || order.repNome || order.repId.slice(0, 8)}
                      </p>
                      <p className="text-xs text-subtle">
                        Cliente:{" "}
                        {order.cliente?.name ||
                          order.cliente?.nome ||
                          order.clienteNome ||
                          order.clienteId.slice(0, 8)}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-ink">{order.totalPares}</td>
                    <td className="py-3 px-3 text-right font-bold text-ink">
                      {formatCurrency(Number(order.totalValor || 0))}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {order.prontaEntrega && <Badge variant="info">Pronta Entrega</Badge>}
                        {order.gradeFurada && <Badge variant="warning">Grade Furada</Badge>}
                        {order.talaoId && (
                          <Link href={`/fabrica/ordens/${order.talaoId}`}>
                            <Badge variant="lime">OP Gerada</Badge>
                          </Link>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant={repOrderStatusVariant(order.status)}>
                        {repOrderStatusLabel(order.status)}
                      </Badge>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="flex justify-end">
                        <TabelaAcoes
                          viewHref={`/vendas/pedidos-representante/${order.id}`}
                          viewTitle="Abrir pedido"
                          extraActions={
                            order.talaoId
                              ? [
                                  {
                                    label: "Abrir OP / Talão",
                                    icon: Factory,
                                    href: `/fabrica/ordens/${order.talaoId}`,
                                  },
                                ]
                              : []
                          }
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
// 6. NOVO PEDIDO REPRESENTANTE (/vendas/pedidos-representante/novo)
// ============================================================================

export function PedidoRepresentanteFormView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const initialModeloId = searchParams?.get("modeloId") ?? "";
  const initialRepId = searchParams?.get("repId") ?? "";

  const [repId, setRepId] = useState(initialRepId);
  const [clienteId, setClienteId] = useState("");
  const [modelId, setModelId] = useState(initialModeloId);
  const [prontaEntrega, setProntaEntrega] = useState(false);
  const [qtyBySku, setQtyBySku] = useState<Record<string, number>>({});
  const [aprovadorId, setAprovadorId] = useState("");
  const [motivoAprovacao, setMotivoAprovacao] = useState("");

  const repsQuery = useQuery({
    queryKey: ["fabrica", "vendas", "representantes"],
    queryFn: () => listSalesReps(),
  });

  const clientsQuery = useQuery({
    queryKey: ["clients", "fabrica-rep-order"],
    queryFn: () => listClients(),
  });

  const modelsQuery = useQuery({
    queryKey: ["fabrica", "modelos", "rep-order"],
    queryFn: () => listShoeModels(),
  });

  const selectedModelQuery = useQuery({
    queryKey: ["fabrica", "modelos", modelId],
    queryFn: () => getShoeModel(modelId),
    enabled: Boolean(modelId),
  });

  const finPosQuery = useQuery({
    queryKey: ["fabrica", "vendas", "posicao-financeira", clienteId],
    queryFn: () => getClientFinancialPosition(clienteId),
    enabled: Boolean(clienteId),
  });

  const skus: ShoeModelSku[] = useMemo(() => {
    const all = selectedModelQuery.data?.skus ?? [];
    return all
      .filter((s) => s.linha !== "SEGUNDA")
      .sort((a, b) => a.tamanho - b.tamanho);
  }, [selectedModelQuery.data?.skus]);

  useEffect(() => {
    setQtyBySku({});
  }, [modelId]);

  const { totalPares, totalValor, hasGradeFurada, stockErrors } = useMemo(() => {
    let pares = 0;
    let valor = 0;
    const errors: string[] = [];
    const selectedIndices: number[] = [];

    skus.forEach((sku, idx) => {
      const q = Number(qtyBySku[sku.id] || 0);
      if (q > 0) {
        selectedIndices.push(idx);
        pares += q;
        const preco = Number(
          sku.precoVenda ?? selectedModelQuery.data?.precoVendaSugerido ?? 0,
        );
        valor += q * preco;
        const disponivel = Math.max(0, Number(sku.saldoPares || 0) - Number(sku.reservado || 0));
        if (prontaEntrega && q > disponivel) {
          errors.push(`Tam. ${sku.tamanho}: pedido ${q} > disponível ${disponivel}`);
        }
      }
    });

    let furada = false;
    if (selectedIndices.length > 0 && skus.length > 1) {
      const first = selectedIndices[0];
      const last = selectedIndices[selectedIndices.length - 1];
      if (last - first + 1 > selectedIndices.length) {
        furada = true;
      } else if (selectedIndices.length < skus.length && pares < 12) {
        furada = true;
      }
    }

    return { totalPares: pares, totalValor: valor, hasGradeFurada: furada, stockErrors: errors };
  }, [skus, qtyBySku, selectedModelQuery.data?.precoVendaSugerido, prontaEntrega]);

  const needsApprovalNote = hasGradeFurada || (totalPares > 0 && totalPares < 12);

  const createMutation = useMutation({
    mutationFn: (mode: "rascunho" | "enviar") => {
      const itens = skus
        .filter((sku) => Number(qtyBySku[sku.id] || 0) > 0)
        .map((sku) => ({
          skuId: sku.id,
          numeracao: sku.tamanho,
          qtdPares: Number(qtyBySku[sku.id]),
          precoPar: Number(
            sku.precoVenda ?? selectedModelQuery.data?.precoVendaSugerido ?? 0,
          ),
        }));

      return createRepOrder({
        repId,
        clienteId,
        modelId: modelId || undefined,
        prontaEntrega,
        salvarComoRascunho: mode === "rascunho",
        enviarParaAprovacao: mode === "enviar",
        aprovadorId: aprovadorId.trim() || undefined,
        motivoAprovacao: motivoAprovacao.trim() || undefined,
        totalPares,
        itens,
      });
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "pedidos-representante"] });
      notify({
        title: "Pedido salvo com sucesso",
        description: `Status: ${repOrderStatusLabel(created.status)}`,
        tone: "success",
      });
      router.push(`/vendas/pedidos-representante/${created.id}`);
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao salvar pedido", description: err.message, tone: "error" });
    },
  });

  function adjustQty(skuId: string, delta: number) {
    setQtyBySku((prev) => {
      const next = Math.max(0, Number(prev[skuId] || 0) + delta);
      return { ...prev, [skuId]: next };
    });
  }

  function submitOrder(mode: "rascunho" | "enviar") {
    if (!repId || !clienteId || !modelId) {
      notify({ title: "Selecione representante, cliente e modelo", tone: "error" });
      return;
    }
    if (totalPares <= 0) {
      notify({ title: "Informe pelo menos 1 par na grade", tone: "error" });
      return;
    }
    if (prontaEntrega && stockErrors.length > 0) {
      notify({
        title: "Estoque insuficiente para Pronta Entrega",
        description: stockErrors.join(" | "),
        tone: "error",
      });
      return;
    }
    createMutation.mutate(mode);
  }

  const fin = finPosQuery.data;

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <Link
          href="/vendas/pedidos-representante"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para Pedidos
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
          Novo Pedido de Representante
        </h1>
        <p className="mt-1 text-sm text-subtle">
          Monte a grade por numeração, confira a posição financeira do cliente e envie para aprovação.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card className="p-5">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-subtle">
              1. Representante, Cliente e Modelo
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Representante *</label>
                <select
                  value={repId}
                  onChange={(e) => setRepId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
                >
                  <option value="">Selecione...</option>
                  {(repsQuery.data?.items ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Cliente *</label>
                <select
                  value={clienteId}
                  onChange={(e) => setClienteId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
                >
                  <option value="">Selecione...</option>
                  {(clientsQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nomeFantasia || c.razaoSocial || c.nome || c.id}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-ink">Modelo *</label>
                <select
                  value={modelId}
                  onChange={(e) => setModelId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-line bg-white px-3 text-sm text-ink"
                >
                  <option value="">Selecione...</option>
                  {(modelsQuery.data ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {m.nomeModelo} ({m.corNome})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {clienteId && (
              <div className="mt-4 rounded-2xl border border-line bg-surface p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-subtle">
                  Posição Financeira do Cliente (Tempo Real)
                </p>
                {finPosQuery.isLoading ? (
                  <p className="mt-2 text-xs text-subtle">Consultando financeiro...</p>
                ) : fin ? (
                  <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <p className="text-[11px] text-subtle">A Receber</p>
                      <p className="text-sm font-extrabold text-ink">
                        {formatCurrency(Number(fin.aReceber || 0))}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-subtle">Vencido</p>
                      <p
                        className={`text-sm font-extrabold ${
                          Number(fin.vencido || 0) > 0 ? "text-red-700" : "text-emerald-700"
                        }`}
                      >
                        {formatCurrency(Number(fin.vencido || 0))}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-subtle">Limite Crédito</p>
                      <p className="text-sm font-extrabold text-ink">
                        {formatCurrency(Number(fin.limite || 0))}
                      </p>
                    </div>
                    <div className="flex items-center">
                      <Badge variant={fin.acimaLimite ? "danger" : "success"}>
                        {fin.acimaLimite ? "Acima do Limite" : "Dentro do Limite"}
                      </Badge>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-subtle">Posição financeira indisponível.</p>
                )}
              </div>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-subtle">
                2. Montagem de Grade por Numeração
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-ink">
                <input
                  type="checkbox"
                  checked={prontaEntrega}
                  onChange={(e) => setProntaEntrega(e.target.checked)}
                  className="h-4 w-4 rounded border-line"
                />
                Pronta Entrega (validar estoque)
              </label>
            </div>

            {!modelId ? (
              <p className="mt-4 text-xs text-subtle">
                Selecione um modelo acima para montar a grade de numerações.
              </p>
            ) : selectedModelQuery.isLoading ? (
              <p className="mt-4 text-xs text-subtle">Carregando grade do modelo...</p>
            ) : skus.length === 0 ? (
              <p className="mt-4 text-xs text-amber-700">
                Este modelo ainda não possui SKUs de 1ª linha cadastrados.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {skus.map((sku) => {
                  const qty = Number(qtyBySku[sku.id] || 0);
                  const disponivel = Math.max(
                    0,
                    Number(sku.saldoPares || 0) - Number(sku.reservado || 0),
                  );
                  const excede = prontaEntrega && qty > disponivel;
                  return (
                    <div
                      key={sku.id}
                      className={`rounded-2xl border p-3 ${
                        excede
                          ? "border-red-300 bg-red-50"
                          : qty > 0
                            ? "border-ink/40 bg-lime/15"
                            : "border-line bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-extrabold text-ink">Tam. {sku.tamanho}</span>
                        <span
                          className={`text-[11px] font-bold ${
                            disponivel <= 0 ? "text-red-600" : "text-emerald-700"
                          }`}
                        >
                          Est: {disponivel}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => adjustQty(sku.id, -1)}
                          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-white text-ink hover:bg-muted"
                          aria-label={`Diminuir tamanho ${sku.tamanho}`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={qty}
                          onChange={(e) =>
                            setQtyBySku((prev) => ({
                              ...prev,
                              [sku.id]: Math.max(0, Number(e.target.value || 0)),
                            }))
                          }
                          className="h-8 w-full min-w-0 rounded-lg border border-line bg-white text-center text-sm font-extrabold text-ink"
                        />
                        <button
                          type="button"
                          onClick={() => adjustQty(sku.id, 1)}
                          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-white text-ink hover:bg-muted"
                          aria-label={`Aumentar tamanho ${sku.tamanho}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {stockErrors.length > 0 && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                <p className="font-extrabold">Estoque insuficiente para Pronta Entrega:</p>
                <ul className="mt-1 list-disc pl-4">
                  {stockErrors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            {needsApprovalNote && (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900">
                  <AlertTriangle className="h-4 w-4" />
                  <span>
                    {hasGradeFurada
                      ? "Grade furada detectada"
                      : "Pedido abaixo de 12 pares"}{" "}
                    — informe aprovador e justificativa (opcional)
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-ink">Aprovador</label>
                    <Input
                      value={aprovadorId}
                      onChange={(e) => setAprovadorId(e.target.value)}
                      placeholder="Nome ou ID do aprovador"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-ink">
                      Motivo da Exceção
                    </label>
                    <Input
                      value={motivoAprovacao}
                      onChange={(e) => setMotivoAprovacao(e.target.value)}
                      placeholder="Ex: Reposição urgente cliente VIP"
                    />
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-4">
          <Card className="p-5">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-subtle">
              Resumo do Pedido
            </h2>
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-subtle">Total de Pares</span>
                <span className="text-lg font-extrabold text-ink">{totalPares}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-subtle">Valor Estimado</span>
                <span className="text-lg font-extrabold text-emerald-700">
                  {formatCurrency(totalValor)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-subtle">Modalidade</span>
                <Badge variant={prontaEntrega ? "info" : "neutral"}>
                  {prontaEntrega ? "Pronta Entrega" : "Sob Encomenda"}
                </Badge>
              </div>
              {hasGradeFurada && (
                <div className="flex items-center justify-between">
                  <span className="text-subtle">Alerta</span>
                  <Badge variant="warning">Grade Furada</Badge>
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-col gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={createMutation.isPending}
                onClick={() => submitOrder("rascunho")}
              >
                Salvar como Rascunho
              </Button>
              <Button
                type="button"
                variant="lime"
                disabled={createMutation.isPending}
                onClick={() => submitOrder("enviar")}
              >
                <Send className="h-4 w-4" />
                {createMutation.isPending
                  ? "Enviando..."
                  : "Enviar para Aprovação / Confirmar"}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 7. DETALHE DO PEDIDO REPRESENTANTE (/vendas/pedidos-representante/[id])
// ============================================================================

export function PedidoRepresentanteDetailView({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [motivoRejeicao, setMotivoRejeicao] = useState("");
  const [generatedTalaoId, setGeneratedTalaoId] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ["fabrica", "vendas", "pedidos-representante", id],
    queryFn: () => getRepOrder(id),
    enabled: Boolean(id),
  });

  const approveMutation = useMutation({
    mutationFn: () => approveRepOrder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "pedidos-representante", id] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "pedidos-representante"] });
      notify({ title: "Pedido aprovado com sucesso", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao aprovar pedido", description: err.message, tone: "error" });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: () => rejectRepOrder(id, { motivoRejeicao: motivoRejeicao.trim() }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "pedidos-representante", id] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "pedidos-representante"] });
      setRejectOpen(false);
      setMotivoRejeicao("");
      notify({ title: "Pedido rejeitado", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao rejeitar pedido", description: err.message, tone: "error" });
    },
  });

  const generateOpMutation = useMutation({
    mutationFn: () => generateOpFromRepOrder(id),
    onSuccess: (res) => {
      const talaoId = res.talao?.id || res.order?.talaoId || null;
      if (talaoId) setGeneratedTalaoId(talaoId);
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "pedidos-representante", id] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "vendas", "pedidos-representante"] });
      notify({
        title: "Ordem de Produção gerada",
        description: res.talao?.talaoNumero
          ? `Talão ${res.talao.talaoNumero} criado no PCP.`
          : "Talão criado com sucesso.",
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao gerar OP", description: err.message, tone: "error" });
    },
  });

  if (detailQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Carregando pedido...</div>;
  }

  if (detailQuery.isError || !detailQuery.data?.order) {
    return (
      <Card className="p-6">
        <p className="text-sm font-semibold text-red-700">
          {(detailQuery.error as Error)?.message || "Pedido não encontrado."}
        </p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href="/vendas/pedidos-representante">Voltar para Pedidos</Link>
        </Button>
      </Card>
    );
  }

  const { order, items, rep, cliente, talao } = detailQuery.data;
  const talaoId = generatedTalaoId || talao?.id || order.talaoId || null;
  const statusUpper = (order.status || "").toUpperCase();
  const canApproveOrReject = statusUpper === "AGUARDANDO_APROVACAO" || statusUpper === "RASCUNHO";
  const canGenerateOp = statusUpper === "APROVADO" && !talaoId;
  const fin = order.posicaoFinanceiraSnapshot;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/vendas/pedidos-representante"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Pedidos
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">
              Pedido #{order.id.slice(0, 8)}
            </h1>
            <Badge variant={repOrderStatusVariant(order.status)}>
              {repOrderStatusLabel(order.status)}
            </Badge>
            {order.prontaEntrega && <Badge variant="info">Pronta Entrega</Badge>}
            {order.gradeFurada && <Badge variant="warning">Grade Furada</Badge>}
          </div>
          <p className="mt-1 text-sm text-subtle">
            Representante: {rep?.nome || order.repId} · Cliente:{" "}
            {cliente?.name || cliente?.nome || order.clienteId}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canApproveOrReject && (
            <>
              <Button
                size="sm"
                variant="lime"
                onClick={() => approveMutation.mutate()}
                disabled={approveMutation.isPending}
              >
                <CheckCircle2 className="h-4 w-4" />
                {approveMutation.isPending ? "Aprovando..." : "Aprovar"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRejectOpen(true)}
                disabled={rejectMutation.isPending}
              >
                <XCircle className="h-4 w-4" />
                Rejeitar
              </Button>
            </>
          )}
          <Button
            size="sm"
            onClick={() => generateOpMutation.mutate()}
            disabled={!canGenerateOp || generateOpMutation.isPending}
            title={
              canGenerateOp
                ? "Gerar Ordem de Produção no PCP"
                : "Disponível somente para pedidos APROVADOS sem OP gerada"
            }
          >
            <Factory className="h-4 w-4" />
            {generateOpMutation.isPending ? "Gerando OP..." : "Gerar OP"}
          </Button>
        </div>
      </div>

      {talaoId && (
        <Card className="flex flex-col gap-3 border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Factory className="h-5 w-5 text-emerald-700" />
            <div>
              <p className="text-sm font-extrabold text-emerald-900">
                Ordem de Produção vinculada {talao?.talaoNumero ? `(${talao.talaoNumero})` : ""}
              </p>
              <p className="text-xs text-emerald-800">
                O talão já foi enviado para a fila do PCP da Fábrica.
              </p>
            </div>
          </div>
          <Button asChild size="sm">
            <Link href={`/fabrica/ordens/${talaoId}`}>Abrir Ordem / Talão</Link>
          </Button>
        </Card>
      )}

      {order.motivoRejeicao && (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p className="font-extrabold">Motivo da Rejeição:</p>
          <p className="mt-1 text-xs">{order.motivoRejeicao}</p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">Totais do Pedido</p>
          <div className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-subtle">Total de Pares</span>
              <span className="font-extrabold text-ink">{order.totalPares}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-subtle">Valor Total</span>
              <span className="font-extrabold text-emerald-700">
                {formatCurrency(Number(order.totalValor || 0))}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-subtle">Criado em</span>
              <span className="font-semibold text-ink">
                {order.createdAt ? formatDate(order.createdAt, true) : "—"}
              </span>
            </div>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <p className="text-xs font-bold uppercase tracking-wider text-subtle">
            Posição Financeira do Cliente (Snapshot)
          </p>
          {fin ? (
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <p className="text-xs text-subtle">A Receber</p>
                <p className="font-extrabold text-ink">
                  {formatCurrency(Number(fin.aReceber || 0))}
                </p>
              </div>
              <div>
                <p className="text-xs text-subtle">Vencido</p>
                <p
                  className={`font-extrabold ${
                    Number(fin.vencido || 0) > 0 ? "text-red-700" : "text-emerald-700"
                  }`}
                >
                  {formatCurrency(Number(fin.vencido || 0))}
                </p>
              </div>
              <div>
                <p className="text-xs text-subtle">Limite</p>
                <p className="font-extrabold text-ink">
                  {formatCurrency(Number(fin.limite || 0))}
                </p>
              </div>
              <div className="flex items-center">
                <Badge variant={fin.acimaLimite ? "danger" : "success"}>
                  {fin.acimaLimite ? "Acima do Limite" : "Regular"}
                </Badge>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-subtle">Sem snapshot financeiro registrado.</p>
          )}
        </Card>
      </div>

      <Card className="min-w-0 p-5">
        <h2 className="mb-4 text-base font-extrabold text-ink">
          Itens da Grade ({items.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                <th className="py-2.5 pr-3">Numeração</th>
                <th className="py-2.5 px-3">SKU</th>
                <th className="py-2.5 px-3 text-right">Qtd (pares)</th>
                <th className="py-2.5 px-3 text-right">Preço/Par</th>
                <th className="py-2.5 pl-3 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((item, idx) => (
                <tr key={item.id || `${item.skuId}-${idx}`}>
                  <td className="py-2.5 pr-3 font-extrabold text-ink">{item.numeracao}</td>
                  <td className="py-2.5 px-3 font-mono text-xs text-subtle">
                    {item.sku || item.skuId.slice(0, 8)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-ink">{item.qtdPares}</td>
                  <td className="py-2.5 px-3 text-right text-ink">
                    {formatCurrency(Number(item.precoPar || 0))}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-extrabold text-ink">
                    {formatCurrency(
                      Number(item.totalItem ?? Number(item.qtdPares) * Number(item.precoPar || 0)),
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogTitle>Rejeitar Pedido</DialogTitle>
          <DialogDescription>
            Informe o motivo da rejeição para registrar no histórico do representante.
          </DialogDescription>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!motivoRejeicao.trim()) {
                notify({ title: "Informe o motivo da rejeição", tone: "error" });
                return;
              }
              rejectMutation.mutate();
            }}
            className="mt-4 space-y-4"
          >
            <div>
              <label className="mb-1 block text-xs font-bold text-ink">Motivo da Rejeição *</label>
              <Input
                value={motivoRejeicao}
                onChange={(e) => setMotivoRejeicao(e.target.value)}
                placeholder="Ex: Cliente com título vencido / grade fora do padrão"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setRejectOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="danger"
                disabled={rejectMutation.isPending}
              >
                {rejectMutation.isPending ? "Rejeitando..." : "Confirmar Rejeição"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
