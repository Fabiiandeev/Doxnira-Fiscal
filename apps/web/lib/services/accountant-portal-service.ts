import { apiFetch, getToken } from "@/lib/api";

export type AccountantPortalPermissions = {
  viewFiscal: boolean;
  downloadXml: boolean;
  viewFinance: boolean;
  viewStock: boolean;
  viewClients: boolean;
  viewSped: boolean;
  viewDocuments: boolean;
};

export const ACCOUNTANT_PERMISSION_LABELS: Array<{
  key: keyof AccountantPortalPermissions;
  label: string;
  description: string;
}> = [
  {
    key: "viewFiscal",
    label: "Visualizar Fiscal",
    description: "Permite consultar NF-e, NFC-e, CT-e, MDF-e e resumos fiscais.",
  },
  {
    key: "downloadXml",
    label: "Baixar XMLs",
    description: "Permite download individual e em lote (ZIP) de XMLs fiscais.",
  },
  {
    key: "viewFinance",
    label: "Financeiro (Somente Leitura)",
    description: "Permite visualizar Contas a Receber, Boletos, Fluxo de Caixa e DRE sem edição.",
  },
  {
    key: "viewStock",
    label: "Visualizar Estoque",
    description: "Permite consultar movimentações e saldos de estoque.",
  },
  {
    key: "viewClients",
    label: "Visualizar Clientes",
    description: "Permite consultar cadastro de clientes e fornecedores.",
  },
  {
    key: "viewSped",
    label: "SPED e Obrigações",
    description: "Permite gerar SPED, SINTEGRA e controlar o fechamento mensal.",
  },
  {
    key: "viewDocuments",
    label: "Documentos e Certificado",
    description: "Permite ver validade do certificado digital (sem senha) e solicitações.",
  },
];

export const DEFAULT_PORTAL_PERMISSIONS: AccountantPortalPermissions = {
  viewFiscal: true,
  downloadXml: true,
  viewFinance: false,
  viewStock: false,
  viewClients: false,
  viewSped: true,
  viewDocuments: true,
};

export type AccountantOfficeSummary = {
  id: string;
  name: string;
  cnpj: string;
  crc?: string | null;
  responsibleName?: string | null;
  email?: string | null;
  phone?: string | null;
};

export type AccountantLinkItem = {
  id: string;
  kind: "LINK";
  companyId: string;
  officeId: string;
  status: "ACTIVE" | "INACTIVE" | "PENDING" | "REVOKED";
  permissions: AccountantPortalPermissions;
  linkedAt: string;
  expiresAt?: string | null;
  revokedAt?: string | null;
  office: AccountantOfficeSummary;
};

export type AccountantInvitationItem = {
  id: string;
  kind: "INVITATION";
  companyId: string;
  officeId?: string | null;
  officeName: string;
  officeCnpj: string;
  email: string;
  token: string;
  status: "PENDING" | "ACCEPTED" | "REVOKED";
  permissions: AccountantPortalPermissions;
  acceptedAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
  acceptEndpoint?: string;
};

export type AccountantMonthlyChecklist = {
  id: string | null;
  companyId?: string;
  periodYear?: number;
  periodMonth?: number;
  spedGenerated: boolean;
  dasChecked: boolean;
  payrollSent: boolean;
  docsReceived: boolean;
  monthClosed: boolean;
  updatedBy?: { id: string; name: string; email: string } | null;
  updatedAt: string | null;
};

export type AccountantDashboardCompany = {
  linkId: string;
  office: { id: string; name: string; cnpj: string };
  company: {
    id: string;
    legalName: string;
    tradeName: string | null;
    cnpj: string;
    uf: string | null;
    city: string | null;
    taxRegime: string;
    status: string;
    lastSyncAt: string | null;
  };
  movementStatus: "ACTIVE" | "NO_MOVEMENT";
  monthlyDocsCount: number;
  rejectedDocsCount: number;
  openAlertsCount: number;
  certificateStatus: "VALID" | "EXPIRING_SOON" | "EXPIRED" | "MISSING";
  certificateValidUntil: string | null;
  permissions: AccountantPortalPermissions;
  checklist: AccountantMonthlyChecklist;
};

