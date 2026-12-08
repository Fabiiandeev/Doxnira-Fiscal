import { apiFetch, getCompanyId } from "@/lib/api";
import type { FiscalAiAction, FiscalAiResponse, FiscalAiSuggestion } from "@/lib/fiscal-types";

interface RawFiscalAiResponse {
  answer?: string;
  suggestions?: Array<string | FiscalAiSuggestion>;
  actions?: Array<{ label: string; href?: string; action?: FiscalAiAction["action"]; count?: number; type?: FiscalAiAction["type"] }>;
  confidence?: number;
  sources?: string[];
}

function normalizeSuggestions(raw: RawFiscalAiResponse["suggestions"]): FiscalAiSuggestion[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, index) => {
    if (typeof item === "string") {
      return {
        id: `sug-${index + 1}`,
        entityType: "tax",
        entityId: `ai-${index + 1}`,
        field: "recomendacao",
        currentValue: null,
        suggestedValue: item,
        confidence: 0.92,
        ruleReference: "Diagnóstico FiscalAI",
        ruleSource: "INTERNAL_RULE",
        financialImpact: 0,
        type: "AUTO_CONFIRM",
      };
    }
    return item;
  });
}

function normalizeActions(raw: RawFiscalAiResponse["actions"], suggestionsCount: number): FiscalAiAction[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => ({
    label: item.label,
    action: item.action ?? "view_details",
    count: typeof item.count === "number" ? item.count : Math.max(1, suggestionsCount),
    type: item.type ?? "AUTO_CONFIRM",
    ...(item.href ? { href: item.href } : {}),
  }));
}

export async function askFiscalAI(question: string): Promise<FiscalAiResponse> {
  const companyId = getCompanyId();
  if (!companyId) {
    return {
      answer: "Selecione uma empresa ativa para consultar o diagnóstico fiscal em tempo real.",
      suggestions: normalizeSuggestions(["Selecionar empresa no menu superior"]),
      actions: [],
      confidence: 0,
      sources: [],
    };
  }

  try {
    const response = await apiFetch<{ data?: RawFiscalAiResponse } | RawFiscalAiResponse>(
      `/companies/${companyId}/fiscal-ai/ask`,
      {
        method: "POST",
        body: JSON.stringify({ question }),
      },
    );
    const payload = response && "data" in response && response.data ? response.data : (response as RawFiscalAiResponse);
    const suggestions = normalizeSuggestions(payload?.suggestions);
    const actions = normalizeActions(payload?.actions, suggestions.length);
    return {
      answer: payload?.answer || "Não foi possível gerar uma resposta para esta consulta.",
      suggestions,
      actions,
      confidence: typeof payload?.confidence === "number" ? payload.confidence : 0.9,
      sources: Array.isArray(payload?.sources) ? payload.sources : [],
    };
  } catch {
    return {
      answer: "Não foi possível consultar o motor FiscalAI no momento. Tente novamente em instantes.",
      suggestions: [],
      actions: [],
      confidence: 0,
      sources: [],
    };
  }
}

export async function getQuickQuestions(): Promise<string[]> {
  return [
    "Quais pendências fiscais existem?",
    "Minha empresa está pronta para o fechamento e SPED?",
    "Existe alguma nota rejeitada na SEFAZ?",
    "Qual a situação do meu certificado digital?",
    "Quais são os impostos estimados do período?",
    "O que posso corrigir automaticamente?",
  ];
}

export async function applyAISuggestions(suggestionIds: string[]): Promise<{ success: number; failed: number }> {
  const companyId = getCompanyId();
  if (!companyId || suggestionIds.length === 0) {
    return { success: 0, failed: suggestionIds.length };
  }
  let success = 0;
  let failed = 0;
  for (const id of suggestionIds) {
    try {
      await apiFetch(`/companies/${companyId}/fiscal-ai/radar/${id}/action`, {
        method: "POST",
        body: JSON.stringify({ action: "APPLY_AI" }),
      });
      success += 1;
    } catch {
      failed += 1;
    }
  }
  return { success, failed };
}
