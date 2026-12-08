import { apiFetch, getCompanyId } from "@/lib/api";
import type {
  CorrectionType,
  FiscalAutopilotCategory,
  FiscalAutopilotSummary,
  FiscalIssue,
} from "@/lib/fiscal-types";
import { getFiscalAiOverview, type FiscalAiAutopilotIssue } from "./fiscal-ai-overview-service";

function normalizeAutopilotIssue(raw: FiscalAiAutopilotIssue & {
  code?: string;
  riskLevel?: FiscalIssue["riskLevel"];
  responsible?: FiscalIssue["responsible"];
  confidence?: number;
  ruleReference?: string;
}, index: number): FiscalIssue {
  const type: CorrectionType = raw.type || (raw.mode === "AUTO_SAFE" ? "AUTO_SAFE" : raw.mode === "CONFIRMATION" ? "AUTO_CONFIRM" : "ACCOUNTANT_REVIEW");
  return {
    id: raw.id,
    code: raw.code || `${String(raw.category || "FISCAL").slice(0, 8)}-${String(index + 1).padStart(3, "0")}`,
    title: raw.title,
    description: raw.description,
    type,
    riskLevel: raw.riskLevel || raw.severity || "MEDIUM",
    status: raw.status || "OPEN",
    responsible: raw.responsible || (type === "ACCOUNTANT_REVIEW" ? "ACCOUNTANT" : "FISCAL_AI"),
    financialImpact: Number(raw.financialImpact) || 0,
    confidence: raw.confidence,
    ruleReference: raw.ruleReference,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    autoFixAction: raw.autoFixAction,
  };
}

const emptySummary: FiscalAutopilotSummary = {
  totalIssues: 0,
  autoSafeCount: 0,
  needsConfirmationCount: 0,
  needsAccountantCount: 0,
  financialImpact: 0,
  fiscalScore: 0,
  correctionsApplied: 0,
};

export async function getFiscalAutopilotSummary(): Promise<FiscalAutopilotSummary> {
  try {
    const overview = await getFiscalAiOverview();
    if (!overview) return emptySummary;
    return {
      totalIssues: overview.autopilot.summary.totalIssues,
      autoSafeCount: overview.autopilot.summary.autoSafeCount,
      needsConfirmationCount: overview.autopilot.summary.requiresConfirmationCount,
      needsAccountantCount: overview.autopilot.summary.manualCount,
      financialImpact: overview.autopilot.summary.financialImpact,
      fiscalScore: overview.score.value,
      correctionsApplied: overview.autopilot.summary.resolvedToday,
    };
  } catch {
    return emptySummary;
  }
}

export async function getFiscalAutopilotCategories(): Promise<FiscalAutopilotCategory[]> {
  try {
    const overview = await getFiscalAiOverview();
    if (!overview) return [];
    return overview.autopilot.categories.map((cat) => {
      const items = cat.items.map((item, idx) => normalizeAutopilotIssue(item, idx));
      const dominantType: CorrectionType = items[0]?.type ?? "AUTO_SAFE";
      return {
        label: cat.name,
        count: cat.count,
        items,
        type: dominantType,
      };
    });
  } catch {
    return [];
  }
}

export async function getFiscalAutopilotIssues(type?: string): Promise<FiscalIssue[]> {
  try {
    const overview = await getFiscalAiOverview();
    if (!overview) return [];
    const allIssues = overview.autopilot.issues.map((item, idx) => normalizeAutopilotIssue(item, idx));
    if (type) return allIssues.filter((i) => i.type === type);
    return allIssues;
  } catch {
    return [];
  }
}

async function runBatchAction(issueIds: string[], action: string): Promise<{ success: number; failed: number }> {
  const companyId = getCompanyId();
  if (!companyId || issueIds.length === 0) {
    return { success: 0, failed: issueIds.length };
  }

  let success = 0;
  let failed = 0;
  for (const issueId of issueIds) {
    try {
      await apiFetch(`/companies/${companyId}/fiscal-ai/radar/${issueId}/action`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      success += 1;
    } catch {
      failed += 1;
    }
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ns-fiscal-autopilot-updated"));
  }
  return { success, failed };
}

export async function applyAutoFix(issueIds: string[]): Promise<{ success: number; failed: number }> {
  return runBatchAction(issueIds, "AUTO_FIX");
}

export async function applyConfirmation(issueIds: string[]): Promise<{ success: number; failed: number }> {
  return runBatchAction(issueIds, "APPLY_AI");
}

export async function sendToAccountant(issueIds: string[]): Promise<{ success: number; failed: number }> {
  return runBatchAction(issueIds, "SEND_ACCOUNTANT");
}

export async function getRecentCorrections(): Promise<
  Array<{ id: string; action: string; entity: string; timestamp: string; type: string; status: string }>
> {
  try {
    const overview = await getFiscalAiOverview();
    return overview?.autopilot.recentCorrections ?? [];
  } catch {
    return [];
  }
}

export async function revalidateAll(): Promise<FiscalAutopilotSummary> {
  return getFiscalAutopilotSummary();
}
