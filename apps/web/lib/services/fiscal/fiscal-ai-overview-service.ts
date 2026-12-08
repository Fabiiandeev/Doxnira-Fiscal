import { apiFetch, getCompanyId } from "@/lib/api";

export interface FiscalAiScoreFactor {
  id: string;
  label: string;
  weight: number;
  earnedPoints: number;
  maxPoints: number;
  status: "OK" | "WARNING" | "ERROR";
  details: string;
}

export interface FiscalAiRadarAlert {
  id: string;
  title: string;
  description: string;
  riskLevel: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  category: string;
  estimatedImpact: number;
  status: "OPEN" | "RESOLVED" | "WAITING_ACCOUNTANT";
  createdAt: string;
  actions: string[];
  sourceType?: string;
}

export interface FiscalAiAutopilotIssue {
  id: string;
  title: string;
  description: string;
  mode: "AUTO_SAFE" | "CONFIRMATION" | "MANUAL";
  type: "AUTO_SAFE" | "AUTO_CONFIRM" | "ACCOUNTANT_REVIEW";
  category: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  status: "OPEN" | "AUTO_FIXED" | "RESOLVED" | "WAITING_ACCOUNTANT";
  financialImpact: number;
  autoFixAction?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FiscalAiOverview {
  generatedAt: string;
  score: {
    value: number;
    classification: "EXCELENTE" | "BOM" | "ATENCAO" | "CRITICO";
    riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    closingScore: number;
    closingPeriod: string;
    factors: FiscalAiScoreFactor[];
    positivePoints: string[];
    risks: string[];
    criticalPendencies: string[];
    recommendedActions: string[];
  };
  radar: FiscalAiRadarAlert[];
  autopilot: {
    summary: {
      totalIssues: number;
      autoSafeCount: number;
      requiresConfirmationCount: number;
      needsConfirmationCount: number;
      manualCount: number;
      needsAccountantCount: number;
      resolvedToday: number;
      correctionsApplied: number;
      financialImpact: number;
      fiscalScore: number;
    };
    categories: Array<{
      id: string;
      name: string;
      count: number;
      items: FiscalAiAutopilotIssue[];
    }>;
    issues: FiscalAiAutopilotIssue[];
    recentCorrections: Array<{
      id: string;
      action: string;
      entity: string;
      timestamp: string;
      type: string;
      status: string;
    }>;
  };
  intelligence: {
    fiscal: {
      effectiveTaxRate: number;
      inboundTotal: number;
      outboundTotal: number;
      estimatedTaxes: {
        icms: number;
        ipi: number;
        pis: number;
        cofins: number;
        total: number;
      };
      rejectedNotesCount: number;
      spedReadinessPct: number;
    };
    commerce: {
      revenueTotal: number;
      averageTicket: number;
      documentsCount: number;
      topCounterparties: Array<{
        name: string;
        totalAmount: number;
        documentsCount: number;
      }>;
    };
    insights: Array<{
      id: string;
      title: string;
      description: string;
      impact: "ALTO" | "MEDIO" | "BAIXO";
      category: string;
      actionLabel: string;
      actionHref: string;
    }>;
    decisions: Array<{
      id: string;
      title: string;
      rationale: string;
      priority: "ALTA" | "MEDIA" | "BAIXA";
      estimatedSavings: number;
      actionLabel: string;
      actionHref: string;
    }>;
    benchmark: {
      overallScore: number;
      targetScore: number;
      metrics: Array<{
        id: string;
        label: string;
        companyValue: number;
        targetValue: number;
        unit: string;
        lowerIsBetter?: boolean;
        status: "ATINGIDO" | "ATENCAO" | "ABAIXO";
      }>;
    };
  };
  rulesCount: number;
}

export interface FiscalRuleRecord {
  id: string;
  taxRegime: string;
  uf: string | null;
  cfop: string | null;
  ncm: string | null;
  cst: string | null;
  csosn: string | null;
  taxType: string;
  operationDirection: string | null;
  rate: number;
  creditAllowed: boolean;
  debitAllowed: boolean;
  effectiveFrom: string;
  effectiveUntil: string | null;
  createdAt: string;
}

export interface CreateFiscalRuleInput {
  taxRegime: string;
  taxType: string;
  uf?: string;
  cfop?: string;
  ncm?: string;
  cst?: string;
  csosn?: string;
  operationDirection?: string;
  rate: number;
  creditAllowed?: boolean;
  debitAllowed?: boolean;
}

export async function getFiscalAiOverview(): Promise<FiscalAiOverview | null> {
  const companyId = getCompanyId();
  if (!companyId) return null;
  const response = await apiFetch<{ data?: FiscalAiOverview } | FiscalAiOverview>(
    `/companies/${companyId}/fiscal-ai/overview`,
  );
  if (response && "data" in response && response.data) {
    return response.data;
  }
  return response as FiscalAiOverview;
}

export async function getFiscalRules(): Promise<FiscalRuleRecord[]> {
  const companyId = getCompanyId();
  if (!companyId) return [];
  const response = await apiFetch<{ data?: FiscalRuleRecord[] } | FiscalRuleRecord[]>(
    `/companies/${companyId}/fiscal-ai/rules`,
  );
  if (Array.isArray(response)) return response;
  return response?.data ?? [];
}

export async function createFiscalRule(input: CreateFiscalRuleInput): Promise<FiscalRuleRecord> {
  const companyId = getCompanyId();
  if (!companyId) {
    throw new Error("Selecione uma empresa antes de criar uma regra fiscal.");
  }
  const response = await apiFetch<{ data?: FiscalRuleRecord } | FiscalRuleRecord>(
    `/companies/${companyId}/fiscal-ai/rules`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
  if (response && "data" in response && response.data) return response.data;
  return response as FiscalRuleRecord;
}

export async function deleteFiscalRule(ruleId: string): Promise<{ id: string; deleted: boolean }> {
  const companyId = getCompanyId();
  if (!companyId) {
    throw new Error("Selecione uma empresa antes de excluir uma regra fiscal.");
  }
  const response = await apiFetch<{ data?: { id: string; deleted: boolean } } | { id: string; deleted: boolean }>(
    `/companies/${companyId}/fiscal-ai/rules/${ruleId}`,
    {
      method: "DELETE",
    },
  );
  if (response && "data" in response && response.data) return response.data;
  return response as { id: string; deleted: boolean };
}
