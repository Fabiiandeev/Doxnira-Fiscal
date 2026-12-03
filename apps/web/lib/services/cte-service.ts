import { apiFetch, getCompanyId } from "@/lib/api";

export interface TransportDocument {
  id: string;
  accessKey: string;
  number: string | null;
  series: string | null;
  emissionDate: string | null;
  issuerCnpj: string | null;
  issuerName: string | null;
  recipientCnpj: string | null;
  recipientName: string | null;
  totalAmount: number;
  status: string | null;
  _count?: { nfeLinks: number };
}

function companyId() {
  const id = getCompanyId();
  if (!id) throw new Error("Selecione uma empresa.");
  return id;
}

export function getLinkedCte(documentId: string) {
  return apiFetch<{ data: Array<{ id: string; cteDocument: TransportDocument }> }>(
    `/companies/${companyId()}/documents/${documentId}/linked-cte`,
  );
}

export function getCte(cteId: string) {
  return apiFetch<TransportDocument>(`/companies/${companyId()}/cte/${cteId}`);
}

export function getLinkedNfe(cteId: string) {
  return apiFetch<{
    data: Array<{
      id: string;
      nfeAccessKey: string;
      nfeDocument: {
        id: string;
        invoiceNumber: string | null;
        issuerName: string | null;
        emissionDate: string | null;
        totalAmount: number;
        status: string | null;
      } | null;
    }>;
  }>(`/companies/${companyId()}/cte/${cteId}/linked-nfe`);
}

export function getCteXml(cteId: string) {
  return apiFetch<{ id: string; accessKey: string; xml: string; hash: string }>(
    `/companies/${companyId()}/cte/${cteId}/xml`,
  );
}

export function searchCte(params: { query?: string; page?: number; pageSize?: number } = {}) {
  const qs = new URLSearchParams();
  if (params.query) qs.set("query", params.query);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{
    data: TransportDocument[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  }>(`/companies/${companyId()}/cte/search${suffix}`);
}

export function importCteXmlFile(xml: string) {
  return apiFetch<{
    cte: TransportDocument;
    linkedNfeCount: number;
    validation?: { valid: boolean; errors: Array<{ code: string; message: string }> };
  }>(`/companies/${companyId()}/cte/import-xml`, {
    method: "POST",
    body: JSON.stringify({ xml }),
  });
}

export function generateCteFromNfe(payload: {
  nfeXml?: string;
  nfeId?: string;
  freightAmount?: number;
  rntrc?: string;
}) {
  return apiFetch<{
    cte: TransportDocument;
    nfeAccessKey: string | null;
    validation?: { valid: boolean; errors: Array<{ code: string; message: string }> };
  }>(`/companies/${companyId()}/cte/from-nfe`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function registerCteEvent(
  cteId: string,
  payload: {
    eventType: "110111" | "110110" | "610110";
    justification?: string;
    xObs?: string;
    corrections?: Array<{ grupoAlterado: string; campoAlterado: string; valorAlterado: string }>;
  },
) {
  return apiFetch<{
    cteId: string;
    accessKey: string;
    eventType: string;
    eventName: string;
    protocol: string;
    registeredAt: string;
    status: string;
  }>(`/companies/${companyId()}/cte/${cteId}/events`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getCteDacteHtml(cteId: string) {
  return apiFetch<{ cteId: string; accessKey: string; html: string }>(
    `/companies/${companyId()}/cte/${cteId}/dacte?format=json`,
  );
}
