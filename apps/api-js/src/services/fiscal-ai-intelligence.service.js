import { prisma } from "../config/prisma.js";
import { AppError } from "../utils/app-error.js";

function toNumber(value) {
  if (value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value) {
  return Math.round((toNumber(value) + Number.EPSILON) * 100) / 100;
}

function formatBRL(value) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(toNumber(value));
}

export function normalizeRiskLevel(severity) {
  const normalized = String(severity || "").toUpperCase();
  if (normalized === "CRITICAL" || normalized === "ERROR" || normalized === "CRITICO") return "CRITICAL";
  if (normalized === "HIGH" || normalized === "ALTA" || normalized === "ALTO") return "HIGH";
  if (normalized === "MEDIUM" || normalized === "WARNING" || normalized === "MEDIA" || normalized === "MEDIO") return "MEDIUM";
  return "LOW";
}

export function classifyScore(value) {
  if (value >= 85) return { classification: "EXCELENTE", riskLevel: "LOW" };
  if (value >= 70) return { classification: "BOM", riskLevel: "MEDIUM" };
  if (value >= 50) return { classification: "ATENCAO", riskLevel: "HIGH" };
  return { classification: "CRITICO", riskLevel: "CRITICAL" };
}

export function calculateFiscalScore(snapshot) {
  const totalDocs = toNumber(snapshot.totalDocuments);
  const fullXmlDocs = toNumber(snapshot.fullXmlDocuments);
  const totalNfes = toNumber(snapshot.totalNfes);
  const rejectedNfes = toNumber(snapshot.rejectedNfesCount);
  const openCriticalAlerts = toNumber(snapshot.openCriticalAlerts);
  const totalProducts = toNumber(snapshot.totalProducts);
  const productsWithNcm = toNumber(snapshot.productsWithNcm);
  const certificate = snapshot.certificate || null;
  const latestClosing = snapshot.latestClosing || null;

  // 1. Conformidade XML (peso 25)
  const xmlComplianceRate = totalDocs > 0 ? Math.min(1, fullXmlDocs / totalDocs) : 1;
  const xmlPoints = totalDocs > 0 ? Math.round(xmlComplianceRate * 25) : 15;
  const xmlStatus = totalDocs === 0 ? "WARNING" : xmlComplianceRate >= 0.95 ? "OK" : xmlComplianceRate >= 0.75 ? "WARNING" : "ERROR";

  // 2. Taxa de autorização / Rejeições SEFAZ (peso 25)
  const authRate = totalNfes > 0 ? Math.max(0, (totalNfes - rejectedNfes) / totalNfes) : 1;
  const rejectionPoints = rejectedNfes === 0 ? 25 : Math.max(0, Math.round(authRate * 25) - Math.min(10, rejectedNfes * 2));
  const rejectionStatus = rejectedNfes === 0 ? "OK" : rejectedNfes <= 2 ? "WARNING" : "ERROR";

  // 3. Certificado digital A1 (peso 20)
  let certPoints = 0;
  let certStatus = "ERROR";
  let certDetails = "Nenhum certificado digital A1 ativo encontrado.";
  if (certificate) {
    const daysLeft = certificate.daysUntilExpiration;
    if (daysLeft === null || daysLeft === undefined) {
      certPoints = 16;
      certStatus = "OK";
      certDetails = "Certificado digital ativo cadastrado.";
    } else if (daysLeft < 0) {
      certPoints = 0;
      certStatus = "ERROR";
      certDetails = `Certificado digital vencido há ${Math.abs(daysLeft)} dia(s).`;
    } else if (daysLeft <= 30) {
      certPoints = 12;
      certStatus = "WARNING";
      certDetails = `Certificado digital vence em ${daysLeft} dia(s).`;
    } else {
      certPoints = 20;
      certStatus = "OK";
      certDetails = `Certificado digital válido por mais ${daysLeft} dia(s).`;
    }
  }

  // 4. Fechamento mensal (peso 15)
  let closingPoints = 5;
  let closingStatus = "WARNING";
  let closingDetails = "Nenhum fechamento mensal apurado ainda.";
  if (latestClosing) {
    const st = String(latestClosing.status || "").toUpperCase();
    if (st === "APPROVED" || st === "CLOSED" || st === "FECHADO") {
      closingPoints = 15;
      closingStatus = "OK";
      closingDetails = `Fechamento ${String(latestClosing.periodMonth).padStart(2, "0")}/${latestClosing.periodYear} aprovado.`;
    } else {
      closingPoints = 9;
      closingStatus = "WARNING";
      closingDetails = `Fechamento ${String(latestClosing.periodMonth).padStart(2, "0")}/${latestClosing.periodYear} em andamento (${st}).`;
    }
  }

  // 5. Cadastro NCM de produtos (peso 15)
  const ncmRate = totalProducts > 0 ? Math.min(1, productsWithNcm / totalProducts) : 1;
  const ncmPoints = totalProducts > 0 ? Math.round(ncmRate * 15) : 10;
  const ncmStatus = totalProducts === 0 ? "WARNING" : ncmRate >= 0.98 ? "OK" : ncmRate >= 0.8 ? "WARNING" : "ERROR";

  const alertPenalty = Math.min(15, openCriticalAlerts * 3);
  const rawScore = xmlPoints + rejectionPoints + certPoints + closingPoints + ncmPoints - alertPenalty;
  const value = Math.max(0, Math.min(100, Math.round(rawScore)));
  const { classification, riskLevel } = classifyScore(value);

  const factors = [
    {
      id: "xml-compliance",
      label: "Conformidade XML",
      weight: 25,
      earnedPoints: xmlPoints,
      maxPoints: 25,
      status: xmlStatus,
      details:
        totalDocs > 0
          ? `${fullXmlDocs} de ${totalDocs} documento(s) com XML completo (${Math.round(xmlComplianceRate * 100)}%).`
          : "Nenhum documento fiscal importado ainda.",
    },
    {
      id: "sefaz-rejections",
      label: "Rejeições SEFAZ",
      weight: 25,
      earnedPoints: rejectionPoints,
      maxPoints: 25,
      status: rejectionStatus,
      details:
        rejectedNfes === 0
          ? "Nenhuma NF-e/NFC-e rejeitada pendente."
          : `${rejectedNfes} nota(s) com rejeição SEFAZ pendente de correção.`,
    },
    {
      id: "digital-certificate",
      label: "Certificado Digital",
      weight: 20,
      earnedPoints: certPoints,
      maxPoints: 20,
      status: certStatus,
      details: certDetails,
    },
    {
      id: "monthly-closing",
      label: "Fechamento Mensal",
      weight: 15,
      earnedPoints: closingPoints,
      maxPoints: 15,
      status: closingStatus,
      details: closingDetails,
    },
    {
      id: "ncm-catalog",
      label: "Cadastro NCM",
      weight: 15,
      earnedPoints: ncmPoints,
      maxPoints: 15,
      status: ncmStatus,
      details:
        totalProducts > 0
          ? `${productsWithNcm} de ${totalProducts} produto(s) com NCM válido (${Math.round(ncmRate * 100)}%).`
          : "Nenhum produto cadastrado para validação de NCM.",
    },
  ];

  const positivePoints = factors.filter((f) => f.status === "OK").map((f) => `${f.label}: ${f.details}`);
  const risks = factors.filter((f) => f.status !== "OK").map((f) => `${f.label}: ${f.details}`);
  const criticalPendencies = factors.filter((f) => f.status === "ERROR").map((f) => f.details);
  const recommendedActions = [];
  if (certStatus !== "OK") recommendedActions.push("Atualizar ou validar o certificado digital A1.");
  if (rejectedNfes > 0) recommendedActions.push(`Corrigir e retransmitir ${rejectedNfes} nota(s) rejeitada(s).`);
  if (ncmStatus !== "OK" && totalProducts > productsWithNcm) {
    recommendedActions.push(`Preencher NCM em ${totalProducts - productsWithNcm} produto(s) pendente(s).`);
  }
  if (closingStatus !== "OK") recommendedActions.push("Concluir e aprovar o fechamento fiscal mensal.");
  if (recommendedActions.length === 0) recommendedActions.push("Manter monitoramento contínuo no Radar Fiscal.");

  return {
    value,
    classification,
    riskLevel,
    closingScore: value,
    closingPeriod: latestClosing
      ? `${String(latestClosing.periodMonth).padStart(2, "0")}/${latestClosing.periodYear}`
      : new Intl.DateTimeFormat("pt-BR", { month: "2-digit", year: "numeric" }).format(new Date()),
    factors,
    positivePoints,
    risks,
    criticalPendencies,
    recommendedActions,
  };
}

