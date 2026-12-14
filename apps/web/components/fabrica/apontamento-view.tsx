"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ClipboardCheck,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  createStageLog,
  listProductionOrders,
  listStageLogs,
  type ShoeStageLog,
  type StageName,
} from "@/lib/services/fabrica-service";
import { formatDate } from "@/lib/utils";

const STAGES: Array<{ id: StageName; label: string }> = [
  { id: "corte", label: "1. Corte" },
  { id: "pesponto", label: "2. Pesponto" },
  { id: "montagem", label: "3. Montagem" },
  { id: "acabamento", label: "4. Acabamento" },
  { id: "expedicao", label: "5. Expedição" },
];

export function ApontamentoView() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const [talaoId, setTalaoId] = useState(searchParams?.get("talaoId") || "");
  const [etapa, setEtapa] = useState<StageName>("corte");
  const [qrCodeBipado, setQrCodeBipado] = useState("");
  const [operadorId, setOperadorId] = useState("");
  const [operadorNome, setOperadorNome] = useState("");
  const [tamanho, setTamanho] = useState("");
  const [qtdApontada, setQtdApontada] = useState("1");
  const [loteMaterial, setLoteMaterial] = useState("");
  const [defeito, setDefeito] = useState(false);
  const [observacao, setObservacao] = useState("");
  const [fotoDefeito, setFotoDefeito] = useState("");
  const [detectorMetalOk, setDetectorMetalOk] = useState(true);
  const [codigoCaixa, setCodigoCaixa] = useState("");

  const ordersQuery = useQuery({
    queryKey: ["fabrica", "ordens"],
    queryFn: () => listProductionOrders(),
  });

  const logsQuery = useQuery({
    queryKey: ["fabrica", "apontamento", talaoId],
    queryFn: () => listStageLogs({ talaoId: talaoId || undefined, limit: 50 }),
    refetchInterval: 15000,
  });

  useEffect(() => {
    if (!talaoId && (ordersQuery.data ?? []).length > 0) {
      setTalaoId(ordersQuery.data![0].id);
    }
  }, [ordersQuery.data, talaoId]);

  const selectedOrder = useMemo(
    () => (ordersQuery.data ?? []).find((o) => o.id === talaoId),
    [ordersQuery.data, talaoId],
  );

  // Auto-preenche talão e tamanho quando o operador bipa um QR conhecido
  const handleQrChange = (value: string) => {
    setQrCodeBipado(value);
    const trimmed = value.trim();
    if (!trimmed) return;
    for (const op of ordersQuery.data ?? []) {
      const kit = (op.qrKitsJson ?? []).find(
        (k) => k.qrCode?.toLowerCase() === trimmed.toLowerCase(),
      );
      if (kit) {
        setTalaoId(op.id);
        setTamanho(String(kit.tamanho));
        setQtdApontada(String(kit.pares));
        break;
      }
    }
  };

  const validationError = useMemo(() => {
    if (!talaoId) return "Selecione um talão ou bipe um QR de kit.";
    if (!operadorId.trim()) return "Operador obrigatório (informe matrícula/ID do operador).";
    if ((Number(qtdApontada) || 0) <= 0) return "Quantidade apontada deve ser maior que zero.";
    if (etapa === "corte" && !loteMaterial.trim()) {
      return "Na etapa de Corte, informe o Lote do Material para rastreabilidade.";
    }
    if (defeito && (!observacao.trim() || !fotoDefeito.trim())) {
      return "Quando defeito está marcado, Observação e Foto do Defeito são obrigatórias.";
    }
    if (etapa === "expedicao" && !codigoCaixa.trim()) {
      return "Na Expedição, bipe ou informe o Código da Caixa coletiva.";
    }
    return null;
  }, [talaoId, operadorId, qtdApontada, etapa, loteMaterial, defeito, observacao, fotoDefeito, codigoCaixa]);

  const mutation = useMutation({
    mutationFn: () =>
      createStageLog({
        talaoId,
        etapa,
        operadorId: operadorId.trim(),
        operadorNome: operadorNome.trim() || operadorId.trim(),
        qrCodeBipado: qrCodeBipado.trim() || null,
        tamanho: tamanho ? Number(tamanho) : null,
        qtdApontada: Number(qtdApontada) || 1,
        loteMaterial: etapa === "corte" ? loteMaterial.trim() : null,
        defeito,
        observacao: observacao.trim() || null,
        fotoDefeito: defeito ? fotoDefeito.trim() : null,
        detalhesJson: {
          ...(etapa === "acabamento" ? { detectorMetalAprovado: detectorMetalOk } : {}),
          ...(etapa === "expedicao" ? { codigoCaixa: codigoCaixa.trim() } : {}),
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "apontamento"] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "ordens"] });
      queryClient.invalidateQueries({ queryKey: ["fabrica", "pcp"] });
      setQrCodeBipado("");
      setObservacao("");
      setFotoDefeito("");
      setDefeito(false);
      setCodigoCaixa("");
      notify({
        title: "Apontamento registrado",
        description: `Etapa ${etapa.toUpperCase()} atualizada em tempo real.`,
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao registrar apontamento", description: err.message, tone: "error" });
    },
  });

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <QrCode className="h-4 w-4" />
            <span>Fábrica de Calçado · Chão de Fábrica</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Apontamento por Etapa (QR / Manual)
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Bipe o QR do kit ou lance manualmente: Corte → Pesponto → Montagem → Acabamento → Expedição.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="lime">
            <Link href={talaoId ? `/fabrica/qualidade/novo?talaoId=${talaoId}` : "/fabrica/qualidade/novo"}>
              <ClipboardCheck className="h-4 w-4" />
              Nova Inspeção
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => logsQuery.refetch()}
            disabled={logsQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${logsQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar Histórico
          </Button>
        </div>
      </div>

      {/* Formulário rápido */}
      <Card className="p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (validationError) {
              notify({ title: "Revise o apontamento", description: validationError, tone: "error" });
              return;
            }
            mutation.mutate();
          }}
          className="space-y-5"
        >
          {/* Seletor de Etapa */}
          <div>
            <label className="mb-2 block text-xs font-bold uppercase text-subtle">
              Etapa de Produção *
            </label>
            <div className="flex flex-wrap gap-2">
              {STAGES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setEtapa(st.id)}
                  className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                    etapa === st.id
                      ? "bg-ink text-white"
                      : "border border-line bg-white text-ink hover:bg-muted"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Bipar QR do Kit (ou digitar)
              </label>
              <Input
                value={qrCodeBipado}
                onChange={(e) => handleQrChange(e.target.value)}
                placeholder="Ex.: QR-TAL-2026-001-T40-K1"
                autoFocus
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Talão / OP *
              </label>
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
                Operador (ID / Matrícula) *
              </label>
              <Input
                value={operadorId}
                onChange={(e) => setOperadorId(e.target.value)}
                placeholder="Ex.: OP-014"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Nome do Operador
              </label>
              <Input
                value={operadorNome}
                onChange={(e) => setOperadorNome(e.target.value)}
                placeholder="Ex.: João Silva"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Tamanho (opcional)
              </label>
              <Input
                type="number"
                value={tamanho}
                onChange={(e) => setTamanho(e.target.value)}
                placeholder="Ex.: 40"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Qtd. Apontada (pares) *
              </label>
              <Input
                type="number"
                min="1"
                value={qtdApontada}
                onChange={(e) => setQtdApontada(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Campos condicionais por etapa */}
          {etapa === "corte" && (
            <div className="rounded-xl border border-line bg-muted/20 p-4">
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Lote do Material (Obrigatório no Corte) *
              </label>
              <Input
                value={loteMaterial}
                onChange={(e) => setLoteMaterial(e.target.value)}
                placeholder="Ex.: LOTE-COURO-2026-88A"
                required
              />
            </div>
          )}

          {etapa === "acabamento" && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-bold text-indigo-950">
                <input
                  type="checkbox"
                  checked={detectorMetalOk}
                  onChange={(e) => setDetectorMetalOk(e.target.checked)}
                  className="h-4 w-4"
                />
                <ShieldCheck className="h-4 w-4 text-indigo-700" />
                Passagem no Detector de Metal aprovada (sem fragmentos metálicos)
              </label>
            </div>
          )}

          {etapa === "expedicao" && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <label className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase text-emerald-900">
                <Box className="h-4 w-4" />
                Bipagem de Caixa Coletiva (Obrigatório na Expedição) *
              </label>
              <Input
                value={codigoCaixa}
                onChange={(e) => setCodigoCaixa(e.target.value)}
                placeholder="Ex.: CX-2026-0041"
                required
              />
            </div>
          )}

          {/* Defeito */}
          <div className="rounded-xl border border-line p-4 space-y-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-ink">
              <input
                type="checkbox"
                checked={defeito}
                onChange={(e) => setDefeito(e.target.checked)}
                className="h-4 w-4"
              />
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Registrar Defeito / Ocorrência neste apontamento (exige observação + foto)
            </label>

            {defeito && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-red-700">
                    Observação do Defeito *
                  </label>
                  <Input
                    value={observacao}
                    onChange={(e) => setObservacao(e.target.value)}
                    placeholder="Descreva o defeito encontrado..."
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-red-700">
                    Foto do Defeito (URL) *
                  </label>
                  <Input
                    value={fotoDefeito}
                    onChange={(e) => setFotoDefeito(e.target.value)}
                    placeholder="https://.../foto-defeito.jpg"
                    required
                  />
                </div>
              </div>
            )}
          </div>

          {selectedOrder && (
            <div className="flex flex-wrap gap-3 text-xs text-subtle">
              <span>
                Talão selecionado: <strong className="text-ink">{selectedOrder.talaoNumero}</strong>
              </span>
              <span>Cortados: {selectedOrder.cortados}</span>
              <span>Na banca: {selectedOrder.naBanca}</span>
              <span>Montados: {selectedOrder.montados}</span>
              <span>Acabados: {selectedOrder.acabados}</span>
              <span>Expedidos: {selectedOrder.expedidos}</span>
            </div>
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={mutation.isPending || Boolean(validationError)}>
              <CheckCircle2 className="h-4 w-4" />
              {mutation.isPending ? "Registrando..." : "Registrar Apontamento"}
            </Button>
          </div>
        </form>
      </Card>

      {/* Histórico em Tempo Real */}
      <Card className="min-w-0 p-4 sm:p-5">
        <h2 className="mb-4 text-base font-extrabold text-ink">
          Histórico de Apontamentos em Tempo Real ({(logsQuery.data ?? []).length})
        </h2>

        {logsQuery.isLoading ? (
          <div className="py-8 text-center text-sm text-subtle">Carregando histórico...</div>
        ) : (logsQuery.data ?? []).length === 0 ? (
          <div className="py-8 text-center text-sm text-subtle">
            Nenhum apontamento registrado para este filtro ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-2.5 pr-3">Data / Hora</th>
                  <th className="py-2.5 px-3">Talão</th>
                  <th className="py-2.5 px-3">Etapa</th>
                  <th className="py-2.5 px-3">Operador</th>
                  <th className="py-2.5 px-3 text-right">Tam / Qtd</th>
                  <th className="py-2.5 px-3">Lote / QR</th>
                  <th className="py-2.5 pl-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(logsQuery.data ?? []).map((log: ShoeStageLog) => (
                  <tr key={log.id} className={log.defeito ? "bg-red-50/50" : ""}>
                    <td className="py-2.5 pr-3 text-xs text-subtle">
                      {formatDate(log.dataHora, true)}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-ink">
                      {log.talao?.talaoNumero || log.talaoNumero || log.talaoId.slice(0, 8)}
                    </td>
                    <td className="py-2.5 px-3">
                      <Badge variant="info">{log.etapa}</Badge>
                    </td>
                    <td className="py-2.5 px-3 text-xs font-semibold text-ink">
                      {log.operadorNome || log.operadorId}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs font-bold text-ink">
                      {log.tamanho ? `T${log.tamanho} · ` : ""}
                      {log.qtdApontada}p
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-subtle">
                      {log.loteMaterial || log.qrCodeBipado || "—"}
                    </td>
                    <td className="py-2.5 pl-3">
                      {log.defeito ? (
                        <Badge variant="danger">Defeito</Badge>
                      ) : (
                        <Badge variant="success">OK</Badge>
                      )}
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
