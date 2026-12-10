import { apiFetch, getCompanyId } from "@/lib/api";

function requireCompanyId(companyId?: string | null): string {
  const cid = companyId ?? getCompanyId();
  if (!cid) {
    throw new Error("Nenhuma empresa selecionada. Selecione uma empresa ativa para continuar.");
  }
  return cid;
}

// ============================================================================
// 2.1 NFS-e
// ============================================================================

export type NfseProvider =
  | "PADRAO_NACIONAL_ADN"
  | "ABRASF"
  | "GINFES"
  | "BETHA"
  | "IPM"
  | "DSF"
  | string;

export interface NfseConfig {
  id?: string;
  companyId: string;
  municipalityCode: string;
  municipalityName: string;
  uf: string;
  provider: NfseProvider;
  mode: "MOCK" | "PRODUCTION" | string;
  defaultIssRate: number;
  defaultItemList: string;
  rpsSeries: string;
  nextRpsNumber: number;
  hasEnvCredentials: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface NfseConfigPayload {
  municipalityCode?: string;
  municipalityName?: string;
  uf?: string;
  provider?: NfseProvider;
  mode?: "MOCK" | "PRODUCTION" | string;
  defaultIssRate?: number;
  defaultItemList?: string;
  rpsSeries?: string;
}

export interface NfseLinkedReceivable {
  id: string;
  clientName?: string;
  description?: string;
  amount: number;
  paidAmount?: number;
  dueDate?: string;
  status: string;
}

export interface NfseDocument {
  id: string;
  companyId: string;
  number: string;
  rpsNumber?: string | null;
  verificationCode?: string | null;
  protocol?: string | null;
  provider: string;
  mode: "MOCK" | "PRODUCTION" | string;
  municipalityCode?: string | null;
  municipalityName?: string | null;
  uf?: string | null;
  clientId?: string | null;
  takerName: string;
  takerDocument?: string | null;
  takerEmail?: string | null;
  serviceCode?: string | null;
  serviceDescription: string;
  serviceAmount: number;
  issRate: number;
  issAmount: number;
  netAmount: number;
  dueDate?: string | null;
  status: "AUTHORIZED" | "CANCELED" | string;
  receivableId?: string | null;
  receivable?: NfseLinkedReceivable | null;
  issuedAt: string;
  canceledAt?: string | null;
  cancelReason?: string | null;
  xmlContent?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface NfseSummary {
  total: number;
  authorizedCount: number;
  canceledCount: number;
  totalAmount: number;
}

export interface NfseListResponse {
  data: NfseDocument[];
  items?: NfseDocument[];
  summary: NfseSummary;
}

export interface IssueNfsePayload {
  clientId?: string | null;
  takerName: string;
  takerDocument?: string;
  takerEmail?: string;
  serviceCode?: string;
  serviceDescription: string;
  serviceAmount: number;
  issRate?: number;
  dueDate?: string;
  municipalityCode?: string;
  municipalityName?: string;
  uf?: string;
}

export async function getNfseConfig(companyId?: string): Promise<NfseConfig> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{ data?: NfseConfig; config?: NfseConfig; hasEnvCredentials?: boolean }>(
    `/companies/${cid}/nfse/config`,
  );
  const cfg = res.data ?? res.config;
  if (!cfg) {
    throw new Error("Não foi possível carregar a configuração de NFS-e.");
  }
  return {
    ...cfg,
    hasEnvCredentials: Boolean(cfg.hasEnvCredentials ?? res.hasEnvCredentials),
  };
}

export async function saveNfseConfig(
  payload: NfseConfigPayload,
  companyId?: string,
): Promise<{ config: NfseConfig; message?: string }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{
    data?: NfseConfig;
    config?: NfseConfig;
    hasEnvCredentials?: boolean;
    message?: string;
  }>(`/companies/${cid}/nfse/config`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  const cfg = res.data ?? res.config;
  if (!cfg) {
    throw new Error("Não foi possível salvar a configuração de NFS-e.");
  }
  return {
    config: { ...cfg, hasEnvCredentials: Boolean(cfg.hasEnvCredentials ?? res.hasEnvCredentials) },
    message: res.message,
  };
}

export async function listNfse(
  params: { status?: string; search?: string } = {},
  companyId?: string,
): Promise<NfseListResponse> {
  const cid = requireCompanyId(companyId);
  const qs = new URLSearchParams();
  if (params.status && params.status !== "ALL") qs.set("status", params.status);
  if (params.search?.trim()) qs.set("search", params.search.trim());
  const query = qs.toString();
  const res = await apiFetch<NfseListResponse>(
    `/companies/${cid}/nfse${query ? `?${query}` : ""}`,
  );
  const items = res.data ?? res.items ?? [];
  return {
    data: items,
    items,
    summary: res.summary ?? {
      total: items.length,
      authorizedCount: items.filter((d) => d.status === "AUTHORIZED").length,
      canceledCount: items.filter((d) => d.status === "CANCELED").length,
      totalAmount: items
        .filter((d) => d.status !== "CANCELED")
        .reduce((acc, d) => acc + Number(d.serviceAmount || 0), 0),
    },
  };
}

export async function issueNfse(
  payload: IssueNfsePayload,
  companyId?: string,
): Promise<{ nfse: NfseDocument; receivable?: NfseLinkedReceivable | null; message?: string }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{
    data?: NfseDocument;
    nfse?: NfseDocument;
    receivable?: NfseLinkedReceivable | null;
    message?: string;
  }>(`/companies/${cid}/nfse`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const nfse = res.nfse ?? res.data;
  if (!nfse) throw new Error("Resposta inválida ao emitir NFS-e.");
  return { nfse, receivable: res.receivable ?? nfse.receivable ?? null, message: res.message };
}

export async function getNfseDetail(
  id: string,
  companyId?: string,
): Promise<{ nfse: NfseDocument; receivable?: NfseLinkedReceivable | null }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{
    data?: NfseDocument;
    nfse?: NfseDocument;
    receivable?: NfseLinkedReceivable | null;
  }>(`/companies/${cid}/nfse/${encodeURIComponent(id)}`);
  const nfse = res.nfse ?? res.data;
  if (!nfse) throw new Error("NFS-e não encontrada.");
  return { nfse, receivable: res.receivable ?? nfse.receivable ?? null };
}