export function normalizeRadarAlerts(alerts = [], rejectedNfes = [], certificate = null) {
  const normalized = [];

  for (const alert of alerts) {
    const riskLevel = normalizeRiskLevel(alert.severity);
    const isResolved = String(alert.status || "").toLowerCase() === "resolved";
    normalized.push({
      id: alert.id,
      title: alert.title || "Alerta fiscal",
      description: alert.message || "Pendência fiscal detectada no monitoramento.",
      riskLevel,
      category: String(alert.type || "COMPLIANCE").toUpperCase(),
      estimatedImpact: riskLevel === "CRITICAL" ? 1500 : riskLevel === "HIGH" ? 750 : riskLevel === "MEDIUM" ? 250 : 0,
      status: isResolved ? "RESOLVED" : "OPEN",
      createdAt: alert.createdAt ? new Date(alert.createdAt).toISOString() : new Date().toISOString(),
      actions: isResolved ? ["RESOLVED"] : ["AUTO_FIX", "APPLY_AI", "SEND_ACCOUNTANT"],
      sourceType: "ALERT",
    });
  }

  for (const nfe of rejectedNfes) {
    normalized.push({
      id: `nfe-rej-${nfe.id}`,
      nfeId: nfe.id,
      title: `NF-e #${nfe.numero ?? "S/N"} rejeitada (cStat ${nfe.cStat || "N/A"})`,
      description: nfe.xMotivo || "Documento fiscal rejeitado pela SEFAZ. Requer revisão e retransmissão.",
      riskLevel: "HIGH",
      category: "REJEICAO_SEFAZ",
      estimatedImpact: toNumber(nfe.totalAmount) || 500,
      status: "OPEN",
      createdAt: nfe.updatedAt ? new Date(nfe.updatedAt).toISOString() : new Date().toISOString(),
      actions: ["AUTO_FIX", "APPLY_AI", "SEND_ACCOUNTANT"],
      sourceType: "NFE_REJECTION",
    });
  }

  if (certificate && certificate.daysUntilExpiration !== null && certificate.daysUntilExpiration <= 30) {
    const expired = certificate.daysUntilExpiration < 0;
    normalized.push({
      id: `cert-${certificate.id}`,
      title: expired ? "Certificado Digital A1 vencido" : "Certificado Digital A1 próximo do vencimento",
      description: expired
        ? `O certificado venceu há ${Math.abs(certificate.daysUntilExpiration)} dia(s). Emissões e consultas SEFAZ estão bloqueadas.`
        : `O certificado vence em ${certificate.daysUntilExpiration} dia(s). Renove para evitar interrupção fiscal.`,
      riskLevel: expired ? "CRITICAL" : "HIGH",
      category: "CERTIFICADO",
      estimatedImpact: expired ? 5000 : 1000,
      status: "OPEN",
      createdAt: new Date().toISOString(),
      actions: ["SEND_ACCOUNTANT"],
      sourceType: "CERTIFICATE",
    });
  }

  const order = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  return normalized.sort((a, b) => (order[a.riskLevel] ?? 99) - (order[b.riskLevel] ?? 99));
}

export function buildAutopilotState(radarAlerts = [], snapshot = {}, scoreValue = 0) {
  const openAlerts = radarAlerts.filter((a) => a.status !== "RESOLVED");
  const resolvedAlerts = radarAlerts.filter((a) => a.status === "RESOLVED");
  const resolvedToday = resolvedAlerts.length;

  const issues = openAlerts.map((alert, idx) => {
    const mode =
      alert.category === "CERTIFICADO"
        ? "MANUAL"
        : alert.riskLevel === "CRITICAL"
          ? "CONFIRMATION"
          : "AUTO_SAFE";
    const uiType = mode === "AUTO_SAFE" ? "AUTO_SAFE" : mode === "CONFIRMATION" ? "AUTO_CONFIRM" : "ACCOUNTANT_REVIEW";
    const responsible = mode === "MANUAL" ? "ACCOUNTANT" : "FISCAL_AI";

    return {
      id: alert.id,
      code: `${String(alert.category || "FISCAL").slice(0, 8)}-${String(idx + 1).padStart(3, "0")}`,
      title: alert.title,
      description: alert.description,
      mode,
      type: uiType,
      category: alert.category,
      severity: alert.riskLevel,
      riskLevel: alert.riskLevel,
      responsible,
      confidence: mode === "AUTO_SAFE" ? 0.95 : mode === "CONFIRMATION" ? 0.85 : 0.78,
      ruleReference: alert.category === "REJEICAO_SEFAZ" ? "MOC NF-e / SEFAZ" : alert.category === "CERTIFICADO" ? "ICP-Brasil A1" : "Compliance Fiscal",
      status: "OPEN",
      financialImpact: alert.estimatedImpact,
      autoFixAction:
        mode === "AUTO_SAFE"
          ? "Aplicar correção automática e revalidar"
          : mode === "CONFIRMATION"
            ? "Revisar sugestão da IA e confirmar"
            : "Encaminhar para ação manual/contabilidade",
      createdAt: alert.createdAt,
      updatedAt: alert.createdAt,
    };
  });

  const autoSafeCount = issues.filter((i) => i.mode === "AUTO_SAFE").length;
  const requiresConfirmationCount = issues.filter((i) => i.mode === "CONFIRMATION").length;
  const manualCount = issues.filter((i) => i.mode === "MANUAL").length;
  const financialImpact = round2(issues.reduce((sum, i) => sum + toNumber(i.financialImpact), 0));

  const categoryMap = new Map();
  for (const issue of issues) {
    const key = issue.category || "GERAL";
    if (!categoryMap.has(key)) {
      const label = key.replace(/_/g, " ");
      categoryMap.set(key, {
        id: `cat-${key.toLowerCase()}`,
        name: label,
        label,
        type: issue.type,
        count: 0,
        items: [],
      });
    }
    const entry = categoryMap.get(key);
    entry.count += 1;
    entry.items.push(issue);
  }

  const recentCorrections = resolvedAlerts.slice(0, 10).map((alert) => ({
    id: `corr-${alert.id}`,
    action: alert.title,
    entity: alert.category,
    timestamp: alert.createdAt,
    type: "AUTO_SAFE",
    status: "SUCCESS",
  }));

  return {
    summary: {
      totalIssues: issues.length,
      autoSafeCount,
      requiresConfirmationCount,
      needsConfirmationCount: requiresConfirmationCount,
      manualCount,
      needsAccountantCount: manualCount,
      resolvedToday,
      correctionsApplied: resolvedToday,
      financialImpact,
      fiscalScore: scoreValue,
    },
    categories: Array.from(categoryMap.values()),
    issues,
    recentCorrections,
  };
}

