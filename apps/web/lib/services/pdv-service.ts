import { apiFetch, getCompanyId } from "@/lib/api";

function requireCompanyId(companyId?: string | null): string {
  const cid = companyId ?? getCompanyId();
  if (!cid) {
    throw new Error("Nenhuma empresa selecionada. Selecione uma empresa ativa para continuar.");
  }
  return cid;
}

export type PdvPaymentMethod =
  | "PIX"
  | "DINHEIRO"
  | "CARTAO_DEBITO"
  | "CARTAO_CREDITO"
  | "BOLETO"
  | string;

export interface PdvProductItem {
  id: string;
  code?: string | null;
  barcode?: string | null;
  name: string;
  unit?: string | null;
  price: number;
  stock: number;
  stockMin?: number | null;
  ncm?: string | null;
  cfop?: string | null;
}

export interface PdvSaleItemLine {
  productId?: string | null;
  code?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface PdvSessionRecord {
  id: string;
  companyId: string;
  openedByUserId?: string | null;
  openedByName?: string | null;
  closedByUserId?: string | null;
  closedByName?: string | null;
  status: "OPEN" | "CLOSED" | string;
  openingAmount: number;
  closingAmount?: number | null;
  expectedAmount?: number | null;
  totalsByMethod: Record<string, number>;
  salesCount: number;
  totalSalesAmount: number;
  notes?: string | null;
  openedAt: string;
  closedAt?: string | null;
}

export interface PdvNfceSummary {
  id?: string | null;
  number?: string | number | null;
  series?: string | number | null;
  model?: string | null;
  key?: string | null;
  protocol?: string | null;
  status?: string | null;
}

export interface PdvReceivableSummary {
  id?: string | null;
  status?: "SETTLED" | "OPEN" | string | null;
  amount?: number;
  paidAmount?: number;
  dueDate?: string | null;
}

export interface PdvSaleRecord {
  id: string;
  companyId?: string;
  sessionId?: string;
  number: string;
  clientId?: string | null;
  clientName: string;
  clientDocument?: string | null;
  items: PdvSaleItemLine[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paymentMethod: PdvPaymentMethod;
  paidAmount: number;
  changeAmount: number;
  nfceDocumentId?: string | null;
  nfceNumber?: string | null;
  nfceKey?: string | null;
  nfceProtocol?: string | null;
  receivableId?: string | null;
  receivableStatus?: string | null;
  boletoId?: string | null;
  pixCopyPaste?: string | null;
  stockDeducted?: boolean;
  allowNegativeStock?: boolean;
  createdAt: string;
}

export interface PdvSessionStateResponse {
  session: PdvSessionRecord | null;
  recentSales: PdvSaleRecord[];
  totalsByMethod: Record<string, number>;
  todayTotal: number;
  lastClosedSession?: PdvSessionRecord | null;
}

export interface OpenPdvSessionPayload {
  openingAmount: number;
  notes?: string;
}

export interface ClosePdvSessionPayload {
  closingAmount?: number;
  notes?: string;
}

export interface PdvCheckoutItemPayload {
  productId: string;
  quantity: number;
  unitPrice?: number;
  description?: string;
  code?: string | null;
}

export interface PdvCheckoutPayload {
  items: PdvCheckoutItemPayload[];
  paymentMethod: PdvPaymentMethod;
  paidAmount?: number;
  discount?: number;
  clientId?: string | null;
  clientName?: string;
  clientDocument?: string;
  allowNegativeStock?: boolean;
  notes?: string;
}

export interface PdvCheckoutResponse {
  sale: PdvSaleRecord;
  nfce: PdvNfceSummary | null;
  receivable: PdvReceivableSummary | null;
  pixCopyPaste: string | null;
  session?: PdvSessionRecord | null;
  message?: string;
}

export interface PdvInsufficientStockItem {
  productId?: string;
  name: string;
  code?: string | null;
  requested: number;
  available: number;
}

function normalizeTotalsByMethod(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    result[k] = Number(v || 0);
  }
  return result;
}

function normalizeSession(raw: Record<string, unknown> | null | undefined): PdvSessionRecord | null {
  if (!raw || typeof raw !== "object" || !raw.id) return null;
  return {
    id: String(raw.id),
    companyId: String(raw.companyId ?? ""),
    openedByUserId: (raw.openedByUserId as string | null) ?? null,
    openedByName: (raw.openedByName as string | null) ?? null,
    closedByUserId: (raw.closedByUserId as string | null) ?? null,
    closedByName: (raw.closedByName as string | null) ?? null,
    status: String(raw.status ?? "OPEN"),
    openingAmount: Number(raw.openingAmount ?? 0),
    closingAmount: raw.closingAmount != null ? Number(raw.closingAmount) : null,
    expectedAmount: raw.expectedAmount != null ? Number(raw.expectedAmount) : null,
    totalsByMethod: normalizeTotalsByMethod(
      raw.totalsByMethod ?? raw.totalsByMethodJson ?? raw.totalsByPaymentMethod,
    ),
    salesCount: Number(raw.salesCount ?? 0),
    totalSalesAmount: Number(raw.totalSalesAmount ?? 0),
    notes: (raw.notes as string | null) ?? null,
    openedAt: String(raw.openedAt ?? raw.createdAt ?? new Date().toISOString()),
    closedAt: raw.closedAt ? String(raw.closedAt) : null,
  };
}

function normalizeSaleItems(raw: unknown): PdvSaleItemLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const rec = (item ?? {}) as Record<string, unknown>;
    const quantity = Number(rec.quantity ?? 1);
    const unitPrice = Number(rec.unitPrice ?? rec.price ?? 0);
    return {
      productId: (rec.productId as string | null) ?? null,
      code: (rec.code as string | null) ?? null,
      description: String(rec.description ?? rec.name ?? "Item"),
      quantity,
      unitPrice,
      total: Number(rec.total ?? quantity * unitPrice),
    };
  });
}