export type AccountantDashboardAlert = {
  type: string;
  severity: "critical" | "high" | "medium" | "low";
  companyId: string;
  companyName: string;
  message: string;
};

export type AccountantDownloadLogItem = {
  id: string;
  companyId: string;
  companyName?: string;
  officeId?: string;
  userId?: string;
  userName: string;
  resourceType: string;
  fileName: string;
  ipAddress?: string | null;
  createdAt: string;
};

export type AccountantDashboardResponse = {
  period: { periodYear: number; periodMonth: number };
  offices: AccountantOfficeSummary[];
  kpis: {
    totalCompanies: number;
    activeCompanies: number;
    noMovementCompanies: number;
    monthlyDocuments: number;
    alertsCount: number;
    closedMonthsCount: number;
  };
  alerts: AccountantDashboardAlert[];
  recentDownloads: AccountantDownloadLogItem[];
  companies: AccountantDashboardCompany[];
};

export type AccountantFinanceReadonlyResponse = {
  readOnly: true;
  period: { periodYear: number; periodMonth: number };
  receivables: Array<{
    id: string;
    clientName: string;
    description: string;
    amount: number;
    dueDate: string;
    status: string;
    settledAt: string | null;
    settlementMethod: string | null;
    boletoId: string | null;
    nfeDocumentId?: string | null;
    nfeNumber?: string | null;
    cteEntryId?: string | null;
    cteNumber?: string | null;
    boletoStatus?: string | null;
  }>;
  payables?: Array<{
    id: string;
    supplierName: string | null;
    supplierCnpj?: string | null;
    description?: string | null;
    category?: string | null;
    cteEntryId?: string | null;
    cteNumber?: string | null;
    nfeEntryId?: string | null;
    nfeNumber?: string | null;
    dueDate: string;
    status: string;
    amount: number;
    paidAt?: string | null;
  }>;
  boletos: Array<{
    id: string;
    clientName: string;
    clientDocument: string | null;
    nfeNumber: string | null;
    amount: number;
    dueDate: string;
    status: string;
    paidAt: string | null;
    paidAmount: number | null;
    installmentNumber: number;
    totalInstallments: number;
  }>;
  boletoStatusSummary: Record<string, { count: number; totalAmount: number }>;
  cashFlow: {
    totalReceived: number;
    totalOpen: number;
    totalOverdue: number;
    totalPayablesPaid: number;
    totalPayablesOpen: number;
    netCashBalance: number;
    projectedBalance: number;
  };
  dre: {
    grossRevenue: number;
    taxDeductions: number;
    netRevenue: number;
    operatingExpenses: number;
    operatingResult: number;
  };
};

export type AccountantTaxSummaryResponse = {
  period: { periodYear: number; periodMonth: number };
  taxRegime: string;
  documentsCount: number;
  totals: {
    outboundTotal: number;
    inboundTotal: number;
    icms: number;
    icmsSt: number;
    ipi: number;
    pis: number;
    cofins: number;
    fcp: number;
    totalTaxes: number;
  };
  guides: Array<{
    code: string;
    name: string;
    dueDate: string;
    estimatedAmount: number;
    status: string;
  }>;
  closings: Array<Record<string, unknown>>;
};

export type AccountantDocumentsOverviewResponse = {
  certificates: Array<{
    id: string;
    serialNumber: string | null;
    subject: string | null;
    issuer: string | null;
    validFrom: string | null;
    validUntil: string | null;
    holderCnpj: string | null;
    validatedAt: string | null;
    status: string;
    daysRemaining: number | null;
    isExpired: boolean;
    isExpiringSoon: boolean;
  }>;
  requests: Array<{
    id: string;
    type: string;
    priority: string;
    status: string;
    description: string | null;
    responseMessage: string | null;
    createdAt: string;
  }>;
};

export type AccountantMessageItem = {
  id: string;
  companyId: string;
  officeId: string;
  senderUserId: string;
  senderRole: "CLIENT" | "ACCOUNTANT";
  body: string;
  createdAt: string;
  sender?: { id: string; name: string; email: string };
  office?: { id: string; name: string };
};