export function buildIntelligenceModules(snapshot, score, radarAlerts) {
  const inboundTotal = round2(snapshot.inboundTotal);
  const outboundTotal = round2(snapshot.outboundTotal);
  const totalRevenue = outboundTotal > 0 ? outboundTotal : round2(snapshot.totalAmount);
  const icmsTotal = round2(snapshot.icmsTotal);
  const ipiTotal = round2(snapshot.ipiTotal);
  const pisTotal = round2(snapshot.pisTotal);
  const cofinsTotal = round2(snapshot.cofinsTotal);
  const estimatedTaxTotal = round2(icmsTotal + ipiTotal + pisTotal + cofinsTotal);
  const effectiveTaxRate = totalRevenue > 0 ? round2((estimatedTaxTotal / totalRevenue) * 100) : 0;

  const totalDocs = toNumber(snapshot.totalDocuments);
  const averageTicket = totalDocs > 0 ? round2(totalRevenue / totalDocs) : 0;

  const totalNfes = toNumber(snapshot.totalNfes);
  const rejectedNfesCount = toNumber(snapshot.rejectedNfesCount);
  const authRatePct = totalNfes > 0 ? round2(((totalNfes - rejectedNfesCount) / totalNfes) * 100) : 100;

  const totalProducts = toNumber(snapshot.totalProducts);
  const productsWithNcm = toNumber(snapshot.productsWithNcm);
  const ncmCoveragePct = totalProducts > 0 ? round2((productsWithNcm / totalProducts) * 100) : 100;
  const openCriticalAlerts = radarAlerts.filter((a) => a.status !== "RESOLVED" && a.riskLevel === "CRITICAL").length;

  const latestClosing = snapshot.latestClosing || null;
  const closingApproved =
    latestClosing && ["APPROVED", "CLOSED", "FECHADO"].includes(String(latestClosing.status || "").toUpperCase());

  const spedReadinessPct = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (closingApproved ? 40 : 15) +
          (rejectedNfesCount === 0 ? 25 : Math.max(0, 25 - rejectedNfesCount * 5)) +
          (ncmCoveragePct * 0.2) +
          (openCriticalAlerts === 0 ? 15 : 0),
      ),
    ),
  );

  // Insights priorizados
  const insights = [];
  if (snapshot.certificate && snapshot.certificate.daysUntilExpiration !== null && snapshot.certificate.daysUntilExpiration <= 30) {
    insights.push({
      id: "insight-cert",
      title:
        snapshot.certificate.daysUntilExpiration < 0
          ? "Certificado digital A1 vencido"
          : `Certificado digital vence em ${snapshot.certificate.daysUntilExpiration} dia(s)`,
      description: "Renove e faça upload do novo arquivo .pfx para evitar bloqueios na emissão de NF-e, NFC-e, CT-e e MDF-e.",
      impact: "ALTO",
      category: "CERTIFICADO",
      actionLabel: "Gerenciar certificado",
      actionHref: "/certificate",
    });
  }
  if (rejectedNfesCount > 0) {
    const firstRej = snapshot.rejectedNfes?.[0];
    insights.push({
      id: "insight-rejections",
      title: `${rejectedNfesCount} nota(s) rejeitada(s) na SEFAZ`,
      description: firstRej?.cStat
        ? `Principal ocorrência: cStat ${firstRej.cStat} — ${firstRej.xMotivo || "Revisar campos obrigatórios"}.`
        : "Há documentos rejeitados aguardando correção e retransmissão.",
      impact: "ALTO",
      category: "REJEICOES",
      actionLabel: "Corrigir rejeições",
      actionHref: "/rejections",
    });
  }
  if (totalProducts > productsWithNcm) {
    const missing = totalProducts - productsWithNcm;
    insights.push({
      id: "insight-ncm",
      title: `${missing} produto(s) sem NCM preenchido`,
      description: "Produtos sem NCM geram rejeições na emissão e inconsistências no SPED Fiscal (Registro 0200).",
      impact: "MEDIO",
      category: "CADASTRO",
      actionLabel: "Revisar produtos",
      actionHref: "/products",
    });
  }
  if (!closingApproved) {
    insights.push({
      id: "insight-closing",
      title: "Fechamento mensal pendente de aprovação",
      description: "Conclua a apuração mensal para liberar o SPED Fiscal e consolidar os impostos do período.",
      impact: "MEDIO",
      category: "FECHAMENTO",
      actionLabel: "Abrir fechamento mensal",
      actionHref: "/monthly-closing",
    });
  }
  if (insights.length === 0) {
    insights.push({
      id: "insight-healthy",
      title: "Operação fiscal em conformidade",
      description: "Nenhuma pendência crítica detectada. Continue acompanhando o SPED e o Radar Fiscal.",
      impact: "BAIXO",
      category: "CONFORMIDADE",
      actionLabel: "Consultar SPED",
      actionHref: "/sped",
    });
  }

  // Decisões recomendadas
  const decisions = insights.map((insight, idx) => ({
    id: `decision-${idx + 1}`,
    title: insight.title,
    rationale: insight.description,
    priority: insight.impact === "ALTO" ? "ALTA" : insight.impact === "MEDIO" ? "MEDIA" : "BAIXA",
    estimatedSavings: insight.impact === "ALTO" ? 1500 : insight.impact === "MEDIO" ? 500 : 0,
    actionLabel: insight.actionLabel,
    actionHref: insight.actionHref,
  }));

  // Benchmark contra metas de excelência fiscal
  const benchmark = {
    overallScore: score.value,
    targetScore: 95,
    metrics: [
      {
        id: "auth-rate",
        label: "Taxa de autorização SEFAZ",
        companyValue: authRatePct,
        targetValue: 99,
        unit: "%",
        status: authRatePct >= 99 ? "ATINGIDO" : authRatePct >= 95 ? "ATENCAO" : "ABAIXO",
      },
      {
        id: "critical-alerts",
        label: "Alertas críticos em aberto",
        companyValue: openCriticalAlerts,
        targetValue: 0,
        unit: "alertas",
        lowerIsBetter: true,
        status: openCriticalAlerts === 0 ? "ATINGIDO" : "ABAIXO",
      },
      {
        id: "ncm-coverage",
        label: "Produtos com NCM preenchido",
        companyValue: ncmCoveragePct,
        targetValue: 100,
        unit: "%",
        status: ncmCoveragePct >= 100 ? "ATINGIDO" : ncmCoveragePct >= 90 ? "ATENCAO" : "ABAIXO",
      },
      {
        id: "closing-status",
        label: "Fechamento mensal em dia",
        companyValue: closingApproved ? 100 : 0,
        targetValue: 100,
        unit: "%",
        status: closingApproved ? "ATINGIDO" : "ABAIXO",
      },
    ],
  };

  return {
    fiscal: {
      effectiveTaxRate,
      inboundTotal,
      outboundTotal,
      estimatedTaxes: {
        icms: icmsTotal,
        ipi: ipiTotal,
        pis: pisTotal,
        cofins: cofinsTotal,
        total: estimatedTaxTotal,
      },
      rejectedNotesCount: rejectedNfesCount,
      spedReadinessPct,
    },
    commerce: {
      revenueTotal: totalRevenue,
      averageTicket,
      documentsCount: totalDocs,
      topCounterparties: snapshot.topCounterparties || [],
    },
    insights,
    decisions,
    benchmark,
  };
}

