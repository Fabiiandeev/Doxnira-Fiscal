import { apiFetch, getCompanyId } from "@/lib/api";
import { generateNfeBoletoMock } from "@/lib/services/nfe-service";

export type BoletoStatus =
  | "AGUARDANDO_EMISSAO"
  | "AGUARDANDO_REGISTRO"
  | "REGISTRADO"
  | "EMITIDO"
  | "ENVIADO"
  | "VISUALIZADO"
  | "VENCIDO"
  | "PAGO"
  | "LIQUIDADO"
  | "CANCELADO"
  | "FALHA_NA_EMISSAO";

export type BoletoEventRecord = {
  id: string;
  boletoId: string;
  companyId: string;
  eventType: string;
  description: string;
  actor?: string | null;
  channel?: string | null;
  reason?: string | null;
  metadata?: unknown;
  createdAt: string;
};

export type BoletoReceivable = {
  id: string;
  companyId: string;
  boletoId?: string | null;
  nfeDocumentId?: string | null;
  orderId?: string | null;
  clientId?: string | null;
  clientName: string;
  description: string;
  amount: number;
  dueDate: string;
  status: "OPEN" | "PAID" | "SETTLED" | "CANCELED" | string;
  settledAt?: string | null;
  settlementMethod?: string | null;
  createdAt: string;
  updatedAt: string;
  boleto?: BoletoRecord | null;
};

export type BoletoRecord = {
  id: string;
  companyId: string;
  providerId?: string | null;
  nfeDocumentId?: string | null;
  nfeNumber?: string | null;
  cteEntryId?: string | null;
  cteNumber?: string | null;
  orderId?: string | null;
  clientId?: string | null;
  clientName: string;
  clientDocument?: string | null;
  clientEmail?: string | null;
  amount: number;
  dueDate: string;
  issuedAt: string;
  barcode?: string | null;
  digitableLine?: string | null;
  pixCopyPaste?: string | null;
  pdfUrl?: string | null;
  status: BoletoStatus;
  sentAt?: string | null;
  sentChannel?: string | null;
  paidAt?: string | null;
  paidAmount?: number | null;
  settledAt?: string | null;
  settlementMethod?: string | null;
  cancelReason?: string | null;
  canceledBy?: string | null;
  failureReason?: string | null;
  interestRate?: number | null;
  fineRate?: number | null;
  instructions?: string | null;
  installmentNumber: number;
  totalInstallments: number;
  nossoNumero?: string | null;
  nossoNumeroDv?: string | null;
  cnabLayout?: string | null;
  remessaNumber?: number | null;
  bankCode?: string | null;
  bankProtocol?: string | null;
  bankAuthorizedAt?: string | null;
  bankRejectionReason?: string | null;
  createdAt: string;
  updatedAt: string;
  events?: BoletoEventRecord[];
  receivable?: BoletoReceivable | null;
};

export type BoletoSummary = {
  total: number;
  settledTodayCount: number;
  settledTodayAmount: number;
  overdueCount: number;
  overdueAmount: number;
  toReceiveCount: number;
  toReceiveAmount: number;
};

export type WebhookLogRecord = {
  id: string;
  companyId?: string | null;
  provider: string;
  eventId: string;
  eventType: string;
  boletoId?: string | null;
  payload: unknown;
  signatureValid: boolean;
  status: "PROCESSED" | "DUPLICATE" | "FAILED" | string;
  errorMessage?: string | null;
  createdAt: string;
};

export type IssueBoletoPayload = {
  nfeDocumentId?: string | null;
  nfeNumber?: string | null;
  cteEntryId?: string | null;
  cteNumber?: string | null;
  orderId?: string | null;
  clientId?: string | null;
  clientName: string;
  clientDocument?: string | null;
  clientEmail?: string | null;
  amount: number;
  dueDate: string;
  installments?: number;
  intervalDays?: number;
  interestRate?: number | null;
  fineRate?: number | null;
  instructions?: string | null;
};

function getActiveCompanyId() {
  const companyId = getCompanyId();
  if (!companyId) throw new Error("Selecione uma empresa.");
  return companyId;
}

export async function listBoletos(filters: {
  status?: string;
  q?: string;
  from?: string;
  to?: string;
  nfeDocumentId?: string;
} = {}): Promise<{ data: BoletoRecord[]; summary: BoletoSummary }> {
  const companyId = getActiveCompanyId();
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.q) params.set("q", filters.q);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.nfeDocumentId) params.set("nfeDocumentId", filters.nfeDocumentId);
  const qs = params.toString();
  return apiFetch(`/companies/${companyId}/boletos${qs ? `?${qs}` : ""}`);
}

export async function issueBoletos(payload: IssueBoletoPayload): Promise<{
  boleto: BoletoRecord;
  data: BoletoRecord[];
  count: number;
}> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getBoletoDetail(boletoId: string): Promise<{ data: BoletoRecord }> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos/${boletoId}`);
}

export async function getBoletoPdfHtml(boletoId: string): Promise<{
  data: { html: string; fileName: string; mimeType: string; boletoId: string };
}> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos/${boletoId}/pdf?format=json`);
}