export async function getNfseDanfseHtml(
  id: string,
  companyId?: string,
): Promise<{ html: string; fileName: string; number?: string }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{
    data?: { html: string; fileName?: string; number?: string };
    html?: string;
  }>(`/companies/${cid}/nfse/${encodeURIComponent(id)}/danfse?format=json`);
  const html = res.data?.html ?? res.html ?? "";
  return {
    html,
    fileName: res.data?.fileName ?? `danfse-${id}.html`,
    number: res.data?.number,
  };
}

export async function cancelNfse(
  id: string,
  reason: string,
  companyId?: string,
): Promise<{ nfse: NfseDocument; receivable?: NfseLinkedReceivable | null; message?: string }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{
    data?: NfseDocument;
    nfse?: NfseDocument;
    receivable?: NfseLinkedReceivable | null;
    message?: string;
  }>(`/companies/${cid}/nfse/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
  const nfse = res.nfse ?? res.data;
  if (!nfse) throw new Error("Não foi possível cancelar a NFS-e.");
  return { nfse, receivable: res.receivable ?? nfse.receivable ?? null, message: res.message };
}

// ============================================================================
// 2.2 Operações / Commerce / Estoque / Compras / Vendas / Automação
// ============================================================================

export interface CommerceKpis {
  totalRevenue: number;
  salesRevenue: number;
  nfeRevenue: number;
  ordersCount: number;
  invoicedOrdersCount: number;
  openOrdersCount: number;
  averageTicket: number;
  activeProductsCount: number;
  lowStockCount: number;
  clientsCount: number;
  marketplaceOrdersCount: number;
  nfeAuthorizedCount: number;
}

export interface CommerceTopProduct {
  productId?: string | null;
  code?: string | null;
  name: string;
  quantitySold: number;
  revenue: number;
  stock?: number;
  price?: number;
}

export interface CommerceChannelStat {
  channel: string;
  ordersCount: number;
  revenue: number;
}

export interface CommerceOverview {
  kpis: CommerceKpis;
  topProducts: CommerceTopProduct[];
  recentOrders: SalesOrderRecord[];
  channels: CommerceChannelStat[];
}

export interface StockProductItem {
  id: string;
  code?: string | null;
  name: string;
  unit?: string | null;
  price: number;
  costPrice?: number | null;
  stock: number;
  stockMin: number;
  stockMax?: number | null;
  status: "OK" | "LOW" | "OUT" | string;
  updatedAt?: string;
}

export interface StockMovementRecord {
  id: string;
  productId: string;
  productName?: string;
  productCode?: string | null;
  unit?: string | null;
  movementType: "IN" | "OUT" | "ADJUSTMENT" | string;
  quantity: number;
  unitCost?: number;
  totalCost?: number;
  previousStock?: number | null;
  newStock?: number | null;
  reason?: string | null;
  createdAt: string;
}

export interface StockOverviewResponse {
  products: StockProductItem[];
  movements: StockMovementRecord[];
  summary: {
    totalProducts: number;
    okCount: number;
    lowCount: number;
    outCount: number;
    totalUnits: number;
    inventoryValue: number;
  };
}

export interface CreateStockMovementPayload {
  productId: string;
  type: "IN" | "OUT" | "ADJUSTMENT";
  quantity: number;
  reason?: string;
}

export interface OrderItemLine {
  productId?: string | null;
  code?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  total?: number;
}

export interface PurchaseOrderRecord {
  id: string;
  companyId: string;
  number: string;
  supplierId?: string | null;
  supplierName: string;
  supplierCnpj?: string | null;
  items: OrderItemLine[];
  totalAmount: number;
  dueDate?: string | null;
  status: "OPEN" | "RECEIVED" | "CANCELED" | string;
  payableId?: string | null;
  notes?: string | null;
  receivedAt?: string | null;
  createdAt: string;
}

export interface CreatePurchaseOrderPayload {
  supplierId?: string | null;
  supplierName: string;
  supplierCnpj?: string;
  dueDate?: string;
  notes?: string;
  items: OrderItemLine[];
}

export interface SalesOrderRecord {
  id: string;
  companyId: string;
  number: string;
  channel: string;
  externalId?: string | null;
  clientId?: string | null;
  clientName: string;
  clientDoc?: string | null;
  items: OrderItemLine[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paymentMethod: string;
  dueDate?: string | null;
  status: "OPEN" | "INVOICED" | "CANCELED" | string;
  receivableId?: string | null;
  boletoId?: string | null;
  stockDeducted: boolean;
  notes?: string | null;
  createdAt: string;
}

export interface CreateSalesOrderPayload {
  clientId?: string | null;
  clientName: string;
  clientDoc?: string;
  channel?: string;
  paymentMethod?: string;
  dueDate?: string;
  discount?: number;
  notes?: string;
  items: OrderItemLine[];
}

export interface AutomationRuleRecord {
  id?: string;
  companyId?: string;
  ruleType: "LOW_STOCK" | "OVERDUE_BOLETO" | "CERT_EXPIRING" | "DEFAULTING_CLIENT" | string;
  name: string;
  enabled: boolean;
  thresholdNumber?: number | null;
  channel: string;
  lastRunAt?: string | null;
  lastAlertsCount: number;
}

export async function getCommerceOverview(companyId?: string): Promise<CommerceOverview> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{ data?: CommerceOverview } & Partial<CommerceOverview>>(
    `/companies/${cid}/operations/commerce/overview`,
  );
  const raw = res.data ?? res;
  return {
    kpis: {
      totalRevenue: Number(raw.kpis?.totalRevenue ?? 0),
      salesRevenue: Number(raw.kpis?.salesRevenue ?? 0),
      nfeRevenue: Number(raw.kpis?.nfeRevenue ?? 0),
      ordersCount: Number(raw.kpis?.ordersCount ?? 0),
      invoicedOrdersCount: Number(raw.kpis?.invoicedOrdersCount ?? 0),
      openOrdersCount: Number(raw.kpis?.openOrdersCount ?? 0),
      averageTicket: Number(raw.kpis?.averageTicket ?? 0),
      activeProductsCount: Number(raw.kpis?.activeProductsCount ?? 0),
      lowStockCount: Number(raw.kpis?.lowStockCount ?? 0),
      clientsCount: Number(raw.kpis?.clientsCount ?? 0),
      marketplaceOrdersCount: Number(raw.kpis?.marketplaceOrdersCount ?? 0),
      nfeAuthorizedCount: Number(raw.kpis?.nfeAuthorizedCount ?? 0),
    },
    topProducts: Array.isArray(raw.topProducts) ? raw.topProducts : [],
    recentOrders: Array.isArray(raw.recentOrders) ? raw.recentOrders : [],
    channels: Array.isArray(raw.channels) ? raw.channels : [],
  };
}

export async function getStockOverview(
  params: { search?: string; status?: string } = {},
  companyId?: string,
): Promise<StockOverviewResponse> {
  const cid = requireCompanyId(companyId);
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set("search", params.search.trim());
  if (params.status && params.status !== "ALL") qs.set("status", params.status);
  const query = qs.toString();
  const res = await apiFetch<{
    data?: StockProductItem[];
    products?: StockProductItem[];
    movements?: StockMovementRecord[];
    summary?: StockOverviewResponse["summary"];
  }>(`/companies/${cid}/operations/stock${query ? `?${query}` : ""}`);
  const products = Array.isArray(res.products)
    ? res.products
    : Array.isArray(res.data)
      ? res.data
      : [];
  const movements = Array.isArray(res.movements) ? res.movements : [];
  return {
    products,
    movements,
    summary: res.summary ?? {
      totalProducts: products.length,
      okCount: products.filter((p) => p.status === "OK").length,
      lowCount: products.filter((p) => p.status === "LOW").length,
      outCount: products.filter((p) => p.status === "OUT").length,
      totalUnits: products.reduce((acc, p) => acc + Number(p.stock || 0), 0),
      inventoryValue: products.reduce(
        (acc, p) => acc + Number(p.stock || 0) * Number(p.costPrice ?? p.price ?? 0),
        0,
      ),
    },
  };
}

export async function createStockMovement(
  payload: CreateStockMovementPayload,
  companyId?: string,
): Promise<{ movement?: StockMovementRecord; message?: string }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/operations/stock/movements`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function listPurchaseOrders(
  params: { status?: string; search?: string } = {},
  companyId?: string,
): Promise<{
  items: PurchaseOrderRecord[];
  summary: { total: number; openCount: number; receivedCount: number; totalAmount: number };
}> {
  const cid = requireCompanyId(companyId);
  const qs = new URLSearchParams();
  if (params.status && params.status !== "ALL") qs.set("status", params.status);
  if (params.search?.trim()) qs.set("search", params.search.trim());
  const query = qs.toString();
  const res = await apiFetch<{
    data?: PurchaseOrderRecord[];
    items?: PurchaseOrderRecord[];
    summary?: { total: number; openCount: number; receivedCount: number; totalAmount: number };
  }>(`/companies/${cid}/operations/purchases${query ? `?${query}` : ""}`);
  const list = (res.data ?? res.items ?? []).map((po) => ({
    ...po,
    items: Array.isArray(po.items)
      ? po.items
      : Array.isArray((po as unknown as { itemsJson?: OrderItemLine[] }).itemsJson)
        ? (po as unknown as { itemsJson: OrderItemLine[] }).itemsJson
        : [],
    totalAmount: Number(po.totalAmount || 0),
  }));
  return {
    items: list,
    summary: res.summary ?? {
      total: list.length,
      openCount: list.filter((o) => o.status === "OPEN").length,
      receivedCount: list.filter((o) => o.status === "RECEIVED").length,
      totalAmount: list.reduce((acc, o) => acc + o.totalAmount, 0),
    },
  };
}

export async function createPurchaseOrder(
  payload: CreatePurchaseOrderPayload,
  companyId?: string,
): Promise<{ purchase?: PurchaseOrderRecord; message?: string }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/operations/purchases`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function receivePurchaseOrder(
  id: string,
  companyId?: string,
): Promise<{ purchase?: PurchaseOrderRecord; payable?: { id: string }; message?: string }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/operations/purchases/${encodeURIComponent(id)}/receive`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function listSalesOrders(
  params: { status?: string; channel?: string; search?: string } = {},
  companyId?: string,
): Promise<{
  items: SalesOrderRecord[];
  summary: { total: number; openCount: number; invoicedCount: number; totalAmount: number };
}> {
  const cid = requireCompanyId(companyId);
  const qs = new URLSearchParams();
  if (params.status && params.status !== "ALL") qs.set("status", params.status);
  if (params.channel && params.channel !== "ALL") qs.set("channel", params.channel);
  if (params.search?.trim()) qs.set("search", params.search.trim());
  const query = qs.toString();
  const res = await apiFetch<{
    data?: SalesOrderRecord[];
    items?: SalesOrderRecord[];
    summary?: { total: number; openCount: number; invoicedCount: number; totalAmount: number };
  }>(`/companies/${cid}/operations/sales${query ? `?${query}` : ""}`);
  const list = (res.data ?? res.items ?? []).map((so) => ({
    ...so,
    items: Array.isArray(so.items)
      ? so.items
      : Array.isArray((so as unknown as { itemsJson?: OrderItemLine[] }).itemsJson)
        ? (so as unknown as { itemsJson: OrderItemLine[] }).itemsJson
        : [],
    subtotal: Number(so.subtotal || 0),
    discount: Number(so.discount || 0),
    totalAmount: Number(so.totalAmount || 0),
  }));
  return {
    items: list,
    summary: res.summary ?? {
      total: list.length,
      openCount: list.filter((o) => o.status === "OPEN").length,
      invoicedCount: list.filter((o) => o.status === "INVOICED").length,
      totalAmount: list
        .filter((o) => o.status !== "CANCELED")
        .reduce((acc, o) => acc + o.totalAmount, 0),
    },
  };
}

export async function createSalesOrder(
  payload: CreateSalesOrderPayload,
  companyId?: string,
): Promise<{ sale?: SalesOrderRecord; message?: string }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/operations/sales`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function invoiceSalesOrder(
  id: string,
  options: { generateBoleto?: boolean } = {},
  companyId?: string,
): Promise<{
  sale?: SalesOrderRecord;
  receivable?: { id: string };
  boleto?: { id: string } | null;
  message?: string;
}> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/operations/sales/${encodeURIComponent(id)}/invoice`, {
    method: "POST",
    body: JSON.stringify(options),
  });
}

