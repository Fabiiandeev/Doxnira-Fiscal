"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  ClipboardCheck,
  Download,
  ExternalLink,
  Factory,
  FileArchive,
  FileText,
  History,
  LayoutGrid,
  Lock,
  Package,
  RefreshCw,
  ShoppingCart,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { notify } from "@/components/toast-viewport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  downloadContadorZipFile,
  generateContadorFabricaZip,
  getContadorFabricaCusteio,
  getContadorFabricaDownloads,
  getContadorFabricaEstoque,
  getContadorFabricaNotas,
  getContadorFabricaOps,
  getContadorFabricaQualidade,
  getContadorFabricaResumo,
  getContadorFabricaVendas,
  resolveContadorZipUrl,
  type ContadorFabricaGenericItem,
  type ContadorFabricaZipResponse,
  type ContadorFabricaZipTipo,
} from "@/lib/services/fabrica-fase4-service";
import { cn, formatCurrency, maskCnpj } from "@/lib/utils";

type ContadorTabId =
  | "resumo"
  | "ops"
  | "notas"
  | "estoque"
  | "custeio"
  | "qualidade"
  | "vendas";

const TABS: Array<{
  id: ContadorTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "resumo", label: "Resumo", icon: LayoutGrid },
  { id: "ops", label: "OPs", icon: Factory },
  { id: "notas", label: "Notas", icon: FileText },
  { id: "estoque", label: "Estoque", icon: Package },
  { id: "custeio", label: "Custeio", icon: Calculator },
  { id: "qualidade", label: "Qualidade", icon: ClipboardCheck },
  { id: "vendas", label: "Vendas", icon: ShoppingCart },
];

const ZIP_TIPOS: Array<{ value: ContadorFabricaZipTipo; label: string }> = [
  { value: "COMPLETO", label: "COMPLETO (Fiscal + Fábrica)" },
  { value: "FISCAL", label: "FISCAL (XMLs / Notas)" },
  { value: "FABRICA", label: "FÁBRICA (OPs / Estoque / Custeio)" },
];

function getCurrentYearMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function readStr(obj: ContadorFabricaGenericItem, keys: string[], fallback = "—"): string {
  for (const key of keys) {
    const val = obj?.[key];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val);
    }
  }
  return fallback;
}

function readNum(obj: ContadorFabricaGenericItem, keys: string[], fallback = 0): number {
  for (const key of keys) {
    const val = obj?.[key];
    if (val !== undefined && val !== null && val !== "") {
      const n = Number(val);
      if (Number.isFinite(n)) return n;
    }
  }
  return fallback;
}

function formatNum(value?: number | null) {
  return Number(value || 0).toLocaleString("pt-BR");
}

function formatShortDate(value?: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("pt-BR");
}

