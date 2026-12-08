"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  History,
  Search,
  Sparkles,
  Truck,
  Upload,
  Wrench,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  autoCorrectCteSped,
  correctCteSpedDivergence,
  downloadCorrectedCteSped,
  generateCteFromNfe,
  importCteSpedFile,
  importCteXmlFile,
  importMissingCteFromSped,
  listCteSpedImports,
  searchCte,
  type SpedDivergence,
  type SpedImportSessionRecord,
} from "@/lib/services/cte-service";
import { cn, formatCurrency, formatDate, maskCnpj } from "@/lib/utils";

type CteTabKey = "emit" | "sped";

function downloadFile(fileName: string, content: string, mimeType = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const DIVERGENCE_LABEL: Record<
  SpedDivergence["type"],
  { label: string; variant: "success" | "warning" | "danger" | "info" }
> = {
  MATCH: { label: "Conferido", variant: "success" },
  VALUE_MISMATCH: { label: "Divergência de valor", variant: "danger" },
  KEY_MISMATCH: { label: "Chave divergente", variant: "danger" },
  CFOP_MISMATCH: { label: "CFOP divergente", variant: "warning" },
  MISSING_IN_SYSTEM: { label: "Ausente no sistema", variant: "warning" },
  MISSING_IN_SPED: { label: "Falta incluir no SPED", variant: "warning" },
};

export default function CtePage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<CteTabKey>("emit");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [showImport, setShowImport] = useState(false);
  const [showFromNfe, setShowFromNfe] = useState(false);
  const [xmlText, setXmlText] = useState("");
  const [nfeXmlText, setNfeXmlText] = useState("");
  const [freightAmount, setFreightAmount] = useState("");
  const [rntrc, setRntrc] = useState("12345678");
  const [feedback, setFeedback] = useState<string | null>(null);

  // SPED state
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [correctTarget, setCorrectTarget] = useState<SpedDivergence | null>(null);
  const [correctSource, setCorrectSource] = useState<"SYSTEM" | "MANUAL">("SYSTEM");
  const [manualValue, setManualValue] = useState("");

  const list = useQuery({
    queryKey: ["cte-search", query, page],
    queryFn: () => searchCte({ query: query.trim() || undefined, page, pageSize: 15 }),
  });

  const spedImportsQuery = useQuery({
    queryKey: ["cte-sped-imports"],
    queryFn: () => listCteSpedImports(),
    enabled: activeTab === "sped",
  });

  const importMutation = useMutation({
    mutationFn: () => importCteXmlFile(xmlText),
    onSuccess: (res) => {
      setFeedback(`CT-e ${res.cte.number || res.cte.accessKey} importado com sucesso.`);
      setXmlText("");
      setShowImport(false);
      queryClient.invalidateQueries({ queryKey: ["cte-search"] });
    },
    onError: (err: Error) => setFeedback(err.message || "Falha ao importar XML de CT-e."),
  });

  const fromNfeMutation = useMutation({
    mutationFn: () =>
      generateCteFromNfe({
        nfeXml: nfeXmlText,
        freightAmount: freightAmount ? Number(freightAmount) : undefined,
        rntrc: rntrc.trim() || undefined,
      }),
    onSuccess: (res) => {
      setFeedback(`CT-e ${res.cte.number || res.cte.accessKey} gerado a partir da NF-e.`);
      setNfeXmlText("");
      setFreightAmount("");
      setShowFromNfe(false);
      queryClient.invalidateQueries({ queryKey: ["cte-search"] });
    },
    onError: (err: Error) => setFeedback(err.message || "Falha ao gerar CT-e a partir de NF-e."),
  });

  const spedImportMutation = useMutation({
    mutationFn: importCteSpedFile,
    onSuccess: (res) => {
      setSelectedSessionId(res.session.id);
      notify({
        title: "SPED importado e comparado",
        description: `${res.summary.cteCount} CT-e(s) analisado(s) · ${res.summary.openDivergences} divergência(s) encontrada(s).`,
        tone: res.summary.openDivergences > 0 ? "info" : "success",
      });
      queryClient.invalidateQueries({ queryKey: ["cte-sped-imports"] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao importar SPED", description: err.message, tone: "error" });
    },
  });

  const importMissingMutation = useMutation({
    mutationFn: ({ importId, divergenceId }: { importId: string; divergenceId: string }) =>
      importMissingCteFromSped(importId, divergenceId),
    onSuccess: (res) => {
      notify({
        title: "CT-e importado para o sistema",
        description: `CT-e nº ${res.cte.number || "—"} salvo em TransportDocument.`,
        tone: "success",
      });
      queryClient.invalidateQueries({ queryKey: ["cte-sped-imports"] });
      queryClient.invalidateQueries({ queryKey: ["cte-search"] });
    },
    onError: (err: Error) => {
      notify({ title: "Falha ao importar CT-e", description: err.message, tone: "error" });
    },
  });

  const correctMutation = useMutation({
    mutationFn: ({
      importId,
      divergenceId,
      source,
      manualVal,
    }: {
      importId: string;
      divergenceId: string;
      source: "SYSTEM" | "MANUAL";
      manualVal?: string;
    }) =>
      correctCteSpedDivergence(importId, {
        divergenceId,
        source,
        manualValue: source === "MANUAL" ? manualVal : undefined,
      }),
    onSuccess: (res) => {
      notify({
        title: "Divergência corrigida",
        description: `${res.logEntry.field}: ${res.logEntry.oldValue} → ${res.logEntry.newValue}`,
        tone: "success",
      });
      setCorrectTarget(null);
      setManualValue("");
      queryClient.invalidateQueries({ queryKey: ["cte-sped-imports"] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao corrigir SPED", description: err.message, tone: "error" });
    },
  });

  const autoCorrectMutation = useMutation({
    mutationFn: (importId: string) => autoCorrectCteSped(importId),
    onSuccess: (res) => {
      notify({
        title: "Auto-correção concluída",
        description: `${res.correctedCount} divergência(s) corrigida(s) e SPED regenerado.`,
        tone: "success",
      });
      queryClient.invalidateQueries({ queryKey: ["cte-sped-imports"] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro na auto-correção", description: err.message, tone: "error" });
    },
  });

  const items = list.data?.data || [];
  const featuredCte = items[0] || null;
  const spedSessions = spedImportsQuery.data?.data || [];
  const activeSession: SpedImportSessionRecord | null = useMemo(() => {
    if (!spedSessions.length) return null;
    if (selectedSessionId) {
      return spedSessions.find((s) => s.id === selectedSessionId) || spedSessions[0];
    }
    return spedSessions[0];
  }, [spedSessions, selectedSessionId]);

  const activeDivergences = activeSession?.divergencesJson || [];
  const activeLogs = activeSession?.correctionLogsJson || [];
  const openDivergencesCount = activeDivergences.filter((d) => !d.resolved && d.type !== "MATCH").length;

  function handleExportCsv() {
    if (!activeSession) return;
    const header = [
      "Tipo",
      "Numero",
      "Serie",
      "Chave",
      "Valor SPED",
      "Valor Sistema",
      "CFOP SPED",
      "CFOP Sistema",
      "Resolvido",
      "Mensagem",
    ].join(";");
    const rows = activeDivergences.map((d) =>
      [
        d.type,
        d.number || "",
        d.series || "",
        d.accessKey || "",
        d.spedAmount != null ? d.spedAmount.toFixed(2) : "",
        d.systemAmount != null ? d.systemAmount.toFixed(2) : "",
        d.spedCfop || "",
        d.systemCfop || "",
        d.resolved ? "SIM" : "NAO",
        `"${String(d.message || "").replace(/"/g, '""')}"`,
      ].join(";"),
    );
    downloadFile(
      `relatorio-divergencias-${activeSession.fileName.replace(/\.txt$/i, "")}.csv`,
      [header, ...rows].join("\n"),
      "text/csv;charset=utf-8",
    );
    notify({ title: "Relatório CSV exportado", tone: "success" });
  }

  async function handleDownloadCorrectedSped() {
    if (!activeSession) return;
    try {
      const res = await downloadCorrectedCteSped(activeSession.id);
      downloadFile(res.fileName, res.content, "text/plain;charset=utf-8");
      notify({
        title: "SPED Corrigido baixado",
        description: `Arquivo ${res.fileName} pronto para envio ao contador / PVA.`,
        tone: "success",
      });
    } catch (err) {
      notify({ title: "Erro ao baixar SPED corrigido", description: (err as Error).message, tone: "error" });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Documento de transporte · Mod. 57 / OS 67 · v4.00"
        title="CT-e & Conferência SPED"
        description="Emita e gerencie CT-es (Modelo 57) ou importe arquivos SPED (.TXT) para comparar, corrigir divergências e gerar o SPED corrigido."
        icon={Truck}
      />

      {/* Navegação em 2 abas claras */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("emit")}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-extrabold transition",
            activeTab === "emit"
              ? "border-ink bg-lime text-ink shadow-sm"
              : "border-line bg-white text-subtle hover:bg-muted hover:text-ink",
          )}
        >
          <Truck className="h-4 w-4" />
          ABA 1 — EMITIR CT-e
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("sped")}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-extrabold transition",
            activeTab === "sped"
              ? "border-ink bg-lime text-ink shadow-sm"
              : "border-line bg-white text-subtle hover:bg-muted hover:text-ink",
          )}
        >
          <FileCheck2 className="h-4 w-4" />
          ABA 2 — SPED / IMPORTAR E CORRIGIR
        </button>
      </div>

      {/* ABA 1 — EMITIR CT-e */}
      {activeTab === "emit" && (
        <div className="space-y-4">
          {/* Card de Identificação Fiscal no topo */}
          <Card className="p-4">
            <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-6">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-subtle">Modelo</p>
                <p className="mt-1 font-extrabold text-ink">Modelo: 57 - CT-e</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-subtle">Série</p>
                <p className="mt-1 font-extrabold text-ink">{featuredCte?.series || "1"}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-subtle">Número</p>
                <p className="mt-1 font-extrabold text-ink">{featuredCte?.number || "—"}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-subtle">Status</p>
                <div className="mt-1">
                  <Badge variant={featuredCte?.status === "CANCELLED" ? "danger" : "success"}>
                    {featuredCte?.status || "PRONTO"}
                  </Badge>
                </div>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-subtle">Protocolo</p>
                <p className="mt-1 font-mono font-bold text-ink">
                  {featuredCte ? `135${featuredCte.accessKey.slice(-12)}` : "—"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-subtle">Chave de Acesso</p>
                <p className="mt-1 truncate font-mono text-[11px] font-semibold text-ink" title={featuredCte?.accessKey || ""}>
                  {featuredCte?.accessKey || "Nenhum CT-e emitido"}
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
                <Input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Buscar por chave de acesso, número ou emitente..."
                  className="pl-9"
                />
              </div>
              <Button variant="outline" onClick={() => { setShowImport((v) => !v); setShowFromNfe(false); }}>
                <Upload className="mr-2 h-4 w-4" />
                Importar XML CT-e
              </Button>
              <Button variant="lime" onClick={() => { setShowFromNfe((v) => !v); setShowImport(false); }}>
                <FilePlus2 className="mr-2 h-4 w-4" />
                Gerar CT-e a partir de XML de NF-e
              </Button>
            </div>

            {feedback && <p role="status" className="text-xs font-semibold text-subtle">{feedback}</p>}

            {showImport && (
              <div className="rounded-2xl border border-line bg-muted/40 p-4 space-y-3">
                <p className="text-xs font-extrabold uppercase text-subtle">Importar XML de CT-e (v4.00)</p>
                <textarea
                  value={xmlText}
                  onChange={(e) => setXmlText(e.target.value)}
                  rows={5}
                  placeholder="Cole aqui o conteúdo XML do CT-e..."
                  className="w-full rounded-xl border border-line bg-white p-3 font-mono text-xs"
                />
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setShowImport(false)}>Cancelar</Button>
                  <Button disabled={importMutation.isPending || xmlText.trim().length < 50} onClick={() => importMutation.mutate()}>
                    {importMutation.isPending ? "Importando..." : "Confirmar Importação"}
                  </Button>
                </div>
              </div>
            )}

            {showFromNfe && (
              <div className="rounded-2xl border border-line bg-muted/40 p-4 space-y-3">
                <p className="text-xs font-extrabold uppercase text-subtle">Gerar CT-e a partir de XML de NF-e</p>
                <textarea
                  value={nfeXmlText}
                  onChange={(e) => setNfeXmlText(e.target.value)}
                  rows={5}
                  placeholder="Cole aqui o conteúdo XML da NF-e..."
                  className="w-full rounded-xl border border-line bg-white p-3 font-mono text-xs"
                />
                <div className="grid gap-3 md:grid-cols-2">
                  <Input
                    type="number"
                    step="0.01"
                    value={freightAmount}
                    onChange={(e) => setFreightAmount(e.target.value)}
                    placeholder="Valor do frete (opcional — padrão 5% da NF-e)"
                  />
                  <Input
                    value={rntrc}
                    onChange={(e) => setRntrc(e.target.value)}
                    placeholder="RNTRC (8 dígitos)"
                    maxLength={8}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setShowFromNfe(false)}>Cancelar</Button>
                  <Button disabled={fromNfeMutation.isPending || nfeXmlText.trim().length < 50} onClick={() => fromNfeMutation.mutate()}>
                    {fromNfeMutation.isPending ? "Gerando..." : "Gerar CT-e"}
                  </Button>
                </div>
              </div>
            )}

            <div className="divide-y divide-line rounded-2xl border border-line bg-white">
              {list.isLoading ? (
                <div className="p-8 text-center text-xs text-subtle">Carregando CT-es...</div>
              ) : items.length === 0 ? (
                <div className="p-8 text-center text-xs text-subtle">Nenhum CT-e encontrado para esta empresa.</div>
              ) : (
                items.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-extrabold">CT-e {item.number || "—"} / Série {item.series || "—"}</p>
                        <Badge variant={item.status === "CANCELLED" ? "destructive" : "success"}>
                          {item.status || "AUTHORIZED"}
                        </Badge>
                      </div>
                      <p className="mt-1 truncate font-mono text-[11px] text-subtle">{item.accessKey}</p>
                      <p className="mt-1 text-xs text-subtle">
                        {item.issuerName || "Emitente não informado"}
                        {item.issuerCnpj ? ` · ${maskCnpj(item.issuerCnpj)}` : ""}
                        {item.emissionDate ? ` · ${formatDate(item.emissionDate, true)}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-extrabold">{formatCurrency(item.totalAmount)}</p>
                      <Link href={`/cte/${item.id}`} className="mt-1 inline-block text-xs font-extrabold text-primary underline">
                        Abrir detalhe / DACTE / Eventos
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ABA 2 — SPED / IMPORTAR E CORRIGIR */}
      {activeTab === "sped" && (
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-ink">Importar, Comparar e Corrigir SPED (Bloco D · CT-e)</h3>
                <p className="text-xs text-subtle">
                  Faça upload do arquivo SPED (.TXT) para confrontar os registros D100/D190 com os CT-es do sistema.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-ink bg-lime px-4 py-2 text-xs font-extrabold text-ink shadow-sm hover:opacity-95">
                  <Upload className="h-4 w-4" />
                  {spedImportMutation.isPending ? "Importando..." : "Importar SPED (.TXT)"}
                  <input
                    type="file"
                    accept=".txt,.sped"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        spedImportMutation.mutate({
                          fileName: file.name,
                          content: String(reader.result || ""),
                        });
                      };
                      reader.readAsText(file);
                      e.target.value = "";
                    }}
                  />
                </label>

                {activeSession && (
                  <>
                    <Button
                      variant="outline"
                      disabled={autoCorrectMutation.isPending || openDivergencesCount === 0}
                      onClick={() => autoCorrectMutation.mutate(activeSession.id)}
                    >
                      <Sparkles className="h-4 w-4" />
                      {autoCorrectMutation.isPending ? "Corrigindo..." : "Corrigir todos automaticamente"}
                    </Button>
                    <Button variant="outline" onClick={() => void handleDownloadCorrectedSped()}>
                      <Download className="h-4 w-4" />
                      Gerar SPED Corrigido (.TXT)
                    </Button>
                    <Button variant="outline" onClick={handleExportCsv}>
                      <FileSpreadsheet className="h-4 w-4" />
                      Exportar Relatório CSV
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Seletor de importações anteriores */}
            {spedSessions.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
                <span className="font-bold text-subtle">Sessão SPED:</span>
                <select
                  value={activeSession?.id || ""}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="h-9 rounded-xl border border-line bg-white px-3 text-xs font-bold outline-none"
                >
                  {spedSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fileName} · {s.periodLabel || "Sem período"} · {s.status} ({formatDate(s.createdAt, true)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </Card>

          {spedImportsQuery.isLoading ? (
            <Card className="p-8 text-center text-xs text-subtle">Carregando sessões SPED...</Card>
          ) : !activeSession ? (
            <Card className="p-10 text-center">
              <FileText className="mx-auto h-10 w-10 text-subtle" />
              <h4 className="mt-3 text-sm font-extrabold text-ink">Nenhum SPED importado ainda</h4>
              <p className="mt-1 text-xs text-subtle">
                Clique em &quot;Importar SPED (.TXT)&quot; acima para iniciar a conferência de CT-es (D100/D190).
              </p>
            </Card>
          ) : (
            <>
              {/* Cards de Resumo */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Card className="p-4">
                  <p className="text-[10px] font-bold uppercase text-subtle">Período</p>
                  <p className="mt-1 text-lg font-extrabold text-ink">{activeSession.periodLabel || "—"}</p>
                  <p className="text-[10px] text-subtle">{activeSession.spedType}</p>
                </Card>
                <Card className="p-4">
                  <p className="text-[10px] font-bold uppercase text-subtle">CNPJ</p>
                  <p className="mt-1 text-sm font-extrabold text-ink">
                    {activeSession.cnpj ? maskCnpj(activeSession.cnpj) : "—"}
                  </p>
                  <p className="truncate text-[10px] text-subtle">{activeSession.fileName}</p>
                </Card>
                <Card className="p-4">
                  <p className="text-[10px] font-bold uppercase text-subtle">Registros (Linhas)</p>
                  <p className="mt-1 text-lg font-extrabold text-ink">{activeSession.totalLines}</p>
                  <p className="text-[10px] text-subtle">Layout pipes validado</p>
                </Card>
                <Card className="p-4">
                  <p className="text-[10px] font-bold uppercase text-subtle">CT-es no SPED</p>
                  <p className="mt-1 text-lg font-extrabold text-ink">{activeSession.cteCount}</p>
                  <p className="text-[10px] text-subtle">Registros D100</p>
                </Card>
                <Card className="p-4">
                  <p className="text-[10px] font-bold uppercase text-subtle">Divergências Abertas</p>
                  <p className={cn("mt-1 text-lg font-extrabold", openDivergencesCount > 0 ? "text-red-600" : "text-emerald-700")}>
                    {openDivergencesCount}
                  </p>
                  <p className="text-[10px] text-subtle">Status: {activeSession.status}</p>
                </Card>
              </div>

              {/* Tabela de Divergências SPED × Sistema */}
              <Card className="overflow-hidden">
                <div className="border-b border-line px-5 py-3 text-xs font-extrabold text-ink">
                  Confronto SPED × Sistema ({activeDivergences.length} registro(s))
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[980px] text-left text-xs">
                    <thead className="bg-muted/50 text-[10px] font-extrabold uppercase tracking-[0.08em] text-subtle">
                      <tr>
                        <th className="px-4 py-3">CT-e / Série</th>
                        <th className="px-4 py-3">Classificação</th>
                        <th className="px-4 py-3">Valor SPED</th>
                        <th className="px-4 py-3">Valor Sistema</th>
                        <th className="px-4 py-3">CFOP</th>
                        <th className="px-4 py-3">Detalhe</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {activeDivergences.map((div) => {
                        const meta = DIVERGENCE_LABEL[div.type] || { label: div.type, variant: "info" as const };
                        const isValueError = div.type === "VALUE_MISMATCH" && !div.resolved;
                        return (
                          <tr
                            key={div.id}
                            className={cn(
                              "transition",
                              isValueError ? "bg-red-50/70 hover:bg-red-50" : "bg-white hover:bg-muted/20",
                            )}
                          >
                            <td className="px-4 py-3">
                              <p className="font-extrabold text-ink">
                                CT-e {div.number || "—"} / Série {div.series || "1"}
                              </p>
                              <p className="font-mono text-[10px] text-subtle">
                                {div.accessKey ? `${div.accessKey.slice(0, 22)}...` : "Sem chave"}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <Badge variant={meta.variant}>{meta.label}</Badge>
                              {div.type === "MISSING_IN_SPED" && !div.resolved && (
                                <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-amber-700">
                                  <AlertTriangle className="h-3 w-3" />
                                  Falta incluir no SPED
                                </p>
                              )}
                            </td>
                            <td className={cn("px-4 py-3 font-bold", isValueError && "text-red-700")}>
                              {div.spedAmount != null ? formatCurrency(div.spedAmount) : "—"}
                            </td>
                            <td className="px-4 py-3 font-bold text-ink">
                              {div.systemAmount != null ? formatCurrency(div.systemAmount) : "—"}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px]">
                              {div.spedCfop || "—"} / {div.systemCfop || "—"}
                            </td>
                            <td className="px-4 py-3 text-subtle">{div.message}</td>
                            <td className="px-4 py-3 text-right">
                              {div.resolved || div.type === "MATCH" ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  OK
                                </span>
                              ) : div.type === "MISSING_IN_SYSTEM" ? (
                                <Button
                                  size="sm"
                                  variant="lime"
                                  disabled={importMissingMutation.isPending}
                                  onClick={() =>
                                    importMissingMutation.mutate({
                                      importId: activeSession.id,
                                      divergenceId: div.id,
                                    })
                                  }
                                >
                                  Importar para o sistema
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setCorrectTarget(div);
                                    setCorrectSource("SYSTEM");
                                    setManualValue(
                                      div.type === "CFOP_MISMATCH"
                                        ? div.systemCfop || ""
                                        : div.type === "KEY_MISMATCH"
                                          ? div.systemAccessKey || ""
                                          : String(div.systemAmount ?? ""),
                                    );
                                  }}
                                >
                                  <Wrench className="h-3.5 w-3.5" />
                                  Corrigir
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Log de Alterações de Auditoria */}
              <Card className="p-4">
                <h4 className="mb-2 flex items-center gap-2 text-xs font-extrabold text-ink">
                  <History className="h-4 w-4" />
                  Log de Alterações ({activeLogs.length})
                </h4>
                {activeLogs.length === 0 ? (
                  <p className="text-xs text-subtle">Nenhuma correção registrada nesta sessão ainda.</p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {activeLogs.map((log, i) => (
                      <div key={`${log.at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2">
                        <div>
                          <span className="font-extrabold text-ink">{log.field}</span>:{" "}
                          <span className="text-red-600 line-through">{log.oldValue}</span>{" "}
                          → <span className="font-bold text-emerald-700">{log.newValue}</span>
                        </div>
                        <span className="text-[10px] text-subtle">
                          {log.actor} · {formatDate(log.at, true)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      )}

      {/* Modal Lado a Lado de Correção SPED */}
      <Dialog open={Boolean(correctTarget)} onOpenChange={(open) => !open && setCorrectTarget(null)}>
        <DialogContent className="max-w-xl">
          <DialogTitle>Corrigir Divergência SPED × Sistema</DialogTitle>
          <DialogDescription>
            Compare os dados lado a lado e escolha aplicar o valor oficial do sistema ou informar um valor manual.
          </DialogDescription>
          {correctTarget && activeSession && (
            <div className="mt-4 space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-red-200 bg-red-50/60 p-3">
                  <p className="text-[10px] font-extrabold uppercase text-red-700">No SPED (.TXT)</p>
                  <p className="mt-1 font-bold text-ink">CT-e {correctTarget.number || "—"}</p>
                  <p className="mt-1">Valor: {correctTarget.spedAmount != null ? formatCurrency(correctTarget.spedAmount) : "Ausente"}</p>
                  <p>CFOP: {correctTarget.spedCfop || "—"}</p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                  <p className="text-[10px] font-extrabold uppercase text-emerald-700">No Sistema (XML/SEFAZ)</p>
                  <p className="mt-1 font-bold text-ink">CT-e {correctTarget.number || "—"}</p>
                  <p className="mt-1">Valor: {correctTarget.systemAmount != null ? formatCurrency(correctTarget.systemAmount) : "—"}</p>
                  <p>CFOP: {correctTarget.systemCfop || "—"}</p>
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="radio"
                    name="correctSource"
                    checked={correctSource === "SYSTEM"}
                    onChange={() => setCorrectSource("SYSTEM")}
                  />
                  Aplicar valor oficial do Sistema no SPED
                </label>
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="radio"
                    name="correctSource"
                    checked={correctSource === "MANUAL"}
                    onChange={() => setCorrectSource("MANUAL")}
                  />
                  Informar valor manual
                </label>
                {correctSource === "MANUAL" && (
                  <Input
                    value={manualValue}
                    onChange={(e) => setManualValue(e.target.value)}
                    placeholder="Informe o novo valor"
                  />
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setCorrectTarget(null)}>Cancelar</Button>
                <Button
                  variant="lime"
                  disabled={correctMutation.isPending}
                  onClick={() =>
                    correctMutation.mutate({
                      importId: activeSession.id,
                      divergenceId: correctTarget.id,
                      source: correctSource,
                      manualVal: manualValue,
                    })
                  }
                >
                  {correctMutation.isPending ? "Aplicando..." : "Aplicar Correção no SPED"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