export async function listAutomationRules(companyId?: string): Promise<AutomationRuleRecord[]> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{ data?: AutomationRuleRecord[]; rules?: AutomationRuleRecord[] }>(
    `/companies/${cid}/operations/automation/rules`,
  );
  return res.data ?? res.rules ?? [];
}

export async function saveAutomationRules(
  rules: Array<{ ruleType: string; enabled: boolean; thresholdNumber?: number | null; name?: string }>,
  companyId?: string,
): Promise<{ data?: AutomationRuleRecord[]; rules?: AutomationRuleRecord[]; message?: string }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/operations/automation/rules`, {
    method: "PUT",
    body: JSON.stringify({ rules }),
  });
}

export async function runAutomationRules(
  companyId?: string,
): Promise<{
  totalAlertsCreated?: number;
  alertsCreated?: number;
  details?: Array<{ ruleType: string; skipped?: boolean; alertsCreated: number }>;
  message?: string;
}> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/operations/automation/run`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

// ============================================================================
// 2.3 Marketplaces (Mercado Livre, Shopee, Amazon, Magalu, Shein, TikTok Shop)
// ============================================================================

export type MarketplaceProvider =
  | "MERCADO_LIVRE"
  | "SHOPEE"
  | "AMAZON"
  | "MAGALU"
  | "SHEIN"
  | "TIKTOK_SHOP"
  | string;