export function answerFiscalQuestion(question, overview) {
  const q = String(question || "").toLowerCase();
  const { score, radar, autopilot, intelligence, realData } = overview;
  const openAlerts = radar.filter((a) => a.status !== "RESOLVED");
  const live = realData || null;

  if (q.includes("rejeit") || q.includes("cstat") || q.includes("sefaz")) {
    const count = intelligence.fiscal.rejectedNotesCount;
    return {
      answer:
        count > 0
          ? `Encontrei ${count} nota(s) fiscal(is) com rejeição na SEFAZ. Você pode corrigir os campos divergentes e retransmitir diretamente pelo módulo de Rejeições.`
          : "Ótima notícia: não há nenhuma nota fiscal rejeitada pendente na SEFAZ no momento.",
      suggestions:
        count > 0
          ? ["Abrir o painel de Rejeições para corrigir os cStats pendentes", "Executar auto-fix no Autopilot Fiscal"]
          : ["Manter a validação prévia antes da transmissão"],
      actions: count > 0 ? [{ label: "Ver rejeições", href: "/rejections" }] : [],
      confidence: 0.96,
      sources: ["nfe_documents", "fiscal_radar"],
      metrics: live,
    };
  }

  if (q.includes("certific")) {
    const certFactor = score.factors.find((f) => f.id === "digital-certificate");
    return {
      answer: certFactor
        ? `Situação do certificado digital: ${certFactor.details}`
        : "Não foi possível localizar informações do certificado digital.",
      suggestions: ["Verifique a validade do arquivo A1 (.pfx) com pelo menos 30 dias de antecedência."],
      actions: [{ label: "Gerenciar certificado", href: "/certificate" }],
      confidence: 0.97,
      sources: ["digital_certificates"],
      metrics: live,
    };
  }

  if (q.includes("fechamento") || q.includes("sped")) {
    const closingFactor = score.factors.find((f) => f.id === "monthly-closing");
    return {
      answer: `Prontidão para o SPED Fiscal: ${intelligence.fiscal.spedReadinessPct}%. ${closingFactor ? closingFactor.details : ""} Score fiscal atual: ${score.value}/100 (${score.classification}).`,
      suggestions: [
        "Conferir pendências críticas antes de gerar o arquivo SPED",
        "Aprovar o fechamento mensal no módulo de Fechamento",
      ],
      actions: [
        { label: "Abrir Fechamento Mensal", href: "/monthly-closing" },
        { label: "Abrir SPED Fiscal", href: "/sped" },
      ],
      confidence: 0.95,
      sources: ["monthly_tax_closings", "fiscal_score"],
      metrics: live,
    };
  }

  if (q.includes("imposto") || q.includes("tribut") || q.includes("icms") || q.includes("carga")) {
    const taxes = intelligence.fiscal.estimatedTaxes;
    return {
      answer: `Os impostos estimados do período somam ${formatBRL(taxes.total)} (carga efetiva de ${intelligence.fiscal.effectiveTaxRate}%): ICMS ${formatBRL(taxes.icms)}, IPI ${formatBRL(taxes.ipi)}, PIS ${formatBRL(taxes.pis)} e COFINS ${formatBRL(taxes.cofins)}.`,
      suggestions: ["Revisar regras fiscais por CFOP e NCM para otimizar créditos tributários."],
      actions: [
        { label: "Ver Inteligência Fiscal", href: "/fiscal-intelligence" },
        { label: "Ver Regras Fiscais", href: "/fiscal-rules" },
      ],
      confidence: 0.94,
      sources: ["fiscal_documents", "monthly_tax_closings"],
      metrics: live,
    };
  }

  if (q.includes("automatic") || q.includes("corrigir") || q.includes("autopilot")) {
    return {
      answer: `No Autopilot Fiscal há ${autopilot.summary.autoSafeCount} pendência(s) apta(s) para correção automática segura, ${autopilot.summary.requiresConfirmationCount} que exige(m) confirmação e ${autopilot.summary.manualCount} de ação manual.`,
      suggestions:
        autopilot.summary.autoSafeCount > 0
          ? ["Executar correção automática no Autopilot Fiscal"]
          : ["Nenhuma correção automática pendente no momento"],
      actions: [{ label: "Abrir Autopilot Fiscal", href: "/fiscal-autopilot" }],
      confidence: 0.95,
      sources: ["alerts", "nfe_documents"],
      metrics: live,
    };
  }

  if (live && (q.includes("pdv") || q.includes("balc") || q.includes("nfce") || q.includes("nfc-e"))) {
    const pdv = live.pdvSales;
    const nfe = live.nfeDocuments;
    return {
      answer: `No PDV da empresa constam ${pdv.totalCount} venda(s) registrada(s) somando ${formatBRL(pdv.totalAmount)} (${pdv.todayCount} venda(s) hoje totalizando ${formatBRL(pdv.todayAmount)}). No módulo fiscal há ${nfe.nfceCount} NFC-e (modelo 65) emitida(s).`,
      suggestions: ["Conferir fechamento de caixa do PDV", "Acompanhar NFC-e autorizadas no módulo fiscal"],
      actions: [{ label: "Abrir PDV", href: "/pdv" }],
      confidence: 0.97,
      sources: ["pdv_sales", "nfe_documents"],
      metrics: live,
    };
  }

  if (live && (q.includes("boleto") || q.includes("cnab") || q.includes("cobran"))) {
    const bol = live.boletos;
    return {
      answer: `A empresa possui ${bol.totalCount} boleto(s) registrado(s): ${bol.openCount} em aberto (${formatBRL(bol.openAmount)}), ${bol.overdueCount} vencido(s) (${formatBRL(bol.overdueAmount)}) e ${bol.paidCount} pago(s)/liquidado(s) (${formatBRL(bol.paidAmount)}).`,
      suggestions:
        bol.overdueCount > 0
          ? ["Priorizar a cobrança dos boletos vencidos", "Conferir retorno CNAB para baixa automática"]
          : ["Acompanhar os boletos a vencer no painel financeiro"],
      actions: [{ label: "Abrir Boletos", href: "/boletos" }],
      confidence: 0.97,
      sources: ["boletos", "receivables"],
      metrics: live,
    };
  }

  if (
    live &&
    (q.includes("receber") ||
      q.includes("pagar") ||
      q.includes("financeir") ||
      q.includes("fluxo") ||
      q.includes("inadimpl") ||
      q.includes("vencid") ||
      q.includes("saldo") ||
      q.includes("caixa"))
  ) {
    const rec = live.receivables;
    const pay = live.payables;
    const netOpen = round2(rec.openAmount - pay.openAmount);
    return {
      answer: `Panorama financeiro real: Contas a Receber tem ${rec.openCount} título(s) em aberto (${formatBRL(rec.openAmount)}, sendo ${rec.overdueCount} vencido(s) de ${formatBRL(rec.overdueAmount)}) e ${rec.settledCount} liquidado(s) (${formatBRL(rec.settledAmount)}). Contas a Pagar tem ${pay.openCount} título(s) em aberto (${formatBRL(pay.openAmount)}, ${pay.overdueCount} vencido(s)) e ${pay.paidCount} pago(s) (${formatBRL(pay.paidAmount)}). Saldo líquido previsto em aberto: ${formatBRL(netOpen)}.`,
      suggestions: [
        "Monitorar títulos vencidos no fluxo de caixa",
        "Conciliar recebimentos de PDV e boletos liquidados",
      ],
      actions: [{ label: "Abrir Financeiro", href: "/finance" }],
      confidence: 0.97,
      sources: ["receivables", "payables", "boletos"],
      metrics: live,
    };
  }

  if (live && (q.includes("produto") || q.includes("estoque") || q.includes("ncm"))) {
    const prod = live.products;
    return {
      answer: `Cadastro real de produtos: ${prod.totalActive} produto(s) ativo(s), sendo ${prod.withNcm} com NCM preenchido e ${prod.lowStockCount} com estoque baixo/mínimo atingido (${prod.outOfStockCount} zerado(s) ou negativo(s)).`,
      suggestions:
        prod.lowStockCount > 0
          ? ["Repor os produtos com estoque mínimo atingido", "Validar NCM dos produtos pendentes"]
          : ["Manter o cadastro de NCM e estoque sempre atualizado"],
      actions: [{ label: "Abrir Produtos", href: "/products" }],
      confidence: 0.97,
      sources: ["products", "stock_movements"],
      metrics: live,
    };
  }

  if (live && (q.includes("cliente") || q.includes("comprador") || q.includes("carteira"))) {
    const cli = live.clients;
    return {
      answer: `A empresa possui ${cli.totalCount} cliente(s) cadastrado(s) na base ativa (${cli.pjCount} PJ e ${cli.pfCount} PF).`,
      suggestions: ["Manter dados cadastrais e inscrição estadual dos clientes atualizados para evitar rejeições SEFAZ."],
      actions: [{ label: "Abrir Clientes", href: "/clients" }],
      confidence: 0.97,
      sources: ["clients"],
      metrics: live,
    };
  }

  if (live && (q.includes("nota") || q.includes("nfe") || q.includes("nf-e") || q.includes("faturament") || q.includes("emitid"))) {
    const nfe = live.nfeDocuments;
    return {
      answer: `Documentos fiscais emitidos pela empresa: ${nfe.totalCount} nota(s) no total (${nfe.authorizedCount} autorizada(s) somando ${formatBRL(nfe.authorizedTotalAmount)}, ${nfe.nfceCount} NFC-e modelo 65 e ${nfe.rejectedCount} rejeitada(s)/com erro).`,
      suggestions:
        nfe.rejectedCount > 0
          ? ["Corrigir as notas rejeitadas para regularizar o faturamento"]
          : ["Acompanhar o fechamento mensal das notas autorizadas"],
      actions: [{ label: "Abrir Notas Fiscais", href: "/nfe" }],
      confidence: 0.97,
      sources: ["nfe_documents", "nfe_totals"],
      metrics: live,
    };
  }

  const liveSummary = live
    ? ` Dados reais da empresa: ${live.nfeDocuments.totalCount} NF-e/NFC-e (${live.nfeDocuments.authorizedCount} autorizadas, ${formatBRL(live.nfeDocuments.authorizedTotalAmount)}), ${live.pdvSales.totalCount} venda(s) no PDV (${formatBRL(live.pdvSales.totalAmount)}), ${live.receivables.openCount} conta(s) a receber em aberto (${formatBRL(live.receivables.openAmount)}), ${live.payables.openCount} conta(s) a pagar em aberto (${formatBRL(live.payables.openAmount)}), ${live.boletos.openCount} boleto(s) em aberto (${formatBRL(live.boletos.openAmount)}), ${live.products.totalActive} produto(s) ativo(s) e ${live.clients.totalCount} cliente(s).`
    : "";

  // Resposta geral consolidada (pendências / visão geral)
  return {
    answer: `Resumo fiscal da empresa: Score ${score.value}/100 (${score.classification}), ${openAlerts.length} alerta(s) em aberto no Radar Fiscal, ${intelligence.fiscal.rejectedNotesCount} nota(s) rejeitada(s), prontidão SPED de ${intelligence.fiscal.spedReadinessPct}% e ${autopilot.summary.autoSafeCount} item(ns) prontos para correção automática.${liveSummary}`,
    suggestions: score.recommendedActions.slice(0, 3),
    actions: [
      { label: "Abrir Radar Fiscal", href: "/fiscal-radar" },
      { label: "Abrir Autopilot", href: "/fiscal-autopilot" },
    ],
    confidence: 0.93,
    sources: [
      "fiscal_documents",
      "nfe_documents",
      "receivables",
      "payables",
      "boletos",
      "products",
      "clients",
      "pdv_sales",
      "alerts",
      "digital_certificates",
      "monthly_tax_closings",
    ],
    metrics: live,
  };
}

