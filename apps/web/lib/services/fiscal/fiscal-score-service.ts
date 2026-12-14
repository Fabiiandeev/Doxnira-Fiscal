import type { FiscalScoreData } from "@/lib/fiscal-types";
import { getFiscalAiOverview } from "./fiscal-ai-overview-service";

export type ScoreFactor = {
  id: string;
  label: string;
  weight: number;
  maxPoints: number;
  earnedPoints: number;
  status: "OK" | "WARNING" | "ERROR";
  details: string;
  reason?: string;
};

const emptyScoreData: FiscalScoreData = {
  score: 0,
  riskLevel: "CRITICAL",
  closingScore: 0,
  closingPeriod: "",
  items: [
    { id: "xml-compliance", label: "Conformidade XML", status: "WARNING", weight: 25, details: "Selecione uma empresa para analisar." },
    { id: "sefaz-rejections", label: "Rejeições SEFAZ", status: "WARNING", weight: 25, details: "Nenhuma empresa selecionada." },
    { id: "digital-certificate", label: "Certificado Digital", status: "ERROR", weight: 20, details: "Cadastre um certificado digital A1." },
    { id: "monthly-closing", label: "Fechamento Mensal", status: "WARNING", weight: 15, details: "Realize o fechamento fiscal mensal." },
    { id: "ncm-catalog", label: "Cadastro NCM", status: "WARNING", weight: 15, details: "Classifique os produtos com NCM válido." },
  ],
  evolution: [],
  positivePoints: [],
  risks: ["Selecione uma empresa para calcular o score fiscal real."],
  criticalPendencies: [],
  recommendedActions: ["Selecione uma empresa ativa no cabeçalho."],
};

export async function getFiscalScore(): Promise<FiscalScoreData> {
  try {
    const overview = await getFiscalAiOverview();
    if (!overview) return emptyScoreData;

    const { score } = overview;
    return {
      score: Math.round(score.value * 10),
      riskLevel: score.riskLevel,
      closingScore: score.closingScore,
      closingPeriod: score.closingPeriod,
      items: score.factors.map((f) => ({
        id: f.id,
        label: f.label,
        status: f.status,
        weight: f.weight,
        details: f.details,
      })),
      evolution: [
        {
          period: score.closingPeriod || "Atual",
          score: score.value,
        },
      ],
      positivePoints: score.positivePoints,
      risks: score.risks,
      criticalPendencies: score.criticalPendencies,
      recommendedActions: score.recommendedActions,
    };
  } catch {
    return emptyScoreData;
  }
}

export async function getScoreFactors(): Promise<ScoreFactor[]> {
  try {
    const overview = await getFiscalAiOverview();
    if (!overview) return [];
    return overview.score.factors.map((f) => ({
      ...f,
      reason:
        f.status === "ERROR"
          ? "Correção urgente necessária"
          : f.status === "WARNING"
            ? "Atenção recomendada"
            : undefined,
    }));
  } catch {
    return [];
  }
}

export async function recalculateScore(): Promise<FiscalScoreData> {
  return getFiscalScore();
}
