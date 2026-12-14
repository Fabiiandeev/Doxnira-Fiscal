"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FileText,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Signature,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { PageHeader } from "@/components/page-header";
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
import { TabelaAcoes, type TabelaAcaoExtra } from "@/components/ui/tabela-acoes";
import { getCompanyId } from "@/lib/api";
import {
  cancelNfse,
  getNfseConfig,
  getNfseDanfseHtml,
  getNfseDetail,
  issueNfse,
  listNfse,
  saveNfseConfig,
  type NfseDocument,
  type NfseProvider,
} from "@/lib/services/fase2-service";
import { formatCurrency, formatDate } from "@/lib/utils";

const PROVIDERS: Array<{ value: NfseProvider; label: string }> = [
  { value: "PADRAO_NACIONAL_ADN", label: "Padrão Nacional (ADN)" },
  { value: "ABRASF", label: "ABRASF 2.04" },
  { value: "GINFES", label: "GINFES" },
  { value: "BETHA", label: "Betha" },
  { value: "IPM", label: "IPM" },
  { value: "DSF", label: "DSF" },
];

const STATUS_FILTERS = [
  { key: "ALL", label: "Todas" },
  { key: "AUTHORIZED", label: "Autorizadas" },
  { key: "CANCELED", label: "Canceladas" },
] as const;

const UFS = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT",
  "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
];

function defaultDueDate(): string {
  const date = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
}