export async function openBoletoPdf(boletoId: string): Promise<void> {
  const res = await getBoletoPdfHtml(boletoId);
  const blob = new Blob([res.data.html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (!win) {
    const link = document.createElement("a");
    link.href = url;
    link.download = res.data.fileName;
    link.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function resendBoleto(
  boletoId: string,
  payload: { email?: string; channel?: string } = {},
): Promise<{ data: BoletoRecord; message?: string }> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos/${boletoId}/resend`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function cancelBoleto(
  boletoId: string,
  reason: string,
): Promise<{ data: BoletoRecord; message?: string }> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos/${boletoId}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function manualSettleBoleto(
  boletoId: string,
  payload: {
    paidAt: string;
    amount: number;
    paymentMethod: string;
    reason: string;
    actor?: string;
  },
): Promise<{ data: BoletoRecord; message?: string }> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos/${boletoId}/manual-settle`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function simulateBoletoWebhook(
  boletoId: string,
  eventType: "boleto_pago" | "boleto_liquidado" | string,
): Promise<{
  ok: boolean;
  duplicate: boolean;
  eventId: string;
  eventType: string;
  boleto?: BoletoRecord;
}> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos/${boletoId}/simulate-webhook`, {
    method: "POST",
    body: JSON.stringify({ eventType }),
  });
}

export async function listBoletoWebhookLogs(filters: {
  boletoId?: string;
  eventType?: string;
  status?: string;
} = {}): Promise<{ data: WebhookLogRecord[] }> {
  const companyId = getActiveCompanyId();
  const params = new URLSearchParams();
  if (filters.boletoId) params.set("boletoId", filters.boletoId);
  if (filters.eventType) params.set("eventType", filters.eventType);
  if (filters.status) params.set("status", filters.status);
  const qs = params.toString();
  return apiFetch(`/companies/${companyId}/boletos/webhook-logs${qs ? `?${qs}` : ""}`);
}

export async function listReceivables(filters: {
  status?: string;
  nfeDocumentId?: string;
} = {}): Promise<{
  data: BoletoReceivable[];
  summary: {
    total: number;
    openCount: number;
    openAmount: number;
    settledCount: number;
    settledAmount: number;
    canceledCount: number;
  };
}> {
  const companyId = getActiveCompanyId();
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.nfeDocumentId) params.set("nfeDocumentId", filters.nfeDocumentId);
  const qs = params.toString();
  return apiFetch(`/companies/${companyId}/receivables${qs ? `?${qs}` : ""}`);
}

export type BankCnabCatalogItem = {
  code: string;
  name: string;
  allowedLayouts: string[];
  defaultLayout: string;
  defaultWallet: string;
};

export type BoletoBankConfig = {
  id: string | null;
  companyId: string;
  bankCode: string;
  bankName: string;
  cnabLayout: string;
  agency: string;
  account: string;
  accountDv?: string | null;
  wallet: string;
  agreement?: string | null;
  beneficiaryCode?: string | null;
  nextNossoNumero: number;
  nextRemessaNumber: number;
  configured?: boolean;
};

export type CnabBatchRecord = {
  id: string;
  companyId: string;
  direction: "REMESSA" | "RETORNO" | string;
  layout: string;
  bankCode: string;
  sequenceNumber: number;
  fileName: string;
  boletosCount: number;
  processedSummary?: Record<string, unknown> | null;
  createdAt: string;
};

export async function getBoletoBankConfig(): Promise<{
  data: BoletoBankConfig;
  catalog: BankCnabCatalogItem[];
}> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos/bank-config`);
}

export async function saveBoletoBankConfig(payload: {
  bankCode: string;
  cnabLayout: string;
  agency: string;
  account: string;
  accountDv?: string | null;
  wallet: string;
  agreement?: string | null;
  beneficiaryCode?: string | null;
  nextNossoNumero?: number;
  nextRemessaNumber?: number;
}): Promise<{
  data: BoletoBankConfig;
  catalog: BankCnabCatalogItem[];
  message?: string;
}> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos/bank-config`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function generateCnabRemessa(payload: {
  bankCode?: string;
  layout?: string;
  boletoIds?: string[];
} = {}): Promise<{
  batch: CnabBatchRecord;
  fileName: string;
  layout: string;
  bankCode: string;
  sequenceNumber: number;
  boletosCount: number;
  lineLength: number;
  linesCount: number;
  content: string;
  message?: string;
}> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos/cnab/remessa`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function processCnabRetorno(payload: {
  fileName?: string;
  content?: string;
  generateSample?: boolean;
  occurrenceCode?: string;
}): Promise<{
  batch: CnabBatchRecord;
  summary: {
    layout: string;
    bankCode: string;
    sequenceNumber: number;
    totalOccurrences: number;
    authorizedCount: number;
    rejectedCount: number;
    settledCount: number;
    canceledCount: number;
    unmatchedCount: number;
  };
  message?: string;
}> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/boletos/cnab/retorno`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function listCnabBatches(direction?: string): Promise<{ data: CnabBatchRecord[] }> {
  const companyId = getActiveCompanyId();
  const qs = direction ? `?direction=${encodeURIComponent(direction)}` : "";
  return apiFetch(`/companies/${companyId}/boletos/cnab/batches${qs}`);
}

export const nfeBoletoService = {
  generateMock: generateNfeBoletoMock,
  listBoletos,
  issueBoletos,
  getBoletoDetail,
  getBoletoPdfHtml,
  openBoletoPdf,
  resendBoleto,
  cancelBoleto,
  manualSettleBoleto,
  simulateBoletoWebhook,
  listBoletoWebhookLogs,
  listReceivables,
  getBoletoBankConfig,
  saveBoletoBankConfig,
  generateCnabRemessa,
  processCnabRetorno,
  listCnabBatches,
};
