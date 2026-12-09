import { apiFetch, getCompanyId } from "@/lib/api";

export type ReceivableStatus =
  | "OPEN"
  | "PARTIAL"
  | "SETTLED"
  | "PAID"
  | "OVERDUE"
  | "CANCELED"
  | string;

export type PayableStatus = "OPEN" | "PAID" | "OVERDUE" | "CANCELED" | string;

export type PayableCategory =
  | "Frete"
  | "Imposto"
  | "Fornecedor"
  | "Aluguel"
  | "Salário"
  | "Outros"
  | string;

export const PAYABLE_CATEGORIES = [
  "Frete",
  "Imposto",
  "Fornecedor",
  "Aluguel",
  "Salário",
  "Outros",
] as const;

export const PAYMENT_METHODS = [
  { value: "PIX", label: "PIX" },
  { value: "BOLETO", label: "Boleto Bancário" },
  { value: "TED", label: "Transferência / TED" },
  { value: "DINHEIRO", label: "Dinheiro" },
  { value: "CARTAO_CREDITO", label: "Cartão de Crédito" },
  { value: "CARTAO_DEBITO", label: "Cartão de Débito" },
  { value: "CHEQUE", label: "Cheque" },
] as const;

export type LinkedBoletoSummary = {
  id: string;
  status: string;
  amount?: number;
  dueDate?: string;
  digitableLine?: string | null;
  pixCopyPaste?: string | null;
  nossoNumero?: string | null;
  installmentNumber?: number;
  totalInstallments?: number;
  paidAt?: string | null;
  settledAt?: string | null;
};

export type ReceivableRecord = {
  id: string;
  companyId: string;
  boletoId?: string | null;
  nfeDocumentId?: string | null;
  nfeNumber?: string | null;
  nfeKey?: string | null;
  cteEntryId?: string | null;
  cteNumber?: string | null;
  cteKey?: string | null;
  orderId?: string | null;
  clientId?: string | null;
  clientName: string;
  description: string;
  amount: number;
  paidAmount?: number;
  remainingAmount?: number;
  dueDate: string;
  status: ReceivableStatus;
  source?: string;
  paymentMethod?: string | null;
  bankAccount?: string | null;
  receiptUrl?: string | null;
  settledAt?: string | null;
  settlementMethod?: string | null;
  settledViaWebhook?: boolean;
  canceledAt?: string | null;
  cancelReason?: string | null;
  createdAt: string;
  updatedAt: string;
  boleto?: LinkedBoletoSummary | null;
};

