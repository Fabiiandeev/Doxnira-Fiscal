import { apiFetch, getCompanyId } from "@/lib/api";
import type { FiscalRadarAction, FiscalRadarAlert } from "@/lib/fiscal-types";
import { getFiscalAiOverview, type FiscalAiRadarAlert } from "./fiscal-ai-overview-service";

function mapCategory(rawCategory: string): FiscalRadarAlert["category"] {
  const cat = String(rawCategory || "").toUpperCase();
  if (cat.includes("CERT")) return "CERTIFICATE";
  if (cat.includes("PROD") || cat.includes("NCM") || cat.includes("CADASTRO")) return "PRODUCT";
  if (cat.includes("REJEI") || cat.includes("DOC") || cat.includes("NFE") || cat.includes("XML")) return "DOCUMENT";
  if (cat.includes("SPED") || cat.includes("FECHAMENTO")) return "SPED";
  if (cat.includes("TAX") || cat.includes("IMPOST") || cat.includes("TRIBUT")) return "TAX";
  return "COMPANY";
}

function mapActions(rawActions: string[] | undefined, status: string | undefined): FiscalRadarAction[] {
  if (String(status || "").toUpperCase() === "RESOLVED") return [];
  const mapped: FiscalRadarAction[] = [];
  for (const act of rawActions ?? []) {
    const normalized = String(act || "").toUpperCase();
    if (normalized === "AUTO_FIX") mapped.push("AUTO_FIX");
    else if (normalized === "APPLY_AI" || normalized === "APPLY_AI_SUGGESTION") mapped.push("APPLY_AI_SUGGESTION");
    else if (normalized === "SEND_ACCOUNTANT" || normalized === "SEND_TO_ACCOUNTANT") mapped.push("SEND_TO_ACCOUNTANT");
    else if (normalized === "REQUEST_CLIENT") mapped.push("REQUEST_CLIENT");
  }
  return Array.from(new Set(mapped));
}

function normalizeRadarAlert(raw: FiscalAiRadarAlert): FiscalRadarAlert {
  return {
    id: raw.id,
    title: raw.title,
    description: raw.description,
    riskLevel: raw.riskLevel,
    estimatedImpact: Number(raw.estimatedImpact) || 0,
    category: mapCategory(raw.category),
    actions: mapActions(raw.actions, raw.status),
    createdAt: raw.createdAt,
  };
}

export async function getFiscalRadarAlerts(filters?: { riskLevel?: string; category?: string }): Promise<FiscalRadarAlert[]> {
  try {
    const overview = await getFiscalAiOverview();
    if (!overview) return [];
    let data = overview.radar.map(normalizeRadarAlert);

    if (filters?.riskLevel) {
      data = data.filter((item) => item.riskLevel === filters.riskLevel);
    }
    if (filters?.category) {
      data = data.filter((item) => item.category === filters.category);
    }

    return data.sort((a, b) => {
      const riskOrder: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
      return (riskOrder[a.riskLevel] ?? 99) - (riskOrder[b.riskLevel] ?? 99);
    });
  } catch {
    return [];
  }
}

async function runRadarAction(alertId: string, action: string): Promise<FiscalRadarAlert | null> {
  const companyId = getCompanyId();
  if (!companyId) return null;
  try {
    const response = await apiFetch<{ data?: FiscalAiRadarAlert } | FiscalAiRadarAlert>(
      `/companies/${companyId}/fiscal-ai/radar/${alertId}/action`,
      {
        method: "POST",
        body: JSON.stringify({ action }),
      },
    );
    const payload = response && "data" in response && response.data ? response.data : (response as FiscalAiRadarAlert);
    return payload ? normalizeRadarAlert(payload) : null;
  } catch {
    return null;
  }
}

export async function autoFixAlert(alertId: string): Promise<FiscalRadarAlert | null> {
  return runRadarAction(alertId, "AUTO_FIX");
}

export async function applyAISuggestion(alertId: string): Promise<FiscalRadarAlert | null> {
  return runRadarAction(alertId, "APPLY_AI");
}

export async function sendToAccountant(alertId: string): Promise<FiscalRadarAlert | null> {
  return runRadarAction(alertId, "SEND_ACCOUNTANT");
}

export async function requestClient(alertId: string): Promise<FiscalRadarAlert | null> {
  return runRadarAction(alertId, "RESOLVE");
}
