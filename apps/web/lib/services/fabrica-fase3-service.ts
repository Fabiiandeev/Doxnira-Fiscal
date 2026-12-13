import { apiFetch, getCompanyId } from "@/lib/api";

function requireCompanyId(companyId?: string): string {
  const resolved = companyId || getCompanyId();
  if (!resolved) {
    throw new Error("Selecione uma empresa ativa para acessar Vendas e Marketplaces da Fábrica.");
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
// TYPES — 3.1 VENDAS / REPRESENTANTES / CATÁLOGO / PEDIDOS REPRESENTANTE
// ============================================================================

export interface ShoeSalesRep {
  id: string;
  companyId?: string;
  nome: string;
  regiao?: string | null;
  telefone: string;
  email: string;
  comissaoPct: number | string;
  metaParesMensal: number;
  metaValorMensal: number | string;
  ativo: boolean;
  paresVendidos: number;
  valorVendido: number;
  pctDevolucao: number;
  pctPrazo: number;
  atingimentoMetaPct: number;
  rankingPosicao?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateSalesRepPayload {
  nome: string;
  regiao?: string | null;
  telefone: string;
  email: string;
  comissaoPct: number;
  metaParesMensal: number;
  metaValorMensal: number;
}

export interface UpdateSalesRepPayload extends Partial<CreateSalesRepPayload> {
  ativo?: boolean;
}

export interface CatalogSizeStock {
  tamanho: number;
  skuId: string;
  sku: string;
  disponivel: number;
  saldoPares: number;
  reservado: number;
  precoVenda?: number | string | null;
}

export interface ShoeCatalogEntry {
  id: string;
  modeloId: string;
  modelId?: string;
  code?: string;
  nomeModelo: string;
  corNome?: string;
  corPantone?: string;
  gradeInicio?: number;
  gradeFim?: number;
  precoVendaSugerido?: number | string | null;
  fotoUrl?: string | null;
  destaque?: boolean;
  ordem?: number;
  ativo?: boolean;
  estoquePorTamanho: CatalogSizeStock[];
  totalDisponivel?: number;
  model?: {
    id: string;
    code?: string;
    nomeModelo?: string;
    corNome?: string;
    corPantone?: string;
    gradeInicio?: number;
    gradeFim?: number;
    precoVendaSugerido?: number | string | null;
    goldenSampleFoto?: string | null;
  };
}

export interface SaveCatalogItemPayload {
  modeloId: string;
  fotoUrl: string;
  destaque?: boolean;
  ordem?: number;
  ativo?: boolean;
}

export interface ClientFinancialPosition {
  aReceber: number;
  vencido: number;
  limite: number;
  acimaLimite: boolean;
}

export interface ShoeRepOrderItem {
  id?: string;
  orderId?: string;
  skuId: string;
  sku?: string;
  numeracao: number;
  qtdPares: number;
  precoPar: number | string;
  totalItem?: number | string;
}

export interface ShoeRepOrder {
  id: string;
  companyId?: string;
  repId: string;
  clienteId: string;
  modelId?: string | null;
  status: string;
  totalPares: number;
  totalValor: number | string;
  prontaEntrega: boolean;
  gradeFurada: boolean;
  posicaoFinanceiraSnapshot?: ClientFinancialPosition | null;
  motivoAprovacao?: string | null;
  motivoRejeicao?: string | null;
  aprovadorId?: string | null;
  talaoId?: string | null;
  offlineId?: string | null;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt?: string;
  repNome?: string;
  clienteNome?: string;
  modeloNome?: string;
  rep?: { id: string; nome: string; regiao?: string | null; email?: string; telefone?: string };
  cliente?: { id: string; name?: string; nome?: string; document?: string | null };
  items?: ShoeRepOrderItem[];
}

export interface ShoeRepOrderDetail {
  order: ShoeRepOrder;
  items: ShoeRepOrderItem[];
  rep?: ShoeSalesRep | { id: string; nome: string; regiao?: string | null; email?: string; telefone?: string } | null;
  cliente?: { id: string; name?: string; nome?: string; document?: string | null; email?: string | null } | null;
  talao?: {
    id: string;
    talaoNumero?: string;
    statusPcp?: string;
    qtdTotalPares?: number;
  } | null;
}

export interface CreateRepOrderPayload {
  repId: string;
  clienteId: string;
  modelId?: string;
  prontaEntrega?: boolean;
  salvarComoRascunho?: boolean;
  enviarParaAprovacao?: boolean;
  aprovadorId?: string;
  motivoAprovacao?: string;
  offlineId?: string;
  idempotencyKey?: string;
  totalPares?: number;
  itens: Array<{
    skuId: string;
    numeracao: number;
    qtdPares: number;
    precoPar?: number;
  }>;
}

export interface GenerateOpResult {
  order: ShoeRepOrder;
  talao: {
    id: string;
    talaoNumero?: string;
    statusPcp?: string;
    qtdTotalPares?: number;
  };
}

// ============================================================================
// TYPES — 3.2 MARKETPLACES 5 CANAIS
// ============================================================================

export type MarketplaceCanalCode =
  | "MERCADO_LIVRE"
  | "SHOPEE"
  | "SHEIN"
  | "TIKTOK_SHOP"
  | "AMAZON"
  | string;

export interface MarketplaceChannelSummary {
  canal: MarketplaceCanalCode;
  nome: string;
  totalPedidos: number;
  faturados: number;
  devolvidos: number;
  valorTotal: number;
}

export interface ShoeMarketplaceOrderItem {
  id?: string;
  orderId?: string;
  skuId: string;
  sku?: string;
  numeracao: number;
  qtdPares: number;
  precoPar: number | string;
  totalItem?: number | string;
}

export interface ShoeMarketplaceOrder {
  id: string;
  companyId?: string;
  canal: MarketplaceCanalCode;
  pedidoExternoId: string;
  clienteNome: string;
  clienteDoc?: string | null;
  endereco?: string | null;
  status: string;
  gradeFurada: boolean;
  alertaGradeJson?: unknown;
  totalPares: number;
  frete: number | string;
  desconto: number | string;
  total: number | string;
  nfId?: string | null;
  receivableId?: string | null;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt?: string;
  items?: ShoeMarketplaceOrderItem[];
}

export interface ShoeMarketplaceReturn {
  id: string;
  companyId?: string;
  orderId: string;
  skuId: string;
  qtdPares: number;
  motivo: string;
  etiquetaUrl: string;
  status: string;
  estornoValor: number | string;
  aprovadoEm?: string | null;
  createdAt: string;
  updatedAt?: string;
  order?: ShoeMarketplaceOrder | null;
  pedidoExternoId?: string;
  canal?: string;
  sku?: string;
}

export interface ShoeMarketplaceOrderDetail {
  order: ShoeMarketplaceOrder;
  items: ShoeMarketplaceOrderItem[];
  nfe?: {
    id: string;
    invoiceNumber?: string | null;
    series?: string | null;
    status?: string | null;
    accessKey?: string | null;
    totalAmount?: number | string | null;
  } | null;
  returns: ShoeMarketplaceReturn[];
}

export interface CreateMarketplaceOrderPayload {
  canal: MarketplaceCanalCode;
  pedidoExternoId: string;
  clienteNome: string;
  clienteDoc?: string;
  endereco?: string;
  frete?: number;
  desconto?: number;
  total?: number;
  idempotencyKey?: string;
  itens: Array<{
    skuId: string;
    numeracao: number;
    qtdPares: number;
    precoPar: number;
  }>;
}

export interface BatchNfeResultItem {
  pedidoId: string;
  pedidoExternoId?: string;
  nfId?: string;
  invoiceNumber?: string;
  motivo?: string;
  error?: string;
}

export interface BatchNfeResponse {
  sucessos: BatchNfeResultItem[];
  pulados: BatchNfeResultItem[];
  falhas: BatchNfeResultItem[];
  resumo?: {
    total?: number;
    sucessos?: number;
    pulados?: number;
    falhas?: number;
  };
}

export interface CreateMarketplaceReturnPayload {
  orderId: string;
  skuId: string;
  qtdPares: number;
  motivo: string;
}

// ============================================================================
// 3.1 API — REPRESENTANTES, CATÁLOGO & PEDIDOS REPRESENTANTE
// ============================================================================

export async function listSalesReps(
  companyId?: string,
): Promise<{ items: ShoeSalesRep[]; total: number }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    ShoeSalesRep[] | { items?: ShoeSalesRep[]; total?: number; data?: ShoeSalesRep[] | { items?: ShoeSalesRep[]; total?: number } }
  >(`/companies/${cid}/vendas/representantes`);
  return unwrapListPayload(res);
}

export async function createSalesRep(
  payload: CreateSalesRepPayload,
  companyId?: string,
): Promise<ShoeSalesRep> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeSalesRep | { data?: ShoeSalesRep }>(
    `/companies/${cid}/vendas/representantes`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  return unwrapPayload(res);
}

export async function getSalesRep(
  id: string,
  companyId?: string,
): Promise<{ rep: ShoeSalesRep; pedidos: ShoeRepOrder[] }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    { rep: ShoeSalesRep; pedidos: ShoeRepOrder[] } | { data?: { rep: ShoeSalesRep; pedidos: ShoeRepOrder[] } }
  >(`/companies/${cid}/vendas/representantes/${id}`);
  const data = unwrapPayload(res);
  return {
    rep: data.rep,
    pedidos: Array.isArray(data.pedidos) ? data.pedidos : [],
  };
}

export async function updateSalesRep(
  id: string,
  payload: UpdateSalesRepPayload,
  companyId?: string,
): Promise<ShoeSalesRep> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeSalesRep | { data?: ShoeSalesRep }>(
    `/companies/${cid}/vendas/representantes/${id}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
  return unwrapPayload(res);
}

export async function listCatalog(
  params?: { modeloId?: string; cor?: string; numeracao?: number | string },
  companyId?: string,
): Promise<{ items: ShoeCatalogEntry[]; total: number }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    ShoeCatalogEntry[] | { items?: ShoeCatalogEntry[]; total?: number; data?: ShoeCatalogEntry[] | { items?: ShoeCatalogEntry[]; total?: number } }
  >(`/companies/${cid}/vendas/catalogo${buildQuery(params)}`);
  return unwrapListPayload(res);
}

export async function saveCatalogItem(
  payload: SaveCatalogItemPayload,
  companyId?: string,
): Promise<ShoeCatalogEntry> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeCatalogEntry | { data?: ShoeCatalogEntry }>(
    `/companies/${cid}/vendas/catalogo`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  return unwrapPayload(res);
}

export async function getClientFinancialPosition(
  clienteId: string,
  companyId?: string,
): Promise<ClientFinancialPosition> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ClientFinancialPosition | { data?: ClientFinancialPosition }>(
    `/companies/${cid}/vendas/clientes/${clienteId}/posicao-financeira`,
  );
  return unwrapPayload(res);
}

export async function listRepOrders(
  params?: { repId?: string; clienteId?: string; status?: string },
  companyId?: string,
): Promise<{ items: ShoeRepOrder[]; total: number }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    ShoeRepOrder[] | { items?: ShoeRepOrder[]; total?: number; data?: ShoeRepOrder[] | { items?: ShoeRepOrder[]; total?: number } }
  >(`/companies/${cid}/vendas/pedidos-representante${buildQuery(params)}`);
  return unwrapListPayload(res);
}

export async function createRepOrder(
  payload: CreateRepOrderPayload,
  companyId?: string,
): Promise<ShoeRepOrder> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeRepOrder | { data?: ShoeRepOrder; order?: ShoeRepOrder }>(
    `/companies/${cid}/vendas/pedidos-representante`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  const data = unwrapPayload(res) as ShoeRepOrder & { order?: ShoeRepOrder };
  return data.order ?? data;
}

export async function getRepOrder(
  id: string,
  companyId?: string,
): Promise<ShoeRepOrderDetail> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeRepOrderDetail | { data?: ShoeRepOrderDetail }>(
    `/companies/${cid}/vendas/pedidos-representante/${id}`,
  );
  const data = unwrapPayload(res);
  return {
    order: data.order,
    items: Array.isArray(data.items) ? data.items : [],
    rep: data.rep ?? null,
    cliente: data.cliente ?? null,
    talao: data.talao ?? null,
  };
}

export async function approveRepOrder(
  id: string,
  payload?: { aprovadorId?: string },
  companyId?: string,
): Promise<ShoeRepOrder> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeRepOrder | { data?: ShoeRepOrder; order?: ShoeRepOrder }>(
    `/companies/${cid}/vendas/pedidos-representante/${id}/aprovar`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
  const data = unwrapPayload(res) as ShoeRepOrder & { order?: ShoeRepOrder };
  return data.order ?? data;
}

export async function rejectRepOrder(
  id: string,
  payload: { motivoRejeicao: string },
  companyId?: string,
): Promise<ShoeRepOrder> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeRepOrder | { data?: ShoeRepOrder; order?: ShoeRepOrder }>(
    `/companies/${cid}/vendas/pedidos-representante/${id}/rejeitar`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  const data = unwrapPayload(res) as ShoeRepOrder & { order?: ShoeRepOrder };
  return data.order ?? data;
}

export async function generateOpFromRepOrder(
  id: string,
  companyId?: string,
): Promise<GenerateOpResult> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<GenerateOpResult | { data?: GenerateOpResult }>(
    `/companies/${cid}/vendas/pedidos-representante/${id}/gerar-op`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
  return unwrapPayload(res);
}

// ============================================================================
// 3.2 API — MARKETPLACES 5 CANAIS
// ============================================================================

export async function listMarketplaceChannels(
  companyId?: string,
): Promise<MarketplaceChannelSummary[]> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    | { canais?: MarketplaceChannelSummary[]; data?: { canais?: MarketplaceChannelSummary[] } | MarketplaceChannelSummary[] }
    | MarketplaceChannelSummary[]
  >(`/companies/${cid}/marketplaces/canais`);
  if (Array.isArray(res)) return res;
  if (res && typeof res === "object") {
    if (Array.isArray(res.canais)) return res.canais;
    if (Array.isArray(res.data)) return res.data;
    if (res.data && typeof res.data === "object" && Array.isArray(res.data.canais)) {
      return res.data.canais;
    }
  }
  return [];
}

export async function listMarketplaceOrders(
  params?: { canal?: string; status?: string },
  companyId?: string,
): Promise<{ items: ShoeMarketplaceOrder[]; total: number }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    | ShoeMarketplaceOrder[]
    | { items?: ShoeMarketplaceOrder[]; total?: number; data?: ShoeMarketplaceOrder[] | { items?: ShoeMarketplaceOrder[]; total?: number } }
  >(`/companies/${cid}/marketplaces/pedidos${buildQuery(params)}`);
  return unwrapListPayload(res);
}

export async function createMarketplaceOrder(
  payload: CreateMarketplaceOrderPayload,
  companyId?: string,
): Promise<ShoeMarketplaceOrder> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeMarketplaceOrder | { data?: ShoeMarketplaceOrder; order?: ShoeMarketplaceOrder }>(
    `/companies/${cid}/marketplaces/pedidos`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  const data = unwrapPayload(res) as ShoeMarketplaceOrder & { order?: ShoeMarketplaceOrder };
  return data.order ?? data;
}

export async function getMarketplaceOrder(
  id: string,
  companyId?: string,
): Promise<ShoeMarketplaceOrderDetail> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeMarketplaceOrderDetail | { data?: ShoeMarketplaceOrderDetail }>(
    `/companies/${cid}/marketplaces/pedidos/${id}`,
  );
  const data = unwrapPayload(res);
  return {
    order: data.order,
    items: Array.isArray(data.items) ? data.items : [],
    nfe: data.nfe ?? null,
    returns: Array.isArray(data.returns) ? data.returns : [],
  };
}

export async function generateBatchNfe(
  pedidoIds: string[],
  companyId?: string,
): Promise<BatchNfeResponse> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<BatchNfeResponse | { data?: BatchNfeResponse }>(
    `/companies/${cid}/marketplaces/nota-lote`,
    {
      method: "POST",
      body: JSON.stringify({ pedidoIds }),
    },
  );
  const data = unwrapPayload(res);
  return {
    sucessos: Array.isArray(data.sucessos) ? data.sucessos : [],
    pulados: Array.isArray(data.pulados) ? data.pulados : [],
    falhas: Array.isArray(data.falhas) ? data.falhas : [],
    resumo: data.resumo,
  };
}

export async function listMarketplaceReturns(
  params?: { orderId?: string; status?: string },
  companyId?: string,
): Promise<{ items: ShoeMarketplaceReturn[]; total: number }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<
    | ShoeMarketplaceReturn[]
    | { items?: ShoeMarketplaceReturn[]; total?: number; data?: ShoeMarketplaceReturn[] | { items?: ShoeMarketplaceReturn[]; total?: number } }
  >(`/companies/${cid}/marketplaces/devolucoes${buildQuery(params)}`);
  return unwrapListPayload(res);
}

export async function createMarketplaceReturn(
  payload: CreateMarketplaceReturnPayload,
  companyId?: string,
): Promise<ShoeMarketplaceReturn> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeMarketplaceReturn | { data?: ShoeMarketplaceReturn }>(
    `/companies/${cid}/marketplaces/devolucoes`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  return unwrapPayload(res);
}

export async function approveMarketplaceReturn(
  id: string,
  companyId?: string,
): Promise<ShoeMarketplaceReturn> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<ShoeMarketplaceReturn | { data?: ShoeMarketplaceReturn }>(
    `/companies/${cid}/marketplaces/devolucoes/${id}/aprovar`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
  return unwrapPayload(res);
}