export interface MarketplaceAccountRecord {
  id: string;
  companyId: string;
  provider: MarketplaceProvider;
  mode: "DEMO" | "OAUTH" | string;
  shopName: string;
  sellerId?: string | null;
  status: "CONNECTED" | "DISCONNECTED" | string;
  lastSyncAt?: string | null;
  syncedItems: number;
  createdAt?: string;
}

export interface MarketplaceOrderRecord {
  id: string;
  companyId: string;
  provider: MarketplaceProvider;
  externalOrderId: string;
  buyerName: string;
  buyerDoc?: string | null;
  totalAmount: number;
  items: OrderItemLine[];
  status: string;
  salesOrderId?: string | null;
  receivableId?: string | null;
  createdAt: string;
}

export interface MarketplaceSyncLogRecord {
  id: string;
  companyId: string;
  provider: MarketplaceProvider;
  syncType: string;
  status: string;
  itemsAffected: number;
  message?: string | null;
  createdAt: string;
}

export interface MarketplaceAccountsResponse {
  accounts: MarketplaceAccountRecord[];
  hasMlOAuth: boolean;
  hasShopeeOAuth: boolean;
  hasAmazonOAuth: boolean;
  hasMagaluOAuth: boolean;
  hasSheinOAuth: boolean;
  hasTiktokOAuth: boolean;
}