export type PayableRecord = {
  id: string;
  companyId: string;
  nfeEntryId?: string | null;
  nfeNumber?: string | null;
  cteEntryId?: string | null;
  cteNumber?: string | null;
  cteKey?: string | null;
  supplierId?: string | null;
  supplierName?: string | null;
  supplierCnpj?: string | null;
  description?: string | null;
  category?: PayableCategory | null;
  costCenter?: string | null;
  installmentNumber?: string;
  dueDate: string;
  amount: number;
  paymentMethod?: string | null;
  bankAccount?: string | null;
  receiptUrl?: string | null;
  notes?: string | null;
  status: PayableStatus;
  source?: string;
  paidAt?: string | null;
  canceledAt?: string | null;
  cancelReason?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ListReceivablesParams = {
  status?: string;
  q?: string;
  search?: string;
  nfeDocumentId?: string;
  cteEntryId?: string;
  clientId?: string;
  month?: string;
};

export type CreateReceivablePayload = {
  clientId?: string;
  clientName: string;
  description: string;
  amount: number;
  dueDate: string;
  nfeDocumentId?: string;
  nfeNumber?: string;
  cteEntryId?: string;
  cteNumber?: string;
  source?: string;
  paymentMethod?: string;
};

export type UpdateReceivablePayload = Partial<CreateReceivablePayload> & {
  status?: ReceivableStatus;
  bankAccount?: string;
  receiptUrl?: string;
};

export type SettleReceivablePayload = {
  paidAt?: string;
  settledAt?: string;
  amount?: number;
  paidAmount?: number;
  paymentMethod: string;
  settlementMethod?: string;
  bankAccount?: string;
  receiptUrl?: string;
};

export type GenerateBoletoFromReceivablePayload = {
  dueDate?: string;
  amount?: number;
  instructions?: string;
  clientDocument?: string;
  clientEmail?: string;
};

export type ListPayablesParams = {
  status?: string;
  category?: string;
  q?: string;
  search?: string;
  cteEntryId?: string;
  nfeEntryId?: string;
  supplierId?: string;
  month?: string;
};

export type CreatePayablePayload = {
  supplierId?: string;
  supplierName: string;
  supplierCnpj?: string;
  description?: string;
  amount: number;
  dueDate: string;
  category?: PayableCategory;
  costCenter?: string;
  installmentNumber?: string;
  notes?: string;
  source?: string;
};

export type PayPayablePayload = {
  paidAt: string;
  paymentMethod: string;
  bankAccount?: string;
  receiptUrl?: string;
};

export type CashFlowEntry = {
  id: string;
  date: string;
  type: "IN" | "OUT" | "INCOME" | "EXPENSE" | string;
  description: string;
  counterparty?: string | null;
  category?: string | null;
  source?: string | null;
  paymentMethod?: string | null;
  amount: number;
};

export type CashFlowDailyBucket = {
  date: string;
  day?: number;
  inflows: number;
  outflows: number;
  net?: number;
};

export type CashFlowResponse = {
  month: string;
  totalInflows: number;
  receivablesInflows?: number;
  nfceCashInflows?: number;
  totalOutflows: number;
  netBalance: number;
  daily: CashFlowDailyBucket[];
  entries: CashFlowEntry[];
};

export type DreExpenseCategory = {
  category: string;
  amount: number;
  count?: number;
  percentage?: number;
};

export type DreResponse = {
  month: string;
  grossRevenue: number;
  nfeRevenue?: number;
  cteRevenue?: number;
  otherRevenue?: number;
  taxDeductions?: number;
  netRevenue?: number;
  totalExpenses: number;
  expensesByCategory: DreExpenseCategory[];
  netResult: number;
  marginPercent: number;
};

export type FinanceSummaryResponse = {
  receivablesDueTodayCount: number;
  receivablesDueTodayAmount: number;
  receivablesOverdueCount: number;
  receivablesOverdueAmount: number;
  receivablesOpenTotal: number;
  payablesDueTodayCount: number;
  payablesDueTodayAmount: number;
  payablesOverdueCount: number;
  payablesOverdueAmount: number;
  payablesOpenTotal: number;
  boletosDueSoonCount: number;
  boletosDueSoonAmount: number;
  boletosSettledTodayCount: number;
  boletosSettledTodayAmount: number;
  monthInflows: number;
  monthOutflows: number;
  monthBalance: number;
};

function requireCompanyId(): string {
  const cid = getCompanyId();
  if (!cid) throw new Error("Selecione uma empresa.");
  return cid;
}

function normalizeListResponse<T>(res: unknown): { data: T[]; summary?: Record<string, unknown> } {
  if (Array.isArray(res)) return { data: res as T[] };
  if (res && typeof res === "object" && "data" in res) {
    const obj = res as { data?: unknown; summary?: Record<string, unknown> };
    return {
      data: Array.isArray(obj.data) ? (obj.data as T[]) : [],
      summary: obj.summary,
    };
  }
  return { data: [] };
}

export async function listReceivables(params?: ListReceivablesParams) {
  const cid = requireCompanyId();
  const qs = new URLSearchParams();
  if (params?.status && params.status !== "ALL") qs.set("status", params.status);
  if (params?.q) qs.set("q", params.q);
  if (params?.search) qs.set("search", params.search);
  if (params?.nfeDocumentId) qs.set("nfeDocumentId", params.nfeDocumentId);
  if (params?.cteEntryId) qs.set("cteEntryId", params.cteEntryId);
  if (params?.clientId) qs.set("clientId", params.clientId);
  if (params?.month) qs.set("month", params.month);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await apiFetch<unknown>(`/companies/${cid}/receivables${suffix}`);
  return normalizeListResponse<ReceivableRecord>(res);
}

export async function createReceivable(payload: CreateReceivablePayload) {
  const cid = requireCompanyId();
  return apiFetch<ReceivableRecord>(`/companies/${cid}/receivables`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateReceivable(id: string, payload: UpdateReceivablePayload) {
  const cid = requireCompanyId();
  return apiFetch<ReceivableRecord>(`/companies/${cid}/receivables/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function settleReceivable(id: string, payload: SettleReceivablePayload) {
  const cid = requireCompanyId();
  return apiFetch<ReceivableRecord>(`/companies/${cid}/receivables/${id}/settle`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function cancelReceivable(id: string, reason?: string) {
  const cid = requireCompanyId();
  return apiFetch<ReceivableRecord>(`/companies/${cid}/receivables/${id}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function generateBoletoFromReceivable(
  id: string,
  payload?: GenerateBoletoFromReceivablePayload,
) {
  const cid = requireCompanyId();
  return apiFetch<{ boleto?: LinkedBoletoSummary; receivable?: ReceivableRecord } & Record<string, unknown>>(
    `/companies/${cid}/receivables/${id}/generate-boleto`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export async function listPayables(params?: ListPayablesParams) {
  const cid = requireCompanyId();
  const qs = new URLSearchParams();
  if (params?.status && params.status !== "ALL") qs.set("status", params.status);
  if (params?.category && params.category !== "ALL") qs.set("category", params.category);
  if (params?.q) qs.set("q", params.q);
  if (params?.search) qs.set("search", params.search);
  if (params?.cteEntryId) qs.set("cteEntryId", params.cteEntryId);
  if (params?.nfeEntryId) qs.set("nfeEntryId", params.nfeEntryId);
  if (params?.supplierId) qs.set("supplierId", params.supplierId);
  if (params?.month) qs.set("month", params.month);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await apiFetch<unknown>(`/companies/${cid}/payables${suffix}`);
  return normalizeListResponse<PayableRecord>(res);
}

export async function createPayable(payload: CreatePayablePayload) {
  const cid = requireCompanyId();
  return apiFetch<PayableRecord>(`/companies/${cid}/payables`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function payPayable(id: string, payload: PayPayablePayload) {
  const cid = requireCompanyId();
  return apiFetch<PayableRecord>(`/companies/${cid}/payables/${id}/pay`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function cancelPayable(id: string, reason?: string) {
  const cid = requireCompanyId();
  return apiFetch<PayableRecord>(`/companies/${cid}/payables/${id}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function getCashFlow(month?: string): Promise<CashFlowResponse> {
  const cid = requireCompanyId();
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  const raw = await apiFetch<Record<string, unknown>>(`/companies/${cid}/finance/cash-flow${qs}`);
  const summary = (raw.summary as Record<string, unknown> | undefined) ?? raw;
  const totalInflows = Number(
    raw.totalInflows ?? summary.totalInflows ?? summary.inflows ?? summary.totalReceived ?? 0,
  );
  const totalOutflows = Number(
    raw.totalOutflows ?? summary.totalOutflows ?? summary.outflows ?? summary.totalPaid ?? 0,
  );
  const netBalance = Number(
    raw.netBalance ?? summary.netBalance ?? summary.balance ?? totalInflows - totalOutflows,
  );
  const dailyRaw = (Array.isArray(raw.daily) ? raw.daily : Array.isArray(raw.byDay) ? raw.byDay : []) as Array<
    Record<string, unknown>
  >;
  const daily: CashFlowDailyBucket[] = dailyRaw.map((d) => ({
    date: String(d.date ?? ""),
    day: d.day != null ? Number(d.day) : undefined,
    inflows: Number(d.inflows ?? d.in ?? d.income ?? 0),
    outflows: Number(d.outflows ?? d.out ?? d.expense ?? 0),
    net: d.net != null ? Number(d.net) : Number(d.inflows ?? d.in ?? 0) - Number(d.outflows ?? d.out ?? 0),
  }));
  const entriesRaw = (
    Array.isArray(raw.entries)
      ? raw.entries
      : Array.isArray(raw.transactions)
        ? raw.transactions
        : Array.isArray(raw.items)
          ? raw.items
          : []
  ) as Array<Record<string, unknown>>;
  const entries: CashFlowEntry[] = entriesRaw.map((e, idx) => ({
    id: String(e.id ?? `entry-${idx}`),
    date: String(e.date ?? e.paidAt ?? e.settledAt ?? e.createdAt ?? ""),
    type: String(e.type ?? "IN"),
    description: String(e.description ?? "Lançamento"),
    counterparty: (e.counterparty ?? e.clientName ?? e.supplierName ?? null) as string | null,
    category: (e.category ?? null) as string | null,
    source: (e.source ?? null) as string | null,
    paymentMethod: (e.paymentMethod ?? e.settlementMethod ?? null) as string | null,
    amount: Number(e.amount ?? 0),
  }));

  return {
    month: String(raw.month ?? month ?? ""),
    totalInflows,
    receivablesInflows:
      raw.receivablesInflows != null ? Number(raw.receivablesInflows) : undefined,
    nfceCashInflows: raw.nfceCashInflows != null ? Number(raw.nfceCashInflows) : undefined,
    totalOutflows,
    netBalance,
    daily,
    entries,
  };
}

export async function getDre(month?: string): Promise<DreResponse> {
  const cid = requireCompanyId();
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  const raw = await apiFetch<Record<string, unknown>>(`/companies/${cid}/finance/dre${qs}`);
  const revenue = (raw.revenue as Record<string, unknown> | undefined) ?? raw;
  const expenses = (raw.expenses as Record<string, unknown> | undefined) ?? raw;

  const grossRevenue = Number(
    raw.grossRevenue ?? revenue.grossRevenue ?? revenue.total ?? 0,
  );
  const totalExpenses = Number(
    raw.totalExpenses ?? expenses.totalExpenses ?? expenses.operatingExpenses ?? expenses.total ?? 0,
  );
  const netResult = Number(
    raw.netResult ?? raw.operatingResult ?? raw.result ?? grossRevenue - totalExpenses,
  );
  const marginPercent =
    raw.marginPercent != null
      ? Number(raw.marginPercent)
      : grossRevenue > 0
        ? (netResult / grossRevenue) * 100
        : 0;

  const rawByCat = Array.isArray(raw.expensesByCategory)
    ? raw.expensesByCategory
    : Array.isArray(expenses.byCategory)
      ? expenses.byCategory
      : [];

  const expensesByCategory: DreExpenseCategory[] = (rawByCat as Array<Record<string, unknown>>).map(
    (item) => {
      const amount = Number(item.amount ?? item.total ?? 0);
      return {
        category: String(item.category ?? "Outros"),
        amount,
        count: item.count != null ? Number(item.count) : undefined,
        percentage:
          item.percentage != null
            ? Number(item.percentage)
            : totalExpenses > 0
              ? (amount / totalExpenses) * 100
              : 0,
      };
    },
  );

  return {
    month: String(raw.month ?? month ?? ""),
    grossRevenue,
    nfeRevenue:
      raw.nfeRevenue != null
        ? Number(raw.nfeRevenue)
        : revenue.nfe != null
          ? Number(revenue.nfe)
          : undefined,
    cteRevenue:
      raw.cteRevenue != null
        ? Number(raw.cteRevenue)
        : revenue.cte != null
          ? Number(revenue.cte)
          : undefined,
    otherRevenue:
      raw.otherRevenue != null
        ? Number(raw.otherRevenue)
        : revenue.other != null
          ? Number(revenue.other)
          : undefined,
    taxDeductions: raw.taxDeductions != null ? Number(raw.taxDeductions) : undefined,
    netRevenue: raw.netRevenue != null ? Number(raw.netRevenue) : undefined,
    totalExpenses,
    expensesByCategory,
    netResult,
    marginPercent,
  };
}

export async function getFinanceSummary(): Promise<FinanceSummaryResponse> {
  const cid = requireCompanyId();
  const raw = await apiFetch<Record<string, unknown>>(`/companies/${cid}/finance/summary`);
  const rec = (raw.receivables as Record<string, unknown> | undefined) ?? {};
  const pay = (raw.payables as Record<string, unknown> | undefined) ?? {};
  const bol = (raw.boletos as Record<string, unknown> | undefined) ?? {};
  const month = (raw.month as Record<string, unknown> | undefined) ?? {};

  return {
    receivablesDueTodayCount: Number(raw.receivablesDueTodayCount ?? rec.dueTodayCount ?? 0),
    receivablesDueTodayAmount: Number(raw.receivablesDueTodayAmount ?? rec.dueTodayAmount ?? 0),
    receivablesOverdueCount: Number(raw.receivablesOverdueCount ?? rec.overdueCount ?? 0),
    receivablesOverdueAmount: Number(raw.receivablesOverdueAmount ?? rec.overdueAmount ?? 0),
    receivablesOpenTotal: Number(raw.receivablesOpenTotal ?? rec.openAmount ?? rec.openTotal ?? 0),
    payablesDueTodayCount: Number(raw.payablesDueTodayCount ?? pay.dueTodayCount ?? 0),
    payablesDueTodayAmount: Number(raw.payablesDueTodayAmount ?? pay.dueTodayAmount ?? 0),
    payablesOverdueCount: Number(raw.payablesOverdueCount ?? pay.overdueCount ?? 0),
    payablesOverdueAmount: Number(raw.payablesOverdueAmount ?? pay.overdueAmount ?? 0),
    payablesOpenTotal: Number(raw.payablesOpenTotal ?? pay.openAmount ?? pay.openTotal ?? 0),
    boletosDueSoonCount: Number(raw.boletosDueSoonCount ?? bol.dueSoonCount ?? 0),
    boletosDueSoonAmount: Number(raw.boletosDueSoonAmount ?? bol.dueSoonAmount ?? 0),
    boletosSettledTodayCount: Number(raw.boletosSettledTodayCount ?? bol.settledTodayCount ?? 0),
    boletosSettledTodayAmount: Number(raw.boletosSettledTodayAmount ?? bol.settledTodayAmount ?? 0),
    monthInflows: Number(raw.monthInflows ?? month.inflows ?? 0),
    monthOutflows: Number(raw.monthOutflows ?? month.outflows ?? 0),
    monthBalance: Number(
      raw.monthBalance ??
        month.balance ??
        Number(raw.monthInflows ?? month.inflows ?? 0) -
          Number(raw.monthOutflows ?? month.outflows ?? 0),
    ),
  };
}