function normalizeSale(raw: Record<string, unknown>): PdvSaleRecord {
  return {
    id: String(raw.id ?? ""),
    companyId: raw.companyId ? String(raw.companyId) : undefined,
    sessionId: raw.sessionId ? String(raw.sessionId) : undefined,
    number: String(raw.number ?? "PDV-0001"),
    clientId: (raw.clientId as string | null) ?? null,
    clientName: String(raw.clientName ?? "Consumidor Final"),
    clientDocument: (raw.clientDocument as string | null) ?? null,
    items: normalizeSaleItems(raw.items ?? raw.itemsJson),
    subtotal: Number(raw.subtotal ?? raw.totalAmount ?? 0),
    discount: Number(raw.discount ?? 0),
    totalAmount: Number(raw.totalAmount ?? 0),
    paymentMethod: String(raw.paymentMethod ?? "PIX"),
    paidAmount: Number(raw.paidAmount ?? raw.totalAmount ?? 0),
    changeAmount: Number(raw.changeAmount ?? 0),
    nfceDocumentId: (raw.nfceDocumentId as string | null) ?? null,
    nfceNumber: raw.nfceNumber != null ? String(raw.nfceNumber) : null,
    nfceKey: (raw.nfceKey as string | null) ?? null,
    nfceProtocol: (raw.nfceProtocol as string | null) ?? null,
    receivableId: (raw.receivableId as string | null) ?? null,
    receivableStatus: (raw.receivableStatus as string | null) ?? null,
    boletoId: (raw.boletoId as string | null) ?? null,
    pixCopyPaste: (raw.pixCopyPaste as string | null) ?? null,
    stockDeducted: raw.stockDeducted !== false,
    allowNegativeStock: Boolean(raw.allowNegativeStock),
    createdAt: String(raw.createdAt ?? new Date().toISOString()),
  };
}

