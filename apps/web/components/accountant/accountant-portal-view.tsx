"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  Factory,
  FileArchive,
  FileKey2,
  FileText,
  History,
  Lock,
  MessageSquare,
  Search,
  Send,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getAccountantDocuments } from "@/lib/services/accountant-documents-service";
import {
  downloadAccountantFiscalZip,
  downloadAccountantSpedImport,
  getAccountantChecklist,
  getAccountantDocumentsOverview,
  getAccountantFinanceReadonly,
  getAccountantPortalDashboard,
  getAccountantTaxSummary,
  listAccountantDownloadLogs,
  listAccountantPortalMessages,
  listAccountantSpedImports,
  sendAccountantPortalMessage,
  updateAccountantChecklist,
  type AccountantDashboardCompany,
} from "@/lib/services/accountant-portal-service";
import { maskCnpj } from "@/lib/utils";

type TabId = "fiscal" | "apuracao" | "sped" | "financeiro" | "documentos" | "comunicacao";

const BOLETO_STATUS_META: Record<string, { label: string; className: string }> = {
  AGUARDANDO_EMISSAO: { label: "Aguardando Emissão", className: "bg-slate-100 text-slate-700 border-slate-300" },
  EMITIDO: { label: "Emitido", className: "bg-blue-100 text-blue-700 border-blue-300" },
  ENVIADO: { label: "Enviado", className: "bg-indigo-100 text-indigo-700 border-indigo-300" },
  VENCIDO: { label: "Vencido", className: "bg-amber-100 text-amber-800 border-amber-300" },
  PAGO: { label: "Pago", className: "bg-emerald-100 text-emerald-700 border-emerald-300" },
  LIQUIDADO: { label: "Liquidado", className: "bg-green-100 text-green-800 border-green-300" },
  CANCELADO: { label: "Cancelado", className: "bg-zinc-100 text-zinc-700 border-zinc-300" },
  REJEITADO: { label: "Rejeitado", className: "bg-red-100 text-red-700 border-red-300" },
  FALHA_INTEGRACAO: { label: "Falha Integração", className: "bg-rose-100 text-rose-800 border-rose-300" },
};

const ALL_BOLETO_STATUSES = Object.keys(BOLETO_STATUS_META);

function formatCurrency(value?: number | null) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value || 0));
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("pt-BR");
}