function formatDateTime(value?: unknown): string {
  if (!value) return "—";
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatBytes(bytes?: number | null): string {
  const b = Number(bytes || 0);
  if (b <= 0) return "—";
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

export function ContadorFabricaView({ companyId }: { companyId: string }) {
  const queryClient = useQueryClient();
  const [mesAno, setMesAno] = useState<string>(getCurrentYearMonth);
  const [zipTipo, setZipTipo] = useState<ContadorFabricaZipTipo>("COMPLETO");
  const [activeTab, setActiveTab] = useState<ContadorTabId>("resumo");
  const [lastZip, setLastZip] = useState<ContadorFabricaZipResponse | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const resumoQuery = useQuery({
    queryKey: ["contador-fabrica", "resumo", companyId, mesAno],
    queryFn: () => getContadorFabricaResumo(companyId, mesAno),
    enabled: Boolean(companyId),
  });

  const opsQuery = useQuery({
    queryKey: ["contador-fabrica", "ops", companyId, mesAno],
    queryFn: () => getContadorFabricaOps(companyId, mesAno),
    enabled: Boolean(companyId && activeTab === "ops"),
  });

  const notasQuery = useQuery({
    queryKey: ["contador-fabrica", "notas", companyId, mesAno],
    queryFn: () => getContadorFabricaNotas(companyId, mesAno),
    enabled: Boolean(companyId && activeTab === "notas"),
  });

  const estoqueQuery = useQuery({
    queryKey: ["contador-fabrica", "estoque", companyId, mesAno],
    queryFn: () => getContadorFabricaEstoque(companyId, mesAno),
    enabled: Boolean(companyId && activeTab === "estoque"),
  });

  const custeioQuery = useQuery({
    queryKey: ["contador-fabrica", "custeio", companyId, mesAno],
    queryFn: () => getContadorFabricaCusteio(companyId, mesAno),
    enabled: Boolean(companyId && activeTab === "custeio"),
  });

  const qualidadeQuery = useQuery({
    queryKey: ["contador-fabrica", "qualidade", companyId, mesAno],
    queryFn: () => getContadorFabricaQualidade(companyId, mesAno),
    enabled: Boolean(companyId && activeTab === "qualidade"),
  });

  const vendasQuery = useQuery({
    queryKey: ["contador-fabrica", "vendas", companyId, mesAno],
    queryFn: () => getContadorFabricaVendas(companyId, mesAno),
    enabled: Boolean(companyId && activeTab === "vendas"),
  });

  const downloadsQuery = useQuery({
    queryKey: ["contador-fabrica", "downloads", companyId],
    queryFn: () => getContadorFabricaDownloads(companyId),
    enabled: Boolean(companyId),
  });

  const zipMutation = useMutation({
    mutationFn: () =>
      generateContadorFabricaZip(companyId, {
        mes_ano: mesAno,
        tipo: zipTipo,
      }),
    onSuccess: (result) => {
      setLastZip(result);
      queryClient.invalidateQueries({
        queryKey: ["contador-fabrica", "downloads", companyId],
      });
      notify({
        title: result.reused ? "ZIP do mês reutilizado" : "ZIP do mês gerado",
        description: `${result.fileName} (${result.arquivosQtd} arquivo(s) · ${formatBytes(result.tamanhoBytes)}) pronto para download.`,
        tone: "success",
      });
    },
    onError: (err: Error) => {
      notify({
        title: "Erro ao gerar ZIP do mês",
        description: err.message,
        tone: "error",
      });
    },
  });

  async function handleAuthenticatedDownload(id: string, url: string, fileName: string) {
    setDownloadingId(id);
    try {
      await downloadContadorZipFile(url, fileName, companyId);
    } catch (err) {
      notify({
        title: "Erro no download",
        description: err instanceof Error ? err.message : "Não foi possível baixar o ZIP.",
        tone: "error",
      });
    } finally {
      setDownloadingId(null);
    }
  }

  const resumo = resumoQuery.data;
  const empresaNome = resumo?.empresa?.nome || "Empresa vinculada";
  const empresaCnpj = resumo?.empresa?.cnpj ? maskCnpj(resumo.empresa.cnpj) : "";

  return (
    <div className="min-w-0 space-y-6">
      {/* Cabeçalho + Badge Somente Leitura */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <Link
            href="/portal-contador"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-subtle hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Portal do Contador
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink break-words">
              {empresaNome}
            </h1>
            <Badge variant="info" className="gap-1.5">
              <Lock className="h-3.5 w-3.5" />
              Somente leitura
            </Badge>
          </div>

          <p className="text-xs text-subtle">
            {empresaCnpj ? `CNPJ: ${empresaCnpj} · ` : ""}
            Portal do Contador — Fábrica de Calçado · Competência <strong>{mesAno}</strong>
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          className="self-start shrink-0"
          onClick={() => {
            resumoQuery.refetch();
            downloadsQuery.refetch();
          }}
          disabled={resumoQuery.isFetching}
        >
          <RefreshCw className={cn("h-4 w-4", resumoQuery.isFetching && "animate-spin")} />
          Atualizar
        </Button>
      </div>

      {/* Card Fixo — Baixar ZIP do mês */}
      <Card className="border-indigo-200 bg-indigo-50/40 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-ink flex items-center gap-2">
              <FileArchive className="h-4 w-4 text-indigo-700 shrink-0" />
              Baixar ZIP do mês
            </h2>
            <p className="mt-0.5 text-xs text-subtle">
              Exporte o pacote consolidado da competência para escrituração contábil e auditoria da fábrica.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-end">
            <div className="min-w-0 space-y-1">
              <label htmlFor="contador-mes" className="block text-[11px] font-bold text-subtle">
                Competência (Mês)
              </label>
              <Input
                id="contador-mes"
                type="month"
                value={mesAno}
                onChange={(e) => setMesAno(e.target.value || getCurrentYearMonth())}
                className="h-10 w-full sm:w-40 bg-white text-xs"
              />
            </div>

            <div className="min-w-0 space-y-1">
              <label htmlFor="contador-tipo" className="block text-[11px] font-bold text-subtle">
                Tipo do Pacote
              </label>
              <select
                id="contador-tipo"
                value={zipTipo}
                onChange={(e) => setZipTipo(e.target.value as ContadorFabricaZipTipo)}
                className="h-10 w-full rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-ink/15"
              >
                {ZIP_TIPOS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <Button
              size="sm"
              className="h-10 gap-2 w-full sm:w-auto"
              onClick={() => zipMutation.mutate()}
              disabled={zipMutation.isPending}
            >
              <Download className="h-4 w-4" />
              {zipMutation.isPending ? "Gerando ZIP..." : "Baixar ZIP do mês"}
            </Button>
          </div>
        </div>

        {lastZip && (
          <div className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-bold text-emerald-900 truncate">
                {lastZip.fileName} ({lastZip.tipo} · {lastZip.mesAno})
              </p>
              <p className="text-emerald-800">
                {formatNum(lastZip.arquivosQtd)} arquivo(s) · {formatBytes(lastZip.tamanhoBytes)}
                {lastZip.expiresAt ? ` · Expira em ${formatDateTime(lastZip.expiresAt)}` : ""}
                {lastZip.reused ? " · Pacote em cache reutilizado" : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="outline"
                className="bg-white"
                disabled={downloadingId === lastZip.id}
                onClick={() =>
                  handleAuthenticatedDownload(lastZip.id, lastZip.downloadUrl, lastZip.fileName)
                }
              >
                <Download className="h-3.5 w-3.5" />
                {downloadingId === lastZip.id ? "Baixando..." : "Salvar arquivo"}
              </Button>
              <a
                href={resolveContadorZipUrl(lastZip.downloadUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Link direto
              </a>
            </div>
          </div>
        )}
      </Card>

      {/* Erro global de resumo */}
      {resumoQuery.isError && (
        <Card className="border-red-200 bg-red-50/70 p-4 text-sm text-red-700">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <p className="font-bold">Não foi possível carregar os dados da fábrica desta empresa.</p>
              <p className="mt-0.5 text-xs">
                {resumoQuery.error instanceof Error
                  ? resumoQuery.error.message
                  : "Verifique o vínculo do escritório contábil com a empresa."}
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* 7 Abas com scroll horizontal seguro em 375px */}
      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-max items-center gap-2 border-b border-line pb-3">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition",
                  isActive
                    ? "bg-ink text-white shadow-sm"
                    : "border border-line bg-white text-subtle hover:bg-surface hover:text-ink",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ABA 1 — RESUMO */}
      {activeTab === "resumo" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs font-bold text-subtle">Total de OPs</p>
              <p className="mt-1 text-2xl font-extrabold text-ink">
                {formatNum(resumo?.totalOps)}
              </p>
              <p className="mt-0.5 text-[11px] text-subtle">Ordens de produção no mês</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-bold text-subtle">Pares Produzidos</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700">
                {formatNum(resumo?.paresProduzidos)}
              </p>
              <p className="mt-0.5 text-[11px] text-subtle">Produção apontada na competência</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-bold text-subtle">Pares Vendidos</p>
              <p className="mt-1 text-2xl font-extrabold text-indigo-700">
                {formatNum(resumo?.paresVendidos)}
              </p>
              <p className="mt-0.5 text-[11px] text-subtle">Representantes + Marketplaces</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-bold text-subtle">Devoluções (Pares)</p>
              <p
                className={cn(
                  "mt-1 text-2xl font-extrabold",
                  (resumo?.devolucoesPares ?? 0) > 0 ? "text-red-700" : "text-ink",
                )}
              >
                {formatNum(resumo?.devolucoesPares)}
              </p>
              <p className="mt-0.5 text-[11px] text-subtle">Devoluções registradas no período</p>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card className="p-4">
              <p className="text-xs font-bold text-subtle">NF-e Emitidas</p>
              <p className="mt-1 text-2xl font-extrabold text-ink">
                {formatNum(resumo?.nfeEmitidas)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-bold text-subtle">Valor Total NF-e</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700">
                {formatCurrency(resumo?.valorNfe ?? 0)}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-bold text-subtle">Custo de Produção</p>
              <p className="mt-1 text-2xl font-extrabold text-ink">
                {formatCurrency(resumo?.custoProducao ?? 0)}
              </p>
            </Card>
          </div>
        </div>
      )}

      {/* ABA 2 — OPs */}
      {activeTab === "ops" && (
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-ink">
              Ordens de Produção ({formatNum(opsQuery.data?.total)})
            </h2>
            <Badge variant="outline">Somente leitura</Badge>
          </div>

          {opsQuery.isLoading ? (
            <p className="text-xs text-subtle">Carregando OPs...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-subtle">
                    <th className="py-2 pr-3">Talão / OP</th>
                    <th className="py-2 pr-3">Modelo</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3 text-right">Programado</th>
                    <th className="py-2 pr-3 text-right">Produzido</th>
                    <th className="py-2">Data</th>
                  </tr>
                </thead>
                <tbody>
                  {(opsQuery.data?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-subtle">
                        Nenhuma OP encontrada na competência {mesAno}.
                      </td>
                    </tr>
                  ) : (
                    (opsQuery.data?.items ?? []).map((item, idx) => (
                      <tr key={readStr(item, ["id", "talaoNumero"], String(idx))} className="border-b border-line/60 last:border-0">
                        <td className="py-2.5 pr-3 font-bold text-ink">
                          {readStr(item, ["talaoNumero", "talao_numero", "numero", "code"])}
                        </td>
                        <td className="py-2.5 pr-3">
                          {readStr(item, ["modeloNome", "nomeModelo", "modelo"])}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge variant="outline">
                            {readStr(item, ["statusPcp", "status_pcp", "status"])}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-semibold">
                          {formatNum(readNum(item, ["qtdTotalPares", "qtd_total_pares", "programadoPares", "pares"]))}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-semibold text-emerald-700">
                          {formatNum(readNum(item, ["qtdProduzida", "qtd_produzida", "produzidoPares"]))}
                        </td>
                        <td className="py-2.5 text-subtle">
                          {formatShortDate(item.createdAt ?? item.created_at ?? item.dataPrevista)}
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

      {/* ABA 3 — NOTAS */}
      {activeTab === "notas" && (
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-ink">
              Notas Fiscais ({formatNum(notasQuery.data?.total)})
            </h2>
            <Badge variant="outline">Somente leitura</Badge>
          </div>

          {notasQuery.isLoading ? (
            <p className="text-xs text-subtle">Carregando notas fiscais...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-subtle">
                    <th className="py-2 pr-3">Número / Série</th>
                    <th className="py-2 pr-3">Tipo</th>
                    <th className="py-2 pr-3">Destinatário / Participante</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Emissão</th>
                    <th className="py-2 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {(notasQuery.data?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-subtle">
                        Nenhuma nota fiscal encontrada na competência {mesAno}.
                      </td>
                    </tr>
                  ) : (
                    (notasQuery.data?.items ?? []).map((item, idx) => (
                      <tr key={readStr(item, ["id", "chave", "invoiceNumber"], String(idx))} className="border-b border-line/60 last:border-0">
                        <td className="py-2.5 pr-3 font-bold text-ink">
                          {readStr(item, ["numero", "invoiceNumber", "number"])} /{" "}
                          {readStr(item, ["serie", "series"], "1")}
                        </td>
                        <td className="py-2.5 pr-3">
                          {readStr(item, ["documentType", "tipo", "modelo"], "NFE")}
                        </td>
                        <td className="py-2.5 pr-3 max-w-[220px] truncate">
                          {readStr(item, ["destinatario", "recipientName", "clienteNome", "issuerName"])}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge variant="outline">{readStr(item, ["status"], "AUTORIZADA")}</Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-subtle">
                          {formatShortDate(item.emissionDate ?? item.dataEmissao ?? item.createdAt)}
                        </td>
                        <td className="py-2.5 text-right font-bold text-ink">
                          {formatCurrency(readNum(item, ["valorTotal", "totalAmount", "valor"]))}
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

      {/* ABA 4 — ESTOQUE */}
      {activeTab === "estoque" && (
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-ink">
              Estoque por Par ({formatNum(estoqueQuery.data?.total)})
            </h2>
            <Badge variant="outline">Somente leitura</Badge>
          </div>

          {estoqueQuery.isLoading ? (
            <p className="text-xs text-subtle">Carregando estoque...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-subtle">
                    <th className="py-2 pr-3">SKU</th>
                    <th className="py-2 pr-3">Modelo</th>
                    <th className="py-2 pr-3">Cor</th>
                    <th className="py-2 pr-3">Numeração</th>
                    <th className="py-2 pr-3 text-right">Saldo</th>
                    <th className="py-2 pr-3 text-right">Reservado</th>
                    <th className="py-2 text-right">Disponível</th>
                  </tr>
                </thead>
                <tbody>
                  {(estoqueQuery.data?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-subtle">
                        Nenhum item de estoque encontrado.
                      </td>
                    </tr>
                  ) : (
                    (estoqueQuery.data?.items ?? []).map((item, idx) => (
                      <tr key={readStr(item, ["id", "skuId", "sku"], String(idx))} className="border-b border-line/60 last:border-0">
                        <td className="py-2.5 pr-3 font-mono font-bold text-ink">
                          {readStr(item, ["sku", "codigoSku"])}
                        </td>
                        <td className="py-2.5 pr-3">
                          {readStr(item, ["nomeModelo", "modeloNome", "modelo"])}
                        </td>
                        <td className="py-2.5 pr-3">{readStr(item, ["corNome", "cor"])}</td>
                        <td className="py-2.5 pr-3 font-semibold">
                          {readStr(item, ["numeracao", "tamanho"])}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-semibold">
                          {formatNum(readNum(item, ["saldoPares", "saldo_pares", "saldo"]))}
                        </td>
                        <td className="py-2.5 pr-3 text-right text-subtle">
                          {formatNum(readNum(item, ["reservado", "reservadoPares"]))}
                        </td>
                        <td className="py-2.5 text-right font-bold text-emerald-700">
                          {formatNum(readNum(item, ["disponivel", "disponivelPares", "saldoPares"]))}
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

      {/* ABA 5 — CUSTEIO */}
      {activeTab === "custeio" && (
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-ink">
              Custeio Real ({formatNum(custeioQuery.data?.total)})
            </h2>
            <Badge variant="outline">Somente leitura</Badge>
          </div>

          {custeioQuery.isLoading ? (
            <p className="text-xs text-subtle">Carregando custeio...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-subtle">
                    <th className="py-2 pr-3">Talão / Lote</th>
                    <th className="py-2 pr-3">Modelo</th>
                    <th className="py-2 pr-3 text-right">Custo Teórico/Par</th>
                    <th className="py-2 pr-3 text-right">Custo Real/Par</th>
                    <th className="py-2 pr-3 text-right">Desvio (%)</th>
                    <th className="py-2">Data</th>
                  </tr>
                </thead>
                <tbody>
                  {(custeioQuery.data?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-subtle">
                        Nenhum fechamento de custeio na competência {mesAno}.
                      </td>
                    </tr>
                  ) : (
                    (custeioQuery.data?.items ?? []).map((item, idx) => {
                      const desvio = readNum(item, ["desvioPct", "desvio_pct", "variacaoPct"]);
                      return (
                        <tr key={readStr(item, ["id", "talaoNumero"], String(idx))} className="border-b border-line/60 last:border-0">
                          <td className="py-2.5 pr-3 font-bold text-ink">
                            {readStr(item, ["talaoNumero", "talao_numero", "lote"])}
                          </td>
                          <td className="py-2.5 pr-3">
                            {readStr(item, ["nomeModelo", "modeloNome", "modelo"])}
                          </td>
                          <td className="py-2.5 pr-3 text-right">
                            {formatCurrency(readNum(item, ["custoTeoricoPar", "custo_teorico_par", "custoTeorico"]))}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-bold">
                            {formatCurrency(readNum(item, ["custoRealPar", "custo_real_par", "custoReal"]))}
                          </td>
                          <td
                            className={cn(
                              "py-2.5 pr-3 text-right font-bold",
                              desvio > 10 ? "text-red-700" : "text-emerald-700",
                            )}
                          >
                            {desvio >= 0 ? "+" : ""}
                            {desvio.toFixed(1)}%
                          </td>
                          <td className="py-2.5 text-subtle">
                            {formatShortDate(item.createdAt ?? item.dataFechamento)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* ABA 6 — QUALIDADE */}
      {activeTab === "qualidade" && (
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-ink">
              Inspeções de Qualidade AQL ({formatNum(qualidadeQuery.data?.total)})
            </h2>
            <Badge variant="outline">Somente leitura</Badge>
          </div>

          {qualidadeQuery.isLoading ? (
            <p className="text-xs text-subtle">Carregando inspeções de qualidade...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-subtle">
                    <th className="py-2 pr-3">Talão / Lote</th>
                    <th className="py-2 pr-3">Resultado</th>
                    <th className="py-2 pr-3 text-right">Aprovados</th>
                    <th className="py-2 pr-3 text-right">Retrabalho</th>
                    <th className="py-2 pr-3">Defeito</th>
                    <th className="py-2">Data</th>
                  </tr>
                </thead>
                <tbody>
                  {(qualidadeQuery.data?.items ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-subtle">
                        Nenhuma inspeção de qualidade na competência {mesAno}.
                      </td>
                    </tr>
                  ) : (
                    (qualidadeQuery.data?.items ?? []).map((item, idx) => (
                      <tr key={readStr(item, ["id", "talaoNumero"], String(idx))} className="border-b border-line/60 last:border-0">
                        <td className="py-2.5 pr-3 font-bold text-ink">
                          {readStr(item, ["talaoNumero", "talao_numero", "lote"])}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge variant="outline">
                            {readStr(item, ["resultado", "status", "decisao"])}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-semibold text-emerald-700">
                          {formatNum(readNum(item, ["qtdAprovada", "aprovados", "paresAprovados"]))}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-semibold text-red-700">
                          {formatNum(readNum(item, ["qtdRetrabalho", "retrabalho", "paresRetrabalho"]))}
                        </td>
                        <td className="py-2.5 pr-3">
                          {readStr(item, ["defeitoPrincipal", "tipoDefeito", "defeito"])}
                        </td>
                        <td className="py-2.5 text-subtle">
                          {formatShortDate(item.createdAt ?? item.dataInspecao)}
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

      {/* ABA 7 — VENDAS */}
      {activeTab === "vendas" && (
        <div className="space-y-4">
          {vendasQuery.isLoading ? (
            <Card className="p-5">
              <p className="text-xs text-subtle">Carregando vendas e devoluções...</p>
            </Card>
          ) : (
            <>
              {/* Pedidos Representante */}
              <Card className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-ink">
                    Pedidos de Representantes ({formatNum(vendasQuery.data?.pedidosRepresentante.length)})
                  </h2>
                  <Badge variant="outline">Somente leitura</Badge>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-subtle">
                        <th className="py-2 pr-3">Representante</th>
                        <th className="py-2 pr-3">Cliente</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3 text-right">Pares</th>
                        <th className="py-2 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(vendasQuery.data?.pedidosRepresentante ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-5 text-center text-subtle">
                            Nenhum pedido de representante na competência {mesAno}.
                          </td>
                        </tr>
                      ) : (
                        (vendasQuery.data?.pedidosRepresentante ?? []).map((item, idx) => (
                          <tr key={readStr(item, ["id"], String(idx))} className="border-b border-line/60 last:border-0">
                            <td className="py-2 pr-3 font-semibold text-ink">
                              {readStr(item, ["repNome", "representanteNome", "representante"])}
                            </td>
                            <td className="py-2 pr-3">
                              {readStr(item, ["clienteNome", "cliente"])}
                            </td>
                            <td className="py-2 pr-3">
                              <Badge variant="outline">{readStr(item, ["status"])}</Badge>
                            </td>
                            <td className="py-2 pr-3 text-right">
                              {formatNum(readNum(item, ["totalPares", "pares"]))}
                            </td>
                            <td className="py-2 text-right font-bold">
                              {formatCurrency(readNum(item, ["totalValor", "valorTotal", "valor"]))}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Pedidos Marketplace */}
              <Card className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-ink">
                    Pedidos Marketplace ({formatNum(vendasQuery.data?.pedidosMarketplace.length)})
                  </h2>
                  <Badge variant="outline">Somente leitura</Badge>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-subtle">
                        <th className="py-2 pr-3">Canal</th>
                        <th className="py-2 pr-3">Pedido Externo</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3 text-right">Pares</th>
                        <th className="py-2 text-right">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(vendasQuery.data?.pedidosMarketplace ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-5 text-center text-subtle">
                            Nenhum pedido de marketplace na competência {mesAno}.
                          </td>
                        </tr>
                      ) : (
                        (vendasQuery.data?.pedidosMarketplace ?? []).map((item, idx) => (
                          <tr key={readStr(item, ["id"], String(idx))} className="border-b border-line/60 last:border-0">
                            <td className="py-2 pr-3 font-semibold text-ink">
                              {readStr(item, ["canal", "marketplace"])}
                            </td>
                            <td className="py-2 pr-3 font-mono">
                              {readStr(item, ["pedidoExternoId", "externalOrderId", "numeroPedido"])}
                            </td>
                            <td className="py-2 pr-3">
                              <Badge variant="outline">{readStr(item, ["status"])}</Badge>
                            </td>
                            <td className="py-2 pr-3 text-right">
                              {formatNum(readNum(item, ["qtdPares", "totalPares", "pares"]))}
                            </td>
                            <td className="py-2 text-right font-bold">
                              {formatCurrency(readNum(item, ["valorTotal", "totalValor", "valor"]))}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Devoluções */}
              <Card className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-ink">
                    Devoluções ({formatNum(vendasQuery.data?.devolucoes.length)})
                  </h2>
                  <Badge variant="outline">Somente leitura</Badge>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-line text-subtle">
                        <th className="py-2 pr-3">Canal / Origem</th>
                        <th className="py-2 pr-3">Motivo</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3 text-right">Pares</th>
                        <th className="py-2">Data</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(vendasQuery.data?.devolucoes ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-5 text-center text-subtle">
                            Nenhuma devolução na competência {mesAno}.
                          </td>
                        </tr>
                      ) : (
                        (vendasQuery.data?.devolucoes ?? []).map((item, idx) => (
                          <tr key={readStr(item, ["id"], String(idx))} className="border-b border-line/60 last:border-0">
                            <td className="py-2 pr-3 font-semibold text-ink">
                              {readStr(item, ["canal", "origem"])}
                            </td>
                            <td className="py-2 pr-3">
                              {readStr(item, ["motivo", "reason"])}
                            </td>
                            <td className="py-2 pr-3">
                              <Badge variant="outline">{readStr(item, ["status"])}</Badge>
                            </td>
                            <td className="py-2 pr-3 text-right font-bold text-red-700">
                              {formatNum(readNum(item, ["qtdPares", "pares", "quantidade"]))}
                            </td>
                            <td className="py-2 text-subtle">
                              {formatShortDate(item.createdAt ?? item.dataDevolucao)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      )}

      {/* Histórico de Downloads (GET /downloads) */}
      <Card className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-ink flex items-center gap-2">
            <History className="h-4 w-4 text-subtle" />
            Histórico de Downloads ({formatNum(downloadsQuery.data?.items.length)})
          </h2>
        </div>

        {downloadsQuery.isLoading ? (
          <p className="text-xs text-subtle">Carregando histórico de downloads...</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-line text-subtle">
                  <th className="py-2 pr-3">Arquivo</th>
                  <th className="py-2 pr-3">Tipo</th>
                  <th className="py-2 pr-3">Competência</th>
                  <th className="py-2 pr-3 text-right">Tamanho</th>
                  <th className="py-2 pr-3">Gerado em</th>
                  <th className="py-2 text-right">Download</th>
                </tr>
              </thead>
              <tbody>
                {(downloadsQuery.data?.items ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-subtle">
                      Nenhum pacote ZIP gerado até o momento para esta empresa.
                    </td>
                  </tr>
                ) : (
                  (downloadsQuery.data?.items ?? []).map((dl) => {
                    const fileName = dl.fileName || dl.arquivo || `pacote-${dl.id}.zip`;
                    const comp = dl.mesAno || dl.mes_ano || "—";
                    return (
                      <tr key={dl.id} className="border-b border-line/60 last:border-0">
                        <td className="py-2.5 pr-3 font-semibold text-ink">{fileName}</td>
                        <td className="py-2.5 pr-3">
                          <Badge variant="outline">{dl.tipo}</Badge>
                        </td>
                        <td className="py-2.5 pr-3">{comp}</td>
                        <td className="py-2.5 pr-3 text-right">{formatBytes(dl.tamanhoBytes)}</td>
                        <td className="py-2.5 pr-3 text-subtle">
                          {formatDateTime(dl.createdAt)}
                        </td>
                        <td className="py-2.5 text-right">
                          {dl.downloadUrl ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 gap-1.5 text-[11px]"
                              disabled={downloadingId === dl.id}
                              onClick={() =>
                                handleAuthenticatedDownload(dl.id, dl.downloadUrl!, fileName)
                              }
                            >
                              <Download className="h-3.5 w-3.5" />
                              {downloadingId === dl.id ? "Baixando..." : "Baixar"}
                            </Button>
                          ) : (
                            <span className="text-subtle">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