export async function getPdvSession(companyId?: string): Promise<PdvSessionStateResponse> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<Record<string, unknown>>(`/companies/${cid}/pdv/session`);
  const payload =
    res.data && typeof res.data === "object" && !Array.isArray(res.data)
      ? (res.data as Record<string, unknown>)
      : res;

  const rawSession =
    (payload.session as Record<string, unknown> | null | undefined) ??
    (payload.activeSession as Record<string, unknown> | null | undefined) ??
    (payload.id && payload.status ? payload : null);

  const session = normalizeSession(rawSession);

  const rawSales =
    (Array.isArray(payload.recentSales) ? payload.recentSales : null) ??
    (Array.isArray(payload.sales) ? payload.sales : null) ??
    (Array.isArray(res.sales) ? res.sales : null) ??
    [];

  const recentSales = (rawSales as Record<string, unknown>[]).map(normalizeSale);

  const computedTotals: Record<string, number> = {};
  for (const s of recentSales) {
    const key = String(s.paymentMethod || "OUTROS").toUpperCase();
    computedTotals[key] = (computedTotals[key] ?? 0) + Number(s.totalAmount || 0);
  }

  const rawTotals =
    payload.totalsByMethod ??
    payload.totalsByPaymentMethod ??
    session?.totalsByMethod ??
    computedTotals;
  const totalsByMethod =
    Object.keys(normalizeTotalsByMethod(rawTotals)).length > 0
      ? normalizeTotalsByMethod(rawTotals)
      : computedTotals;

  const todayTotal = Number(
    payload.todayTotal ??
      payload.totalSalesToday ??
      session?.totalSalesAmount ??
      recentSales.reduce((acc, s) => acc + Number(s.totalAmount || 0), 0),
  );

  const lastClosedSession = normalizeSession(
    (payload.lastClosedSession as Record<string, unknown> | null | undefined) ?? null,
  );

  return {
    session,
    recentSales,
    totalsByMethod,
    todayTotal,
    lastClosedSession,
  };
}

export async function openPdvSession(
  payload: OpenPdvSessionPayload,
  companyId?: string,
): Promise<{ session: PdvSessionRecord | null; message?: string }> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<Record<string, unknown>>(`/companies/${cid}/pdv/session/open`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const rawSession =
    (res.session as Record<string, unknown> | undefined) ??
    (res.data as Record<string, unknown> | undefined) ??
    res;
  return {
    session: normalizeSession(rawSession),
    message: typeof res.message === "string" ? res.message : undefined,
  };
}

export async function closePdvSession(
  payload: ClosePdvSessionPayload,
  companyId?: string,
): Promise<{
  session: PdvSessionRecord | null;
  totalsByMethod: Record<string, number>;
  message?: string;
}> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<Record<string, unknown>>(`/companies/${cid}/pdv/session/close`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const rawSession =
    (res.session as Record<string, unknown> | undefined) ??
    (res.data as Record<string, unknown> | undefined) ??
    res;
  const session = normalizeSession(rawSession);
  return {
    session,
    totalsByMethod: normalizeTotalsByMethod(
      res.totalsByMethod ?? session?.totalsByMethod ?? {},
    ),
    message: typeof res.message === "string" ? res.message : undefined,
  };
}

export async function searchPdvProducts(
  q = "",
  companyId?: string,
): Promise<PdvProductItem[]> {
  const cid = requireCompanyId(companyId);
  const qs = new URLSearchParams();
  if (q.trim()) qs.set("q", q.trim());
  const query = qs.toString();
  const res = await apiFetch<Record<string, unknown>>(
    `/companies/${cid}/pdv/products${query ? `?${query}` : ""}`,
  );
  const rawList =
    (Array.isArray(res.products) ? res.products : null) ??
    (Array.isArray(res.data) ? res.data : null) ??
    (Array.isArray(res.items) ? res.items : null) ??
    (Array.isArray(res) ? (res as unknown[]) : []);

  return (rawList as Record<string, unknown>[]).map((p) => ({
    id: String(p.id ?? ""),
    code: (p.code as string | null) ?? (p.sku as string | null) ?? null,
    barcode:
      (p.barcode as string | null) ??
      (p.ean as string | null) ??
      (p.gtin as string | null) ??
      null,
    name: String(p.name ?? p.description ?? "Produto"),
    unit: (p.unit as string | null) ?? "UN",
    price: Number(p.price ?? p.salePrice ?? p.unitPrice ?? 0),
    stock: Number(p.stock ?? p.stockQuantity ?? 0),
    stockMin: p.stockMin != null ? Number(p.stockMin) : null,
    ncm: (p.ncm as string | null) ?? null,
    cfop: (p.cfop as string | null) ?? null,
  }));
}