export async function listMarketplaceAccounts(
  companyId?: string,
): Promise<MarketplaceAccountsResponse> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{
    data?: MarketplaceAccountRecord[];
    accounts?: MarketplaceAccountRecord[];
    hasMlOAuth?: boolean;
    hasShopeeOAuth?: boolean;
    hasAmazonOAuth?: boolean;
    hasMagaluOAuth?: boolean;
    hasSheinOAuth?: boolean;
    hasTiktokOAuth?: boolean;
    hasTikTokOAuth?: boolean;
  }>(`/companies/${cid}/marketplaces/accounts`);
  return {
    accounts: res.data ?? res.accounts ?? [],
    hasMlOAuth: Boolean(res.hasMlOAuth),
    hasShopeeOAuth: Boolean(res.hasShopeeOAuth),
    hasAmazonOAuth: Boolean(res.hasAmazonOAuth),
    hasMagaluOAuth: Boolean(res.hasMagaluOAuth),
    hasSheinOAuth: Boolean(res.hasSheinOAuth),
    hasTiktokOAuth: Boolean(res.hasTiktokOAuth ?? res.hasTikTokOAuth),
  };
}

export async function connectMarketplace(
  payload: { provider: MarketplaceProvider; shopName?: string; sellerId?: string },
  companyId?: string,
): Promise<{ account?: MarketplaceAccountRecord; message?: string }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/marketplaces/accounts/connect`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function disconnectMarketplace(
  accountId: string,
  companyId?: string,
): Promise<{ message?: string }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/marketplaces/accounts/${encodeURIComponent(accountId)}`, {
    method: "DELETE",
  });
}