export function NfseView({ mode: pageMode = "standard" }: { mode?: "standard" | "national" }) {
  const companyId = getCompanyId();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<"list" | "config">("list");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [issueOpen, setIssueOpen] = useState(false);
  const [detailDoc, setDetailDoc] = useState<NfseDocument | null>(null);
  const [cancelTarget, setCancelTarget] = useState<NfseDocument | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [danfsePreview, setDanfsePreview] = useState<{
    html: string;
    fileName: string;
    number?: string;
  } | null>(null);

  // Issue form state
  const [takerName, setTakerName] = useState("");
  const [takerDocument, setTakerDocument] = useState("");
  const [takerEmail, setTakerEmail] = useState("");
  const [serviceCode, setServiceCode] = useState("1.07");
  const [serviceDescription, setServiceDescription] = useState("");
  const [serviceAmount, setServiceAmount] = useState("");
  const [issRate, setIssRate] = useState("5");
  const [dueDate, setDueDate] = useState(defaultDueDate);

  // Config form state
  const [cfgMunicipalityName, setCfgMunicipalityName] = useState("");
  const [cfgUf, setCfgUf] = useState("SP");
  const [cfgMunicipalityCode, setCfgMunicipalityCode] = useState("");
  const [cfgProvider, setCfgProvider] = useState<NfseProvider>(
    pageMode === "national" ? "PADRAO_NACIONAL_ADN" : "PADRAO_NACIONAL_ADN",
  );
  const [cfgDefaultIssRate, setCfgDefaultIssRate] = useState("5");
  const [cfgDefaultItemList, setCfgDefaultItemList] = useState("1.07");
  const [cfgRpsSeries, setCfgRpsSeries] = useState("RPS");

  const configQuery = useQuery({
    queryKey: ["nfse-config", companyId],
    queryFn: () => getNfseConfig(companyId!),
    enabled: Boolean(companyId),
  });

  const listQuery = useQuery({
    queryKey: ["nfse-list", companyId, statusFilter, search],
    queryFn: () => listNfse({ status: statusFilter, search }, companyId!),
    enabled: Boolean(companyId),
  });

  useEffect(() => {
    const cfg = configQuery.data;
    if (!cfg) return;
    setCfgMunicipalityName(cfg.municipalityName || "");
    setCfgUf(cfg.uf || "SP");
    setCfgMunicipalityCode(cfg.municipalityCode || "");
    setCfgProvider(cfg.provider || "PADRAO_NACIONAL_ADN");
    setCfgDefaultIssRate(String(cfg.defaultIssRate ?? 5));
    setCfgDefaultItemList(cfg.defaultItemList || "1.07");
    setCfgRpsSeries(cfg.rpsSeries || "RPS");
    setIssRate(String(cfg.defaultIssRate ?? 5));
    if (cfg.defaultItemList) setServiceCode(cfg.defaultItemList);
  }, [configQuery.data]);

  const saveConfigMutation = useMutation({
    mutationFn: () =>
      saveNfseConfig(
        {
          municipalityName: cfgMunicipalityName.trim(),
          uf: cfgUf,
          municipalityCode: cfgMunicipalityCode.trim(),
          provider: cfgProvider,
          defaultIssRate: Number(cfgDefaultIssRate || 0),
          defaultItemList: cfgDefaultItemList.trim(),
          rpsSeries: cfgRpsSeries.trim() || "RPS",
        },
        companyId!,
      ),
    onSuccess: (res) => {
      notify({
        title: "Configuração salva",
        description: res.message || "Parâmetros municipais / ADN atualizados.",
      });
      queryClient.invalidateQueries({ queryKey: ["nfse-config", companyId] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao salvar configuração", description: err.message, tone: "error" });
    },
  });

  const issueMutation = useMutation({
    mutationFn: () =>
      issueNfse(
        {
          takerName: takerName.trim(),
          takerDocument: takerDocument.trim() || undefined,
          takerEmail: takerEmail.trim() || undefined,
          serviceCode: serviceCode.trim() || undefined,
          serviceDescription: serviceDescription.trim(),
          serviceAmount: Number(serviceAmount.replace(",", ".")),
          issRate: Number(issRate.replace(",", ".") || 0),
          dueDate: dueDate || undefined,
        },
        companyId!,
      ),
    onSuccess: (res) => {
      notify({
        title: "NFS-e emitida com sucesso",
        description:
          res.message ||
          `Nota nº ${res.nfse.number} autorizada e conta a receber gerada automaticamente.`,
      });
      setIssueOpen(false);
      setTakerName("");
      setTakerDocument("");
      setTakerEmail("");
      setServiceDescription("");
      setServiceAmount("");
      setDueDate(defaultDueDate());
      queryClient.invalidateQueries({ queryKey: ["nfse-list", companyId] });
      queryClient.invalidateQueries({ queryKey: ["nfse-config", companyId] });
      queryClient.invalidateQueries({ queryKey: ["finance-receivables"] });
    },
    onError: (err: Error) => {
      notify({ title: "Falha ao emitir NFS-e", description: err.message, tone: "error" });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      cancelNfse(id, reason, companyId!),
    onSuccess: (res) => {
      notify({
        title: "NFS-e cancelada",
        description: res.message || "Documento cancelado e financeiro atualizado.",
      });
      setCancelTarget(null);
      setCancelReason("");
      queryClient.invalidateQueries({ queryKey: ["nfse-list", companyId] });
      queryClient.invalidateQueries({ queryKey: ["finance-receivables"] });
    },
    onError: (err: Error) => {
      notify({ title: "Erro ao cancelar NFS-e", description: err.message, tone: "error" });
    },
  });

  const openDetail = async (doc: NfseDocument) => {
    try {
      const res = await getNfseDetail(doc.id, companyId!);
      setDetailDoc({ ...res.nfse, receivable: res.receivable ?? res.nfse.receivable });
    } catch {
      setDetailDoc(doc);
    }
  };

  const openDanfse = async (doc: NfseDocument) => {
    try {
      const res = await getNfseDanfseHtml(doc.id, companyId!);
      setDanfsePreview(res);
    } catch (err) {
      notify({
        title: "Erro ao gerar DANFSe",
        description: err instanceof Error ? err.message : "Não foi possível abrir o DANFSe.",
        tone: "error",
      });
    }
  };

  const printDanfse = () => {
    if (!danfsePreview?.html) return;
    const win = window.open("", "_blank", "width=920,height=760");
    if (!win) {
      notify({
        title: "Pop-up bloqueado",
        description: "Permita pop-ups para imprimir o DANFSe.",
        tone: "info",
      });
      return;
    }
    win.document.open();
    win.document.write(danfsePreview.html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  const cfg = configQuery.data;
  const isProdMode = cfg?.mode === "PRODUCTION" && cfg?.hasEnvCredentials;
  const summary = listQuery.data?.summary ?? {
    total: 0,
    authorizedCount: 0,
    canceledCount: 0,
    totalAmount: 0,
  };
  const items = listQuery.data?.data ?? [];

  const parsedAmount = Number(serviceAmount.replace(",", ".")) || 0;
  const parsedIssRate = Number(issRate.replace(",", ".")) || 0;
  const previewIss = Math.round(parsedAmount * (parsedIssRate / 100) * 100) / 100;
  const previewNet = Math.max(0, Math.round((parsedAmount - previewIss) * 100) / 100);

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        eyebrow={pageMode === "national" ? "Padrão Nacional (ADN)" : "Serviços • Emissão Fiscal"}
        title={pageMode === "national" ? "NFS-e Nacional (ADN)" : "NFS-e — Notas de Serviço"}
        description="Emita NFS-e com cálculo automático de ISS, geração de DANFSe, integração com Contas a Receber e configuração municipal/ADN."
        icon={Signature}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isProdMode ? "success" : "warning"}>
              {isProdMode ? "PRODUÇÃO" : "MOCK / HOMOLOGAÇÃO"}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setActiveTab(activeTab === "config" ? "list" : "config")}
            >
              <Settings2 className="h-4 w-4" />
              {activeTab === "config" ? "Voltar às notas" : "Configuração ADN"}
            </Button>
            <Button variant="lime" size="sm" onClick={() => setIssueOpen(true)}>
              <Plus className="h-4 w-4" />
              Emitir NFS-e
            </Button>
          </div>
        }
      />

      {/* Status / Mode Banner */}
      <Card className="flex flex-col gap-3 border-line bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          {isProdMode ? (
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-ink">
              {isProdMode
                ? `Integração ativa em PRODUÇÃO (${cfg?.provider ?? "PADRAO_NACIONAL_ADN"})`
                : `Modo MOCK ativo — Credenciais de ambiente ${cfg?.hasEnvCredentials ? "detectadas" : "não configuradas"}`}
            </p>
            <p className="mt-0.5 text-[11px] leading-5 text-subtle">
              Município: <strong>{cfg?.municipalityName || "Não definido"}</strong>{" "}
              {cfg?.uf ? `/ ${cfg.uf}` : ""} • Provedor:{" "}
              <strong>{cfg?.provider || "PADRAO_NACIONAL_ADN"}</strong> • Série RPS:{" "}
              <strong>{cfg?.rpsSeries || "RPS"}</strong> (próximo nº {cfg?.nextRpsNumber ?? 1}).
            </p>
          </div>
        </div>
        <Badge variant={cfg?.hasEnvCredentials ? "success" : "neutral"} className="self-start sm:self-center">
          {cfg?.hasEnvCredentials ? "Env Credenciais: OK" : "Env Credenciais: Ausentes"}
        </Badge>
      </Card>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">Total NFS-e</p>
          <p className="mt-2 text-2xl font-extrabold text-ink">{summary.total}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">Autorizadas</p>
          <p className="mt-2 text-2xl font-extrabold text-emerald-700">{summary.authorizedCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">Canceladas</p>
          <p className="mt-2 text-2xl font-extrabold text-red-600">{summary.canceledCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-subtle">Valor Total</p>
          <p className="mt-2 truncate text-xl font-extrabold text-ink sm:text-2xl">
            {formatCurrency(summary.totalAmount)}
          </p>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <Button
          variant={activeTab === "list" ? "default" : "outline"}
          size="sm"
          onClick={() => setActiveTab("list")}
        >
          <FileText className="h-4 w-4" />
          Notas Emitidas ({summary.total})
        </Button>
        <Button
          variant={activeTab === "config" ? "default" : "outline"}
          size="sm"
          onClick={() => setActiveTab("config")}
        >
          <Building2 className="h-4 w-4" />
          Configuração Municipal / ADN
        </Button>
      </div>

      {activeTab === "config" ? (
        <Card className="p-5 sm:p-6">
          <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-extrabold text-ink">
                Parâmetros Municipais e Padrão Nacional (ADN)
              </h2>
              <p className="mt-1 text-xs text-subtle">
                Configure o município, provedor, série RPS e alíquota padrão de ISS para emissão.
              </p>
            </div>
            <Badge variant={isProdMode ? "success" : "warning"}>
              Modo: {isProdMode ? "PRODUÇÃO" : "MOCK"}
            </Badge>
          </div>

          <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900">
            <strong>Segurança de Credenciais:</strong> Tokens, usuários e senhas de provedores de
            produção (<code>NFSE_PROVIDER_TOKEN</code> / <code>NFSE_PROVIDER_USER</code>) são
            configurados <strong>exclusivamente em variáveis de ambiente do servidor</strong> e
            nunca são trafegados ou armazenados em formulários do navegador.
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-extrabold text-ink">Município</span>
              <Input
                value={cfgMunicipalityName}
                onChange={(e) => setCfgMunicipalityName(e.target.value)}
                placeholder="Ex.: São Paulo"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-extrabold text-ink">UF</span>
              <select
                value={cfgUf}
                onChange={(e) => setCfgUf(e.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
              >
                {UFS.map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-extrabold text-ink">
                Código IBGE do Município
              </span>
              <Input
                value={cfgMunicipalityCode}
                onChange={(e) => setCfgMunicipalityCode(e.target.value)}
                placeholder="Ex.: 3550308"
                maxLength={10}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-extrabold text-ink">Provedor</span>
              <select
                value={cfgProvider}
                onChange={(e) => setCfgProvider(e.target.value)}
                className="h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink"
              >
                {PROVIDERS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-extrabold text-ink">
                Alíquota ISS Padrão (%)
              </span>
              <Input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={cfgDefaultIssRate}
                onChange={(e) => setCfgDefaultIssRate(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-extrabold text-ink">
                Item LC 116 Padrão
              </span>
              <Input
                value={cfgDefaultItemList}
                onChange={(e) => setCfgDefaultItemList(e.target.value)}
                placeholder="Ex.: 1.07"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11px] font-extrabold text-ink">Série RPS</span>
              <Input
                value={cfgRpsSeries}
                onChange={(e) => setCfgRpsSeries(e.target.value)}
                placeholder="RPS"
                maxLength={10}
              />
            </label>
          </div>

          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => configQuery.refetch()}
              disabled={configQuery.isFetching}
            >
              <RefreshCw className="h-4 w-4" />
              Recarregar
            </Button>
            <Button
              variant="lime"
              onClick={() => saveConfigMutation.mutate()}
              disabled={saveConfigMutation.isPending}
            >
              <CheckCircle2 className="h-4 w-4" />
              {saveConfigMutation.isPending ? "Salvando..." : "Salvar Configuração"}
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {/* Filters */}
          <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map((f) => (
                <Button
                  key={f.key}
                  size="sm"
                  variant={statusFilter === f.key ? "default" : "outline"}
                  onClick={() => setStatusFilter(f.key)}
                >
                  {f.label}
                </Button>
              ))}
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar nº, tomador, CNPJ, serviço..."
                className="h-9 pl-9 text-xs"
              />
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-muted/50 text-[10px] font-extrabold uppercase tracking-wider text-subtle">
                  <th className="px-4 py-3">Nº NFS-e / RPS</th>
                  <th className="px-4 py-3">Tomador</th>
                  <th className="px-4 py-3">Serviço</th>
                  <th className="px-4 py-3">Emissão</th>
                  <th className="px-4 py-3 text-right">Valor / ISS</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {listQuery.isLoading && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-subtle">
                      Carregando notas fiscais de serviço...
                    </td>
                  </tr>
                )}
                {!listQuery.isLoading && items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-subtle">
                      Nenhuma NFS-e encontrada. Clique em <strong>Emitir NFS-e</strong> para criar a
                      primeira nota de serviço.
                    </td>
                  </tr>
                )}
                {items.map((doc) => {
                  const isCanceled = doc.status === "CANCELED";
                  const extraActions: TabelaAcaoExtra[] = [
                    {
                      label: "Abrir DANFSe",
                      icon: Printer,
                      onClick: () => openDanfse(doc),
                    },
                  ];
                  if (doc.receivableId) {
                    extraActions.push({
                      label: "Ver Conta a Receber",
                      icon: ExternalLink,
                      href: "/financeiro/contas-receber",
                    });
                  }
                  if (!isCanceled) {
                    extraActions.push({
                      label: "Cancelar NFS-e",
                      icon: XCircle,
                      danger: true,
                      onClick: () => {
                        setCancelTarget(doc);
                        setCancelReason("");
                      },
                    });
                  }

                  return (
                    <tr key={doc.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-extrabold text-ink">
                        <div>{doc.number}</div>
                        <div className="text-[10px] font-medium text-subtle">
                          {doc.rpsNumber || "—"} • {doc.mode}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-ink">{doc.takerName}</div>
                        <div className="text-[10px] text-subtle">
                          {doc.takerDocument || "Sem CPF/CNPJ"}
                        </div>
                      </td>
                      <td className="max-w-[220px] px-4 py-3">
                        <div className="truncate font-medium text-ink">
                          {doc.serviceDescription}
                        </div>
                        {doc.serviceCode && (
                          <div className="text-[10px] text-subtle">Item {doc.serviceCode}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-subtle">
                        {doc.issuedAt ? formatDate(doc.issuedAt) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="font-extrabold text-ink">
                          {formatCurrency(doc.serviceAmount)}
                        </div>
                        <div className="text-[10px] text-subtle">
                          ISS {doc.issRate.toFixed(2)}% ({formatCurrency(doc.issAmount)})
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={isCanceled ? "danger" : "success"}>
                          {isCanceled ? "Cancelada" : "Autorizada"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end">
                          <TabelaAcoes
                            onView={() => openDetail(doc)}
                            viewTitle="Ver detalhes"
                            extraActions={extraActions}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modal Emitir NFS-e */}
      <Dialog open={issueOpen} onOpenChange={setIssueOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogTitle>Emitir Nova NFS-e</DialogTitle>
          <DialogDescription>
            A emissão gera automaticamente o XML, o DANFSe e a Conta a Receber no Financeiro.
          </DialogDescription>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-extrabold">
                Nome / Razão Social do Tomador *
              </span>
              <Input
                value={takerName}
                onChange={(e) => setTakerName(e.target.value)}
                placeholder="Ex.: Tech Solutions Ltda"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">CPF / CNPJ do Tomador</span>
              <Input
                value={takerDocument}
                onChange={(e) => setTakerDocument(e.target.value)}
                placeholder="00.000.000/0001-00"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">E-mail do Tomador</span>
              <Input
                type="email"
                value={takerEmail}
                onChange={(e) => setTakerEmail(e.target.value)}
                placeholder="financeiro@cliente.com.br"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">
                Código do Serviço (LC 116)
              </span>
              <Input
                value={serviceCode}
                onChange={(e) => setServiceCode(e.target.value)}
                placeholder="1.07"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Vencimento</span>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-extrabold">
                Discriminação dos Serviços *
              </span>
              <textarea
                rows={3}
                value={serviceDescription}
                onChange={(e) => setServiceDescription(e.target.value)}
                placeholder="Descreva os serviços prestados..."
                className="w-full rounded-xl border border-line bg-white p-3 text-sm text-ink outline-none focus:border-ink"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Valor do Serviço (R$) *</span>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                value={serviceAmount}
                onChange={(e) => setServiceAmount(e.target.value)}
                placeholder="1500.00"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-extrabold">Alíquota ISS (%)</span>
              <Input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={issRate}
                onChange={(e) => setIssRate(e.target.value)}
              />
            </label>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-muted p-3 text-center text-xs">
            <div>
              <p className="text-[10px] font-bold text-subtle">Valor Bruto</p>
              <p className="mt-0.5 font-extrabold text-ink">{formatCurrency(parsedAmount)}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold text-subtle">ISS ({parsedIssRate.toFixed(2)}%)</p>
              <p className="mt-0.5 font-extrabold text-amber-700">{formatCurrency(previewIss)}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold text-subtle">Valor Líquido</p>
              <p className="mt-0.5 font-extrabold text-emerald-700">{formatCurrency(previewNet)}</p>
            </div>
          </div>

          <div className="mt-6 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setIssueOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="lime"
              onClick={() => issueMutation.mutate()}
              disabled={
                issueMutation.isPending ||
                !takerName.trim() ||
                !serviceDescription.trim() ||
                parsedAmount <= 0
              }
            >
              {issueMutation.isPending ? "Emitindo..." : "Confirmar Emissão"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Detalhes NFS-e */}
      <Dialog open={Boolean(detailDoc)} onOpenChange={(open) => !open && setDetailDoc(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogTitle>NFS-e nº {detailDoc?.number}</DialogTitle>
          <DialogDescription>
            RPS {detailDoc?.rpsNumber || "—"} • Código de verificação:{" "}
            {detailDoc?.verificationCode || "—"}
          </DialogDescription>

          {detailDoc && (
            <div className="mt-4 space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={detailDoc.status === "CANCELED" ? "danger" : "success"}>
                  {detailDoc.status === "CANCELED" ? "Cancelada" : "Autorizada"}
                </Badge>
                <Badge variant="outline">{detailDoc.provider}</Badge>
                <Badge variant={detailDoc.mode === "PRODUCTION" ? "success" : "warning"}>
                  {detailDoc.mode}
                </Badge>
              </div>

              <div className="grid gap-3 rounded-2xl border border-line p-4 sm:grid-cols-2">
                <div>
                  <p className="text-[10px] font-bold uppercase text-subtle">Tomador</p>
                  <p className="mt-1 font-extrabold text-ink">{detailDoc.takerName}</p>
                  <p className="text-subtle">{detailDoc.takerDocument || "Sem documento"}</p>
                  {detailDoc.takerEmail && <p className="text-subtle">{detailDoc.takerEmail}</p>}
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-subtle">Valores</p>
                  <p className="mt-1 font-extrabold text-ink">
                    Serviço: {formatCurrency(detailDoc.serviceAmount)}
                  </p>
                  <p className="text-subtle">
                    ISS ({detailDoc.issRate.toFixed(2)}%): {formatCurrency(detailDoc.issAmount)}
                  </p>
                  <p className="font-bold text-emerald-700">
                    Líquido: {formatCurrency(detailDoc.netAmount)}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-line p-4">
                <p className="text-[10px] font-bold uppercase text-subtle">
                  Discriminação {detailDoc.serviceCode ? `(Item ${detailDoc.serviceCode})` : ""}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-ink">{detailDoc.serviceDescription}</p>
              </div>

              {detailDoc.status === "CANCELED" && (
                <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-red-800">
                  <p className="font-extrabold">Cancelada em {detailDoc.canceledAt ? formatDate(detailDoc.canceledAt, true) : "—"}</p>
                  <p className="mt-1">{detailDoc.cancelReason || "Sem justificativa registrada."}</p>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => openDanfse(detailDoc)}>
                  <FileCode2 className="h-4 w-4" />
                  Abrir DANFSe
                </Button>
                {detailDoc.receivableId && (
                  <Button variant="lime" size="sm" asChild>
                    <Link href="/financeiro/contas-receber">
                      <ExternalLink className="h-4 w-4" />
                      Ver Conta a Receber
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Cancelar NFS-e */}
      <Dialog open={Boolean(cancelTarget)} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <DialogContent>
          <DialogTitle>Cancelar NFS-e nº {cancelTarget?.number}</DialogTitle>
          <DialogDescription>
            Informe a justificativa de cancelamento (mínimo de 10 caracteres). A conta a receber em
            aberto vinculada também será cancelada.
          </DialogDescription>
          <div className="mt-4">
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Ex.: Serviço cancelado a pedido do tomador antes da execução."
              className="w-full rounded-xl border border-line bg-white p-3 text-sm text-ink outline-none focus:border-ink"
            />
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCancelTarget(null)}>
              Voltar
            </Button>
            <Button
              variant="danger"
              disabled={cancelMutation.isPending || cancelReason.trim().length < 10}
              onClick={() =>
                cancelTarget &&
                cancelMutation.mutate({ id: cancelTarget.id, reason: cancelReason.trim() })
              }
            >
              {cancelMutation.isPending ? "Cancelando..." : "Confirmar Cancelamento"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal DANFSe */}
      <Dialog open={Boolean(danfsePreview)} onOpenChange={(open) => !open && setDanfsePreview(null)}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-hidden">
          <DialogTitle>DANFSe — Visualização</DialogTitle>
          <DialogDescription>
            Documento auxiliar da Nota Fiscal de Serviços Eletrônica.
          </DialogDescription>
          {danfsePreview && (
            <>
              <div className="mt-4 h-[60vh] w-full overflow-hidden rounded-2xl border border-line bg-white">
                <iframe
                  title={`DANFSe ${danfsePreview.number ?? ""}`}
                  srcDoc={danfsePreview.html}
                  className="h-full w-full border-0"
                />
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDanfsePreview(null)}>
                  Fechar
                </Button>
                <Button variant="lime" onClick={printDanfse}>
                  <Printer className="h-4 w-4" />
                  Imprimir / Salvar PDF
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
