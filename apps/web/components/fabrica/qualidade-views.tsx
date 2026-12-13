"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  FlaskConical,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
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
  addQualityLabTest,
  approveQualityInspection,
  createQualityInspection,
  generateQualityReport,
  getQualityInspection,
  getQualityReportHtml,
  getQualitySuggestion,
  listProductionOrders,
  listQualityInspections,
  type CreateLabTestPayload,
  type DefectSeverity,
  type Iso2859Row,
  type LabTestType,
  type QualityDecision,
  type QualityGate,
  type ShoeLabTest,
  type ShoeQualityDefect,
  type ShoeQualityInspection,
} from "@/lib/services/fabrica-service";
import { formatDate } from "@/lib/utils";

const GATES: QualityGate[] = ["IQC", "IPC", "PSI"];
const DECISIONS: QualityDecision[] = [
  "APROVADO",
  "RETRABALHO",
  "SEGUNDA_LINHA",
  "REPROVADO",
  "SUCATA",
];

const LAB_TEST_SPECS: Record<
  string,
  { label: string; defaultUnit: string; hint: string; subtipos?: string[] }
> = {
  PEEL: {
    label: "Peel (Descolagem de Sola)",
    defaultUnit: "N/mm",
    hint: "Peel mínimo 4,0 N/mm (tênis/bota) | 3,0 N/mm (casual)",
    subtipos: ["tenis", "bota", "casual"],
  },
  FLEXAO: {
    label: "Flexão (Ross / Satra)",
    defaultUnit: "mm",
    hint: "Flexão trinca ≤ 2mm",
  },
  ABRASAO: {
    label: "Abrasão DIN",
    defaultUnit: "mm³",
    hint: "Abrasão ≤ 180 mm³",
  },
  HIDROLISE: {
    label: "Hidrólise (PU / Adesivo)",
    defaultUnit: "N/mm",
    hint: "Hidrólise ≥ 3,0 N/mm",
  },
  COSTURA: {
    label: "Resistência de Costura",
    defaultUnit: "N/mm",
    hint: "Costura ≥ 15 N/mm",
  },
  ILHOS: {
    label: "Arrancamento de Ilhós",
    defaultUnit: "N",
    hint: "Ilhós ≥ 250 N",
  },
};

const DEFAULT_ISO_2859_TABLE: Iso2859Row[] = [
  { faixaMin: 2, faixaMax: 8, codigo: "A", amostra: 2, ac: 0, re: 1 },
  { faixaMin: 9, faixaMax: 15, codigo: "B", amostra: 3, ac: 0, re: 1 },
  { faixaMin: 16, faixaMax: 25, codigo: "C", amostra: 5, ac: 0, re: 1 },
  { faixaMin: 26, faixaMax: 50, codigo: "D", amostra: 8, ac: 0, re: 1 },
  { faixaMin: 51, faixaMax: 90, codigo: "E", amostra: 13, ac: 1, re: 2 },
  { faixaMin: 91, faixaMax: 150, codigo: "F", amostra: 20, ac: 1, re: 2 },
  { faixaMin: 151, faixaMax: 280, codigo: "G", amostra: 32, ac: 2, re: 3 },
  { faixaMin: 281, faixaMax: 500, codigo: "H", amostra: 50, ac: 3, re: 4 },
  { faixaMin: 501, faixaMax: 1200, codigo: "J", amostra: 80, ac: 5, re: 6 },
  { faixaMin: 1201, faixaMax: 3200, codigo: "K", amostra: 125, ac: 7, re: 8 },
  { faixaMin: 3201, faixaMax: null, codigo: "L", amostra: 200, ac: 10, re: 11 },
];

export function QualityDecisionBadge({ decisao }: { decisao: string }) {
  const norm = (decisao || "").toUpperCase();
  if (norm === "APROVADO") {
    return <Badge variant="success">APROVADO</Badge>;
  }
  if (norm === "RETRABALHO") {
    return <Badge variant="warning">RETRABALHO</Badge>;
  }
  if (norm === "SEGUNDA_LINHA") {
    return (
      <Badge className="bg-purple-100 text-purple-700" variant="neutral">
        SEGUNDA LINHA
      </Badge>
    );
  }
  if (norm === "REPROVADO" || norm === "SUCATA") {
    return <Badge variant="danger">{norm}</Badge>;
  }
  return <Badge variant="neutral">{decisao || "—"}</Badge>;
}

function SeverityBadge({ gravidade }: { gravidade: string }) {
  const g = (gravidade || "").toUpperCase();
  if (g === "CRITICO") return <Badge variant="danger">CRÍTICO</Badge>;
  if (g === "MAIOR") return <Badge variant="warning">MAIOR</Badge>;
  return <Badge variant="info">MENOR</Badge>;
}

function openHtmlInPrintWindow(html: string, title = "Laudo de Qualidade") {
  if (typeof window === "undefined") return;
  const win = window.open("", "_blank", "noopener,noreferrer");
  if (!win) {
    notify({
      title: "Pop-up bloqueado",
      description: "Libere pop-ups no navegador para abrir o laudo imprimível.",
      tone: "error",
    });
    return;
  }
  const docHtml = html.includes("<html")
    ? html
    : `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8" /><title>${title}</title><style>body{font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#111827;line-height:1.5}pre{white-space:pre-wrap;font-family:inherit}</style></head><body>${html}</body></html>`;
  win.document.open();
  win.document.write(docHtml);
  win.document.close();
}

// ============================================================================
// 1. LISTA DE INSPEÇÕES DE QUALIDADE (/fabrica/qualidade)
// ============================================================================