export async function getFiscalAiOverview(companyId) {
  const snapshot = {
    totalDocuments: 0,
    fullXmlDocuments: 0,
    inboundTotal: 0,
    outboundTotal: 0,
    totalAmount: 0,
    icmsTotal: 0,
    ipiTotal: 0,
    pisTotal: 0,
    cofinsTotal: 0,
    topCounterparties: [],
    totalNfes: 0,
    rejectedNfesCount: 0,
    rejectedNfes: [],
    alerts: [],
    openCriticalAlerts: 0,
    latestClosing: null,
    certificate: null,
    totalProducts: 0,
    productsWithNcm: 0,
    taxRulesCount: 0,
  };

  // 1. Documentos fiscais
  try {
    const [totalDocs, fullXmlDocs, aggAll, aggIn, aggOut, recentDocs] = await Promise.all([
      prisma.fiscalDocument.count({ where: { companyId } }),
      prisma.fiscalDocument.count({ where: { companyId, isSummary: false } }),
      prisma.fiscalDocument.aggregate({
        where: { companyId, isCancelled: false },
        _sum: { totalAmount: true, icmsAmount: true, ipiAmount: true, pisAmount: true, cofinsAmount: true },
      }),
      prisma.fiscalDocument.aggregate({
        where: { companyId, isCancelled: false, operationDirection: "INBOUND" },
        _sum: { totalAmount: true },
      }),
      prisma.fiscalDocument.aggregate({
        where: { companyId, isCancelled: false, operationDirection: "OUTBOUND" },
        _sum: { totalAmount: true },
      }),
      prisma.fiscalDocument.findMany({
        where: { companyId, isCancelled: false },
        select: { issuerName: true, recipientName: true, operationDirection: true, totalAmount: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    snapshot.totalDocuments = totalDocs;
    snapshot.fullXmlDocuments = fullXmlDocs;
    snapshot.totalAmount = toNumber(aggAll._sum.totalAmount);
    snapshot.inboundTotal = toNumber(aggIn._sum.totalAmount);
    snapshot.outboundTotal = toNumber(aggOut._sum.totalAmount);
    snapshot.icmsTotal = toNumber(aggAll._sum.icmsAmount);
    snapshot.ipiTotal = toNumber(aggAll._sum.ipiAmount);
    snapshot.pisTotal = toNumber(aggAll._sum.pisAmount);
    snapshot.cofinsTotal = toNumber(aggAll._sum.cofinsAmount);

    const cpMap = new Map();
    for (const doc of recentDocs) {
      const name =
        doc.operationDirection === "INBOUND"
          ? doc.issuerName || "Fornecedor não identificado"
          : doc.recipientName || doc.issuerName || "Cliente não identificado";
      const current = cpMap.get(name) || { name, totalAmount: 0, documentsCount: 0 };
      current.totalAmount = round2(current.totalAmount + toNumber(doc.totalAmount));
      current.documentsCount += 1;
      cpMap.set(name, current);
    }
    snapshot.topCounterparties = Array.from(cpMap.values())
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 5);
  } catch {
    // fallback seguro
  }

  // 2. NF-e / Rejeições
  try {
    const [totalNfes, rejectedNfes] = await Promise.all([
      prisma.nfeDocument.count({ where: { companyId, deletedAt: null } }),
      prisma.nfeDocument.findMany({
        where: { companyId, deletedAt: null, status: { in: ["REJEITADA", "ERRO"] } },
        select: { id: true, numero: true, cStat: true, xMotivo: true, updatedAt: true },
        orderBy: { updatedAt: "desc" },
        take: 25,
      }),
    ]);
    snapshot.totalNfes = totalNfes;
    snapshot.rejectedNfes = rejectedNfes;
    snapshot.rejectedNfesCount = rejectedNfes.length;
  } catch {
    // fallback seguro
  }

  // 3. Alertas
  try {
    const alerts = await prisma.alert.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    snapshot.alerts = alerts;
    snapshot.openCriticalAlerts = alerts.filter(
      (a) => String(a.status || "").toLowerCase() !== "resolved" && normalizeRiskLevel(a.severity) === "CRITICAL",
    ).length;
  } catch {
    // fallback seguro
  }

  // 4. Fechamento mensal
  try {
    snapshot.latestClosing = await prisma.monthlyTaxClosing.findFirst({
      where: { companyId },
      orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
    });
  } catch {
    // fallback seguro
  }

  // 5. Certificado digital
  try {
    const cert = await prisma.digitalCertificate.findFirst({
      where: { companyId, status: "active" },
      orderBy: { validUntil: "desc" },
    });
    if (cert) {
      const daysUntilExpiration = cert.validUntil
        ? Math.ceil((new Date(cert.validUntil).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
        : null;
      snapshot.certificate = {
        id: cert.id,
        validUntil: cert.validUntil,
        daysUntilExpiration,
        status: cert.status,
      };
    }
  } catch {
    // fallback seguro
  }

  // 6. Produtos e NCM
  try {
    const [totalProducts, productsWithNcm] = await Promise.all([
      prisma.product.count({ where: { companyId, active: true } }),
      prisma.product.count({
        where: { companyId, active: true, ncm: { not: null }, NOT: { ncm: "" } },
      }),
    ]);
    snapshot.totalProducts = totalProducts;
    snapshot.productsWithNcm = productsWithNcm;
  } catch {
    // fallback seguro
  }

  // 7. Regras fiscais
  try {
    snapshot.taxRulesCount = await prisma.taxRule.count({ where: { companyId } });
  } catch {
    // fallback seguro
  }

  // 8. Dados operacionais e financeiros REAIS da empresa ativa (NfeDocument, Receivable, Payable, Boleto, Product, Client, PdvSale)
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const realData = {
    nfeDocuments: {
      totalCount: snapshot.totalNfes,
      authorizedCount: 0,
      nfceCount: 0,
      rejectedCount: snapshot.rejectedNfesCount,
      authorizedTotalAmount: 0,
    },
    receivables: {
      totalCount: 0,
      openCount: 0,
      openAmount: 0,
      overdueCount: 0,
      overdueAmount: 0,
      settledCount: 0,
      settledAmount: 0,
    },
    payables: {
      totalCount: 0,
      openCount: 0,
      openAmount: 0,
      overdueCount: 0,
      overdueAmount: 0,
      paidCount: 0,
      paidAmount: 0,
    },
    boletos: {
      totalCount: 0,
      openCount: 0,
      openAmount: 0,
      overdueCount: 0,
      overdueAmount: 0,
      paidCount: 0,
      paidAmount: 0,
    },
    products: {
      totalActive: snapshot.totalProducts,
      withNcm: snapshot.productsWithNcm,
      lowStockCount: 0,
      outOfStockCount: 0,
    },
    clients: {
      totalCount: 0,
      pjCount: 0,
      pfCount: 0,
    },
    pdvSales: {
      totalCount: 0,
      totalAmount: 0,
      todayCount: 0,
      todayAmount: 0,
    },
  };

  try {
    const [authorizedCount, nfceCount, authorizedTotals] = await Promise.all([
      prisma.nfeDocument.count({ where: { companyId, deletedAt: null, status: "AUTORIZADA" } }),
      prisma.nfeDocument.count({ where: { companyId, deletedAt: null, modelo: "65" } }),
      prisma.nfeTotal.aggregate({
        where: { companyId, document: { deletedAt: null, status: "AUTORIZADA" } },
        _sum: { valorTotal: true },
      }),
    ]);
    realData.nfeDocuments.authorizedCount = authorizedCount;
    realData.nfeDocuments.nfceCount = nfceCount;
    realData.nfeDocuments.authorizedTotalAmount = round2(authorizedTotals._sum.valorTotal);
  } catch {
    // fallback seguro
  }

  try {
    const [recTotal, recOpen, recOverdue, recSettled] = await Promise.all([
      prisma.receivable.count({ where: { companyId, status: { not: "CANCELED" } } }),
      prisma.receivable.aggregate({
        where: { companyId, status: { in: ["OPEN", "PARTIAL"] } },
        _count: { id: true },
        _sum: { amount: true },
      }),
      prisma.receivable.aggregate({
        where: { companyId, status: { in: ["OPEN", "PARTIAL"] }, dueDate: { lt: now } },
        _count: { id: true },
        _sum: { amount: true },
      }),
      prisma.receivable.aggregate({
        where: { companyId, status: "SETTLED" },
        _count: { id: true },
        _sum: { paidAmount: true, amount: true },
      }),
    ]);
    realData.receivables = {
      totalCount: recTotal,
      openCount: recOpen._count.id || 0,
      openAmount: round2(recOpen._sum.amount),
      overdueCount: recOverdue._count.id || 0,
      overdueAmount: round2(recOverdue._sum.amount),
      settledCount: recSettled._count.id || 0,
      settledAmount: round2(recSettled._sum.paidAmount || recSettled._sum.amount),
    };
  } catch {
    // fallback seguro
  }

  try {
    const [payTotal, payOpen, payOverdue, payPaid] = await Promise.all([
      prisma.payable.count({ where: { companyId, status: { not: "CANCELED" } } }),
      prisma.payable.aggregate({
        where: { companyId, status: { in: ["OPEN", "PARTIAL"] } },
        _count: { id: true },
        _sum: { amount: true },
      }),
      prisma.payable.aggregate({
        where: { companyId, status: { in: ["OPEN", "PARTIAL"] }, dueDate: { lt: now } },
        _count: { id: true },
        _sum: { amount: true },
      }),
      prisma.payable.aggregate({
        where: { companyId, status: { in: ["PAID", "SETTLED"] } },
        _count: { id: true },
        _sum: { amount: true },
      }),
    ]);
    realData.payables = {
      totalCount: payTotal,
      openCount: payOpen._count.id || 0,
      openAmount: round2(payOpen._sum.amount),
      overdueCount: payOverdue._count.id || 0,
      overdueAmount: round2(payOverdue._sum.amount),
      paidCount: payPaid._count.id || 0,
      paidAmount: round2(payPaid._sum.amount),
    };
  } catch {
    // fallback seguro
  }

  try {
    const openBoletoStatuses = [
      "AGUARDANDO_EMISSAO",
      "AGUARDANDO_REGISTRO",
      "REGISTRADO",
      "EMITIDO",
      "ENVIADO",
      "VISUALIZADO",
      "VENCIDO",
    ];
    const [bolTotal, bolOpen, bolOverdue, bolPaid] = await Promise.all([
      prisma.boleto.count({ where: { companyId, status: { not: "CANCELADO" } } }),
      prisma.boleto.aggregate({
        where: { companyId, status: { in: openBoletoStatuses } },
        _count: { id: true },
        _sum: { amount: true },
      }),
      prisma.boleto.aggregate({
        where: {
          companyId,
          OR: [
            { status: "VENCIDO" },
            { status: { in: openBoletoStatuses }, dueDate: { lt: now } },
          ],
        },
        _count: { id: true },
        _sum: { amount: true },
      }),
      prisma.boleto.aggregate({
        where: { companyId, status: { in: ["PAGO", "LIQUIDADO"] } },
        _count: { id: true },
        _sum: { amount: true, paidAmount: true },
      }),
    ]);
    realData.boletos = {
      totalCount: bolTotal,
      openCount: bolOpen._count.id || 0,
      openAmount: round2(bolOpen._sum.amount),
      overdueCount: bolOverdue._count.id || 0,
      overdueAmount: round2(bolOverdue._sum.amount),
      paidCount: bolPaid._count.id || 0,
      paidAmount: round2(bolPaid._sum.paidAmount || bolPaid._sum.amount),
    };
  } catch {
    // fallback seguro
  }

  try {
    const activeProducts = await prisma.product.findMany({
      where: { companyId, active: true },
      select: { stock: true, stockMin: true },
    });
    let lowStockCount = 0;
    let outOfStockCount = 0;
    for (const p of activeProducts) {
      const stock = Number(p.stock || 0);
      if (stock <= 0) outOfStockCount += 1;
      if (p.stockMin !== null && p.stockMin !== undefined && stock <= Number(p.stockMin)) {
        lowStockCount += 1;
      }
    }
    realData.products.lowStockCount = lowStockCount;
    realData.products.outOfStockCount = outOfStockCount;
  } catch {
    // fallback seguro
  }

  try {
    const [totalClients, pjCount, pfCount] = await Promise.all([
      prisma.client.count({ where: { companyId } }),
      prisma.client.count({ where: { companyId, tipoPessoa: "PJ" } }),
      prisma.client.count({ where: { companyId, tipoPessoa: "PF" } }),
    ]);
    realData.clients = { totalCount: totalClients, pjCount, pfCount };
  } catch {
    // fallback seguro
  }

  try {
    const [pdvAll, pdvToday] = await Promise.all([
      prisma.pdvSale.aggregate({
        where: { companyId },
        _count: { id: true },
        _sum: { totalAmount: true },
      }),
      prisma.pdvSale.aggregate({
        where: { companyId, createdAt: { gte: startOfToday } },
        _count: { id: true },
        _sum: { totalAmount: true },
      }),
    ]);
    realData.pdvSales = {
      totalCount: pdvAll._count.id || 0,
      totalAmount: round2(pdvAll._sum.totalAmount),
      todayCount: pdvToday._count.id || 0,
      todayAmount: round2(pdvToday._sum.totalAmount),
    };
  } catch {
    // fallback seguro
  }

  const score = calculateFiscalScore(snapshot);
  const radar = normalizeRadarAlerts(snapshot.alerts, snapshot.rejectedNfes, snapshot.certificate);
  const autopilot = buildAutopilotState(radar, snapshot, score.value);
  const intelligence = buildIntelligenceModules(snapshot, score, radar);

  return {
    generatedAt: new Date().toISOString(),
    score,
    radar,
    autopilot,
    intelligence,
    realData,
    rulesCount: snapshot.taxRulesCount,
  };
}

export async function askFiscalAiForCompany(companyId, question) {
  const overview = await getFiscalAiOverview(companyId);
  return answerFiscalQuestion(question, overview);
}

export async function executeRadarAlertAction(companyId, alertId, action) {
  const normalizedAction = String(action || "RESOLVE").toUpperCase();

  if (alertId.startsWith("cert-")) {
    const certId = alertId.replace("cert-", "");
    const existingCert = await prisma.digitalCertificate.findFirst({ where: { id: certId, companyId } });
    if (!existingCert) {
      throw new AppError("Certificado digital não encontrado.", "FISCAL_AI_ALERT_NOT_FOUND", 404);
    }
    return {
      id: alertId,
      action: normalizedAction,
      status: normalizedAction === "SEND_ACCOUNTANT" ? "WAITING_ACCOUNTANT" : "OPEN",
      updatedAt: new Date().toISOString(),
    };
  }

  if (alertId.startsWith("nfe-rej-")) {
    const nfeId = alertId.replace("nfe-rej-", "");
    const existing = await prisma.nfeDocument.findFirst({ where: { id: nfeId, companyId } });
    if (!existing) {
      throw new AppError("Documento fiscal não encontrado.", "FISCAL_AI_ALERT_NOT_FOUND", 404);
    }
    if (normalizedAction === "AUTO_FIX" || normalizedAction === "APPLY_AI" || normalizedAction === "RESOLVE") {
      await prisma.nfeDocument.update({
        where: { id: nfeId },
        data: { status: "RASCUNHO", cStat: null, xMotivo: "Preparado para correção via FiscalAI" },
      });
    }
    return {
      id: alertId,
      action: normalizedAction,
      status: normalizedAction === "SEND_ACCOUNTANT" ? "WAITING_ACCOUNTANT" : "RESOLVED",
      updatedAt: new Date().toISOString(),
    };
  }

  const alert = await prisma.alert.findFirst({ where: { id: alertId, companyId } });
  if (!alert) {
    throw new AppError("Alerta fiscal não encontrado.", "FISCAL_AI_ALERT_NOT_FOUND", 404);
  }

  const isResolveAction = ["AUTO_FIX", "RESOLVE", "APPLY_AI"].includes(normalizedAction);
  const updated = await prisma.alert.update({
    where: { id: alert.id },
    data: isResolveAction
      ? { status: "resolved", resolvedAt: new Date(), readAt: alert.readAt || new Date() }
      : { status: "open", readAt: new Date() },
  });

  return {
    id: updated.id,
    title: updated.title,
    description: updated.message,
    riskLevel: isResolveAction ? "LOW" : normalizeRiskLevel(updated.severity),
    category: String(updated.type || "COMPLIANCE").toUpperCase(),
    estimatedImpact: isResolveAction ? 0 : 250,
    status: isResolveAction ? "RESOLVED" : "OPEN",
    action: normalizedAction,
    actions: [normalizedAction],
    updatedAt: new Date().toISOString(),
  };
}

export async function listFiscalRules(companyId) {
  const rules = await prisma.taxRule.findMany({
    where: { companyId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return rules.map((r) => ({
    id: r.id,
    taxRegime: r.taxRegime,
    uf: r.uf,
    cfop: r.cfop,
    ncm: r.ncm,
    cst: r.cst,
    csosn: r.csosn,
    taxType: r.taxType,
    operationDirection: r.operationDirection,
    rate: toNumber(r.rate),
    creditAllowed: r.creditAllowed,
    debitAllowed: r.debitAllowed,
    effectiveFrom: r.effectiveFrom,
    effectiveUntil: r.effectiveUntil,
    createdAt: r.createdAt,
  }));
}

export async function createFiscalRule(companyId, payload = {}) {
  const taxRegime = String(payload.taxRegime ?? "SIMPLES_NACIONAL").trim().slice(0, 40);
  const taxType = String(payload.taxType ?? "ICMS").trim().toUpperCase().slice(0, 30);
  const rate = toNumber(payload.rate);

  if (!taxType) {
    throw new AppError("Campo 'taxType' é obrigatório.", "FISCAL_RULE_TAX_TYPE_REQUIRED", 400);
  }
  if (rate < 0 || rate > 100) {
    throw new AppError("Campo 'rate' deve estar entre 0 e 100.", "FISCAL_RULE_INVALID_RATE", 400);
  }

  const created = await prisma.taxRule.create({
    data: {
      companyId,
      taxRegime,
      uf: payload.uf ? String(payload.uf).trim().toUpperCase().slice(0, 2) : null,
      cfop: payload.cfop ? String(payload.cfop).trim().slice(0, 10) : null,
      ncm: payload.ncm ? String(payload.ncm).trim().slice(0, 20) : null,
      cst: payload.cst ? String(payload.cst).trim().slice(0, 10) : null,
      csosn: payload.csosn ? String(payload.csosn).trim().slice(0, 10) : null,
      taxType,
      operationDirection: payload.operationDirection ? String(payload.operationDirection).trim().toUpperCase().slice(0, 30) : "OUTBOUND",
      rate,
      creditAllowed: Boolean(payload.creditAllowed),
      debitAllowed: Boolean(payload.debitAllowed),
      effectiveFrom: payload.effectiveFrom ? new Date(payload.effectiveFrom) : new Date(),
      effectiveUntil: payload.effectiveUntil ? new Date(payload.effectiveUntil) : null,
    },
  });

  return {
    ...created,
    rate: toNumber(created.rate),
  };
}

export async function deleteFiscalRule(companyId, ruleId) {
  const existing = await prisma.taxRule.findFirst({ where: { id: ruleId, companyId } });
  if (!existing) {
    throw new AppError("Regra fiscal não encontrada.", "FISCAL_RULE_NOT_FOUND", 404);
  }
  await prisma.taxRule.delete({ where: { id: ruleId } });
  return { id: ruleId, deleted: true };
}
