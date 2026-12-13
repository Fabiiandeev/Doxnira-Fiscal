import { apiFetch, getCompanyId, getToken } from "@/lib/api";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3333/api";

function requireCompanyId(companyId?: string): string {
  const resolved = companyId || getCompanyId();
  if (!resolved) {
    throw new Error("Selecione uma empresa ativa para acessar o Dashboard da Fábrica.");
  }
  return resolved;
}

function buildQuery(params?: Record<string, string | number | boolean | undefined | null>): string {
  if (!params) return "";
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

function unwrapPayload<T>(res: T | { data?: T }): T {
  if (res && typeof res === "object" && "data" in res && (res as { data?: T }).data !== undefined) {
    return (res as { data: T }).data;
  }
  return res as T;
}

function unwrapListPayload<T>(
  res: T[] | { items?: T[]; total?: number; data?: T[] | { items?: T[]; total?: number } },
): { items: T[]; total: number } {
  if (Array.isArray(res)) {
    return { items: res, total: res.length };
  }
  if (!res || typeof res !== "object") {
    return { items: [], total: 0 };
  }
  if (Array.isArray(res.items)) {
    return { items: res.items, total: typeof res.total === "number" ? res.total : res.items.length };
  }
  if (Array.isArray(res.data)) {
    return { items: res.data, total: typeof res.total === "number" ? res.total : res.data.length };
  }
  if (res.data && typeof res.data === "object" && Array.isArray(res.data.items)) {
    return {
      items: res.data.items,
      total: typeof res.data.total === "number" ? res.data.total : res.data.items.length,
    };
  }
  return { items: [], total: 0 };
}

// ============================================================================
// 4.1 DASHBOARD DE FÁBRICA — TYPES
// ============================================================================

export type FactoryDashboardPeriodo = "hoje" | "7d" | "30d" | "mes_atual" | "custom";

export interface FactoryDashboardFiltersInput {
  periodo?: FactoryDashboardPeriodo | string;
  modeloId?: string;
  cor?: string;
  inicio?: string;
  fim?: string;
}

export interface FactoryDashboardModeloOption {
  id: string;
  nomeModelo: string;
  corNome?: string | null;
}

export interface FactoryDashboardFiltros {
  periodo: string;
  inicio?: string | null;
  fim?: string | null;
  modeloId?: string | null;
  cor?: string | null;
  modelosDisponiveis: FactoryDashboardModeloOption[];
  coresDisponiveis: string[];
}

export interface FactoryDashboardProducaoCard {
  programado_pares: number;
  produzido_pares: number;
  a_produzir_pares: number;
  pct_conclusao: number;
  ops_ativas: number;
  ops_atrasadas: number;
  variacao_pct: number;
}

export interface FactoryDashboardGradeFuradaItem {
  modelId: string;
  nomeModelo: string;
  corNome?: string | null;
  buracos: number[];
}

export interface FactoryDashboardEstoqueCard {
  total_pares_estoque: number;
  total_pares_reservado: number;
  total_pares_disponivel: number;
  modelos_com_grade_furada: number;
  lista_grade_furada: FactoryDashboardGradeFuradaItem[];
}

export interface FactoryDashboardQualidadeCard {
  total_inspecoes: number;
  aprovados: number;
  retrabalho: number;
  segunda_linha: number;
  sucata: number;
  pct_aprovacao: number;
  pct_retrabalho: number;
  defeito_mais_comum?: string | null;
}

export interface FactoryDashboardCusteioCard {
  custo_teorico_medio_par: number;
  custo_real_medio_par: number;
  desvio_medio_pct: number;
  total_alertas_estouro: number;
  lote_com_maior_desvio?: {
    talaoNumero: string;
    desvioPct: number;
  } | null;
}

export interface FactoryDashboardVendasRepCard {
  pedidos_rep_total: number;
  pares_vendidos_rep: number;
  valor_vendido_rep: number;
  ticket_medio_par: number;
  top_representante?: {
    nome: string;
    valor: number;
  } | null;
  top3: Array<{
    nome: string;
    pares: number;
    valor: number;
  }>;
}

export interface FactoryDashboardMarketplaceCard {
  pedidos_marketplace_total: number;
  pares_vendidos_mkt: number;
  valor_vendido_mkt: number;
  por_canal?: Record<string, unknown>;
  devolucoes_pares: number;
  pct_devolucao: number;
  top3: Array<{
    canal: string;
    label: string;
    pares: number;
    valor: number;
  }>;
}

export interface FactoryDashboardFinanceiroCard {
  a_receber_fabrica: number;
  vencido_fabrica: number;
  a_pagar_banca: number;
  custo_producao_total_periodo: number;
  margem_estimada: number;
  aviso?: string | null;
}

export interface FactoryDashboardData {
  filtros: FactoryDashboardFiltros;
  cards: {
    producao: FactoryDashboardProducaoCard;
    estoque: FactoryDashboardEstoqueCard;
    qualidade: FactoryDashboardQualidadeCard;
    custeio: FactoryDashboardCusteioCard;
    vendas_representante: FactoryDashboardVendasRepCard;
    marketplace: FactoryDashboardMarketplaceCard;
    financeiro_fabrica: FactoryDashboardFinanceiroCard;
  };
}

// ============================================================================
// 4.2 PORTAL DO CONTADOR FÁBRICA — TYPES
// ============================================================================

export type ContadorFabricaZipTipo = "FISCAL" | "FABRICA" | "COMPLETO";

export interface ContadorFabricaResumo {
  empresa: {
    id: string;
    nome: string;
    cnpj: string;
  };
  mesAno: string;
  readOnly: true;
  totalOps: number;
  paresProduzidos: number;
  paresVendidos: number;
  nfeEmitidas: number;
  valorNfe: number;
  custoProducao: number;
  devolucoesPares: number;
}

export type ContadorFabricaGenericItem = Record<string, unknown>;

export interface ContadorFabricaListResponse<T = ContadorFabricaGenericItem> {
  items: T[];
  total: number;
}

export interface ContadorFabricaVendasResponse {
  pedidosRepresentante: ContadorFabricaGenericItem[];
  pedidosMarketplace: ContadorFabricaGenericItem[];
  devolucoes: ContadorFabricaGenericItem[];
}

export interface ContadorFabricaDownloadItem {
  id: string;
  fileName?: string;
  arquivo?: string;
  tipo: ContadorFabricaZipTipo | string;
  mesAno?: string;
  mes_ano?: string;
  arquivosQtd?: number;
  tamanhoBytes?: number;
  expiresAt?: string | null;
  downloadUrl?: string | null;
  createdAt?: string;
  userName?: string | null;
}

export interface ContadorFabricaZipResponse {
  id: string;
  fileName: string;
  tipo: ContadorFabricaZipTipo | string;
  mesAno: string;
  arquivosQtd: number;
  tamanhoBytes: number;
  expiresAt?: string | null;
  downloadUrl: string;
  reused?: boolean;
}

// ============================================================================
// 4.1 DASHBOARD DE FÁBRICA — API
// ============================================================================

export async function getFactoryDashboard(
  filters?: FactoryDashboardFiltersInput,
  companyId?: string,
): Promise<FactoryDashboardData> {
  const cid = requireCompanyId(companyId);
  const qs = buildQuery({
    periodo: filters?.periodo || "30d",
    modeloId: filters?.modeloId,
    cor: filters?.cor,
    inicio: filters?.inicio,
    fim: filters?.fim,
  });
  const res = await apiFetch<FactoryDashboardData | { data: FactoryDashboardData }>(
    `/companies/${cid}/fabrica/dashboard${qs}`,
  );
  return unwrapPayload(res);
}

// ============================================================================
// 4.2 PORTAL DO CONTADOR FÁBRICA — API
// ============================================================================

export async function getContadorFabricaResumo(
  companyId: string,
  mes?: string,
): Promise<ContadorFabricaResumo> {
  const qs = buildQuery({ mes });
  const res = await apiFetch<ContadorFabricaResumo | { data: ContadorFabricaResumo }>(
    `/companies/${companyId}/contador-fabrica/resumo${qs}`,
  );
  return unwrapPayload(res);
}

export async function getContadorFabricaOps(
  companyId: string,
  mes?: string,
): Promise<ContadorFabricaListResponse> {
  const qs = buildQuery({ mes });
  const res = await apiFetch<
    ContadorFabricaListResponse | { data?: ContadorFabricaListResponse | ContadorFabricaGenericItem[] }
  >(`/companies/${companyId}/contador-fabrica/ops${qs}`);
  return unwrapListPayload<ContadorFabricaGenericItem>(res);
}

export async function getContadorFabricaNotas(
  companyId: string,
  mes?: string,
): Promise<ContadorFabricaListResponse> {
  const qs = buildQuery({ mes });
  const res = await apiFetch<
    ContadorFabricaListResponse | { data?: ContadorFabricaListResponse | ContadorFabricaGenericItem[] }
  >(`/companies/${companyId}/contador-fabrica/notas${qs}`);
  return unwrapListPayload<ContadorFabricaGenericItem>(res);
}

export async function getContadorFabricaEstoque(
  companyId: string,
  mes?: string,
): Promise<ContadorFabricaListResponse> {
  const qs = buildQuery({ mes });
  const res = await apiFetch<
    ContadorFabricaListResponse | { data?: ContadorFabricaListResponse | ContadorFabricaGenericItem[] }
  >(`/companies/${companyId}/contador-fabrica/estoque${qs}`);
  return unwrapListPayload<ContadorFabricaGenericItem>(res);
}

export async function getContadorFabricaCusteio(
  companyId: string,
  mes?: string,
): Promise<ContadorFabricaListResponse> {
  const qs = buildQuery({ mes });
  const res = await apiFetch<
    ContadorFabricaListResponse | { data?: ContadorFabricaListResponse | ContadorFabricaGenericItem[] }
  >(`/companies/${companyId}/contador-fabrica/custeio${qs}`);
  return unwrapListPayload<ContadorFabricaGenericItem>(res);
}

export async function getContadorFabricaQualidade(
  companyId: string,
  mes?: string,
): Promise<ContadorFabricaListResponse> {
  const qs = buildQuery({ mes });
  const res = await apiFetch<
    ContadorFabricaListResponse | { data?: ContadorFabricaListResponse | ContadorFabricaGenericItem[] }
  >(`/companies/${companyId}/contador-fabrica/qualidade${qs}`);
  return unwrapListPayload<ContadorFabricaGenericItem>(res);
}

export async function getContadorFabricaVendas(
  companyId: string,
  mes?: string,
): Promise<ContadorFabricaVendasResponse> {
  const qs = buildQuery({ mes });
  const res = await apiFetch<ContadorFabricaVendasResponse | { data: ContadorFabricaVendasResponse }>(
    `/companies/${companyId}/contador-fabrica/vendas${qs}`,
  );
  const data = unwrapPayload(res);
  return {
    pedidosRepresentante: Array.isArray(data?.pedidosRepresentante) ? data.pedidosRepresentante : [],
    pedidosMarketplace: Array.isArray(data?.pedidosMarketplace) ? data.pedidosMarketplace : [],
    devolucoes: Array.isArray(data?.devolucoes) ? data.devolucoes : [],
  };
}

export async function getContadorFabricaDownloads(
  companyId: string,
): Promise<{ items: ContadorFabricaDownloadItem[] }> {
  const res = await apiFetch<
    { items?: ContadorFabricaDownloadItem[]; data?: ContadorFabricaDownloadItem[] | { items?: ContadorFabricaDownloadItem[] } }
  >(`/companies/${companyId}/contador-fabrica/downloads`);
  const list = unwrapListPayload<ContadorFabricaDownloadItem>(res);
  return { items: list.items };
}

export async function generateContadorFabricaZip(
  companyId: string,
  payload: { mes_ano: string; tipo: ContadorFabricaZipTipo },
): Promise<ContadorFabricaZipResponse> {
  const res = await apiFetch<ContadorFabricaZipResponse | { data: ContadorFabricaZipResponse }>(
    `/companies/${companyId}/contador-fabrica/zip`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  return unwrapPayload(res);
}

export function resolveContadorZipUrl(downloadUrl: string): string {
  if (!downloadUrl) return "#";
  if (/^https?:\/\//i.test(downloadUrl)) return downloadUrl;
  const apiOrigin = API_URL.replace(/\/api\/?$/, "");
  if (downloadUrl.startsWith("/api/")) {
    return `${apiOrigin}${downloadUrl}`;
  }
  if (downloadUrl.startsWith("/")) {
    return `${API_URL.replace(/\/$/, "")}${downloadUrl}`;
  }
  return `${API_URL.replace(/\/$/, "")}/${downloadUrl}`;
}

export async function downloadContadorZipFile(
  downloadUrl: string,
  fileName: string,
  companyId?: string,
): Promise<void> {
  const resolvedUrl = resolveContadorZipUrl(downloadUrl);
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (companyId) headers["x-company-id"] = companyId;

  const response = await fetch(resolvedUrl, { headers, cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Falha ao baixar o arquivo (${response.status}).`);
  }
  const blob = await response.blob();
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = blobUrl;
  anchor.download = fileName || "contador-fabrica.zip";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}