function formatDateTime(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AccountantPortalView() {
  const now = new Date();
  const [periodYear, setPeriodYear] = useState(now.getFullYear());
  const [periodMonth, setPeriodMonth] = useState(now.getMonth() + 1);
  const [search, setSearch] = useState("");
  const [regimeFilter, setRegimeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedCompany, setSelectedCompany] = useState<AccountantDashboardCompany | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("fiscal");
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [chatBody, setChatBody] = useState("");

  const queryClient = useQueryClient();

  const dashboardQuery = useQuery({
    queryKey: ["accountant-portal-dashboard", periodYear, periodMonth],
    queryFn: () => getAccountantPortalDashboard(periodYear, periodMonth),
  });

  const companies = dashboardQuery.data?.companies ?? [];

  const availableRegimes = useMemo(() => {
    const set = new Set<string>();
    companies.forEach((c) => set.add(c.company.taxRegime || "NAO_INFORMADO"));
    return Array.from(set);
  }, [companies]);

  const filteredCompanies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((item) => {
      if (regimeFilter !== "ALL" && item.company.taxRegime !== regimeFilter) return false;
      if (statusFilter !== "ALL" && item.movementStatus !== statusFilter) return false;
      if (!q) return true;
      const name = (item.company.tradeName || item.company.legalName).toLowerCase();
      return name.includes(q) || item.company.cnpj.includes(q.replace(/\D/g, ""));
    });
  }, [companies, search, regimeFilter, statusFilter]);

  const ctx = selectedCompany
    ? { companyId: selectedCompany.company.id, officeId: selectedCompany.office.id }
    : null;

  const startDate = `${periodYear}-${String(periodMonth).padStart(2, "0")}-01`;
  const endDate = new Date(Date.UTC(periodYear, periodMonth, 0)).toISOString().slice(0, 10);

  const fiscalDocsQuery = useQuery({
    queryKey: ["portal-fiscal-docs", ctx?.companyId, ctx?.officeId, periodYear, periodMonth],
    queryFn: () =>
      getAccountantDocuments({
        companyId: ctx!.companyId,
        officeId: ctx!.officeId,
        page: 1,
        filters: { startDate, endDate },
      }),
    enabled: Boolean(ctx && activeTab === "fiscal" && selectedCompany?.permissions.viewFiscal),
  });

  const taxSummaryQuery = useQuery({
    queryKey: ["portal-tax-summary", ctx?.companyId, ctx?.officeId, periodYear, periodMonth],
    queryFn: () => getAccountantTaxSummary({ ...ctx!, periodYear, periodMonth }),
    enabled: Boolean(ctx && activeTab === "apuracao"),
  });

  const checklistQuery = useQuery({
    queryKey: ["portal-checklist", ctx?.companyId, ctx?.officeId, periodYear, periodMonth],
    queryFn: () => getAccountantChecklist({ ...ctx!, periodYear, periodMonth }),
    enabled: Boolean(ctx && activeTab === "sped"),
  });

  const spedImportsQuery = useQuery({
    queryKey: ["portal-sped-imports", ctx?.companyId, ctx?.officeId],
    queryFn: () => listAccountantSpedImports(ctx!),
    enabled: Boolean(ctx && activeTab === "sped" && selectedCompany?.permissions.viewSped),
  });

  const financeQuery = useQuery({
    queryKey: ["portal-finance-readonly", ctx?.companyId, ctx?.officeId, periodYear, periodMonth],
    queryFn: () => getAccountantFinanceReadonly({ ...ctx!, periodYear, periodMonth }),
    enabled: Boolean(ctx && activeTab === "financeiro" && selectedCompany?.permissions.viewFinance),
  });

  const docsOverviewQuery = useQuery({
    queryKey: ["portal-docs-overview", ctx?.companyId, ctx?.officeId],
    queryFn: () => getAccountantDocumentsOverview(ctx!),
    enabled: Boolean(ctx && activeTab === "documentos" && selectedCompany?.permissions.viewDocuments),
  });

  const messagesQuery = useQuery({
    queryKey: ["portal-messages", ctx?.companyId, ctx?.officeId],
    queryFn: () => listAccountantPortalMessages(ctx!),
    enabled: Boolean(ctx && activeTab === "comunicacao"),
  });

  const downloadLogsQuery = useQuery({
    queryKey: ["portal-download-logs", ctx?.companyId, ctx?.officeId],
    queryFn: () => listAccountantDownloadLogs(ctx!),
    enabled: Boolean(ctx && activeTab === "comunicacao"),
  });

  const checklistMutation = useMutation({
    mutationFn: (patch: Partial<{ spedGenerated: boolean; dasChecked: boolean; payrollSent: boolean; docsReceived: boolean; monthClosed: boolean }>) =>
      updateAccountantChecklist({ ...ctx!, periodYear, periodMonth, ...patch }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["portal-checklist", ctx?.companyId, ctx?.officeId, periodYear, periodMonth] });
      queryClient.invalidateQueries({ queryKey: ["accountant-portal-dashboard", periodYear, periodMonth] });
      notify({ title: "Checklist atualizado", description: "Progresso do mês salvo com sucesso.", tone: "success" });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao salvar checklist", description: err.message, tone: "error" });
    },
  });

  const sendMessageMutation = useMutation({
    mutationFn: () => sendAccountantPortalMessage({ ...ctx!, body: chatBody.trim() }),
    onSuccess: () => {
      setChatBody("");
      queryClient.invalidateQueries({ queryKey: ["portal-messages", ctx?.companyId, ctx?.officeId] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao enviar mensagem", description: err.message, tone: "error" });
    },
  });

  async function handleDownloadZip() {
    if (!ctx || !selectedCompany) return;
    setDownloadingZip(true);
    try {
      const result = await downloadAccountantFiscalZip({
        ...ctx,
        periodYear,
        periodMonth,
        cnpj: selectedCompany.company.cnpj,
      });
      notify({
        title: "Download concluído",
        description: `Arquivo ${result.fileName} (${Math.max(1, Math.round(result.size / 1024))} KB) baixado com sucesso.`,
        tone: "success",
      });
      queryClient.invalidateQueries({ queryKey: ["portal-download-logs", ctx.companyId, ctx.officeId] });
      queryClient.invalidateQueries({ queryKey: ["accountant-portal-dashboard", periodYear, periodMonth] });
    } catch (err) {
      notify({
        title: "Erro ao baixar ZIP",
        description: err instanceof Error ? err.message : "Falha inesperada.",
        tone: "error",
      });
    } finally {
      setDownloadingZip(false);
    }
  }

  // ============================================================================
  // PAINEL DA EMPRESA (6 ABAS)
  // ============================================================================
  if (selectedCompany) {
    const perms = selectedCompany.permissions;
    const tabs: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }>; locked?: boolean }> = [
      { id: "fiscal", label: "1. Fiscal", icon: FileText, locked: !perms.viewFiscal },
      { id: "apuracao", label: "2. Apuração e Guias", icon: Calculator },
      { id: "sped", label: "3. SPED e Obrigações", icon: ClipboardCheck, locked: !perms.viewSped },
      { id: "financeiro", label: "4. Financeiro (Somente Leitura)", icon: Wallet, locked: !perms.viewFinance },
      { id: "documentos", label: "5. Documentos", icon: FileKey2, locked: !perms.viewDocuments },
      { id: "comunicacao", label: "6. Comunicação", icon: MessageSquare },
    ];

    const checklist = checklistQuery.data ?? selectedCompany.checklist;
    const checklistItems: Array<{
      key: "spedGenerated" | "dasChecked" | "payrollSent" | "docsReceived" | "monthClosed";
      label: string;
      desc: string;
    }> = [
      { key: "spedGenerated", label: "SPED Gerado e Validado", desc: "EFD ICMS/IPI ou Contribuições conferido no mês." },
      { key: "dasChecked", label: "DAS / Guias Conferidas", desc: "Apuração e guias de recolhimento revisadas." },
      { key: "payrollSent", label: "Folha Enviada", desc: "Resumo de folha e encargos enviados ao cliente." },
      { key: "docsReceived", label: "Documentos Recebidos", desc: "XMLs, extratos e comprovantes conferidos." },
      { key: "monthClosed", label: "Mês Fechado", desc: "Competência encerrada pelo escritório contábil." },
    ];

    return (
      <div className="space-y-6">
        {/* Cabeçalho da Empresa */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 px-0 text-muted-foreground hover:text-foreground"
              onClick={() => setSelectedCompany(null)}
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar ao Dashboard do Escritório
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                {selectedCompany.company.tradeName || selectedCompany.company.legalName}
              </h1>
              <Badge variant="outline">{selectedCompany.company.taxRegime}</Badge>
              <Badge variant={selectedCompany.movementStatus === "ACTIVE" ? "default" : "secondary"}>
                {selectedCompany.movementStatus === "ACTIVE" ? "Ativa no mês" : "Sem movimento"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              CNPJ: {maskCnpj(selectedCompany.company.cnpj)} • UF: {selectedCompany.company.uf || "—"} • Escritório: {selectedCompany.office.name}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              className="h-9 rounded-md border bg-background px-3 text-sm"
              value={periodMonth}
              onChange={(e) => setPeriodMonth(Number(e.target.value))}
            >
              {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                <option key={m} value={m}>
                  {String(m).padStart(2, "0")}/{periodYear}
                </option>
              ))}
            </select>
            <Input
              type="number"
              className="w-24 h-9"
              value={periodYear}
              onChange={(e) => setPeriodYear(Number(e.target.value) || now.getFullYear())}
            />
          </div>
        </div>

        {/* Navegação das 6 Abas */}
        <div className="flex flex-wrap gap-2 border-b pb-3">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <Button
                key={tab.id}
                variant={isActive ? "default" : "outline"}
                size="sm"
                className="gap-1.5"
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
                {tab.locked && <Lock className="h-3.5 w-3.5 opacity-70" />}
              </Button>
            );
          })}
        </div>

        {/* ABA 1 — FISCAL */}
        {activeTab === "fiscal" && (
          <Card className="p-6 space-y-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-lg font-semibold">Documentos Fiscais do Período</h2>
                <p className="text-xs text-muted-foreground">
                  Competência {String(periodMonth).padStart(2, "0")}/{periodYear}
                </p>
              </div>
              <Button
                onClick={handleDownloadZip}
                disabled={!perms.downloadXml || downloadingZip}
                className="gap-2"
              >
                <FileArchive className="h-4 w-4" />
                {downloadingZip ? "Gerando ZIP..." : "Baixar XMLs em Lote (ZIP)"}
              </Button>
            </div>

            {!perms.viewFiscal ? (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm flex items-center gap-2">
                <Lock className="h-4 w-4 text-amber-600" />
                A empresa não habilitou a permissão <strong>Visualizar Fiscal</strong> para este vínculo.
              </div>
            ) : fiscalDocsQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Carregando notas fiscais...</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3">Tipo</th>
                      <th className="py-2 pr-3">Número / Série</th>
                      <th className="py-2 pr-3">Emissão</th>
                      <th className="py-2 pr-3">Participante</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(fiscalDocsQuery.data?.data ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-muted-foreground">
                          Nenhum documento fiscal encontrado na competência selecionada.
                        </td>
                      </tr>
                    ) : (
                      (fiscalDocsQuery.data?.data ?? []).map((doc) => (
                        <tr key={String(doc.id)} className="border-b last:border-0">
                          <td className="py-2.5 pr-3 font-medium">{String(doc.documentType || "NFE")}</td>
                          <td className="py-2.5 pr-3">
                            {String(doc.invoiceNumber || "—")} / {String(doc.series || "—")}
                          </td>
                          <td className="py-2.5 pr-3">{formatDate(String(doc.emissionDate || ""))}</td>
                          <td className="py-2.5 pr-3 truncate max-w-[220px]">
                            {String(doc.recipientName || doc.issuerName || "—")}
                          </td>
                          <td className="py-2.5 pr-3">
                            <Badge variant="outline">{String(doc.status || "AUTORIZADA")}</Badge>
                          </td>
                          <td className="py-2.5 text-right font-medium">
                            {formatCurrency(Number(doc.totalAmount || 0))}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        {/* ABA 2 — APURAÇÃO E GUIAS */}
        {activeTab === "apuracao" && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card className="p-4">
                <p className="text-xs text-muted-foreground">Faturamento (Saídas)</p>
                <p className="text-xl font-bold mt-1">{formatCurrency(taxSummaryQuery.data?.totals.outboundTotal)}</p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-muted-foreground">Entradas no Período</p>
                <p className="text-xl font-bold mt-1">{formatCurrency(taxSummaryQuery.data?.totals.inboundTotal)}</p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-muted-foreground">ICMS + ICMS-ST + FCP</p>
                <p className="text-xl font-bold mt-1">
                  {formatCurrency(
                    (taxSummaryQuery.data?.totals.icms || 0) +
                      (taxSummaryQuery.data?.totals.icmsSt || 0) +
                      (taxSummaryQuery.data?.totals.fcp || 0),
                  )}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-muted-foreground">PIS + COFINS + IPI</p>
                <p className="text-xl font-bold mt-1">
                  {formatCurrency(
                    (taxSummaryQuery.data?.totals.pis || 0) +
                      (taxSummaryQuery.data?.totals.cofins || 0) +
                      (taxSummaryQuery.data?.totals.ipi || 0),
                  )}
                </p>
              </Card>
            </div>

            <Card className="p-6 space-y-3">
              <h2 className="text-lg font-semibold">Guias e Apuração do Mês</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3">Guia</th>
                      <th className="py-2 pr-3">Vencimento</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Valor Estimado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(taxSummaryQuery.data?.guides ?? []).map((guide) => (
                      <tr key={guide.code} className="border-b last:border-0">
                        <td className="py-2.5 pr-3 font-medium">{guide.name}</td>
                        <td className="py-2.5 pr-3">{formatDate(guide.dueDate)}</td>
                        <td className="py-2.5 pr-3">
                          <Badge variant={guide.status === "PENDENTE" ? "secondary" : "outline"}>
                            {guide.status}
                          </Badge>
                        </td>
                        <td className="py-2.5 text-right font-semibold">{formatCurrency(guide.estimatedAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* ABA 3 — SPED E OBRIGAÇÕES */}
        {activeTab === "sped" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-6 space-y-4">
              <h2 className="text-lg font-semibold">Checklist do Mês ({String(periodMonth).padStart(2, "0")}/{periodYear})</h2>
              <p className="text-xs text-muted-foreground">
                Marque cada obrigação concluída para acompanhar o fechamento contábil desta empresa.
              </p>
              <div className="space-y-2.5">
                {checklistItems.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/40"
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4"
                      disabled={checklistMutation.isPending}
                      checked={Boolean(checklist[item.key])}
                      onChange={() => checklistMutation.mutate({ [item.key]: !checklist[item.key] })}
                    />
                    <span className="space-y-0.5">
                      <span className="block text-sm font-medium">{item.label}</span>
                      <span className="block text-xs text-muted-foreground">{item.desc}</span>
                    </span>
                  </label>
                ))}
              </div>
            </Card>

            <Card className="p-6 space-y-4">
              <h2 className="text-lg font-semibold">Atalhos SPED e Livros Fiscais</h2>
              {!perms.viewSped ? (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm flex items-center gap-2">
                  <Lock className="h-4 w-4 text-amber-600" />
                  A empresa não habilitou a permissão <strong>SPED e Obrigações</strong>.
                </div>
              ) : (
                <div className="grid gap-3">
                  <Link href="/accountant/fiscal-exports" className="rounded-lg border p-4 hover:bg-muted/40 transition">
                    <p className="font-medium text-sm">Exportações SPED Fiscal & SINTEGRA</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Validar, gerar e baixar arquivos oficiais do período.</p>
                  </Link>
                  <Link href="/accountant/fiscal-book-preparation" className="rounded-lg border p-4 hover:bg-muted/40 transition">
                    <p className="font-medium text-sm">Preparação de Livros Fiscais</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Revisar inconsistências bloqueantes antes da geração do SPED.</p>
                  </Link>
                  <Link href="/accountant/monthly-closing" className="rounded-lg border p-4 hover:bg-muted/40 transition">
                    <p className="font-medium text-sm">Fechamento Fiscal Mensal</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Aprovar ou reabrir competência contábil.</p>
                  </Link>
                  <Link href="/sped" className="rounded-lg border p-4 hover:bg-muted/40 transition">
                    <p className="font-medium text-sm">Central SPED</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Acessar ajustes fiscais e geração direta de arquivos.</p>
                  </Link>
                </div>
              )}
            </Card>

            {/* SPEDs Importados & Corrigidos da Empresa */}
            {perms.viewSped && (
              <Card className="p-6 space-y-4 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">SPEDs Importados e Corrigidos</h2>
                    <p className="text-xs text-muted-foreground">
                      Arquivos SPED importados e corrigidos pela empresa no módulo CT-e, prontos para download pelo contador.
                    </p>
                  </div>
                  <Badge variant="outline">
                    {(spedImportsQuery.data?.data ?? []).length} arquivo(s)
                  </Badge>
                </div>

                {spedImportsQuery.isLoading ? (
                  <p className="text-xs text-muted-foreground">Carregando SPEDs importados...</p>
                ) : (spedImportsQuery.data?.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Nenhum SPED importado ou corrigido registrado para esta empresa ainda.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="py-2 pr-3">Arquivo</th>
                          <th className="py-2 pr-3">Período / Tipo</th>
                          <th className="py-2 pr-3">CT-es / Linhas</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(spedImportsQuery.data?.data ?? []).map((item) => (
                          <tr key={item.id} className="border-b last:border-0">
                            <td className="py-2.5 pr-3 font-medium">
                              <div>{item.fileName}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {formatDateTime(item.updatedAt)} · {item.correctionsCount} correção(ões)
                              </div>
                            </td>
                            <td className="py-2.5 pr-3 text-xs">
                              {item.periodLabel || "—"} · {item.spedType}
                            </td>
                            <td className="py-2.5 pr-3 text-xs">
                              {item.cteCount} CT-e(s) · {item.totalLines} linhas
                            </td>
                            <td className="py-2.5 pr-3">
                              <Badge variant={item.hasCorrectedContent || item.status === "CORRECTED" ? "default" : "secondary"}>
                                {item.hasCorrectedContent ? "CORRIGIDO" : item.status}
                              </Badge>
                            </td>
                            <td className="py-2.5 text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={async () => {
                                  if (!ctx) return;
                                  try {
                                    const res = await downloadAccountantSpedImport({ ...ctx, importId: item.id });
                                    const blob = new Blob([res.content], { type: "text/plain;charset=utf-8" });
                                    const url = URL.createObjectURL(blob);
                                    const link = document.createElement("a");
                                    link.href = url;
                                    link.download = res.fileName;
                                    link.click();
                                    setTimeout(() => URL.revokeObjectURL(url), 10_000);
                                    notify({
                                      title: "Download do SPED concluído",
                                      description: res.fileName,
                                      tone: "success",
                                    });
                                    queryClient.invalidateQueries({ queryKey: ["portal-download-logs", ctx.companyId, ctx.officeId] });
                                  } catch (err) {
                                    notify({
                                      title: "Erro ao baixar SPED",
                                      description: (err as Error).message,
                                      tone: "error",
                                    });
                                  }
                                }}
                              >
                                <Download className="mr-1.5 h-3.5 w-3.5" />
                                {item.hasCorrectedContent ? "Baixar SPED Corrigido" : "Baixar SPED"}
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}
          </div>
        )}

        {/* ABA 4 — FINANCEIRO (SOMENTE LEITURA) */}
        {activeTab === "financeiro" && (
          <div className="space-y-5">
            <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-blue-600" />
                <span>
                  <strong>Modo Somente Leitura</strong> — O Portal do Contador permite consultar Contas a Receber, Boletos, Fluxo de Caixa e DRE sem permissão de edição, baixa ou cancelamento.
                </span>
              </div>
              <Badge variant="outline">SOMENTE LEITURA</Badge>
            </div>

            {!perms.viewFinance ? (
              <Card className="p-6">
                <div className="flex items-center gap-2 text-sm text-amber-700">
                  <Lock className="h-4 w-4" />
                  A empresa não habilitou a permissão <strong>Financeiro (Somente Leitura)</strong> para este vínculo.
                </div>
              </Card>
            ) : financeQuery.isLoading ? (
              <Card className="p-6 text-sm text-muted-foreground">Carregando dados financeiros...</Card>
            ) : financeQuery.data ? (
              <>
                {/* Fluxo de Caixa & DRE */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground">Recebido (Fluxo de Caixa)</p>
                    <p className="text-xl font-bold text-emerald-600 mt-1">
                      {formatCurrency(financeQuery.data.cashFlow.totalReceived)}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground">A Receber em Aberto</p>
                    <p className="text-xl font-bold mt-1">
                      {formatCurrency(financeQuery.data.cashFlow.totalOpen)}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground">Receita Líquida (DRE)</p>
                    <p className="text-xl font-bold mt-1">
                      {formatCurrency(financeQuery.data.dre.netRevenue)}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-muted-foreground">Resultado Operacional (DRE)</p>
                    <p className="text-xl font-bold mt-1">
                      {formatCurrency(financeQuery.data.dre.operatingResult)}
                    </p>
                  </Card>
                </div>

                {/* Badges dos 9 status de boletos */}
                <Card className="p-5 space-y-3">
                  <h3 className="text-sm font-semibold">Resumo de Boletos por Status (9 Status)</h3>
                  <div className="flex flex-wrap gap-2">
                    {ALL_BOLETO_STATUSES.map((status) => {
                      const meta = BOLETO_STATUS_META[status];
                      const bucket = financeQuery.data?.boletoStatusSummary?.[status] ?? { count: 0, totalAmount: 0 };
                      return (
                        <span
                          key={status}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${meta.className}`}
                        >
                          <span>{meta.label}:</span>
                          <strong>{bucket.count}</strong>
                          <span className="opacity-75">({formatCurrency(bucket.totalAmount)})</span>
                        </span>
                      );
                    })}
                  </div>
                </Card>

                {/* Contas a Receber */}
                <Card className="p-5 space-y-3">
                  <h3 className="text-base font-semibold">Contas a Receber ({financeQuery.data.receivables.length})</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="py-2 pr-3">Cliente</th>
                          <th className="py-2 pr-3">Descrição</th>
                          <th className="py-2 pr-3">Vínculos (NF-e / CT-e / Boleto)</th>
                          <th className="py-2 pr-3">Vencimento</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Valor</th>
                        </tr>
                      </thead>
                      <tbody>
                        {financeQuery.data.receivables.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-5 text-center text-muted-foreground">
                              Nenhuma conta a receber registrada.
                            </td>
                          </tr>
                        ) : (
                          financeQuery.data.receivables.map((rec) => (
                            <tr key={rec.id} className="border-b last:border-0">
                              <td className="py-2 pr-3 font-medium">{rec.clientName}</td>
                              <td className="py-2 pr-3">{rec.description}</td>
                              <td className="py-2 pr-3">
                                <div className="flex flex-wrap gap-1">
                                  {rec.nfeNumber || rec.nfeDocumentId ? (
                                    <Badge variant="info">NF-e {rec.nfeNumber || "vinculada"}</Badge>
                                  ) : null}
                                  {rec.cteNumber || rec.cteEntryId ? (
                                    <Badge variant="warning">CT-e {rec.cteNumber || "vinculado"}</Badge>
                                  ) : null}
                                  {rec.boletoId ? (
                                    <Badge variant="outline">
                                      Boleto{rec.boletoStatus ? `: ${rec.boletoStatus}` : ""}
                                    </Badge>
                                  ) : null}
                                  {!rec.nfeNumber && !rec.nfeDocumentId && !rec.cteNumber && !rec.cteEntryId && !rec.boletoId ? (
                                    <span className="text-xs text-muted-foreground">Manual</span>
                                  ) : null}
                                </div>
                              </td>
                              <td className="py-2 pr-3">{formatDate(rec.dueDate)}</td>
                              <td className="py-2 pr-3">
                                <Badge variant="outline">{rec.status}</Badge>
                              </td>
                              <td className="py-2 text-right font-medium">{formatCurrency(rec.amount)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>

                {/* Contas a Pagar (Somente Leitura) */}
                <Card className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-semibold">
                      Contas a Pagar (Somente Leitura) ({(financeQuery.data.payables ?? []).length})
                    </h3>
                    <Badge variant="outline">Somente Leitura</Badge>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="py-2 pr-3">Fornecedor</th>
                          <th className="py-2 pr-3">Documento (CT-e / NF-e)</th>
                          <th className="py-2 pr-3">Categoria</th>
                          <th className="py-2 pr-3">Vencimento</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Valor</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(financeQuery.data.payables ?? []).length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-5 text-center text-muted-foreground">
                              Nenhuma conta a pagar registrada.
                            </td>
                          </tr>
                        ) : (
                          (financeQuery.data.payables ?? []).map((pay) => (
                            <tr key={pay.id} className="border-b last:border-0">
                              <td className="py-2 pr-3 font-medium">
                                {pay.supplierName || "Fornecedor não informado"}
                              </td>
                              <td className="py-2 pr-3">
                                {pay.cteNumber || pay.cteEntryId ? (
                                  <Badge variant="warning">CT-e {pay.cteNumber || "frete"}</Badge>
                                ) : pay.nfeNumber || pay.nfeEntryId ? (
                                  <Badge variant="info">NF-e {pay.nfeNumber || "entrada"}</Badge>
                                ) : (
                                  <Badge variant="neutral">Manual</Badge>
                                )}
                              </td>
                              <td className="py-2 pr-3">{pay.category || "Outros"}</td>
                              <td className="py-2 pr-3">{formatDate(pay.dueDate)}</td>
                              <td className="py-2 pr-3">
                                <Badge variant="outline">{pay.status}</Badge>
                              </td>
                              <td className="py-2 text-right font-medium">{formatCurrency(pay.amount)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>

                {/* Boletos */}
                <Card className="p-5 space-y-3">
                  <h3 className="text-base font-semibold">Boletos ({financeQuery.data.boletos.length})</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="py-2 pr-3">Cliente</th>
                          <th className="py-2 pr-3">NF-e</th>
                          <th className="py-2 pr-3">Parcela</th>
                          <th className="py-2 pr-3">Vencimento</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Valor</th>
                        </tr>
                      </thead>
                      <tbody>
                        {financeQuery.data.boletos.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-5 text-center text-muted-foreground">
                              Nenhum boleto registrado.
                            </td>
                          </tr>
                        ) : (
                          financeQuery.data.boletos.map((b) => {
                            const meta = BOLETO_STATUS_META[b.status] || { label: b.status, className: "" };
                            return (
                              <tr key={b.id} className="border-b last:border-0">
                                <td className="py-2 pr-3 font-medium">{b.clientName}</td>
                                <td className="py-2 pr-3">{b.nfeNumber || "—"}</td>
                                <td className="py-2 pr-3">
                                  {b.installmentNumber}/{b.totalInstallments}
                                </td>
                                <td className="py-2 pr-3">{formatDate(b.dueDate)}</td>
                                <td className="py-2 pr-3">
                                  <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${meta.className}`}>
                                    {meta.label}
                                  </span>
                                </td>
                                <td className="py-2 text-right font-medium">{formatCurrency(b.amount)}</td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            ) : null}
          </div>
        )}

        {/* ABA 5 — DOCUMENTOS */}
        {activeTab === "documentos" && (
          <div className="space-y-5">
            {!perms.viewDocuments ? (
              <Card className="p-6">
                <div className="flex items-center gap-2 text-sm text-amber-700">
                  <Lock className="h-4 w-4" />
                  A empresa não habilitou a permissão <strong>Documentos e Certificado</strong>.
                </div>
              </Card>
            ) : (
              <>
                <Card className="p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold flex items-center gap-2">
                      <FileKey2 className="h-5 w-5 text-primary" />
                      Certificado Digital A1 (Validade — Senha Nunca Exibida)
                    </h2>
                    <Badge variant="outline">Protegido</Badge>
                  </div>

                  {(docsOverviewQuery.data?.certificates ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nenhum certificado digital cadastrado para esta empresa.</p>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {(docsOverviewQuery.data?.certificates ?? []).map((cert) => (
                        <div key={cert.id} className="rounded-lg border p-4 space-y-1.5 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold truncate">{cert.subject || "Certificado A1"}</span>
                            <Badge variant={cert.isExpired ? "destructive" : cert.isExpiringSoon ? "secondary" : "default"}>
                              {cert.isExpired
                                ? "VENCIDO"
                                : cert.isExpiringSoon
                                  ? `Vence em ${cert.daysRemaining}d`
                                  : "VÁLIDO"}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground">Emissor: {cert.issuer || "—"}</p>
                          <p className="text-xs text-muted-foreground">
                            Validade: {formatDate(cert.validFrom)} até {formatDate(cert.validUntil)}
                          </p>
                          <p className="text-xs text-muted-foreground">Série: {cert.serialNumber || "—"}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="p-6 space-y-3">
                  <h2 className="text-lg font-semibold">Solicitações de Documentos</h2>
                  {(docsOverviewQuery.data?.requests ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nenhuma solicitação de documento registrada para esta empresa.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {(docsOverviewQuery.data?.requests ?? []).map((req) => (
                        <div key={req.id} className="rounded-lg border p-3.5 text-sm flex items-start justify-between gap-3">
                          <div>
                            <p className="font-medium">{req.type}</p>
                            <p className="text-xs text-muted-foreground">{req.description || "Sem descrição adicional."}</p>
                            {req.responseMessage && (
                              <p className="text-xs text-emerald-700 mt-1">Resposta: {req.responseMessage}</p>
                            )}
                          </div>
                          <Badge variant="outline">{req.status}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </>
            )}
          </div>
        )}

        {/* ABA 6 — COMUNICAÇÃO */}
        {activeTab === "comunicacao" && (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Chat Interno */}
            <Card className="p-6 space-y-4">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-primary" />
                Chat Interno Contador ↔ Cliente
              </h2>
              <div className="max-h-80 overflow-y-auto space-y-2.5 rounded-lg border bg-muted/20 p-3">
                {(messagesQuery.data?.data ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">
                    Nenhuma mensagem trocada ainda.
                  </p>
                ) : (
                  (messagesQuery.data?.data ?? []).map((msg) => {
                    const isAccountant = msg.senderRole === "ACCOUNTANT";
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col max-w-[82%] rounded-lg px-3 py-2 text-sm ${
                          isAccountant ? "ml-auto bg-primary text-primary-foreground" : "mr-auto bg-card border"
                        }`}
                      >
                        <span className="text-[11px] opacity-75 font-medium">
                          {msg.sender?.name || (isAccountant ? "Escritório" : "Cliente")} • {formatDateTime(msg.createdAt)}
                        </span>
                        <span className="mt-0.5 whitespace-pre-wrap">{msg.body}</span>
                      </div>
                    );
                  })
                )}
              </div>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatBody.trim()) return;
                  sendMessageMutation.mutate();
                }}
              >
                <Input
                  placeholder="Enviar mensagem ao cliente..."
                  value={chatBody}
                  onChange={(e) => setChatBody(e.target.value)}
                />
                <Button type="submit" disabled={sendMessageMutation.isPending || !chatBody.trim()} className="gap-1.5">
                  <Send className="h-4 w-4" />
                  Enviar
                </Button>
              </form>
            </Card>

            {/* Histórico de Downloads */}
            <Card className="p-6 space-y-4">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <History className="h-5 w-5 text-primary" />
                Histórico de Downloads (Auditoria)
              </h2>
              {(downloadLogsQuery.data?.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum download registrado para esta empresa.</p>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto">
                  {(downloadLogsQuery.data?.data ?? []).map((log) => (
                    <div key={log.id} className="rounded-lg border p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold flex items-center gap-1.5">
                          <Download className="h-3.5 w-3.5 text-primary" />
                          {log.fileName}
                        </span>
                        <Badge variant="outline">{log.resourceType}</Badge>
                      </div>
                      <p className="text-muted-foreground">
                        Por: <strong>{log.userName}</strong> • Em: {formatDateTime(log.createdAt)}
                        {log.ipAddress ? ` • IP: ${log.ipAddress}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // DASHBOARD DO ESCRITÓRIO
  // ============================================================================
  const kpis = dashboardQuery.data?.kpis;
  const alerts = dashboardQuery.data?.alerts ?? [];
  const recentDownloads = dashboardQuery.data?.recentDownloads ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Portal do Contador</h1>
          <p className="text-sm text-muted-foreground">
            Visão consolidada da carteira de empresas vinculadas, alertas fiscais, downloads em lote e fechamento mensal.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            className="h-9 rounded-md border bg-background px-3 text-sm"
            value={periodMonth}
            onChange={(e) => setPeriodMonth(Number(e.target.value))}
          >
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <option key={m} value={m}>
                Competência {String(m).padStart(2, "0")}/{periodYear}
              </option>
            ))}
          </select>
          <Input
            type="number"
            className="w-24 h-9"
            value={periodYear}
            onChange={(e) => setPeriodYear(Number(e.target.value) || now.getFullYear())}
          />
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Empresas Vinculadas</p>
          <p className="text-2xl font-bold mt-1">{kpis?.totalCompanies ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Ativas no Mês</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{kpis?.activeCompanies ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Sem Movimento</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{kpis?.noMovementCompanies ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Notas no Mês</p>
          <p className="text-2xl font-bold mt-1">{kpis?.monthlyDocuments ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Alertas Ativos</p>
          <p className="text-2xl font-bold text-rose-600 mt-1">{kpis?.alertsCount ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Meses Fechados</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{kpis?.closedMonthsCount ?? 0}</p>
        </Card>
      </div>

      {/* Alertas */}
      {alerts.length > 0 && (
        <Card className="p-5 space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-600" />
            Alertas da Carteira ({alerts.length})
          </h2>
          <div className="grid gap-2 md:grid-cols-2">
            {alerts.slice(0, 8).map((alert, idx) => (
              <div
                key={`${alert.companyId}-${alert.type}-${idx}`}
                className="flex items-start gap-2.5 rounded-lg border p-3 text-xs"
              >
                <AlertTriangle
                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                    alert.severity === "critical"
                      ? "text-red-600"
                      : alert.severity === "high"
                        ? "text-amber-600"
                        : "text-blue-600"
                  }`}
                />
                <div>
                  <p className="font-semibold">{alert.companyName}</p>
                  <p className="text-muted-foreground">{alert.message}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Filtros + Cards de Empresas */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            Empresas Vinculadas ({filteredCompanies.length})
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-2.5 top-2.5" />
              <Input
                className="pl-8 w-60 h-9"
                placeholder="Filtrar por nome ou CNPJ..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="h-9 rounded-md border bg-background px-3 text-xs"
              value={regimeFilter}
              onChange={(e) => setRegimeFilter(e.target.value)}
            >
              <option value="ALL">Todos os regimes</option>
              {availableRegimes.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border bg-background px-3 text-xs"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">Todos os status</option>
              <option value="ACTIVE">Ativas no mês</option>
              <option value="NO_MOVEMENT">Sem movimento</option>
            </select>
          </div>
        </div>

        {dashboardQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando empresas vinculadas...</p>
        ) : companies.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center space-y-3">
            <p className="text-sm font-semibold">Nenhuma empresa vinculada a esta conta.</p>
            <p className="mx-auto max-w-2xl text-xs text-muted-foreground">
              Este portal é exclusivo para contadores vinculados. Acesse com uma conta de contador (demo: contador@doxnira.com.br / 123456) ou convide seu contador em Contabilidade &gt; Meu Contador.
            </p>
            <div className="pt-1">
              <Button asChild size="sm">
                <Link href="/accountant/my-accountant">Ir para Meu Contador</Link>
              </Button>
            </div>
          </div>
        ) : filteredCompanies.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center space-y-2">
            <p className="text-sm font-medium">Nenhuma empresa encontrada com os filtros aplicados.</p>
            <p className="text-xs text-muted-foreground">
              Ajuste os filtros de busca, regime ou status acima para visualizar suas empresas vinculadas.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredCompanies.map((item) => {
              const doneChecklist = [
                item.checklist.spedGenerated,
                item.checklist.dasChecked,
                item.checklist.payrollSent,
                item.checklist.docsReceived,
                item.checklist.monthClosed,
              ].filter(Boolean).length;

              return (
                <Card key={item.linkId} className="p-4 flex flex-col justify-between gap-4 border">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-sm leading-tight">
                          {item.company.tradeName || item.company.legalName}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {maskCnpj(item.company.cnpj)} • {item.company.uf || "—"}
                        </p>
                      </div>
                      <Badge variant={item.movementStatus === "ACTIVE" ? "default" : "secondary"}>
                        {item.movementStatus === "ACTIVE" ? "Ativa" : "Sem mov."}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <Badge variant="outline">{item.company.taxRegime}</Badge>
                      <Badge
                        variant={
                          item.certificateStatus === "EXPIRED"
                            ? "destructive"
                            : item.certificateStatus === "EXPIRING_SOON"
                              ? "secondary"
                              : "outline"
                        }
                      >
                        Cert: {item.certificateStatus}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 text-center text-xs">
                      <div className="rounded bg-muted/40 p-2">
                        <p className="text-muted-foreground">Notas</p>
                        <p className="font-semibold">{item.monthlyDocsCount}</p>
                      </div>
                      <div className="rounded bg-muted/40 p-2">
                        <p className="text-muted-foreground">Pendências</p>
                        <p className="font-semibold">{item.openAlertsCount}</p>
                      </div>
                      <div className="rounded bg-muted/40 p-2">
                        <p className="text-muted-foreground">Checklist</p>
                        <p className="font-semibold">{doneChecklist}/5</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <Button
                      size="sm"
                      className="w-full gap-1.5"
                      onClick={() => {
                        setSelectedCompany(item);
                        setActiveTab("fiscal");
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Abrir Empresa
                    </Button>
                    <Button
                      asChild
                      variant="outline"
                      size="sm"
                      className="w-full gap-1.5"
                    >
                      <Link href={`/portal-contador/empresas/${item.company.id}/fabrica`}>
                        <Factory className="h-4 w-4" />
                        Fábrica (Somente Leitura)
                      </Link>
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </Card>

      {/* Últimas atividades / downloads */}
      {recentDownloads.length > 0 && (
        <Card className="p-5 space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <History className="h-5 w-5 text-primary" />
            Últimos Downloads do Escritório
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-3">Empresa</th>
                  <th className="py-2 pr-3">Arquivo</th>
                  <th className="py-2 pr-3">Responsável</th>
                  <th className="py-2">Data/Hora</th>
                </tr>
              </thead>
              <tbody>
                {recentDownloads.map((log) => (
                  <tr key={log.id} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">{log.companyName || log.companyId}</td>
                    <td className="py-2 pr-3">{log.fileName}</td>
                    <td className="py-2 pr-3">{log.userName}</td>
                    <td className="py-2">{formatDateTime(log.createdAt)}</td>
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