export async function listMarketplaceOrders(
  params: { provider?: string; status?: string } = {},
  companyId?: string,
): Promise<MarketplaceOrderRecord[]> {
  const cid = requireCompanyId(companyId);
  const qs = new URLSearchParams();
  if (params.provider && params.provider !== "ALL") qs.set("provider", params.provider);
  if (params.status && params.status !== "ALL") qs.set("status", params.status);
  const query = qs.toString();
  const res = await apiFetch<{
    data?: MarketplaceOrderRecord[];
    orders?: MarketplaceOrderRecord[];
    items?: MarketplaceOrderRecord[];
  }>(`/companies/${cid}/marketplaces/orders${query ? `?${query}` : ""}`);
  const list = res.data ?? res.orders ?? res.items ?? [];
  return list.map((o) => ({
    ...o,
    items: Array.isArray(o.items)
      ? o.items
      : Array.isArray((o as unknown as { itemsJson?: OrderItemLine[] }).itemsJson)
        ? (o as unknown as { itemsJson: OrderItemLine[] }).itemsJson
        : [],
    totalAmount: Number(o.totalAmount || 0),
  }));
}

export async function listMarketplaceSyncLogs(
  params: { provider?: string } = {},
  companyId?: string,
): Promise<MarketplaceSyncLogRecord[]> {
  const cid = requireCompanyId(companyId);
  const qs = new URLSearchParams();
  if (params.provider && params.provider !== "ALL") qs.set("provider", params.provider);
  const query = qs.toString();
  const res = await apiFetch<{ data?: MarketplaceSyncLogRecord[]; logs?: MarketplaceSyncLogRecord[] }>(
    `/companies/${cid}/marketplaces/sync-logs${query ? `?${query}` : ""}`,
  );
  return res.data ?? res.logs ?? [];
}