export async function checkoutPdv(
  payload: PdvCheckoutPayload,
  companyId?: string,
): Promise<PdvCheckoutResponse> {
  const cid = requireCompanyId(companyId);
  const res = await apiFetch<Record<string, unknown>>(`/companies/${cid}/pdv/checkout`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const root =
    res.data && typeof res.data === "object" && !Array.isArray(res.data)
      ? (res.data as Record<string, unknown>)
      : res;

  const rawSale =
    (root.sale as Record<string, unknown> | undefined) ??
    (res.sale as Record<string, unknown> | undefined) ??
    root;

  const sale = normalizeSale(rawSale);

  const rawNfce = (root.nfce ?? res.nfce) as Record<string, unknown> | null | undefined;
  const nfce: PdvNfceSummary | null = rawNfce
    ? {
        id: (rawNfce.id as string | null) ?? sale.nfceDocumentId ?? null,
        number: (rawNfce.number as string | number | null) ?? sale.nfceNumber ?? null,
        series: (rawNfce.series as string | number | null) ?? "1",
        model: (rawNfce.model as string | null) ?? "65",
        key: (rawNfce.key as string | null) ?? (rawNfce.accessKey as string | null) ?? sale.nfceKey ?? null,
        protocol: (rawNfce.protocol as string | null) ?? sale.nfceProtocol ?? null,
        status: (rawNfce.status as string | null) ?? "AUTHORIZED",
      }
    : sale.nfceNumber || sale.nfceKey || sale.nfceProtocol
      ? {
          id: sale.nfceDocumentId ?? null,
          number: sale.nfceNumber ?? null,
          series: "1",
          model: "65",
          key: sale.nfceKey ?? null,
          protocol: sale.nfceProtocol ?? null,
          status: "AUTHORIZED",
        }
      : null;

  const rawRec = (root.receivable ?? res.receivable) as Record<string, unknown> | null | undefined;
  const receivable: PdvReceivableSummary | null = rawRec
    ? {
        id: (rawRec.id as string | null) ?? sale.receivableId ?? null,
        status: (rawRec.status as string | null) ?? sale.receivableStatus ?? "OPEN",
        amount: rawRec.amount != null ? Number(rawRec.amount) : sale.totalAmount,
        paidAmount: rawRec.paidAmount != null ? Number(rawRec.paidAmount) : undefined,
        dueDate: (rawRec.dueDate as string | null) ?? null,
      }
    : sale.receivableId
      ? {
          id: sale.receivableId,
          status:
            sale.receivableStatus ??
            (sale.paymentMethod === "BOLETO" ? "OPEN" : "SETTLED"),
          amount: sale.totalAmount,
        }
      : null;

  const rawPix = (root.pix ?? res.pix) as Record<string, unknown> | null | undefined;
  const pixCopyPaste =
    (typeof root.pixCopyPaste === "string" ? root.pixCopyPaste : null) ??
    (typeof res.pixCopyPaste === "string" ? res.pixCopyPaste : null) ??
    (typeof rawPix?.copyPaste === "string" ? rawPix.copyPaste : null) ??
    (typeof rawPix?.qrCodeText === "string" ? rawPix.qrCodeText : null) ??
    sale.pixCopyPaste ??
    null;

  const session = normalizeSession(
    (root.session as Record<string, unknown> | undefined) ??
      (res.session as Record<string, unknown> | undefined) ??
      null,
  );

  return {
    sale,
    nfce,
    receivable,
    pixCopyPaste,
    session,
    message:
      typeof root.message === "string"
        ? root.message
        : typeof res.message === "string"
          ? res.message
          : undefined,
  };
}

export function extractInsufficientStockItems(details: unknown): PdvInsufficientStockItem[] {
  const list = Array.isArray(details)
    ? details
    : details && typeof details === "object" && Array.isArray((details as { items?: unknown }).items)
      ? ((details as { items: unknown[] }).items)
      : [];

  return list
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry) => ({
      productId: entry.productId ? String(entry.productId) : undefined,
      name: String(entry.name ?? entry.productName ?? entry.description ?? "Produto"),
      code: (entry.code as string | null) ?? null,
      requested: Number(entry.requested ?? entry.quantity ?? entry.required ?? 0),
      available: Number(entry.available ?? entry.stock ?? entry.currentStock ?? 0),
    }));
}
