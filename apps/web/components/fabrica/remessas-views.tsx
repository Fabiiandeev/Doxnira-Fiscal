"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CircleDollarSign,
  ExternalLink,
  FileText,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Truck,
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
  approveDispatchRework,
  confirmDispatchReceipt,
  createDispatch,
  generateDispatchPayment,
  getDispatch,
  getDispatchReceiptHtml,
  listDispatches,
  listProductionOrders,
  listWorkshops,
  registerDispatchReturn,
  type ComplexidadeBanca,
  type ShoeWorkshopDispatch,
} from "@/lib/services/fabrica-service";
import { formatCurrency, formatDate } from "@/lib/utils";

function dispatchStatusVariant(status: string): "success" | "warning" | "info" | "danger" | "neutral" {
  const s = status.toUpperCase();
  if (s.includes("PAGO") || s.includes("ENCERR") || s.includes("CONCLU")) return "success";
  if (s.includes("ATRAS") || s.includes("CANCEL")) return "danger";
  if (s.includes("ENVIAD") || s.includes("RECEB") || s.includes("RETORN")) return "info";
  return "warning";
}

// ============================================================================
// LISTA DE REMESSAS PARA BANCA
// ============================================================================

export function RemessasListView() {
  const searchParams = useSearchParams();
  const bancaIdParam = searchParams?.get("bancaId") || "";

  const dispatchesQuery = useQuery({
    queryKey: ["fabrica", "banca", "remessas", bancaIdParam],
    queryFn: () => listDispatches(bancaIdParam ? { bancaId: bancaIdParam } : undefined),
  });

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <Truck className="h-4 w-4" />
            <span>Fábrica de Calçado · Banca de Pesponto</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Remessas para Banca
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Controle em 5 passos: envio com etiquetas e comprovante, recebimento, retorno + QC, retrabalho e pagamento no Financeiro.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => dispatchesQuery.refetch()}
            disabled={dispatchesQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${dispatchesQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button asChild size="sm">
            <Link href="/fabrica/banca/remessas/novo">
              <Plus className="h-4 w-4" />
              Nova Remessa
            </Link>
          </Button>
        </div>
      </div>

      <Card className="min-w-0 p-4 sm:p-5">
        {dispatchesQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-subtle">Carregando remessas...</div>
        ) : (dispatchesQuery.data ?? []).length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-semibold text-ink">Nenhuma remessa registrada.</p>
            <Button asChild size="sm" className="mt-3">
              <Link href="/fabrica/banca/remessas/novo">
                <Plus className="h-4 w-4" />
                Criar primeira remessa
              </Link>
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Remessa / Talão</th>
                  <th className="py-3 px-3">Banca</th>
                  <th className="py-3 px-3 text-right">Env. / Ret. / Saldo</th>
                  <th className="py-3 px-3">Previsão Retorno</th>
                  <th className="py-3 px-3 text-right">Valor a Pagar</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(dispatchesQuery.data ?? []).map((d: ShoeWorkshopDispatch) => (
                  <tr key={d.id} className="hover:bg-muted/40">
                    <td className="py-3 pr-3">
                      <Link
                        href={`/fabrica/banca/remessas/${d.id}`}
                        className="font-extrabold text-ink hover:underline"
                      >
                        {d.remessaNumero}
                      </Link>
                      <p className="text-xs text-subtle">
                        Talão {d.talao?.talaoNumero || d.talaoNumero || d.talaoId.slice(0, 8)}
                      </p>
                    </td>
                    <td className="py-3 px-3 font-semibold text-ink">
                      {d.banca?.nome || d.bancaNome || d.bancaId.slice(0, 8)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs font-bold text-ink">
                      {d.totalEnviado} / {d.totalRetornado} /{" "}
                      <span className={d.saldoBanca > 0 ? "text-amber-700" : "text-emerald-700"}>
                        {d.saldoBanca}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <span className={d.atrasada ? "font-extrabold text-red-600" : "text-subtle"}>
                        {formatDate(d.dataRetornoPrevista)}
                        {d.atrasada ? " (ATRASADA)" : ""}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-ink">
                      {formatCurrency(Number(d.valorAPagar || 0))}
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant={dispatchStatusVariant(d.status)}>{d.status}</Badge>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="flex justify-end">
                        <TabelaAcoes
                          viewHref={`/fabrica/banca/remessas/${d.id}`}
                          viewTitle="Abrir 5 passos da remessa"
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
// NOVA REMESSA PARA BANCA
// ============================================================================

export function RemessaFormView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const ordersQuery = useQuery({
    queryKey: ["fabrica", "ordens"],
    queryFn: () => listProductionOrders(),
  });

  const workshopsQuery = useQuery({
    queryKey: ["fabrica", "bancas"],
    queryFn: () => listWorkshops({ active: true }),
  });

  const [talaoId, setTalaoId] = useState(searchParams?.get("talaoId") || "");
  const [bancaId, setBancaId] = useState("");
  const [complexidade, setComplexidade] = useState<ComplexidadeBanca>("medio");
  const [kits, setKits] = useState<Record<string, number>>({});
  const [cfopRemessa, setCfopRemessa] = useState("");
  const [cfopRetorno, setCfopRetorno] = useState("");
  const [dataRetornoPrevista, setDataRetornoPrevista] = useState("");

  const selectedOrder = useMemo(
    () => (ordersQuery.data ?? []).find((o) => o.id === talaoId),
    [ordersQuery.data, talaoId],
  );

  const eligibleWorkshops = useMemo(() => {
    const all = workshopsQuery.data ?? [];
    if (!selectedOrder) return all;
    return all.filter((w) => {
      const modelos = w.modelosAtendidosJson;
      if (!Array.isArray(modelos) || modelos.length === 0) return true;
      return modelos.includes(selectedOrder.modelId);
    });
  }, [workshopsQuery.data, selectedOrder]);

  useEffect(() => {
    if (selectedOrder) {
      setKits({ ...(selectedOrder.qtdPorNumeracaoJson || {}) });
    }
  }, [selectedOrder]);

  useEffect(() => {
    if (!bancaId && eligibleWorkshops.length > 0) {
      setBancaId(eligibleWorkshops[0].id);
    }
  }, [eligibleWorkshops, bancaId]);

  const totalEnviado = useMemo(
    () => Object.values(kits).reduce((acc, n) => acc + (Number(n) || 0), 0),
    [kits],
  );

  const selectedWorkshop = useMemo(
    () => (workshopsQuery.data ?? []).find((w) => w.id === bancaId),
    [workshopsQuery.data, bancaId],
  );

  const precoPorPar = Number(selectedWorkshop?.precosComplexidadeJson?.[complexidade] ?? 0);

  const mutation = useMutation({
    mutationFn: () =>
      createDispatch({
        talaoId,
        bancaId,
        complexidade,
        precoPorPar: precoPorPar > 0 ? precoPorPar : undefined,
        kitsEnviadosJson: kits,
        cfopRemessa: cfopRemessa.trim() || null,
        cfopRetorno: cfopRetorno.trim() || null,
        dataRetornoPrevista: dataRetornoPrevista || null,
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "banca", "remessas"] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "banca", "saldo"] });
      notify({
        title: `Remessa ${created.remessaNumero} criada`,
        description: "Etiquetas por kit geradas. Prossiga com o comprovante e confirmação.",
        tone: "success",
      });
      router.push(`/fabrica/banca/remessas/${created.id}`);
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao criar remessa", description: err.message, tone: "error" });
    },
  });

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <Link
          href="/fabrica/banca/remessas"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para Remessas
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
          Nova Remessa para Banca de Pesponto
        </h1>
      </div>

      {/* Aviso explícito obrigatório */}
      <div className="flex items-start gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-xs text-indigo-950">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
        <div>
          <p className="font-extrabold">Remessa para banca NÃO é venda</p>
          <p className="mt-0.5">
            Esta movimentação caracteriza remessa para industrialização/pesponto por encomenda. Não gera faturamento nem receita de vendas.
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!talaoId || !bancaId || totalEnviado <= 0) {
            notify({
              title: "Preencha talão, banca e kits",
              tone: "error",
            });
            return;
          }
          mutation.mutate();
        }}
        className="space-y-5"
      >
        <Card className="p-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">Talão / OP *</label>
            <select
              value={talaoId}
              onChange={(e) => setTalaoId(e.target.value)}
              className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
              required
            >
              <option value="">Selecione um talão...</option>
              {(ordersQuery.data ?? []).map((op) => (
                <option key={op.id} value={op.id}>
                  {op.talaoNumero} — {op.modeloNomeSnapshot} ({op.qtdTotalPares}p)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">
              Banca Elegível *
            </label>
            <select
              value={bancaId}
              onChange={(e) => setBancaId(e.target.value)}
              className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
              required
            >
              <option value="">Selecione a banca...</option>
              {eligibleWorkshops.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.nome} (Prazo {w.prazoDias}d)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">
              Complexidade / Preço Par
            </label>
            <select
              value={complexidade}
              onChange={(e) => setComplexidade(e.target.value as ComplexidadeBanca)}
              className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
            >
              <option value="simples">
                Simples ({formatCurrency(Number(selectedWorkshop?.precosComplexidadeJson?.simples ?? 0))})
              </option>
              <option value="medio">
                Médio ({formatCurrency(Number(selectedWorkshop?.precosComplexidadeJson?.medio ?? 0))})
              </option>
              <option value="complexo">
                Complexo ({formatCurrency(Number(selectedWorkshop?.precosComplexidadeJson?.complexo ?? 0))})
              </option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">CFOP Remessa</label>
            <Input
              value={cfopRemessa}
              onChange={(e) => setCfopRemessa(e.target.value)}
              placeholder="Ex.: 5901"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">CFOP Retorno</label>
            <Input
              value={cfopRetorno}
              onChange={(e) => setCfopRetorno(e.target.value)}
              placeholder="Ex.: 5902"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">Retorno Previsto</label>
            <Input
              type="date"
              value={dataRetornoPrevista}
              onChange={(e) => setDataRetornoPrevista(e.target.value)}
            />
          </div>
        </Card>

        {(!cfopRemessa.trim() || !cfopRetorno.trim()) && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-bold text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            CFOP de remessa/retorno não informado: <strong>Validar com contador</strong> (ex.: 5901/5902 ou 6901/6902 conforme UF).
          </div>
        )}

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-ink">Kits Enviados por Numeração</h2>
            <Badge variant="info">
              {totalEnviado} pares · Est. {formatCurrency(totalEnviado * precoPorPar)}
            </Badge>
          </div>
          {Object.keys(kits).length === 0 ? (
            <p className="text-xs text-subtle">Selecione um talão para carregar os kits por numeração.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
              {Object.entries(kits).map(([tam, qtd]) => (
                <div key={tam} className="rounded-xl border border-line bg-muted/20 p-2 text-center">
                  <label className="block text-[11px] font-bold text-subtle">Tam {tam}</label>
                  <Input
                    type="number"
                    min="0"
                    value={qtd}
                    onChange={(e) =>
                      setKits((prev) => ({
                        ...prev,
                        [tam]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="mt-1 h-9 text-center font-bold"
                  />
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" asChild>
            <Link href="/fabrica/banca/remessas">Cancelar</Link>
          </Button>
          <Button type="submit" disabled={mutation.isPending || !talaoId || !bancaId || totalEnviado <= 0}>
            {mutation.isPending ? "Enviando..." : "Registrar Remessa"}
          </Button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// DETALHE DA REMESSA — OS 5 PASSOS
// ============================================================================

export function RemessaDetailView({ id }: { id: string }) {
  const queryClient = useQueryClient();

  const dispatchQuery = useQuery({
    queryKey: ["fabrica", "banca", "remessas", id],
    queryFn: () => getDispatch(id),
    enabled: Boolean(id),
  });

  const [ocorrencia, setOcorrencia] = useState("");
  const [aprovados, setAprovados] = useState("0");
  const [retrabalho, setRetrabalho] = useState("0");
  const [reprovados, setReprovados] = useState("0");
  const [perda, setPerda] = useState("0");
  const [motivoDefeito, setMotivoDefeito] = useState("");
  const [qcConcluido, setQcConcluido] = useState(true);
  const [qtdAprovarRetrabalho, setQtdAprovarRetrabalho] = useState("0");
  const [receiptLoading, setReceiptLoading] = useState(false);

  const dispatch = dispatchQuery.data;

  useEffect(() => {
    if (dispatch) {
      setAprovados(String(dispatch.aprovados || dispatch.totalEnviado));
      setRetrabalho(String(dispatch.retrabalho || 0));
      setReprovados(String(dispatch.reprovados || 0));
      setPerda(String(dispatch.perda || 0));
      setQtdAprovarRetrabalho(String(dispatch.retrabalho || 0));
    }
  }, [dispatch]);

  const confirmReceiptMutation = useMutation({
    mutationFn: () => confirmDispatchReceipt(id, { ocorrenciaRecebimento: ocorrencia.trim() || null }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "banca", "remessas", id] });
      notify({ title: "Recebimento confirmado pela banca", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao confirmar recebimento", description: err.message, tone: "error" });
    },
  });

  const returnMutation = useMutation({
    mutationFn: () => {
      const aprov = Number(aprovados) || 0;
      const retr = Number(retrabalho) || 0;
      const repr = Number(reprovados) || 0;
      const perd = Number(perda) || 0;
      return registerDispatchReturn(id, {
        paresRetornadosJson: dispatch?.kitsEnviadosJson || {},
        aprovados: aprov,
        retrabalho: retr,
        reprovados: repr,
        perda: perd,
        motivosDefeitoJson: motivoDefeito.trim()
          ? [{ motivo: motivoDefeito.trim(), quantidade: retr + repr + perd }]
          : [],
        qcConcluido,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "banca", "remessas", id] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "banca", "saldo"] });
      notify({ title: "Retorno e QC registrados", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao registrar retorno", description: err.message, tone: "error" });
    },
  });

  const reworkMutation = useMutation({
    mutationFn: () =>
      approveDispatchRework(id, {
        quantidadeAprovada: Number(qtdAprovarRetrabalho) || 0,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "banca", "remessas", id] });
      notify({ title: "Retrabalho aprovado", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao aprovar retrabalho", description: err.message, tone: "error" });
    },
  });

  const paymentMutation = useMutation({
    mutationFn: () => generateDispatchPayment(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "banca", "remessas", id] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "banca", "saldo"] });
      notify({
        title: "Pagamento gerado no Financeiro",
        description: `Conta a pagar criada (${formatCurrency(res.valorAPagar)}).`,
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao gerar pagamento", description: err.message, tone: "error" });
    },
  });

  const handleOpenReceipt = async () => {
    setReceiptLoading(true);
    try {
      const html = await getDispatchReceiptHtml(id);
      const win = window.open("", "_blank");
      if (win) {
        win.document.open();
        win.document.write(html);
        win.document.close();
      }
      queryClient.invalidateQueries({ queryKey: ["fabrica", "banca", "remessas", id] });
    } catch (err) {
      notify({
        title: "Erro ao abrir comprovante",
        description: (err as Error).message,
        tone: "error",
      });
    } finally {
      setReceiptLoading(false);
    }
  };

  if (dispatchQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Carregando remessa...</div>;
  }

  if (dispatchQuery.isError || !dispatch) {
    return (
      <Card className="p-6">
        <p className="text-sm font-semibold text-red-700">
          {(dispatchQuery.error as Error)?.message || "Remessa não encontrada."}
        </p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href="/fabrica/banca/remessas">Voltar</Link>
        </Button>
      </Card>
    );
  }

  const canGeneratePayment = Boolean(dispatch.qcConcluido) && !dispatch.payableId;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/fabrica/banca/remessas"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Remessas
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">
              {dispatch.remessaNumero}
            </h1>
            <Badge variant={dispatchStatusVariant(dispatch.status)}>{dispatch.status}</Badge>
            <Badge variant="info">Não é venda</Badge>
          </div>
          <p className="mt-1 text-sm text-subtle">
            Banca: <strong>{dispatch.banca?.nome || dispatch.bancaNome || dispatch.bancaId}</strong> ·
            Talão: <strong>{dispatch.talao?.talaoNumero || dispatch.talaoNumero || dispatch.talaoId}</strong>
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={handleOpenReceipt}
          disabled={receiptLoading}
        >
          <Printer className="h-4 w-4" />
          {receiptLoading ? "Gerando..." : "Comprovante PDF/HTML"}
        </Button>
      </div>

      {/* Resumo numérico */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-bold uppercase text-subtle">Enviados</p>
          <p className="text-2xl font-extrabold text-ink">{dispatch.totalEnviado}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase text-subtle">Aprovados QC</p>
          <p className="text-2xl font-extrabold text-emerald-700">{dispatch.aprovados}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase text-subtle">Saldo na Banca</p>
          <p className="text-2xl font-extrabold text-amber-700">{dispatch.saldoBanca}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase text-subtle">Valor a Pagar</p>
          <p className="text-2xl font-extrabold text-ink">
            {formatCurrency(Number(dispatch.valorAPagar || 0))}
          </p>
        </Card>
      </div>

      {/* PASSO 1: Etiquetas por Kit & Comprovante */}
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <FileText className="h-4 w-4" />
            Passo 1 · Etiquetas por Kit &amp; Comprovante
          </h2>
          <Badge variant={dispatch.comprovanteGerado ? "success" : "neutral"}>
            {dispatch.comprovanteGerado ? "Comprovante gerado" : "Pendente"}
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {(dispatch.etiquetasJson ?? []).map((et, idx) => (
            <div key={idx} className="rounded-xl border border-line bg-muted/20 p-2.5 text-xs">
              <p className="font-mono font-bold text-ink">
                {et.qrCode || `${dispatch.remessaNumero}-T${et.tamanho}`}
              </p>
              <p className="text-subtle">
                Tam {et.tamanho} · {et.pares}p
              </p>
            </div>
          ))}
        </div>
      </Card>

      {/* PASSO 2: Confirmar Recebimento */}
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <CheckCircle2 className="h-4 w-4" />
            Passo 2 · Confirmar Recebimento na Banca
          </h2>
          <Badge variant={dispatch.recebimentoConfirmadoEm ? "success" : "warning"}>
            {dispatch.recebimentoConfirmadoEm
              ? `Confirmado em ${formatDate(dispatch.recebimentoConfirmadoEm, true)}`
              : "Aguardando confirmação"}
          </Badge>
        </div>
        {!dispatch.recebimentoConfirmadoEm && (
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              value={ocorrencia}
              onChange={(e) => setOcorrencia(e.target.value)}
              placeholder="Ocorrência no recebimento (opcional)"
              className="flex-1"
            />
            <Button
              size="sm"
              onClick={() => confirmReceiptMutation.mutate()}
              disabled={confirmReceiptMutation.isPending}
              className="h-11"
            >
              Confirmar Recebimento
            </Button>
          </div>
        )}
      </Card>

      {/* PASSO 3: Registrar Retorno + QC */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <ShieldCheck className="h-4 w-4" />
            Passo 3 · Registrar Retorno &amp; Controle de Qualidade (QC)
          </h2>
          <Badge variant={dispatch.qcConcluido ? "success" : "warning"}>
            {dispatch.qcConcluido ? "QC Concluído" : "QC Pendente"}
          </Badge>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-subtle">Aprovados</label>
            <Input type="number" min="0" value={aprovados} onChange={(e) => setAprovados(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-subtle">Retrabalho</label>
            <Input type="number" min="0" value={retrabalho} onChange={(e) => setRetrabalho(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-subtle">Reprovados</label>
            <Input type="number" min="0" value={reprovados} onChange={(e) => setReprovados(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-subtle">Perda</label>
            <Input type="number" min="0" value={perda} onChange={(e) => setPerda(e.target.value)} />
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input
            value={motivoDefeito}
            onChange={(e) => setMotivoDefeito(e.target.value)}
            placeholder="Motivo de defeito / retrabalho (se houver)"
            className="flex-1"
          />
          <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
            <input
              type="checkbox"
              checked={qcConcluido}
              onChange={(e) => setQcConcluido(e.target.checked)}
            />
            Marcar QC como concluído
          </label>
          <Button
            size="sm"
            onClick={() => returnMutation.mutate()}
            disabled={returnMutation.isPending}
            className="h-11"
          >
            {returnMutation.isPending ? "Salvando..." : "Registrar Retorno + QC"}
          </Button>
        </div>
      </Card>

      {/* PASSO 4: Aprovar Retrabalho */}
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <RotateCcw className="h-4 w-4" />
            Passo 4 · Aprovar Retrabalho
          </h2>
          <Badge variant={dispatch.retrabalho > 0 ? "warning" : "neutral"}>
            {dispatch.retrabalho} par(es) em retrabalho
          </Badge>
        </div>
        {dispatch.retrabalho > 0 ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Input
              type="number"
              min="1"
              max={dispatch.retrabalho}
              value={qtdAprovarRetrabalho}
              onChange={(e) => setQtdAprovarRetrabalho(e.target.value)}
              className="sm:w-44"
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => reworkMutation.mutate()}
              disabled={reworkMutation.isPending || Number(qtdAprovarRetrabalho) <= 0}
            >
              Aprovar Retrabalho
            </Button>
          </div>
        ) : (
          <p className="text-xs text-subtle">Nenhum par pendente de aprovação de retrabalho.</p>
        )}
      </Card>

      {/* PASSO 5: Gerar Pagamento no Financeiro */}
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
            <CircleDollarSign className="h-4 w-4" />
            Passo 5 · Gerar Pagamento no Financeiro
          </h2>
          <Badge variant={dispatch.payableId ? "success" : dispatch.qcConcluido ? "info" : "warning"}>
            {dispatch.payableId
              ? "Conta a Pagar Gerada"
              : dispatch.qcConcluido
                ? "Pronto para pagamento"
                : "Bloqueado até concluir QC"}
          </Badge>
        </div>

        {dispatch.payableId ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
            <div>
              <p className="font-extrabold">Pagamento lançado em Contas a Pagar!</p>
              <p className="mt-0.5">
                Valor: <strong>{formatCurrency(Number(dispatch.valorAPagar || 0))}</strong> · Apenas pares aprovados no QC.
              </p>
            </div>
            <Button asChild size="sm">
              <Link href="/financeiro/contas-pagar">
                <ExternalLink className="h-4 w-4" />
                Abrir Contas a Pagar
              </Link>
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-subtle">
              {dispatch.qcConcluido
                ? `Será gerada conta a pagar de ${formatCurrency(Number(dispatch.valorAPagar || 0))} referente aos ${dispatch.aprovados} pares aprovados.`
                : "Conclua o QC no Passo 3 para habilitar a geração do pagamento no Financeiro."}
            </p>
            <Button
              size="sm"
              onClick={() => paymentMutation.mutate()}
              disabled={!canGeneratePayment || paymentMutation.isPending}
            >
              <CircleDollarSign className="h-4 w-4" />
              {paymentMutation.isPending ? "Gerando..." : "Gerar Pagamento no Financeiro"}
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
