import { apiFetch, getCompanyId } from "@/lib/api";

export type MdfeAntiCstat663Result = {
  conflictDetected: boolean;
  closedCount?: number;
  closedMdfeIds?: string[];
  message?: string;
};

export type MdfeVehicle = {
  id: string;
  plate?: string;
  placa?: string;
  rntrc?: string | null;
  uf?: string | null;
  tareKg?: number | null;
  antiCstat663?: MdfeAntiCstat663Result;
};

export type MdfeDriver = {
  id: string;
  name: string;
  cpf: string;
};

export type MdfeDraft = {
  id: string;
  companyId: string;
  status: string;
  series?: number | null;
  number?: number | null;
  loadingState: string;
  unloadingState: string;
  modal?: string | null;
  emitterType?: string | null;
  transporterType?: string | null;
  totalCargoValue?: number | string | null;
  totalGrossWeight?: number | string | null;
  vehicles?: MdfeVehicle[];
  drivers?: MdfeDriver[];
  updatedAt?: string;
  createdAt?: string;
};

export type MdfeListResponse = {
  items?: MdfeDraft[];
  data?: MdfeDraft[];
  total?: number;
};

function getActiveCompanyId() {
  const companyId = getCompanyId();
  if (!companyId) throw new Error("Selecione uma empresa.");
  return companyId;
}

export async function listMdfeDrafts(params: {
  status?: string;
  page?: number;
  limit?: number;
} = {}): Promise<MdfeDraft[]> {
  const companyId = getActiveCompanyId();
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.page) query.set("page", String(params.page));
  if (params.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  const res = await apiFetch<MdfeListResponse | MdfeDraft[]>(
    `/companies/${companyId}/mdfe/drafts${qs ? `?${qs}` : ""}`,
  );
  if (Array.isArray(res)) return res;
  return res.items ?? res.data ?? [];
}

export async function getMdfeDraft(id: string): Promise<MdfeDraft> {
  const companyId = getActiveCompanyId();
  return apiFetch<MdfeDraft>(`/companies/${companyId}/mdfe/drafts/${id}`);
}

export async function createMdfeDraft(payload: Record<string, unknown>): Promise<MdfeDraft> {
  const companyId = getActiveCompanyId();
  return apiFetch<MdfeDraft>(`/companies/${companyId}/mdfe/drafts`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateMdfeDraft(id: string, payload: Record<string, unknown>): Promise<{ message: string }> {
  const companyId = getActiveCompanyId();
  return apiFetch<{ message: string }>(`/companies/${companyId}/mdfe/drafts/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function deleteMdfeDraft(id: string): Promise<void> {
  const companyId = getActiveCompanyId();
  await apiFetch<void>(`/companies/${companyId}/mdfe/drafts/${id}`, {
    method: "DELETE",
  });
}

export async function addMdfeVehicle(id: string, payload: Record<string, unknown>): Promise<MdfeVehicle> {
  const companyId = getActiveCompanyId();
  return apiFetch<MdfeVehicle>(`/companies/${companyId}/mdfe/drafts/${id}/vehicles`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function removeMdfeVehicle(id: string, vehicleId: string): Promise<void> {
  const companyId = getActiveCompanyId();
  await apiFetch<void>(`/companies/${companyId}/mdfe/drafts/${id}/vehicles/${vehicleId}`, {
    method: "DELETE",
  });
}

export async function addMdfeDriver(id: string, payload: Record<string, unknown>): Promise<MdfeDriver> {
  const companyId = getActiveCompanyId();
  return apiFetch<MdfeDriver>(`/companies/${companyId}/mdfe/drafts/${id}/drivers`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function removeMdfeDriver(id: string, driverId: string): Promise<void> {
  const companyId = getActiveCompanyId();
  await apiFetch<void>(`/companies/${companyId}/mdfe/drafts/${id}/drivers/${driverId}`, {
    method: "DELETE",
  });
}

export async function setMdfeRouteStates(id: string, states: string[]): Promise<{ message: string }> {
  const companyId = getActiveCompanyId();
  return apiFetch<{ message: string }>(`/companies/${companyId}/mdfe/drafts/${id}/route-states`, {
    method: "PUT",
    body: JSON.stringify(states),
  });
}

export async function addMdfeFiscalDocument(id: string, payload: Record<string, unknown>): Promise<unknown> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/mdfe/drafts/${id}/fiscal-documents`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function removeMdfeFiscalDocument(id: string, linkId: string): Promise<void> {
  const companyId = getActiveCompanyId();
  await apiFetch<void>(`/companies/${companyId}/mdfe/drafts/${id}/fiscal-documents/${linkId}`, {
    method: "DELETE",
  });
}

export async function addMdfeInsurance(id: string, payload: Record<string, unknown>): Promise<unknown> {
  const companyId = getActiveCompanyId();
  return apiFetch(`/companies/${companyId}/mdfe/drafts/${id}/insurances`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateMdfeInsurance(id: string, payload: Record<string, unknown>): Promise<{ message: string }> {
  const companyId = getActiveCompanyId();
  return apiFetch<{ message: string }>(`/companies/${companyId}/mdfe/drafts/${id}/insurances`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}
