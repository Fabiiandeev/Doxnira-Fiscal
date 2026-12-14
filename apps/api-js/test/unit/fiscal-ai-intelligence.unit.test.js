import assert from "node:assert/strict";
import test from "node:test";

import {
  answerFiscalQuestion,
  buildAutopilotState,
  buildIntelligenceModules,
  calculateFiscalScore,
  classifyScore,
  normalizeRadarAlerts,
  normalizeRiskLevel,
} from "../../src/services/fiscal-ai-intelligence.service.js";

test("calculateFiscalScore retorna score EXCELENTE (100) para empresa em conformidade total", () => {
  const score = calculateFiscalScore({
    totalDocuments: 50,
    fullXmlDocuments: 50,
    totalNfes: 40,
    rejectedNfesCount: 0,
    openCriticalAlerts: 0,
    totalProducts: 20,
    productsWithNcm: 20,
    certificate: { id: "cert-1", daysUntilExpiration: 180, status: "active" },
    latestClosing: { periodMonth: 11, periodYear: 2026, status: "APPROVED" },
  });

  assert.equal(score.value, 100);
  assert.equal(score.classification, "EXCELENTE");
  assert.equal(score.riskLevel, "LOW");
  assert.equal(score.closingPeriod, "11/2026");
  assert.equal(score.factors.length, 5);
  assert.equal(score.criticalPendencies.length, 0);
  assert.equal(score.positivePoints.length, 5);
});

test("calculateFiscalScore penaliza certificado vencido, rejeições SEFAZ, NCM faltante e alertas críticos", () => {
  const score = calculateFiscalScore({
    totalDocuments: 10,
    fullXmlDocuments: 5,
    totalNfes: 10,
    rejectedNfesCount: 4,
    openCriticalAlerts: 3,
    totalProducts: 10,
    productsWithNcm: 5,
    certificate: { id: "cert-2", daysUntilExpiration: -5, status: "active" },
    latestClosing: { periodMonth: 10, periodYear: 2026, status: "DRAFT" },
  });

  assert.ok(score.value >= 0 && score.value < 50, `Score esperado < 50, recebido ${score.value}`);
  assert.equal(score.classification, "CRITICO");
  assert.equal(score.riskLevel, "CRITICAL");
  assert.ok(score.criticalPendencies.length >= 3);
  assert.ok(score.recommendedActions.some((a) => a.includes("certificado")));
  assert.ok(score.recommendedActions.some((a) => a.includes("rejeitada")));
  assert.ok(score.recommendedActions.some((a) => a.includes("NCM")));
});

test("classifyScore e normalizeRiskLevel mapeiam faixas e severidades corretamente", () => {
  assert.deepEqual(classifyScore(90), { classification: "EXCELENTE", riskLevel: "LOW" });
  assert.deepEqual(classifyScore(75), { classification: "BOM", riskLevel: "MEDIUM" });
  assert.deepEqual(classifyScore(55), { classification: "ATENCAO", riskLevel: "HIGH" });
  assert.deepEqual(classifyScore(30), { classification: "CRITICO", riskLevel: "CRITICAL" });

  assert.equal(normalizeRiskLevel("error"), "CRITICAL");
  assert.equal(normalizeRiskLevel("alta"), "HIGH");
  assert.equal(normalizeRiskLevel("warning"), "MEDIUM");
  assert.equal(normalizeRiskLevel("info"), "LOW");
});