type AccountantCompanyContext = {
  companyId: string;
  officeId: string;
};

function officeHeaders(officeId: string) {
  return { "x-accountant-office-id": officeId };
}

// ============================================================================
// CLIENT SIDE (Contabilidade > Meu Contador)
// ============================================================================
export function listCompanyAccountantLinks(companyId: string) {
  return apiFetch<{ links: AccountantLinkItem[]; invitations: AccountantInvitationItem[] }>(
    `/companies/${companyId}/accountant-links/links`,
  );
}

export function inviteCompanyAccountant(
  companyId: string,
  payload: {
    officeCnpj: string;
    officeName: string;
    email: string;
    permissions: AccountantPortalPermissions;
  },
) {
  return apiFetch<AccountantInvitationItem>(`/companies/${companyId}/accountant-links/invite`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateCompanyAccountantPermissions(
  companyId: string,
  linkId: string,
  permissions: AccountantPortalPermissions,
) {
  return apiFetch<AccountantLinkItem | AccountantInvitationItem>(
    `/companies/${companyId}/accountant-links/links/${linkId}/permissions`,
    {
      method: "PATCH",
      body: JSON.stringify({ permissions }),
    },
  );
}

export function revokeCompanyAccountantLink(companyId: string, linkId: string) {
  return apiFetch<{ revoked: boolean }>(`/companies/${companyId}/accountant-links/links/${linkId}/revoke`, {
    method: "POST",
  });
}

export function listCompanyAccountantMessages(companyId: string, officeId?: string) {
  const params = new URLSearchParams();
  if (officeId) params.set("officeId", officeId);
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<{ data: AccountantMessageItem[] }>(`/companies/${companyId}/accountant-links/messages${qs}`);
}

export function sendCompanyAccountantMessage(
  companyId: string,
  payload: { body: string; officeId?: string },
) {
  return apiFetch<AccountantMessageItem>(`/companies/${companyId}/accountant-links/messages`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// INVITATION ACCEPTANCE
// ============================================================================
export function acceptAccountantInvitation(
  token: string,
  payload: {
    officeName?: string;
    officeCnpj?: string;
    crc?: string;
    responsibleName: string;
    email: string;
    password?: string;
    phone?: string;
  },
) {
  return apiFetch<Record<string, unknown>>(`/accountant/invitations/${token}/accept`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// ACCOUNTANT PORTAL (Portal do Contador)
// ============================================================================
export function getAccountantPortalDashboard(periodYear?: number, periodMonth?: number) {
  const params = new URLSearchParams();
  if (periodYear) params.set("periodYear", String(periodYear));
  if (periodMonth) params.set("periodMonth", String(periodMonth));
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<AccountantDashboardResponse>(`/accountant/dashboard${qs}`);
}

export async function downloadAccountantFiscalZip(
  input: AccountantCompanyContext & { periodYear: number; periodMonth: number; cnpj?: string },
) {
  const params = new URLSearchParams({
    periodYear: String(input.periodYear),
    periodMonth: String(input.periodMonth),
  });
  const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3333/api";
  const response = await fetch(
    `${baseUrl}/accountant/companies/${input.companyId}/fiscal-documents/download-zip?${params.toString()}`,
    {
      headers: {
        authorization: `Bearer ${getToken()}`,
        ...officeHeaders(input.officeId),
      },
    },
  );
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.message || payload.error || "Falha ao baixar lote de XMLs (ZIP).");
  }
  const blob = await response.blob();
  const fileName = `xmls-${input.cnpj || input.companyId}-${input.periodYear}-${String(input.periodMonth).padStart(2, "0")}.zip`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
  return { fileName, size: blob.size };
}

export function getAccountantFinanceReadonly(
  input: AccountantCompanyContext & { periodYear: number; periodMonth: number },
) {
  const params = new URLSearchParams({
    periodYear: String(input.periodYear),
    periodMonth: String(input.periodMonth),
  });
  return apiFetch<AccountantFinanceReadonlyResponse>(
    `/accountant/companies/${input.companyId}/finance-readonly?${params.toString()}`,
    { headers: officeHeaders(input.officeId) },
  );
}

export function getAccountantTaxSummary(
  input: AccountantCompanyContext & { periodYear: number; periodMonth: number },
) {
  const params = new URLSearchParams({
    periodYear: String(input.periodYear),
    periodMonth: String(input.periodMonth),
  });
  return apiFetch<AccountantTaxSummaryResponse>(
    `/accountant/companies/${input.companyId}/tax-summary?${params.toString()}`,
    { headers: officeHeaders(input.officeId) },
  );
}

export function getAccountantChecklist(
  input: AccountantCompanyContext & { periodYear: number; periodMonth: number },
) {
  const params = new URLSearchParams({
    periodYear: String(input.periodYear),
    periodMonth: String(input.periodMonth),
  });
  return apiFetch<AccountantMonthlyChecklist>(
    `/accountant/companies/${input.companyId}/checklist?${params.toString()}`,
    { headers: officeHeaders(input.officeId) },
  );
}

export function updateAccountantChecklist(
  input: AccountantCompanyContext & {
    periodYear: number;
    periodMonth: number;
    spedGenerated?: boolean;
    dasChecked?: boolean;
    payrollSent?: boolean;
    docsReceived?: boolean;
    monthClosed?: boolean;
  },
) {
  return apiFetch<AccountantMonthlyChecklist>(
    `/accountant/companies/${input.companyId}/checklist`,
    {
      method: "PUT",
      headers: officeHeaders(input.officeId),
      body: JSON.stringify({
        periodYear: input.periodYear,
        periodMonth: input.periodMonth,
        spedGenerated: input.spedGenerated,
        dasChecked: input.dasChecked,
        payrollSent: input.payrollSent,
        docsReceived: input.docsReceived,
        monthClosed: input.monthClosed,
      }),
    },
  );
}

export function getAccountantDocumentsOverview(input: AccountantCompanyContext) {
  return apiFetch<AccountantDocumentsOverviewResponse>(
    `/accountant/companies/${input.companyId}/documents-overview`,
    { headers: officeHeaders(input.officeId) },
  );
}

export function listAccountantPortalMessages(input: AccountantCompanyContext) {
  return apiFetch<{ data: AccountantMessageItem[] }>(
    `/accountant/companies/${input.companyId}/messages`,
    { headers: officeHeaders(input.officeId) },
  );
}

export function sendAccountantPortalMessage(input: AccountantCompanyContext & { body: string }) {
  return apiFetch<AccountantMessageItem>(
    `/accountant/companies/${input.companyId}/messages`,
    {
      method: "POST",
      headers: officeHeaders(input.officeId),
      body: JSON.stringify({ body: input.body }),
    },
  );
}

export function listAccountantDownloadLogs(input: AccountantCompanyContext) {
  return apiFetch<{ data: AccountantDownloadLogItem[] }>(
    `/accountant/companies/${input.companyId}/download-logs`,
    { headers: officeHeaders(input.officeId) },
  );
}

export type AccountantSpedImportItem = {
  id: string;
  companyId: string;
  fileName: string;
  spedType: string;
  periodLabel: string | null;
  cnpj: string | null;
  totalLines: number;
  cteCount: number;
  status: string;
  hasCorrectedContent: boolean;
  openDivergencesCount: number;
  correctionsCount: number;
  createdAt: string;
  updatedAt: string;
};

export function listAccountantSpedImports(input: AccountantCompanyContext) {
  return apiFetch<{ data: AccountantSpedImportItem[] }>(
    `/accountant/companies/${input.companyId}/sped-imports`,
    { headers: officeHeaders(input.officeId) },
  );
}

export function downloadAccountantSpedImport(input: AccountantCompanyContext & { importId: string }) {
  return apiFetch<{ id: string; fileName: string; content: string }>(
    `/accountant/companies/${input.companyId}/sped-imports/${input.importId}/download?format=json`,
    { headers: officeHeaders(input.officeId) },
  );
}