export async function syncMarketplace(
  payload: { provider?: MarketplaceProvider } = {},
  companyId?: string,
): Promise<{ message?: string; results?: unknown[] }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/marketplaces/sync`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function simulateMarketplaceWebhook(
  payload: {
    provider: MarketplaceProvider;
    eventType: "order_created" | "payment_confirmed" | "order_canceled";
    externalOrderId: string;
    buyerName?: string;
    totalAmount?: number;
  },
  companyId?: string,
): Promise<{ message?: string; order?: MarketplaceOrderRecord | null }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(
    `/companies/${cid}/marketplaces/webhooks/${encodeURIComponent(payload.provider)}`,
    {
      method: "POST",
      body: JSON.stringify({
        eventType: payload.eventType,
        externalOrderId: payload.externalOrderId,
        buyerName: payload.buyerName,
        totalAmount: payload.totalAmount,
      }),
    },
  );
}

// ============================================================================
// 2.4 Usuários & Permissões
// ============================================================================

export type CompanyRole = "OWNER" | "ADMIN" | "CONTADOR" | "OPERADOR" | "VENDEDOR";

export interface RolePermissions {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canDownloadZip: boolean;
  canPayFinance: boolean;
  canEmitFiscal: boolean;
  canManageUsers: boolean;
}

export interface CompanyUserRecord {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: CompanyRole | string;
  active: boolean;
  isOwner?: boolean;
  permissions?: RolePermissions;
  createdAt?: string;
  updatedAt?: string;
}

export interface MyPermissionsResponse {
  companyId?: string;
  userId?: string;
  role: CompanyRole | string;
  permissions: RolePermissions;
}

export async function listCompanyUsers(
  companyId?: string,
): Promise<{ members: CompanyUserRecord[]; roles: CompanyRole[] }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{
    data?: CompanyUserRecord[];
    members?: CompanyUserRecord[];
    roles?: CompanyRole[];
  }>(`/companies/${cid}/users`);
  return {
    members: res.data ?? res.members ?? [],
    roles: res.roles ?? ["OWNER", "ADMIN", "CONTADOR", "OPERADOR", "VENDEDOR"],
  };
}

export async function createCompanyUser(
  payload: { name: string; email: string; password?: string; role: CompanyRole },
  companyId?: string,
): Promise<{ member?: CompanyUserRecord; message?: string }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/users`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCompanyUser(
  memberId: string,
  payload: { role?: CompanyRole; active?: boolean },
  companyId?: string,
): Promise<{ member?: CompanyUserRecord; message?: string }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/users/${encodeURIComponent(memberId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deactivateCompanyUser(
  memberId: string,
  companyId?: string,
): Promise<{ member?: CompanyUserRecord; message?: string }> {
  const cid = requireCompanyId(companyId);
  return apiFetch(`/companies/${cid}/users/${encodeURIComponent(memberId)}`, {
    method: "DELETE",
  });
}

export async function getMyPermissions(companyId?: string): Promise<MyPermissionsResponse> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<{
    data?: MyPermissionsResponse;
    role?: string;
    permissions?: RolePermissions;
  }>(`/companies/${cid}/users/permissions/me`);
  const payload = res.data ?? res;
  return {
    role: payload.role ?? "OWNER",
    permissions: payload.permissions ?? {
      canView: true,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canDownloadZip: false,
      canPayFinance: false,
      canEmitFiscal: false,
      canManageUsers: false,
    },
  };
}