test("normalizeRadarAlerts consolida alertas, rejeições SEFAZ e certificado ordenados por risco", () => {
  const alerts = [
    { id: "a-low", title: "Aviso simples", message: "Detalhe", severity: "info", type: "COMPLIANCE", status: "open" },
    { id: "a-res", title: "Resolvido", message: "Ok", severity: "warning", type: "COMPLIANCE", status: "resolved" },
  ];
  const rejectedNfes = [
    { id: "nfe-1", numero: 123, cStat: "539", xMotivo: "Duplicidade de NF-e", totalAmount: 1200 },
  ];
  const certificate = { id: "cert-9", daysUntilExpiration: -2 };

  const radar = normalizeRadarAlerts(alerts, rejectedNfes, certificate);

  assert.equal(radar.length, 4);
  assert.equal(radar[0].id, "cert-cert-9");
  assert.equal(radar[0].riskLevel, "CRITICAL");
  assert.equal(radar[0].category, "CERTIFICADO");

  const nfeAlert = radar.find((r) => r.id === "nfe-rej-nfe-1");
  assert.ok(nfeAlert);
  assert.equal(nfeAlert.riskLevel, "HIGH");
  assert.equal(nfeAlert.estimatedImpact, 1200);
  assert.equal(nfeAlert.category, "REJEICAO_SEFAZ");

  const resolved = radar.find((r) => r.id === "a-res");
  assert.equal(resolved.status, "RESOLVED");
});

test("buildAutopilotState classifica pendências por modo, gera categorias e correções recentes", () => {
  const radar = [
    {
      id: "cert-1",
      title: "Certificado vencido",
      description: "Venceu",
      riskLevel: "CRITICAL",
      category: "CERTIFICADO",
      estimatedImpact: 5000,
      status: "OPEN",
      createdAt: "2026-12-01T10:00:00.000Z",
    },
    {
      id: "alert-crit",
      title: "Erro crítico SPED",
      description: "Divergência",
      riskLevel: "CRITICAL",
      category: "SPED",
      estimatedImpact: 1500,
      status: "OPEN",
      createdAt: "2026-12-01T10:00:00.000Z",
    },
    {
      id: "nfe-rej-1",
      title: "NF-e rejeitada",
      description: "cStat 225",
      riskLevel: "HIGH",
      category: "REJEICAO_SEFAZ",
      estimatedImpact: 800,
      status: "OPEN",
      createdAt: "2026-12-01T10:00:00.000Z",
    },
    {
      id: "alert-done",
      title: "NCM ajustado",
      description: "Concluído",
      riskLevel: "MEDIUM",
      category: "COMPLIANCE",
      estimatedImpact: 0,
      status: "RESOLVED",
      createdAt: "2026-12-01T09:00:00.000Z",
    },
  ];

  const autopilot = buildAutopilotState(radar, {}, 68);

  assert.equal(autopilot.summary.totalIssues, 3);
  assert.equal(autopilot.summary.autoSafeCount, 1);
  assert.equal(autopilot.summary.requiresConfirmationCount, 1);
  assert.equal(autopilot.summary.manualCount, 1);
  assert.equal(autopilot.summary.resolvedToday, 1);
  assert.equal(autopilot.summary.financialImpact, 7300);
  assert.equal(autopilot.summary.fiscalScore, 68);
  assert.equal(autopilot.categories.length, 3);
  assert.equal(autopilot.recentCorrections.length, 1);
  assert.ok(autopilot.issues.every((i) => typeof i.code === "string" && i.code.length > 0 && i.riskLevel && i.responsible));
});

test("buildIntelligenceModules calcula carga tributária, ticket médio, insights, decisões e benchmark", () => {
  const snapshot = {
    totalDocuments: 10,
    fullXmlDocuments: 10,
    inboundTotal: 4000,
    outboundTotal: 10000,
    totalAmount: 14000,
    icmsTotal: 1200,
    ipiTotal: 100,
    pisTotal: 65,
    cofinsTotal: 300,
    totalNfes: 10,
    rejectedNfesCount: 1,
    rejectedNfes: [{ id: "nfe-1", numero: 42, cStat: "539", xMotivo: "Duplicidade" }],
    totalProducts: 10,
    productsWithNcm: 8,
    certificate: { id: "c1", daysUntilExpiration: 15 },
    latestClosing: { periodMonth: 11, periodYear: 2026, status: "DRAFT" },
    topCounterparties: [{ name: "Cliente Alpha", totalAmount: 6500, documentsCount: 4 }],
  };

  const score = calculateFiscalScore(snapshot);
  const radar = normalizeRadarAlerts([], snapshot.rejectedNfes, snapshot.certificate);
  const intelligence = buildIntelligenceModules(snapshot, score, radar);

  assert.equal(intelligence.fiscal.estimatedTaxes.total, 1665);
  assert.equal(intelligence.fiscal.effectiveTaxRate, 16.65);
  assert.equal(intelligence.fiscal.rejectedNotesCount, 1);
  assert.ok(intelligence.fiscal.spedReadinessPct >= 0 && intelligence.fiscal.spedReadinessPct <= 100);

  assert.equal(intelligence.commerce.revenueTotal, 10000);
  assert.equal(intelligence.commerce.averageTicket, 1000);
  assert.equal(intelligence.commerce.topCounterparties.length, 1);

  assert.ok(intelligence.insights.some((i) => i.category === "CERTIFICADO"));
  assert.ok(intelligence.insights.some((i) => i.category === "REJEICOES"));
  assert.ok(intelligence.insights.some((i) => i.category === "CADASTRO"));
  assert.ok(intelligence.insights.some((i) => i.category === "FECHAMENTO"));
  assert.equal(intelligence.decisions.length, intelligence.insights.length);

  assert.equal(intelligence.benchmark.overallScore, score.value);
  assert.equal(intelligence.benchmark.targetScore, 95);
  assert.equal(intelligence.benchmark.metrics.length, 4);
});