export function QualidadeListView() {
  const [search, setSearch] = useState("");
  const [gateFilter, setGateFilter] = useState("TODOS");
  const [decisaoFilter, setDecisaoFilter] = useState("TODAS");

  const inspectionsQuery = useQuery({
    queryKey: ["fabrica", "qualidade", gateFilter, decisaoFilter],
    queryFn: () =>
      listQualityInspections({
        gate: gateFilter !== "TODOS" ? gateFilter : undefined,
        decisao: decisaoFilter !== "TODAS" ? decisaoFilter : undefined,
        page: 1,
        pageSize: 50,
      }),
  });

  const filtered = useMemo(() => {
    const list = inspectionsQuery.data?.items ?? [];
    const term = search.trim().toLowerCase();
    if (!term) return list;
    return list.filter((insp) =>
      [
        insp.gate,
        insp.decisao,
        insp.inspectorNome,
        insp.inspectorId,
        insp.productionOrder?.talaoNumero,
        insp.talao?.talaoNumero,
        insp.productionOrder?.modeloNomeSnapshot,
        insp.talao?.modeloNomeSnapshot,
        insp.motivo,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term)),
    );
  }, [inspectionsQuery.data, search]);

  const handleOpenLaudo = async (inspectionId: string) => {
    try {
      const html = await getQualityReportHtml(inspectionId);
      openHtmlInPrintWindow(html, `Laudo ${inspectionId.slice(0, 8)}`);
    } catch {
      try {
        const generated = await generateQualityReport(inspectionId);
        if (generated.html || generated.texto) {
          openHtmlInPrintWindow(generated.html || `<pre>${generated.texto}</pre>`);
        }
      } catch (err) {
        notify({
          title: "Erro ao abrir laudo",
          description: err instanceof Error ? err.message : undefined,
          tone: "error",
        });
      }
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-subtle">
            <ClipboardCheck className="h-4 w-4" />
            <span>Fábrica de Calçado · Garantia de Qualidade</span>
          </div>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
            Qualidade (AQL ISO 2859-1)
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Inspeções por gate (IQC, IPC, PSI), classificação de defeitos, testes laboratoriais e laudos imprimíveis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => inspectionsQuery.refetch()}
            disabled={inspectionsQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${inspectionsQuery.isFetching ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button asChild size="sm">
            <Link href="/fabrica/qualidade/novo">
              <Plus className="h-4 w-4" />
              Nova Inspeção
            </Link>
          </Button>
        </div>
      </div>

      <Card className="min-w-0 space-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por talão, modelo, inspetor ou motivo..."
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1">
              {["TODOS", ...GATES].map((gate) => (
                <button
                  key={gate}
                  type="button"
                  onClick={() => setGateFilter(gate)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    gateFilter === gate
                      ? "bg-ink text-white"
                      : "border border-line bg-white text-ink hover:bg-muted"
                  }`}
                >
                  {gate}
                </button>
              ))}
            </div>

            <select
              value={decisaoFilter}
              onChange={(e) => setDecisaoFilter(e.target.value)}
              aria-label="Filtrar por decisão"
              className="h-9 rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink"
            >
              <option value="TODAS">Todas decisões</option>
              {DECISIONS.map((d) => (
                <option key={d} value={d}>
                  {d.replace("_", " ")}
                </option>
              ))}
            </select>
          </div>
        </div>

        {inspectionsQuery.isLoading ? (
          <div className="py-10 text-center text-sm text-subtle">Carregando inspeções...</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-semibold text-ink">Nenhuma inspeção de qualidade encontrada.</p>
            <Button asChild size="sm" className="mt-3">
              <Link href="/fabrica/qualidade/novo">
                <Plus className="h-4 w-4" />
                Registrar primeira inspeção
              </Link>
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-bold uppercase tracking-wider text-subtle">
                  <th className="py-3 pr-3">Talão / Modelo</th>
                  <th className="py-3 px-3">Gate</th>
                  <th className="py-3 px-3 text-right">Lote / Amostra</th>
                  <th className="py-3 px-3">Defeitos (C / M / m)</th>
                  <th className="py-3 px-3">Decisão</th>
                  <th className="py-3 px-3">Inspetor / Data</th>
                  <th className="py-3 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((insp: ShoeQualityInspection) => {
                  const order = insp.talao ?? insp.productionOrder;
                  return (
                    <tr key={insp.id} className="hover:bg-muted/40">
                      <td className="py-3 pr-3">
                        <Link
                          href={`/fabrica/qualidade/${insp.id}`}
                          className="font-extrabold text-ink hover:underline"
                        >
                          {order?.talaoNumero || insp.productionOrderId.slice(0, 8)}
                        </Link>
                        <p className="text-xs text-subtle">
                          {order?.modeloNomeSnapshot || "Talão"}
                          {order?.corSnapshot ? ` · ${order.corSnapshot}` : ""}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <Badge variant="dark">{insp.gate}</Badge>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs font-bold text-ink">
                        {insp.loteTamanho} / {insp.amostraTamanho}
                        <span className="block text-[10px] font-normal text-subtle">
                          AQL {Number(insp.aqlNivel || 2.5).toFixed(1)}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs">
                        <span className="font-bold text-red-700">{insp.defeitosCriticos}</span>
                        {" / "}
                        <span className="font-bold text-amber-700">{insp.defeitosMaiores}</span>
                        {" / "}
                        <span className="font-bold text-indigo-700">{insp.defeitosMenores}</span>
                      </td>
                      <td className="py-3 px-3">
                        <QualityDecisionBadge decisao={insp.decisao} />
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <p className="font-semibold text-ink">
                          {insp.inspectorNome || insp.inspectorId}
                        </p>
                        <p className="text-subtle">{formatDate(insp.createdAt, true)}</p>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            viewHref={`/fabrica/qualidade/${insp.id}`}
                            viewTitle="Ver Inspeção"
                            extraActions={[
                              {
                                label: "Ver Talão",
                                href: `/fabrica/ordens/${insp.productionOrderId}`,
                                icon: FileText,
                              },
                              {
                                label: "Abrir Laudo Imprimível",
                                onClick: () => handleOpenLaudo(insp.id),
                                icon: Printer,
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
// 2. NOVA INSPEÇÃO DE QUALIDADE (/fabrica/qualidade/novo)
// ============================================================================

interface DefectDraft {
  tipoDefeito: string;
  gravidade: DefectSeverity;
  fotoUrl: string;
  descricao: string;
  etapaOndeEncontrado: string;
}

interface LabTestDraft {
  teste: LabTestType;
  subtipo: string;
  resultadoValor: string;
  unidade: string;
  observacao: string;
}

export function QualidadeFormView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const initialTalaoId = searchParams?.get("talaoId") || "";
  const [talaoId, setTalaoId] = useState(initialTalaoId);
  const [gate, setGate] = useState<QualityGate>("IQC");
  const [loteTamanho, setLoteTamanho] = useState("24");
  const [amostraTamanho, setAmostraTamanho] = useState("5");
  const [aqlNivel, setAqlNivel] = useState("2.5");
  const [decisao, setDecisao] = useState<QualityDecision>("");
  const [motivo, setMotivo] = useState("");
  const [inspectorId, setInspectorId] = useState("INSP-01");
  const [inspectorNome, setInspectorNome] = useState("");
  const [defeitos, setDefeitos] = useState<DefectDraft[]>([]);
  const [labTests, setLabTests] = useState<LabTestDraft[]>([]);
  const [createdInspectionId, setCreatedInspectionId] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ["fabrica", "ordens"],
    queryFn: () => listProductionOrders(),
  });

  useEffect(() => {
    if (!talaoId && (ordersQuery.data ?? []).length > 0) {
      setTalaoId(ordersQuery.data![0].id);
    }
  }, [ordersQuery.data, talaoId]);

  const suggestionQuery = useQuery({
    queryKey: ["fabrica", "qualidade", "sugestao", talaoId],
    queryFn: () => getQualitySuggestion(talaoId),
    enabled: Boolean(talaoId),
  });

  useEffect(() => {
    const sug = suggestionQuery.data;
    if (!sug) return;
    if (sug.proximoGate) setGate(sug.proximoGate);
    if (sug.loteTamanho) setLoteTamanho(String(sug.loteTamanho));
    if (sug.amostraSugerida) setAmostraTamanho(String(sug.amostraSugerida));
  }, [suggestionQuery.data]);

  const isoTable: Iso2859Row[] = useMemo(() => {
    const fromApi = suggestionQuery.data?.tabelaIso;
    return Array.isArray(fromApi) && fromApi.length > 0 ? fromApi : DEFAULT_ISO_2859_TABLE;
  }, [suggestionQuery.data]);

  const hasValidDefectOrLab = useMemo(() => {
    const validDefect = defeitos.some((d) => d.tipoDefeito.trim().length > 0);
    const validLab = labTests.some(
      (t) => t.teste && t.resultadoValor.trim() !== "" && !Number.isNaN(Number(t.resultadoValor)),
    );
    return validDefect || validLab;
  }, [defeitos, labTests]);

  const canGenerateLaudo = Boolean(decisao && hasValidDefectOrLab);

  const buildPayload = () => ({
    productionOrderId: talaoId,
    gate,
    loteTamanho: Math.max(1, Number(loteTamanho) || 1),
    amostraTamanho: Math.max(1, Number(amostraTamanho) || 1),
    aqlNivel: Number(aqlNivel) || 2.5,
    decisao: decisao || "APROVADO",
    motivo: motivo.trim() || null,
    inspectorId: inspectorId.trim() || "INSP-01",
    inspectorNome: inspectorNome.trim() || null,
    idempotencyKey: `qc-${talaoId}-${gate}-${Date.now()}`,
    defeitos: defeitos
      .filter((d) => d.tipoDefeito.trim())
      .map((d) => ({
        tipoDefeito: d.tipoDefeito.trim(),
        gravidade: d.gravidade,
        fotoUrl: d.fotoUrl.trim() || null,
        descricao: d.descricao.trim() || null,
        etapaOndeEncontrado: d.etapaOndeEncontrado.trim() || null,
      })),
    labTests: labTests
      .filter((t) => t.resultadoValor.trim() !== "" && !Number.isNaN(Number(t.resultadoValor)))
      .map((t) => ({
        teste: t.teste,
        subtipo: t.subtipo.trim() || null,
        resultadoValor: Number(t.resultadoValor),
        unidade: t.unidade.trim() || LAB_TEST_SPECS[t.teste]?.defaultUnit || "un",
        observacao: t.observacao.trim() || null,
      })),
  });

  const saveMutation = useMutation({
    mutationFn: () => createQualityInspection(buildPayload()),
    onSuccess: (created) => {
      setCreatedInspectionId(created.id);
      queryClient.invalidateQueries({ queryKey: ["fabrica", "qualidade"] });
      notify({
        title: `Inspeção ${created.gate} registrada`,
        description: `Decisão: ${created.decisao}`,
        tone: "success",
      });
      router.push(`/fabrica/qualidade/${created.id}`);
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao registrar inspeção", description: err.message, tone: "error" });
    },
  });

  const generateLaudoMutation = useMutation({
    mutationFn: async () => {
      let inspectionId = createdInspectionId;
      if (!inspectionId) {
        const created = await createQualityInspection(buildPayload());
        inspectionId = created.id;
        setCreatedInspectionId(created.id);
      }
      const laudo = await generateQualityReport(inspectionId);
      return { inspectionId, laudo };
    },
    onSuccess: ({ inspectionId, laudo }) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "qualidade"] });
      notify({
        title: "Laudo de qualidade gerado",
        description: "O laudo imprimível foi aberto em uma nova aba.",
        tone: "success",
      });
      if (laudo.html || laudo.texto) {
        openHtmlInPrintWindow(laudo.html || `<pre>${laudo.texto}</pre>`, "Laudo de Qualidade");
      }
      router.push(`/fabrica/qualidade/${inspectionId}`);
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao gerar laudo", description: err.message, tone: "error" });
    },
  });

  const addDefectRow = () =>
    setDefeitos((prev) => [
      ...prev,
      {
        tipoDefeito: "",
        gravidade: "MAIOR",
        fotoUrl: "",
        descricao: "",
        etapaOndeEncontrado: "montagem",
      },
    ]);

  const addLabRow = (teste: LabTestType = "PEEL") =>
    setLabTests((prev) => [
      ...prev,
      {
        teste,
        subtipo: teste === "PEEL" ? "tenis" : "",
        resultadoValor: "",
        unidade: LAB_TEST_SPECS[teste]?.defaultUnit || "N/mm",
        observacao: "",
      },
    ]);

  const loteNum = Number(loteTamanho) || 0;

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <Link
          href="/fabrica/qualidade"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para Qualidade (AQL)
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">
          Nova Inspeção de Qualidade (AQL ISO 2859-1)
        </h1>
        <p className="mt-1 text-sm text-subtle">
          Selecione o talão para carregar automaticamente o próximo gate e o plano de amostragem ISO 2859-1.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!talaoId) {
            notify({ title: "Selecione um talão", tone: "error" });
            return;
          }
          if (!decisao) {
            notify({ title: "Selecione a decisão da inspeção", tone: "error" });
            return;
          }
          saveMutation.mutate();
        }}
        className="space-y-5"
      >
        {/* Seleção de Talão + Sugestão Automática */}
        <Card className="min-w-0 space-y-4 p-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Talão / Ordem de Produção *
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
                    {op.talaoNumero} — {op.modeloNomeSnapshot} ({op.corSnapshot}) · {op.qtdTotalPares}p
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Gate de Inspeção *
              </label>
              <select
                value={gate}
                onChange={(e) => setGate(e.target.value)}
                className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-bold text-ink"
              >
                <option value="IQC">IQC — Recebimento / Corte</option>
                <option value="IPC">IPC — Em Processo</option>
                <option value="PSI">PSI — Pré-Expedição</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Nível AQL
              </label>
              <Input
                type="number"
                step="0.1"
                value={aqlNivel}
                onChange={(e) => setAqlNivel(e.target.value)}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Tamanho do Lote (pares) *
              </label>
              <Input
                type="number"
                min="1"
                value={loteTamanho}
                onChange={(e) => setLoteTamanho(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Amostra ISO 2859-1 *
              </label>
              <Input
                type="number"
                min="1"
                value={amostraTamanho}
                onChange={(e) => setAmostraTamanho(e.target.value)}
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Inspetor (ID / Matrícula) *
              </label>
              <Input
                value={inspectorId}
                onChange={(e) => setInspectorId(e.target.value)}
                placeholder="Ex.: INSP-01"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-subtle">
                Nome do Inspetor
              </label>
              <Input
                value={inspectorNome}
                onChange={(e) => setInspectorNome(e.target.value)}
                placeholder="Ex.: Maria Qualidade"
              />
            </div>
          </div>

          {suggestionQuery.data && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3.5 text-xs text-indigo-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-extrabold">
                  Sugestão automática: Próximo gate{" "}
                  <span className="underline">{suggestionQuery.data.proximoGate}</span> · Amostra{" "}
                  <span className="underline">{suggestionQuery.data.amostraSugerida} pares</span>{" "}
                  para lote de {suggestionQuery.data.loteTamanho} pares.
                </p>
                <div className="flex flex-wrap gap-1">
                  {(suggestionQuery.data.gatesRealizados ?? []).length > 0 ? (
                    suggestionQuery.data.gatesRealizados.map((g) => (
                      <Badge key={g} variant="success">
                        {g} realizado
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="neutral">Nenhum gate anterior</Badge>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tabela ISO 2859-1 */}
          <div className="space-y-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-subtle">
              Tabela de Amostragem ISO 2859-1 (Nível Geral II · AQL 2.5)
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-[11px] font-bold uppercase text-subtle">
                    <th className="py-2 pr-3">Faixa do Lote</th>
                    <th className="py-2 px-3">Código</th>
                    <th className="py-2 px-3 text-right">Amostra</th>
                    <th className="py-2 px-3 text-right">Aceite (Ac)</th>
                    <th className="py-2 pl-3 text-right">Rejeite (Re)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {isoTable.map((row, idx) => {
                    const isCurrent =
                      loteNum >= row.faixaMin &&
                      (row.faixaMax === null || loteNum <= row.faixaMax);
                    return (
                      <tr
                        key={idx}
                        className={isCurrent ? "bg-lime/40 font-extrabold text-ink" : "text-subtle"}
                      >
                        <td className="py-1.5 pr-3">
                          {row.label ||
                            (row.faixaMax ? `${row.faixaMin} a ${row.faixaMax}` : `${row.faixaMin}+`)}
                        </td>
                        <td className="py-1.5 px-3 font-mono">{row.codigo || "—"}</td>
                        <td className="py-1.5 px-3 text-right font-mono">{row.amostra}</td>
                        <td className="py-1.5 px-3 text-right font-mono">
                          {row.ac ?? row.acAql25 ?? "—"}
                        </td>
                        <td className="py-1.5 pl-3 text-right font-mono">
                          {row.re ?? row.reAql25 ?? "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Card>

        {/* Defeitos Encontrados */}
        <Card className="min-w-0 space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-ink">Defeitos Encontrados</h2>
              <p className="text-xs text-subtle">
                Classifique como CRÍTICO, MAIOR ou MENOR e informe foto/descrição quando aplicável.
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={addDefectRow}>
              <Plus className="h-4 w-4" />
              Adicionar Defeito
            </Button>
          </div>

          {defeitos.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-subtle">
              Nenhum defeito adicionado. Clique em &quot;Adicionar Defeito&quot; se houver ocorrências.
            </p>
          ) : (
            <div className="space-y-3">
              {defeitos.map((def, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-6"
                >
                  <div className="lg:col-span-2">
                    <label className="mb-1 block text-[11px] font-bold text-subtle">
                      Tipo de Defeito *
                    </label>
                    <Input
                      value={def.tipoDefeito}
                      onChange={(e) =>
                        setDefeitos((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, tipoDefeito: e.target.value } : d)),
                        )
                      }
                      placeholder="Ex.: Descolamento lateral, costura torta..."
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-subtle">Gravidade</label>
                    <select
                      value={def.gravidade}
                      onChange={(e) =>
                        setDefeitos((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, gravidade: e.target.value } : d)),
                        )
                      }
                      className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink"
                    >
                      <option value="CRITICO">CRÍTICO</option>
                      <option value="MAIOR">MAIOR</option>
                      <option value="MENOR">MENOR</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-subtle">Etapa</label>
                    <Input
                      value={def.etapaOndeEncontrado}
                      onChange={(e) =>
                        setDefeitos((prev) =>
                          prev.map((d, i) =>
                            i === idx ? { ...d, etapaOndeEncontrado: e.target.value } : d,
                          ),
                        )
                      }
                      placeholder="corte / montagem"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-subtle">Foto (URL)</label>
                    <Input
                      value={def.fotoUrl}
                      onChange={(e) =>
                        setDefeitos((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, fotoUrl: e.target.value } : d)),
                        )
                      }
                      placeholder="https://.../foto.jpg"
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <label className="mb-1 block text-[11px] font-bold text-subtle">
                        Descrição
                      </label>
                      <Input
                        value={def.descricao}
                        onChange={(e) =>
                          setDefeitos((prev) =>
                            prev.map((d, i) =>
                              i === idx ? { ...d, descricao: e.target.value } : d,
                            ),
                          )
                        }
                        placeholder="Detalhes..."
                      />
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      onClick={() => setDefeitos((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remover defeito"
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Testes Laboratoriais com Limites Fixos */}
        <Card className="min-w-0 space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
                <FlaskConical className="h-4 w-4" />
                Testes Laboratoriais (Limites Normativos)
              </h2>
              <p className="text-xs text-subtle">
                Os limites fixos de aprovação são exibidos ao lado de cada ensaio.
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => addLabRow("PEEL")}>
              <Plus className="h-4 w-4" />
              Adicionar Teste Lab
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-muted/20 p-3 text-[11px] text-subtle sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(LAB_TEST_SPECS).map(([key, spec]) => (
              <div key={key} className="flex items-start gap-1.5">
                <span className="font-extrabold text-ink">{key}:</span>
                <span>{spec.hint}</span>
              </div>
            ))}
          </div>

          {labTests.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-subtle">
              Nenhum teste laboratorial lançado. Clique em &quot;Adicionar Teste Lab&quot; para registrar ensaios.
            </p>
          ) : (
            <div className="space-y-3">
              {labTests.map((lt, idx) => {
                const spec = LAB_TEST_SPECS[lt.teste] ?? LAB_TEST_SPECS.PEEL;
                return (
                  <div
                    key={idx}
                    className="space-y-2 rounded-xl border border-line bg-white p-3"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-subtle">
                          Ensaio *
                        </label>
                        <select
                          value={lt.teste}
                          onChange={(e) => {
                            const nextTeste = e.target.value;
                            const nextSpec = LAB_TEST_SPECS[nextTeste];
                            setLabTests((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      teste: nextTeste,
                                      unidade: nextSpec?.defaultUnit || item.unidade,
                                      subtipo: nextTeste === "PEEL" ? "tenis" : "",
                                    }
                                  : item,
                              ),
                            );
                          }}
                          className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink"
                        >
                          {Object.entries(LAB_TEST_SPECS).map(([k, s]) => (
                            <option key={k} value={k}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {lt.teste === "PEEL" && (
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-subtle">
                            Subtipo
                          </label>
                          <select
                            value={lt.subtipo}
                            onChange={(e) =>
                              setLabTests((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, subtipo: e.target.value } : item,
                                ),
                              )
                            }
                            className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink"
                          >
                            <option value="tenis">Tênis / Bota (≥ 4,0 N/mm)</option>
                            <option value="bota">Bota (≥ 4,0 N/mm)</option>
                            <option value="casual">Casual (≥ 3,0 N/mm)</option>
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-subtle">
                          Resultado *
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          value={lt.resultadoValor}
                          onChange={(e) =>
                            setLabTests((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, resultadoValor: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder="Ex.: 4.5"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-subtle">
                          Unidade
                        </label>
                        <Input
                          value={lt.unidade}
                          onChange={(e) =>
                            setLabTests((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, unidade: e.target.value } : item,
                              ),
                            )
                          }
                        />
                      </div>

                      <div className="flex items-end gap-2">
                        <div className="min-w-0 flex-1">
                          <label className="mb-1 block text-[11px] font-bold text-subtle">
                            Observação
                          </label>
                          <Input
                            value={lt.observacao}
                            onChange={(e) =>
                              setLabTests((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, observacao: e.target.value } : item,
                                ),
                              )
                            }
                            placeholder="Opcional"
                          />
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          onClick={() => setLabTests((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remover teste lab"
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </Button>
                      </div>
                    </div>
                    <p className="text-[11px] font-semibold text-indigo-700">
                      Limite normativo: {spec.hint}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Decisão & Motivo */}
        <Card className="min-w-0 space-y-4 p-5">
          <h2 className="text-base font-extrabold text-ink">Decisão da Inspeção *</h2>
          <div className="flex flex-wrap gap-2">
            {DECISIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDecisao(d)}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  decisao === d
                    ? "bg-ink text-white"
                    : "border border-line bg-white text-ink hover:bg-muted"
                }`}
              >
                {d.replace("_", " ")}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-subtle">
              Motivo / Parecer Técnico
            </label>
            <Input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Justificativa da decisão ou recomendações de retrabalho..."
            />
          </div>

          {!canGenerateLaudo && (
            <p className="text-xs text-subtle">
              Para habilitar o botão <strong>Gerar Laudo</strong>, selecione uma decisão e preencha ao menos um defeito ou teste laboratorial.
            </p>
          )}
        </Card>

        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="outline" asChild>
            <Link href="/fabrica/qualidade">Cancelar</Link>
          </Button>
          <Button
            type="button"
            variant="lime"
            disabled={!canGenerateLaudo || generateLaudoMutation.isPending || saveMutation.isPending}
            onClick={() => generateLaudoMutation.mutate()}
          >
            <Printer className="h-4 w-4" />
            {generateLaudoMutation.isPending ? "Gerando Laudo..." : "Gerar Laudo"}
          </Button>
          <Button
            type="submit"
            disabled={!talaoId || !decisao || saveMutation.isPending || generateLaudoMutation.isPending}
          >
            <CheckCircle2 className="h-4 w-4" />
            {saveMutation.isPending ? "Salvando..." : "Salvar Inspeção"}
          </Button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 3. DETALHE DA INSPEÇÃO / HISTÓRICO DO TALÃO (/fabrica/qualidade/[talaoId])
// ============================================================================

export function QualidadeDetailView({ idOrTalaoId }: { idOrTalaoId: string }) {
  const queryClient = useQueryClient();

  const [labTeste, setLabTeste] = useState<LabTestType>("PEEL");
  const [labSubtipo, setLabSubtipo] = useState("tenis");
  const [labValor, setLabValor] = useState("");
  const [labUnidade, setLabUnidade] = useState("N/mm");
  const [labObs, setLabObs] = useState("");

  // Aceita tanto inspectionId quanto talaoId
  const detailQuery = useQuery({
    queryKey: ["fabrica", "qualidade", "detail", idOrTalaoId],
    queryFn: async () => {
      try {
        const res = await getQualityInspection(idOrTalaoId);
        if (res?.inspection) return { mode: "inspection" as const, detail: res };
      } catch {
        // Fallback: tentar buscar inspeções desse talaoId
      }
      const list = await listQualityInspections({ talaoId: idOrTalaoId, page: 1, pageSize: 50 });
      if (list.items.length > 0) {
        const latest = list.items[0];
        const full = await getQualityInspection(latest.id);
        return {
          mode: "talao" as const,
          detail: {
            ...full,
            historicoTalao: full.historicoTalao?.length ? full.historicoTalao : list.items,
          },
        };
      }
      return { mode: "empty_talao" as const, detail: null };
    },
    enabled: Boolean(idOrTalaoId),
  });

  const detail = detailQuery.data?.detail ?? null;
  const inspection = detail?.inspection ?? null;

  const addLabMutation = useMutation({
    mutationFn: (payload: CreateLabTestPayload) => addQualityLabTest(inspection!.id, payload),
    onSuccess: (created) => {
      setLabValor("");
      setLabObs("");
      queryClient.invalidateQueries({ queryKey: ["fabrica", "qualidade"] });
      notify({
        title: `Teste ${created.teste} registrado`,
        description:
          created.aprovado === false
            ? "Teste REPROVADO conforme limite normativo!"
            : "Teste APROVADO.",
        tone: created.aprovado === false ? "error" : "success",
      });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao registrar teste lab", description: err.message, tone: "error" });
    },
  });

  const approveMutation = useMutation({
    mutationFn: () => approveQualityInspection(inspection!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "qualidade"] });
      notify({ title: "Inspeção aprovada com sucesso", tone: "success" });
    },
    onError: (err: Error) => {
      notify({
        title: "Aprovação bloqueada",
        description: err.message,
        tone: "error",
      });
    },
  });

  const laudoMutation = useMutation({
    mutationFn: async () => {
      const res = await generateQualityReport(inspection!.id);
      if (res.html || res.texto) {
        return res.html || `<pre>${res.texto}</pre>`;
      }
      return getQualityReportHtml(inspection!.id);
    },
    onSuccess: (html) => {
      queryClient.invalidateQueries({ queryKey: ["fabrica", "qualidade"] });
      openHtmlInPrintWindow(html, `Laudo ${inspection?.gate ?? ""}`);
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao gerar laudo", description: err.message, tone: "error" });
    },
  });

  if (detailQuery.isLoading) {
    return <div className="py-12 text-center text-sm text-subtle">Carregando inspeção...</div>;
  }

  if (!inspection || !detail) {
    return (
      <Card className="space-y-4 p-6">
        <p className="text-sm font-semibold text-ink">
          Nenhuma inspeção encontrada para o identificador informado.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/fabrica/qualidade">Voltar para Qualidade</Link>
          </Button>
          <Button asChild size="sm">
            <Link href={`/fabrica/qualidade/novo?talaoId=${idOrTalaoId}`}>
              <Plus className="h-4 w-4" />
              Nova Inspeção para este Talão
            </Link>
          </Button>
        </div>
      </Card>
    );
  }

  const talao = detail.talao ?? inspection.talao ?? inspection.productionOrder;
  const failedLabs = (detail.labTests ?? []).filter((t) => t.aprovado === false);
  const currentSpec = LAB_TEST_SPECS[labTeste] ?? LAB_TEST_SPECS.PEEL;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/fabrica/qualidade"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para Qualidade (AQL)
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink">
              Inspeção {inspection.gate} · {talao?.talaoNumero || inspection.productionOrderId.slice(0, 8)}
            </h1>
            <QualityDecisionBadge decisao={inspection.decisao} />
          </div>
          <p className="mt-1 text-sm text-subtle">
            {detail.model?.nomeModelo || talao?.modeloNomeSnapshot || "Modelo"} · Lote{" "}
            {inspection.loteTamanho} pares · Amostra {inspection.amostraTamanho} · AQL{" "}
            {Number(inspection.aqlNivel || 2.5).toFixed(1)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href={`/fabrica/qualidade/novo?talaoId=${inspection.productionOrderId}`}>
              <Plus className="h-4 w-4" />
              Novo Gate
            </Link>
          </Button>
          <Button
            size="sm"
            variant="lime"
            onClick={() => laudoMutation.mutate()}
            disabled={laudoMutation.isPending}
          >
            <Printer className="h-4 w-4" />
            {laudoMutation.isPending ? "Gerando..." : "Gerar / Abrir Laudo"}
          </Button>
          {inspection.decisao !== "APROVADO" && (
            <Button
              size="sm"
              onClick={() => approveMutation.mutate()}
              disabled={approveMutation.isPending}
            >
              <CheckCircle2 className="h-4 w-4" />
              {approveMutation.isPending ? "Aprovando..." : "Aprovar Inspeção"}
            </Button>
          )}
        </div>
      </div>

      {failedLabs.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-extrabold">
              Aprovação bloqueada por {failedLabs.length} teste(s) laboratorial(is) reprovado(s)
            </p>
            <p className="mt-0.5">
              Ensaios reprovados:{" "}
              {failedLabs.map((l) => `${l.teste} (${l.resultadoValor} ${l.unidade})`).join(", ")}.
            </p>
          </div>
        </div>
      )}

      {/* KPIs da Inspeção */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Defeitos Críticos</p>
          <p className="mt-1 text-2xl font-extrabold text-red-700">{inspection.defeitosCriticos}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Defeitos Maiores</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-700">{inspection.defeitosMaiores}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Defeitos Menores</p>
          <p className="mt-1 text-2xl font-extrabold text-indigo-700">{inspection.defeitosMenores}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase text-subtle">Inspetor</p>
          <p className="mt-1 truncate text-sm font-extrabold text-ink">
            {inspection.inspectorNome || inspection.inspectorId}
          </p>
          <p className="text-[11px] text-subtle">{formatDate(inspection.createdAt, true)}</p>
        </Card>
      </div>

      {/* Defeitos */}
      <Card className="min-w-0 space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          Defeitos Registrados ({detail.defeitos.length})
        </h2>
        {detail.defeitos.length === 0 ? (
          <p className="text-xs text-subtle">Nenhum defeito registrado nesta inspeção.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-line font-bold uppercase text-subtle">
                  <th className="py-2 pr-3">Tipo</th>
                  <th className="py-2 px-3">Gravidade</th>
                  <th className="py-2 px-3">Etapa</th>
                  <th className="py-2 px-3">Descrição</th>
                  <th className="py-2 pl-3">Foto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {detail.defeitos.map((def: ShoeQualityDefect, idx: number) => (
                  <tr key={def.id || idx}>
                    <td className="py-2.5 pr-3 font-bold text-ink">{def.tipoDefeito}</td>
                    <td className="py-2.5 px-3">
                      <SeverityBadge gravidade={def.gravidade} />
                    </td>
                    <td className="py-2.5 px-3 text-subtle">{def.etapaOndeEncontrado || "—"}</td>
                    <td className="py-2.5 px-3 text-ink">{def.descricao || "—"}</td>
                    <td className="py-2.5 pl-3">
                      {def.fotoUrl ? (
                        <a
                          href={def.fotoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-indigo-700 hover:underline"
                        >
                          Ver foto
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Testes Laboratoriais + Adicionar Novo */}
      <Card className="min-w-0 space-y-4 p-5">
        <h2 className="flex items-center gap-2 text-base font-extrabold text-ink">
          <FlaskConical className="h-4 w-4" />
          Testes Laboratoriais ({detail.labTests.length})
        </h2>

        {detail.labTests.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead>
                <tr className="border-b border-line font-bold uppercase text-subtle">
                  <th className="py-2 pr-3">Ensaio</th>
                  <th className="py-2 px-3 text-right">Resultado</th>
                  <th className="py-2 px-3">Limite</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 pl-3">Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {detail.labTests.map((t: ShoeLabTest, idx: number) => (
                  <tr key={t.id || idx} className={t.aprovado === false ? "bg-red-50/60" : ""}>
                    <td className="py-2.5 pr-3 font-bold text-ink">
                      {t.teste}
                      {t.subtipo ? ` (${t.subtipo})` : ""}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-ink">
                      {Number(t.resultadoValor)} {t.unidade}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-subtle">
                      {t.limiteMin !== null && t.limiteMin !== undefined ? `≥ ${t.limiteMin}` : ""}
                      {t.limiteMax !== null && t.limiteMax !== undefined ? `≤ ${t.limiteMax}` : ""}
                      {t.limiteMin == null && t.limiteMax == null
                        ? LAB_TEST_SPECS[t.teste]?.hint || "—"
                        : ` ${t.unidade}`}
                    </td>
                    <td className="py-2.5 px-3">
                      <Badge variant={t.aprovado === false ? "danger" : "success"}>
                        {t.aprovado === false ? "REPROVADO" : "APROVADO"}
                      </Badge>
                    </td>
                    <td className="py-2.5 pl-3 text-subtle">{t.observacao || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!labValor.trim() || Number.isNaN(Number(labValor))) {
              notify({ title: "Informe o valor numérico do ensaio", tone: "error" });
              return;
            }
            addLabMutation.mutate({
              teste: labTeste,
              subtipo: labTeste === "PEEL" ? labSubtipo : null,
              resultadoValor: Number(labValor),
              unidade: labUnidade || currentSpec.defaultUnit,
              observacao: labObs.trim() || null,
            });
          }}
          className="space-y-3 rounded-xl border border-line bg-muted/20 p-4"
        >
          <p className="text-xs font-extrabold uppercase text-ink">Adicionar Novo Teste Lab</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-subtle">Ensaio</label>
              <select
                value={labTeste}
                onChange={(e) => {
                  const next = e.target.value;
                  setLabTeste(next);
                  setLabUnidade(LAB_TEST_SPECS[next]?.defaultUnit || "N/mm");
                  if (next === "PEEL") setLabSubtipo("tenis");
                }}
                className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink"
              >
                {Object.entries(LAB_TEST_SPECS).map(([k, s]) => (
                  <option key={k} value={k}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            {labTeste === "PEEL" && (
              <div>
                <label className="mb-1 block text-[11px] font-bold text-subtle">Subtipo</label>
                <select
                  value={labSubtipo}
                  onChange={(e) => setLabSubtipo(e.target.value)}
                  className="flex h-11 w-full rounded-xl border border-line bg-white px-3 text-xs font-bold text-ink"
                >
                  <option value="tenis">Tênis / Bota</option>
                  <option value="bota">Bota</option>
                  <option value="casual">Casual</option>
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-bold text-subtle">Resultado *</label>
              <Input
                type="number"
                step="0.01"
                value={labValor}
                onChange={(e) => setLabValor(e.target.value)}
                placeholder="Ex.: 4.2"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-subtle">Unidade</label>
              <Input value={labUnidade} onChange={(e) => setLabUnidade(e.target.value)} />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-subtle">Observação</label>
              <Input
                value={labObs}
                onChange={(e) => setLabObs(e.target.value)}
                placeholder="Opcional"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-indigo-700">
              Limite normativo: {currentSpec.hint}
            </span>
            <Button type="submit" size="sm" disabled={addLabMutation.isPending}>
              <Plus className="h-4 w-4" />
              {addLabMutation.isPending ? "Salvando..." : "Registrar Ensaio"}
            </Button>
          </div>
        </form>
      </Card>

      {/* Histórico de Gates do Talão */}
      {(detail.historicoTalao ?? []).length > 0 && (
        <Card className="min-w-0 space-y-3 p-5">
          <h2 className="text-base font-extrabold text-ink">
            Histórico de Gates do Talão ({detail.historicoTalao!.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-xs">
              <thead>
                <tr className="border-b border-line font-bold uppercase text-subtle">
                  <th className="py-2 pr-3">Gate</th>
                  <th className="py-2 px-3">Decisão</th>
                  <th className="py-2 px-3 text-right">Amostra</th>
                  <th className="py-2 px-3">Defeitos (C/M/m)</th>
                  <th className="py-2 px-3">Data</th>
                  <th className="py-2 pl-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {detail.historicoTalao!.map((h) => (
                  <tr
                    key={h.id}
                    className={h.id === inspection.id ? "bg-lime/20 font-semibold" : ""}
                  >
                    <td className="py-2.5 pr-3">
                      <Badge variant="dark">{h.gate}</Badge>
                    </td>
                    <td className="py-2.5 px-3">
                      <QualityDecisionBadge decisao={h.decisao} />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{h.amostraTamanho}</td>
                    <td className="py-2.5 px-3 font-mono">
                      {h.defeitosCriticos} / {h.defeitosMaiores} / {h.defeitosMenores}
                    </td>
                    <td className="py-2.5 px-3 text-subtle">{formatDate(h.createdAt, true)}</td>
                    <td className="py-2.5 pl-3 text-right">
                      <div className="flex justify-end">
                        <TabelaAcoes
                          viewHref={`/fabrica/qualidade/${h.id}`}
                          viewTitle="Abrir Inspeção"
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