test("answerFiscalQuestion responde por intenção (rejeições, certificado, SPED, impostos, autopilot e resumo)", () => {
  const snapshot = {
    totalDocuments: 20,
    fullXmlDocuments: 20,
    inboundTotal: 2000,
    outboundTotal: 20000,
    totalAmount: 22000,
    icmsTotal: 2400,
    ipiTotal: 0,
    pisTotal: 130,
    cofinsTotal: 600,
    totalNfes: 20,
    rejectedNfesCount: 2,
    rejectedNfes: [
      { id: "n1", numero: 10, cStat: "225", xMotivo: "Falha no Schema XML" },
      { id: "n2", numero: 11, cStat: "539", xMotivo: "Duplicidade" },
    ],
    totalProducts: 10,
    productsWithNcm: 10,
    certificate: { id: "c1", daysUntilExpiration: 120 },
    latestClosing: { periodMonth: 11, periodYear: 2026, status: "APPROVED" },
    topCounterparties: [],
  };

  const score = calculateFiscalScore(snapshot);
  const radar = normalizeRadarAlerts([], snapshot.rejectedNfes, snapshot.certificate);
  const autopilot = buildAutopilotState(radar, snapshot, score.value);
  const intelligence = buildIntelligenceModules(snapshot, score, radar);
  const overview = { score, radar, autopilot, intelligence };

  const rejRes = answerFiscalQuestion("Existe alguma nota rejeitada na SEFAZ?", overview);
  assert.match(rejRes.answer, /2 nota\(s\) fiscal\(is\) com rejeição/);
  assert.equal(rejRes.actions[0].href, "/rejections");

  const certRes = answerFiscalQuestion("Qual a situação do meu certificado digital?", overview);
  assert.match(certRes.answer, /120 dia\(s\)/);
  assert.equal(certRes.actions[0].href, "/certificate");

  const spedRes = answerFiscalQuestion("Minha empresa está pronta para o fechamento e SPED?", overview);
  assert.match(spedRes.answer, /Prontidão para o SPED Fiscal/);
  assert.ok(spedRes.actions.some((a) => a.href === "/sped"));

  const taxRes = answerFiscalQuestion("Quais são os impostos estimados do período?", overview);
  assert.match(taxRes.answer, /ICMS/);
  assert.ok(taxRes.actions.some((a) => a.href === "/fiscal-intelligence"));

  const autoRes = answerFiscalQuestion("O que posso corrigir automaticamente no autopilot?", overview);
  assert.match(autoRes.answer, /Autopilot Fiscal há 2 pendência\(s\)/);
  assert.equal(autoRes.actions[0].href, "/fiscal-autopilot");

  const generalRes = answerFiscalQuestion("Quais pendências fiscais existem?", overview);
  assert.match(generalRes.answer, /Resumo fiscal da empresa: Score/);
  assert.ok(generalRes.confidence >= 0.9);
});
