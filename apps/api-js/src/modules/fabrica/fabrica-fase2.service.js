import crypto from "node:crypto";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import {
  calculateBomRequirements,
  generateEan13,
  round2,
  round4,
  slugifyCode,
} from "./fabrica.service.js";

// ============================================================================
// CONSTANTS
// ============================================================================

export const QUALITY_GATES = Object.freeze(["IQC", "IPC", "PSI"]);

export const QUALITY_DECISIONS = Object.freeze([
  "APROVADO",
  "RETRABALHO",
  "SEGUNDA_LINHA",
  "SUCATA",
  "REPROVADO",
]);

export const BLOCKING_QUALITY_DECISIONS = Object.freeze([
  "RETRABALHO",
  "REPROVADO",
  "SUCATA",
]);

export const REASON_REQUIRED_DECISIONS = Object.freeze([
  "RETRABALHO",
  "SEGUNDA_LINHA",
  "SUCATA",
  "REPROVADO",
]);

export const DEFECT_SEVERITIES = Object.freeze(["CRITICO", "MAIOR", "MENOR"]);

export const ISO_2859_1_LEVEL_II_TABLE = Object.freeze([
  { min: 1, max: 1, amostra: 1, codigo: "A" },
  { min: 2, max: 8, amostra: 2, codigo: "A" },
  { min: 9, max: 15, amostra: 3, codigo: "B" },
  { min: 16, max: 25, amostra: 5, codigo: "C" },
  { min: 26, max: 50, amostra: 8, codigo: "D" },
  { min: 51, max: 90, amostra: 13, codigo: "E" },
  { min: 91, max: 150, amostra: 20, codigo: "F" },
  { min: 151, max: 280, amostra: 32, codigo: "G" },
  { min: 281, max: 500, amostra: 50, codigo: "H" },
  { min: 501, max: 1200, amostra: 80, codigo: "J" },
  { min: 1201, max: 3200, amostra: 125, codigo: "K" },
  { min: 3201, max: 10000, amostra: 200, codigo: "L" },
  { min: 10001, max: null, amostra: 315, codigo: "M" },
]);

export const INDUSTRY_COST_BENCHMARKS = Object.freeze({
  material: { minPct: 40, maxPct: 50, label: "Material (40-50%)" },
  labor: { minPct: 20, maxPct: 30, label: "Mão de obra (20-30%)" },
  tooling: { minPct: 5, maxPct: 10, label: "Tooling / Formas e Facas (5-10%)" },
  overhead: { minPct: 10, maxPct: 15, label: "Overhead / Indiretos (10-15%)" },
  perdaCouro: { minPct: 8, maxPct: 12, label: "Perda de couro (8-12%)" },
});

// ============================================================================
// 2.1 QUALIDADE — PURE RULES
// ============================================================================

export function getIso2859SampleSize(loteTamanho) {
  const n = Number(loteTamanho);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AppError(
      "Tamanho do lote deve ser um inteiro positivo.",
      "INVALID_LOT_SIZE",
      422,
      [],
      { field: "loteTamanho" },
    );
  }
  if (n === 1) return 1;
  for (const row of ISO_2859_1_LEVEL_II_TABLE) {
    if (n >= row.min && (row.max === null || n <= row.max)) {
      return row.amostra;
    }
  }
  return 315;
}

export function computeGatesStatus(inspections = []) {
  const byGate = {
    IQC: { realizado: false, aprovado: false, ultimaDecisao: null, ultimaInspecaoId: null },
    IPC: { realizado: false, aprovado: false, ultimaDecisao: null, ultimaInspecaoId: null },
    PSI: { realizado: false, aprovado: false, ultimaDecisao: null, ultimaInspecaoId: null },
  };

  const sorted = [...inspections].sort(
    (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
  );

  for (const insp of sorted) {
    const g = String(insp.gate || "").toUpperCase();
    if (!byGate[g]) continue;
    byGate[g].realizado = true;
    byGate[g].ultimaDecisao = insp.decisao;
    byGate[g].ultimaInspecaoId = insp.id || null;
    if (insp.decisao === "APROVADO") {
      byGate[g].aprovado = true;
    }
  }

  let proximoGate = "IQC";
  if (byGate.IQC.aprovado && !byGate.IPC.aprovado) {
    proximoGate = "IPC";
  } else if (byGate.IQC.aprovado && byGate.IPC.aprovado && !byGate.PSI.aprovado) {
    proximoGate = "PSI";
  } else if (byGate.IQC.aprovado && byGate.IPC.aprovado && byGate.PSI.aprovado) {
    proximoGate = "CONCLUIDO";
  }

  return { proximoGate, gatesStatus: byGate };
}

export function validateGateOrder(gate, existingInspections = []) {
  const normalized = String(gate || "").trim().toUpperCase();
  if (!QUALITY_GATES.includes(normalized)) {
    throw new AppError(
      `Gate de qualidade inválido. Use: ${QUALITY_GATES.join(", ")}.`,
      "INVALID_QUALITY_GATE",
      422,
      [],
      { field: "gate" },
    );
  }

  const { gatesStatus } = computeGatesStatus(existingInspections);

  if (normalized === "IPC" && !gatesStatus.IQC.aprovado) {
    throw new AppError(
      "Gate IPC bloqueado: IQC nao aprovado para este talão.",
      "QUALITY_GATE_ORDER_VIOLATION",
      422,
      [],
      { field: "gate" },
    );
  }

  if (normalized === "PSI" && !gatesStatus.IPC.aprovado) {
    throw new AppError(
      "Gate PSI bloqueado: IPC nao aprovado para este talão.",
      "QUALITY_GATE_ORDER_VIOLATION",
      422,
      [],
      { field: "gate" },
    );
  }

  return normalized;
}

export function evaluateLabTest(payload) {
  const teste = String(payload?.teste || "").trim().toUpperCase();
  const rawSubtipo = payload?.subtipo ? String(payload.subtipo).trim().toLowerCase() : null;
  const rawValor =
    teste === "FLEXAO" && payload?.trincaMm !== undefined && payload?.trincaMm !== null
      ? payload.trincaMm
      : payload?.resultadoValor;
  const resultadoValor = Number(rawValor);

  if (!Number.isFinite(resultadoValor)) {
    throw new AppError(
      "resultadoValor numérico é obrigatório para teste laboratorial.",
      "INVALID_LAB_VALUE",
      422,
      [],
      { field: "resultadoValor" },
    );
  }

  let limiteMin = null;
  let limiteMax = null;
  let unidade = payload?.unidade ? String(payload.unidade).trim() : "";
  let aprovado = false;
  let subtipo = rawSubtipo;

  switch (teste) {
    case "PEEL": {
      const isCasual = rawSubtipo === "casual";
      limiteMin = isCasual ? 3.0 : 4.0;
      unidade = unidade || "N/mm";
      subtipo = rawSubtipo || "tenis";
      aprovado = resultadoValor >= limiteMin;
      break;
    }
    case "FLEXAO": {
      limiteMax = 2.0;
      unidade = unidade || "mm";
      aprovado = resultadoValor <= 2.0;
      break;
    }
    case "ABRASAO": {
      limiteMax = 180;
      unidade = unidade || "mm3";
      aprovado = resultadoValor <= 180;
      break;
    }
    case "HIDROLISE": {
      limiteMin = 3.0;
      unidade = unidade || "N/mm";
      aprovado = resultadoValor >= 3.0;
      break;
    }
    case "QUIMICO": {
      if (rawSubtipo === "svhc") {
        limiteMax = 0.1;
        unidade = unidade || "%";
        aprovado = resultadoValor < 0.1;
      } else if (rawSubtipo === "cr6") {
        limiteMax = 3;
        unidade = unidade || "mg/kg";
        aprovado = resultadoValor < 3;
      } else if (rawSubtipo === "azo") {
        limiteMax = 30;
        unidade = unidade || "mg/kg";
        aprovado = resultadoValor < 30;
      } else if (rawSubtipo === "ftalato") {
        limiteMax = 1000;
        unidade = unidade || "ppm";
        aprovado = resultadoValor < 1000;
      } else if (rawSubtipo === "dmf") {
        limiteMin = 0;
        limiteMax = 0;
        unidade = unidade || "mg/kg";
        aprovado = resultadoValor === 0;
      } else {
        throw new AppError(
          "Subtipo químico inválido. Use: svhc, cr6, azo, ftalato ou dmf.",
          "INVALID_LAB_SUBTYPE",
          422,
          [],
          { field: "subtipo" },
        );
      }
      break;
    }
    case "COSTURA": {
      limiteMin = 15;
      unidade = unidade || "N/mm";
      aprovado = resultadoValor >= 15;
      break;
    }
    case "ILHOS": {
      limiteMin = 250;
      unidade = unidade || "N";
      aprovado = resultadoValor >= 250;
      break;
    }
    default: {
      throw new AppError(
        "Tipo de teste laboratorial inválido. Use: PEEL, FLEXAO, ABRASAO, HIDROLISE, QUIMICO, COSTURA ou ILHOS.",
        "INVALID_LAB_TEST",
        422,
        [],
        { field: "teste" },
      );
    }
  }

  return {
    teste,
    subtipo,
    resultadoValor: round4(resultadoValor),
    unidade,
    limiteMin: limiteMin !== null ? round4(limiteMin) : null,
    limiteMax: limiteMax !== null ? round4(limiteMax) : null,
    aprovado,
    observacao: payload?.observacao ? String(payload.observacao).trim() : null,
  };
}

export function validateQualityInspectionPayload({ body, talao, existingInspections = [] }) {
  const gate = validateGateOrder(body?.gate, existingInspections);

  const expectedLot = Number(talao.qtdTotalPares);
  let loteTamanho = expectedLot;
  if (body?.loteTamanho !== undefined && body?.loteTamanho !== null && body?.loteTamanho !== "") {
    const parsedLot = Number(body.loteTamanho);
    if (!Number.isInteger(parsedLot) || parsedLot !== expectedLot) {
      throw new AppError(
        `Tamanho do lote (${body.loteTamanho}) difere da quantidade total de pares do talão (${expectedLot}).`,
        "LOT_SIZE_MISMATCH",
        422,
        [],
        { field: "loteTamanho" },
      );
    }
    loteTamanho = parsedLot;
  }

  const amostraSugerida = getIso2859SampleSize(loteTamanho);
  let amostraTamanho = amostraSugerida;
  if (body?.amostraTamanho !== undefined && body?.amostraTamanho !== null && body?.amostraTamanho !== "") {
    const parsedSample = Number(body.amostraTamanho);
    if (!Number.isInteger(parsedSample) || parsedSample < amostraSugerida) {
      throw new AppError(
        `Amostra (${body.amostraTamanho}) menor que o mínimo ISO 2859-1 Nível II (${amostraSugerida}) para lote de ${loteTamanho} pares.`,
        "AQL_SAMPLE_TOO_SMALL",
        422,
        [],
        { field: "amostraTamanho", amostraSugerida },
      );
    }
    amostraTamanho = parsedSample;
  }

  const decisao = String(body?.decisao || "").trim().toUpperCase();
  if (!QUALITY_DECISIONS.includes(decisao)) {
    throw new AppError(
      `Decisão inválida. Use: ${QUALITY_DECISIONS.join(", ")}.`,
      "INVALID_QUALITY_DECISION",
      422,
      [],
      { field: "decisao" },
    );
  }

  const motivo = body?.motivo ? String(body.motivo).trim() : null;
  const rawDefeitos = Array.isArray(body?.defeitos) ? body.defeitos : [];
  const defeitos = rawDefeitos.map((d, idx) => {
    const tipoDefeito = String(d?.tipoDefeito || d?.tipo || "").trim();
    if (!tipoDefeito) {
      throw new AppError(
        `Defeito ${idx + 1}: tipoDefeito é obrigatório.`,
        "QUALITY_DEFECT_INVALID",
        422,
        [],
        { field: `defeitos[${idx}].tipoDefeito` },
      );
    }
    const gravidade = String(d?.gravidade || "MAIOR").trim().toUpperCase();
    if (!DEFECT_SEVERITIES.includes(gravidade)) {
      throw new AppError(
        `Defeito ${idx + 1}: gravidade inválida. Use CRITICO, MAIOR ou MENOR.`,
        "QUALITY_DEFECT_INVALID",
        422,
        [],
        { field: `defeitos[${idx}].gravidade` },
      );
    }
    return {
      parSkuId: d?.parSkuId || null,
      tipoDefeito,
      gravidade,
      fotoUrl: d?.fotoUrl ? String(d.fotoUrl).trim() : null,
      descricao: d?.descricao ? String(d.descricao).trim() : null,
      etapaOndeEncontrado: d?.etapaOndeEncontrado ? String(d.etapaOndeEncontrado).trim() : null,
    };
  });

  if (REASON_REQUIRED_DECISIONS.includes(decisao)) {
    if (!motivo) {
      throw new AppError(
        `Motivo é obrigatório para decisão ${decisao}.`,
        "QUALITY_REASON_REQUIRED",
        422,
        [],
        { field: "motivo" },
      );
    }
    if (defeitos.length === 0) {
      throw new AppError(
        `Informe ao menos 1 defeito em defeitos[] para decisão ${decisao}.`,
        "QUALITY_DEFECTS_REQUIRED",
        422,
        [],
        { field: "defeitos" },
      );
    }
  }

  const rawLabTests = Array.isArray(body?.labTests) ? body.labTests : [];
  const labTests = rawLabTests.map((t) => evaluateLabTest(t));

  if (decisao === "APROVADO" && labTests.some((t) => !t.aprovado)) {
    throw new AppError(
      "Teste lab reprovado: não é possível aprovar a inspeção com teste laboratorial fora do limite.",
      "LAB_TEST_FAILED",
      422,
      [],
      { field: "labTests" },
    );
  }

  let defeitosCriticos = defeitos.filter((d) => d.gravidade === "CRITICO").length;
  let defeitosMaiores = defeitos.filter((d) => d.gravidade === "MAIOR").length;
  let defeitosMenores = defeitos.filter((d) => d.gravidade === "MENOR").length;

  if (defeitos.length === 0) {
    defeitosCriticos = Math.max(0, Number.parseInt(body?.defeitosCriticos ?? 0, 10) || 0);
    defeitosMaiores = Math.max(0, Number.parseInt(body?.defeitosMaiores ?? 0, 10) || 0);
    defeitosMenores = Math.max(0, Number.parseInt(body?.defeitosMenores ?? 0, 10) || 0);
  }

  const aqlNivel =
    body?.aqlNivel !== undefined && body?.aqlNivel !== null && body?.aqlNivel !== ""
      ? round2(body.aqlNivel)
      : 2.5;

  return {
    gate,
    loteTamanho,
    amostraTamanho,
    amostraSugerida,
    aqlNivel,
    defeitosCriticos,
    defeitosMaiores,
    defeitosMenores,
    decisao,
    motivo,
    defeitos,
    labTests,
  };
}

export function buildQualityLaudo({ inspection, talao, model, defeitos = [], labTests = [] }) {
  const generatedAt = new Date().toISOString();
  const gradeLabel = model ? `${model.gradeInicio}-${model.gradeFim}` : "-";

  const defeitosLinhas = defeitos.length
    ? defeitos
        .map(
          (d, i) =>
            `${i + 1}. [${d.gravidade}] ${d.tipoDefeito}${d.etapaOndeEncontrado ? ` (${d.etapaOndeEncontrado})` : ""}${d.descricao ? ` - ${d.descricao}` : ""}`,
        )
        .join("\n")
    : "Nenhum defeito registrado.";

  const labLinhas = labTests.length
    ? labTests
        .map(
          (t, i) =>
            `${i + 1}. ${t.teste}${t.subtipo ? ` (${t.subtipo})` : ""}: ${Number(t.resultadoValor)} ${t.unidade} -> ${t.aprovado ? "APROVADO" : "REPROVADO"}`,
        )
        .join("\n")
    : "Nenhum teste laboratorial registrado.";

  const texto = [
    "LAUDO DE INSPEÇÃO DE QUALIDADE — FÁBRICA DE CALÇADOS",
    "====================================================",
    `Talão: ${talao?.talaoNumero || inspection.productionOrderId}`,
    `Modelo: ${model?.nomeModelo || talao?.modeloNomeSnapshot || "-"} | Cor: ${model?.corNome || talao?.corSnapshot || "-"} | Grade: ${gradeLabel}`,
    `Gate: ${inspection.gate} | Lote: ${inspection.loteTamanho} pares | Amostra: ${inspection.amostraTamanho} pares | AQL: ${Number(inspection.aqlNivel)}`,
    `Decisão: ${inspection.decisao}`,
    `Motivo: ${inspection.motivo || "-"}`,
    `Contagem Defeitos: Críticos=${inspection.defeitosCriticos}, Maiores=${inspection.defeitosMaiores}, Menores=${inspection.defeitosMenores}`,
    "",
    "DEFEITOS:",
    defeitosLinhas,
    "",
    "TESTES LABORATORIAIS:",
    labLinhas,
    "",
    `Inspetor: ${inspection.inspectorNome || inspection.inspectorId}`,
    `Data/Hora: ${generatedAt}`,
    "Assinatura do Inspetor: ________________________________________",
  ].join("\n");

  const escapeHtml = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const defeitosHtml = defeitos.length
    ? `<ul>${defeitos
        .map(
          (d) =>
            `<li><strong>[${escapeHtml(d.gravidade)}]</strong> ${escapeHtml(d.tipoDefeito)}${d.etapaOndeEncontrado ? ` (${escapeHtml(d.etapaOndeEncontrado)})` : ""}${d.descricao ? ` — ${escapeHtml(d.descricao)}` : ""}</li>`,
        )
        .join("")}</ul>`
    : "<p>Nenhum defeito registrado.</p>";

  const labHtml = labTests.length
    ? `<table><thead><tr><th>Teste</th><th>Subtipo</th><th>Resultado</th><th>Status</th></tr></thead><tbody>${labTests
        .map(
          (t) =>
            `<tr><td>${escapeHtml(t.teste)}</td><td>${escapeHtml(t.subtipo || "-")}</td><td>${Number(t.resultadoValor)} ${escapeHtml(t.unidade)}</td><td>${t.aprovado ? "APROVADO" : "REPROVADO"}</td></tr>`,
        )
        .join("")}</tbody></table>`
    : "<p>Nenhum teste laboratorial registrado.</p>";

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Laudo Qualidade - ${escapeHtml(talao?.talaoNumero || inspection.id)}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 24px; color: #111; }
    h1 { font-size: 18px; margin-bottom: 8px; }
    .meta { border: 1px solid #ccc; padding: 12px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #ccc; padding: 6px 8px; text-align: left; font-size: 13px; }
    .sign { margin-top: 32px; border-top: 1px solid #111; width: 320px; padding-top: 6px; font-size: 13px; }
  </style>
</head>
<body>
  <h1>Laudo de Inspeção de Qualidade — Gate ${escapeHtml(inspection.gate)}</h1>
  <div class="meta">
    <p><strong>Talão:</strong> ${escapeHtml(talao?.talaoNumero || inspection.productionOrderId)} | <strong>Status PCP:</strong> ${escapeHtml(talao?.statusPcp || "-")}</p>
    <p><strong>Modelo:</strong> ${escapeHtml(model?.nomeModelo || talao?.modeloNomeSnapshot || "-")} | <strong>Cor:</strong> ${escapeHtml(model?.corNome || talao?.corSnapshot || "-")} | <strong>Grade:</strong> ${escapeHtml(gradeLabel)}</p>
    <p><strong>Lote:</strong> ${inspection.loteTamanho} pares | <strong>Amostra:</strong> ${inspection.amostraTamanho} pares | <strong>AQL:</strong> ${Number(inspection.aqlNivel)}</p>
    <p><strong>Decisão:</strong> ${escapeHtml(inspection.decisao)} | <strong>Motivo:</strong> ${escapeHtml(inspection.motivo || "-")}</p>
    <p><strong>Defeitos:</strong> Críticos ${inspection.defeitosCriticos} | Maiores ${inspection.defeitosMaiores} | Menores ${inspection.defeitosMenores}</p>
  </div>
  <h2>Defeitos Registrados</h2>
  ${defeitosHtml}
  <h2>Testes Laboratoriais</h2>
  ${labHtml}
  <p style="margin-top:20px;"><strong>Inspetor:</strong> ${escapeHtml(inspection.inspectorNome || inspection.inspectorId)} | <strong>Data/Hora:</strong> ${escapeHtml(generatedAt)}</p>
  <div class="sign">Assinatura do Inspetor</div>
</body>
</html>`;

  return { texto, html, generatedAt };
}

export async function ensureSecondLineSkus(tx, { companyId, model, talao, tamanhosInformados = [], precoSegundaLinha = null }) {
  if (!model) return [];

  let tamanhos = Array.isArray(tamanhosInformados)
    ? tamanhosInformados.map(Number).filter((t) => Number.isInteger(t) && t > 0)
    : [];

  if (tamanhos.length === 0 && talao?.qtdPorNumeracaoJson && typeof talao.qtdPorNumeracaoJson === "object") {
    tamanhos = Object.entries(talao.qtdPorNumeracaoJson)
      .filter(([, qtd]) => Number(qtd) > 0)
      .map(([tam]) => Number(tam))
      .filter((t) => Number.isInteger(t) && t > 0);
  }

  if (tamanhos.length === 0) {
    for (let t = Number(model.gradeInicio); t <= Number(model.gradeFim); t += 1) {
      tamanhos.push(t);
    }
  }

  tamanhos = [...new Set(tamanhos)].sort((a, b) => a - b);

  const existingSkus = await tx.shoeModelSku.findMany({
    where: { companyId, modelId: model.id },
  });

  const existingBySizeSegunda = new Map();
  const existingCodeSet = new Set();
  for (const s of existingSkus) {
    existingCodeSet.add(s.sku);
    if (s.linha === "SEGUNDA") {
      existingBySizeSegunda.set(s.tamanho, s);
    }
  }

  const corSlug = slugifyCode(model.corNome, 12) || "COR";
  const precoVenda =
    precoSegundaLinha !== null && precoSegundaLinha !== undefined && precoSegundaLinha !== ""
      ? round2(precoSegundaLinha)
      : model.precoVendaSugerido
        ? round2(Number(model.precoVendaSugerido) * 0.7)
        : null;

  const result = [];
  for (const tamanho of tamanhos) {
    const existing = existingBySizeSegunda.get(tamanho);
    if (existing) {
      result.push(existing);
      continue;
    }

    let skuCode = `${model.code}-${corSlug}-${tamanho}-2L`;
    if (existingCodeSet.has(skuCode)) {
      skuCode = `${model.code}-${corSlug}-${tamanho}-2L-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    }

    const created = await tx.shoeModelSku.create({
      data: {
        companyId,
        modelId: model.id,
        sku: skuCode,
        tamanho,
        linha: "SEGUNDA",
        barcode: generateEan13(`${companyId}:${skuCode}:2L`),
        etiqueta: `${model.nomeModelo} ${model.corNome} T${tamanho} - 2ª LINHA`,
        precoVenda,
      },
    });
    existingCodeSet.add(skuCode);
    result.push(created);
  }

  return result;
}

// ============================================================================
// 2.2 CUSTEIO REAL POR PAR — PURE RULES & DB SERVICE
// ============================================================================

export function assertNoSalePriceAsCost(body = {}) {
  if (!body || typeof body !== "object") return;
  const hasForbidden =
    (body.precoVenda !== undefined && body.precoVenda !== null && body.precoVenda !== "") ||
    Boolean(body.copiarPrecoVenda) ||
    Boolean(body.usarPrecoVenda);

  if (hasForbidden) {
    throw new AppError(
      "Preço de venda nunca pode ser usado como custo.",
      "SALE_PRICE_NOT_COST",
      422,
      [],
      { field: "precoVenda" },
    );
  }
}

export function computeOrderCosting({
  talao,
  bomItems = [],
  stageLogs = [],
  dispatches = [],
  defects = [],
  existingCosting = null,
  params = {},
}) {
  assertNoSalePriceAsCost(params);

  const qtdTotalPares = Math.max(1, Number(talao?.qtdTotalPares || 0));
  const alertas = [];
  const items = [];

  // 1. Theoretical cost
  let custoTeoricoTotal = Number(talao?.custoTeoricoTotal || 0);
  let bomCalc = null;
  if (bomItems.length > 0 && talao?.qtdPorNumeracaoJson && typeof talao.qtdPorNumeracaoJson === "object") {
    try {
      bomCalc = calculateBomRequirements(bomItems, talao.qtdPorNumeracaoJson);
      if (custoTeoricoTotal <= 0) {
        custoTeoricoTotal = bomCalc.custoTotalEstimado;
      }
    } catch {
      // ignore if qtdPorNumeracaoJson is empty
    }
  }
  const custoTeoricoPar = round4(custoTeoricoTotal / qtdTotalPares);

  // 2. Real Material Cost
  const bomByMaterial = new Map();
  for (const item of bomItems) {
    bomByMaterial.set(String(item.material || "").trim().toLowerCase(), item);
  }

  const cutLogs = stageLogs.filter((l) => String(l.etapa || "").toLowerCase() === "corte");
  const realMaterialConsumptions = [];

  for (const log of cutLogs) {
    const detalhes = log.detalhesJson && typeof log.detalhesJson === "object" ? log.detalhesJson : null;
    if (!detalhes) continue;

    if (Array.isArray(detalhes.materiaisConsumidos)) {
      for (const m of detalhes.materiaisConsumidos) {
        const qtd = Number(m?.qtd ?? m?.consumo ?? 0);
        if (qtd > 0) {
          realMaterialConsumptions.push({
            material: String(m?.material || "Material Corte").trim(),
            qtd,
            precoUnit: m?.precoUnit !== undefined ? Number(m.precoUnit) : null,
          });
        }
      }
    } else if (detalhes.consumoReal && typeof detalhes.consumoReal === "object" && !Array.isArray(detalhes.consumoReal)) {
      for (const [mat, qtdVal] of Object.entries(detalhes.consumoReal)) {
        const qtd = Number(qtdVal || 0);
        if (qtd > 0) {
          realMaterialConsumptions.push({ material: mat, qtd, precoUnit: null });
        }
      }
    } else if (Number(detalhes.consumoReal || 0) > 0) {
      const firstBom = bomItems[0];
      realMaterialConsumptions.push({
        material: firstBom?.material || "Material Principal (Corte)",
        qtd: Number(detalhes.consumoReal),
        precoUnit: firstBom ? Number(firstBom.custoUnitario || 0) : 0,
      });
    }
  }

  let custoMaterialReal = 0;
  let estimado = false;

  if (realMaterialConsumptions.length > 0) {
    for (const cons of realMaterialConsumptions) {
      const bomMatch = bomByMaterial.get(cons.material.toLowerCase());
      const precoUnit = round4(
        cons.precoUnit !== null && Number.isFinite(cons.precoUnit)
          ? cons.precoUnit
          : Number(bomMatch?.custoUnitario || 0),
      );
      const total = round2(cons.qtd * precoUnit);
      custoMaterialReal = round2(custoMaterialReal + total);
      items.push({
        componente: "MATERIAL",
        descricao: `Consumo real corte: ${cons.material}`,
        qtd: round4(cons.qtd),
        precoUnit,
        total,
      });
    }
  } else {
    estimado = true;
    custoMaterialReal = round2(custoTeoricoTotal);
    alertas.push({
      tipo: "MATERIAL_ESTIMADO",
      mensagem: "Sem apontamento de consumo real no corte; custo de material estimado pela BOM teórica.",
    });
    if (bomCalc?.itensCalculados?.length) {
      for (const bi of bomCalc.itensCalculados) {
        items.push({
          componente: "MATERIAL",
          descricao: `Estimado BOM: ${bi.material}`,
          qtd: round4(bi.totalCompra),
          precoUnit: round4(bi.custoUnitario),
          total: round2(bi.custoEstimado),
        });
      }
    } else if (custoMaterialReal > 0) {
      items.push({
        componente: "MATERIAL",
        descricao: "Material estimado (custo teórico do talão)",
        qtd: qtdTotalPares,
        precoUnit: round4(custoMaterialReal / qtdTotalPares),
        total: custoMaterialReal,
      });
    }
  }

  // 3. Labor Cost (MO)
  const custoHoraEtapas =
    params.custoHoraEtapas && typeof params.custoHoraEtapas === "object"
      ? params.custoHoraEtapas
      : existingCosting?.custoHoraEtapasJson && typeof existingCosting.custoHoraEtapasJson === "object"
        ? existingCosting.custoHoraEtapasJson
        : {};

  const horasPorEtapa = new Map();
  for (const log of stageLogs) {
    const etapa = String(log.etapa || "geral").toLowerCase();
    const horas = Number(log.detalhesJson?.horas ?? 0);
    if (Number.isFinite(horas) && horas > 0) {
      horasPorEtapa.set(etapa, round4((horasPorEtapa.get(etapa) || 0) + horas));
    }
  }
  if (params.horasEtapas && typeof params.horasEtapas === "object") {
    for (const [etapa, h] of Object.entries(params.horasEtapas)) {
      const horas = Number(h || 0);
      if (Number.isFinite(horas) && horas > 0) {
        const key = etapa.toLowerCase();
        horasPorEtapa.set(key, round4((horasPorEtapa.get(key) || 0) + horas));
      }
    }
  }

  let custoMaoObra = 0;
  let missingHourlyRate = false;
  for (const [etapa, horas] of horasPorEtapa.entries()) {
    const rate = Number(custoHoraEtapas[etapa] ?? custoHoraEtapas.default ?? 0);
    if (rate <= 0) missingHourlyRate = true;
    const total = round2(horas * rate);
    custoMaoObra = round2(custoMaoObra + total);
    items.push({
      componente: "MO",
      descricao: `Mão de obra - ${etapa}`,
      qtd: round4(horas),
      precoUnit: round4(rate),
      total,
    });
  }
  if (missingHourlyRate || (horasPorEtapa.size === 0 && Object.keys(custoHoraEtapas).length === 0)) {
    alertas.push({
      tipo: "MO_SEM_CUSTO_HORA",
      mensagem: "Custo/hora de mão de obra não informado para uma ou mais etapas (considerado R$ 0,00).",
    });
  }

  // 4. Workshop / Banca Cost
  let custoBanca = 0;
  for (const d of dispatches) {
    if (String(d.status || "").toUpperCase() === "CANCELADA") continue;
    const val = round2(Number(d.valorAPagar || 0));
    custoBanca = round2(custoBanca + val);
    if (val > 0) {
      items.push({
        componente: "BANCA",
        descricao: `Banca remessa ${d.remessaNumero || d.id}`,
        qtd: Number(d.aprovados || d.totalEnviado || 1),
        precoUnit: round4(Number(d.precoPorPar || 0)),
        total: val,
      });
    }
  }
  const custoRetrabalhoBanca = round2(Number(params.custoRetrabalhoBanca || 0));
  if (custoRetrabalhoBanca > 0) {
    custoBanca = round2(custoBanca + custoRetrabalhoBanca);
    items.push({
      componente: "BANCA",
      descricao: "Custo adicional de retrabalho de banca",
      qtd: 1,
      precoUnit: custoRetrabalhoBanca,
      total: custoRetrabalhoBanca,
    });
  }

  // 5. Cut / Quality Loss (PERDA)
  let retalhoPares = Number(params.retalhoPares || 0);
  let defeitosStagePares = 0;
  for (const log of stageLogs) {
    if (log.detalhesJson && Number(log.detalhesJson.retalhoPares || 0) > 0) {
      retalhoPares += Number(log.detalhesJson.retalhoPares);
    }
    if (log.defeito) {
      const qDef = Number(log.detalhesJson?.qtdDefeito ?? 1);
      defeitosStagePares += Number.isFinite(qDef) && qDef > 0 ? qDef : 1;
    }
  }
  const qualityDefectsCount = Array.isArray(defects) ? defects.length : 0;
  const totalPerdaPares = Math.max(0, retalhoPares + defeitosStagePares + qualityDefectsCount);
  const custoMedioMaterialPar = qtdTotalPares > 0 ? custoMaterialReal / qtdTotalPares : 0;
  const custoPerdaCorte = round2(totalPerdaPares * custoMedioMaterialPar);

  if (custoPerdaCorte > 0) {
    items.push({
      componente: "PERDA",
      descricao: `Perda corte/qualidade (${totalPerdaPares} pares/ocorrências)`,
      qtd: round4(totalPerdaPares),
      precoUnit: round4(custoMedioMaterialPar),
      total: custoPerdaCorte,
    });
  }

  // 6. Overhead
  const overheadPct = round2(Number(params.overheadPct ?? existingCosting?.overheadPct ?? 0));
  const custoOverhead = round2((custoMaterialReal + custoMaoObra) * (overheadPct / 100));
  if (custoOverhead > 0) {
    items.push({
      componente: "OVERHEAD",
      descricao: `Overhead (${overheadPct}% sobre Material + MO)`,
      qtd: 1,
      precoUnit: custoOverhead,
      total: custoOverhead,
    });
  }

  // 7. Tooling
  const toolingTotal = round2(Number(params.toolingTotal ?? existingCosting?.toolingTotal ?? 0));
  const custoTooling = toolingTotal;
  if (custoTooling > 0) {
    items.push({
      componente: "TOOLING",
      descricao: `Tooling rateado (${qtdTotalPares} pares)`,
      qtd: qtdTotalPares,
      precoUnit: round4(custoTooling / qtdTotalPares),
      total: custoTooling,
    });
  }

  // Totals & Deviation
  const custoRealTotal = round2(
    custoMaterialReal + custoMaoObra + custoBanca + custoPerdaCorte + custoOverhead + custoTooling,
  );
  const custoRealPar = round4(custoRealTotal / qtdTotalPares);
  const desvioPar = round4(custoRealPar - custoTeoricoPar);
  const desvioPct = custoTeoricoPar > 0 ? round2((desvioPar / custoTeoricoPar) * 100) : 0;

  const margemAlertaPct = round2(
    Number(params.margemAlertaPct ?? existingCosting?.margemAlertaPct ?? 10),
  );
  const alertaEstouro = desvioPct > margemAlertaPct;

  const motivoEstouro =
    params.motivoEstouro !== undefined
      ? (String(params.motivoEstouro || "").trim() || null)
      : (existingCosting?.motivoEstouro || null);

  if (alertaEstouro && params.exigirMotivo === true && !motivoEstouro) {
    throw new AppError(
      `Desvio de custo (${desvioPct}%) excede a margem de alerta (${margemAlertaPct}%). Informe motivoEstouro.`,
      "COST_OVERRUN_REASON_REQUIRED",
      422,
      [],
      { field: "motivoEstouro", desvioPct, margemAlertaPct },
    );
  }

  if (alertaEstouro) {
    alertas.push({
      tipo: "ESTOURO_CUSTO",
      mensagem: `Custo real/par (R$ ${custoRealPar.toFixed(2)}) excede o teórico (R$ ${custoTeoricoPar.toFixed(2)}) em ${desvioPct}% (limite ${margemAlertaPct}%).`,
    });
  }

  // Industry benchmark alerts
  if (custoRealTotal > 0) {
    const matPct = round2((custoMaterialReal / custoRealTotal) * 100);
    const moTotalPct = round2(((custoMaoObra + custoBanca) / custoRealTotal) * 100);
    const toolingPct = round2((custoTooling / custoRealTotal) * 100);
    const overheadSharePct = round2((custoOverhead / custoRealTotal) * 100);

    if (matPct > INDUSTRY_COST_BENCHMARKS.material.maxPct) {
      alertas.push({
        tipo: "BENCHMARK_MATERIAL",
        mensagem: `Participação de material (${matPct}%) acima da referência de indústria (40-50%).`,
      });
    }
    if (moTotalPct > INDUSTRY_COST_BENCHMARKS.labor.maxPct) {
      alertas.push({
        tipo: "BENCHMARK_LABOR",
        mensagem: `Participação de mão de obra/banca (${moTotalPct}%) acima da referência de indústria (20-30%).`,
      });
    }
    if (toolingPct > INDUSTRY_COST_BENCHMARKS.tooling.maxPct) {
      alertas.push({
        tipo: "BENCHMARK_TOOLING",
        mensagem: `Participação de tooling (${toolingPct}%) acima da referência de indústria (5-10%).`,
      });
    }
    if (overheadSharePct > INDUSTRY_COST_BENCHMARKS.overhead.maxPct) {
      alertas.push({
        tipo: "BENCHMARK_OVERHEAD",
        mensagem: `Participação de overhead (${overheadSharePct}%) acima da referência de indústria (10-15%).`,
      });
    }
  }

  return {
    custoTeoricoPar,
    custoRealPar,
    custoRealTotal,
    custoMaterialReal,
    custoMaoObra,
    custoBanca,
    custoPerdaCorte,
    custoOverhead,
    custoTooling,
    desvioPar,
    desvioPct,
    alertaEstouro,
    motivoEstouro,
    estimado,
    margemAlertaPct,
    overheadPct,
    toolingTotal,
    custoHoraEtapasJson: custoHoraEtapas,
    alertasJson: alertas,
    items,
  };
}

export async function recalculateOrderCosting(companyId, talaoId, params = {}, db = prisma) {
  assertNoSalePriceAsCost(params);

  const talao = await db.shoeProductionOrder.findFirst({
    where: { id: talaoId, companyId },
  });
  if (!talao) {
    throw new AppError("Talão / Ordem de produção não encontrado.", "ORDER_NOT_FOUND", 404);
  }

  const [bom, stageLogs, dispatches, inspections, existingCosting] = await Promise.all([
    db.shoeBom.findFirst({
      where: { companyId, modelId: talao.modelId, fichaVersao: talao.fichaVersaoCongelada },
    }),
    db.shoeStageLog.findMany({
      where: { companyId, talaoId },
      orderBy: { dataHora: "asc" },
    }),
    db.shoeWorkshopDispatch.findMany({
      where: { companyId, talaoId, status: { not: "CANCELADA" } },
    }),
    db.shoeQualityInspection.findMany({
      where: { companyId, productionOrderId: talaoId },
      select: { id: true },
    }),
    db.shoeCosting.findFirst({
      where: { companyId, productionOrderId: talaoId },
    }),
  ]);

  let targetBom = bom;
  if (!targetBom) {
    targetBom = await db.shoeBom.findFirst({
      where: { companyId, modelId: talao.modelId },
      orderBy: { fichaVersao: "desc" },
    });
  }

  const inspectionIds = inspections.map((i) => i.id);
  const [bomItems, defects] = await Promise.all([
    targetBom
      ? db.shoeBomItem.findMany({ where: { companyId, bomId: targetBom.id } })
      : [],
    inspectionIds.length > 0
      ? db.shoeQualityDefect.findMany({ where: { inspectionId: { in: inspectionIds } } })
      : [],
  ]);

  const computed = computeOrderCosting({
    talao,
    bomItems,
    stageLogs,
    dispatches,
    defects,
    existingCosting,
    params,
  });

  const saved = await db.$transaction(async (tx) => {
    const costing = await tx.shoeCosting.upsert({
      where: { productionOrderId: talaoId },
      create: {
        companyId,
        productionOrderId: talaoId,
        custoTeoricoPar: computed.custoTeoricoPar,
        custoRealPar: computed.custoRealPar,
        custoMaterialReal: computed.custoMaterialReal,
        custoMaoObra: computed.custoMaoObra,
        custoBanca: computed.custoBanca,
        custoPerdaCorte: computed.custoPerdaCorte,
        custoOverhead: computed.custoOverhead,
        custoTooling: computed.custoTooling,
        desvioPar: computed.desvioPar,
        desvioPct: computed.desvioPct,
        alertaEstouro: computed.alertaEstouro,
        motivoEstouro: computed.motivoEstouro,
        estimado: computed.estimado,
        margemAlertaPct: computed.margemAlertaPct,
        overheadPct: computed.overheadPct,
        toolingTotal: computed.toolingTotal,
        custoHoraEtapasJson: computed.custoHoraEtapasJson,
        alertasJson: computed.alertasJson,
      },
      update: {
        custoTeoricoPar: computed.custoTeoricoPar,
        custoRealPar: computed.custoRealPar,
        custoMaterialReal: computed.custoMaterialReal,
        custoMaoObra: computed.custoMaoObra,
        custoBanca: computed.custoBanca,
        custoPerdaCorte: computed.custoPerdaCorte,
        custoOverhead: computed.custoOverhead,
        custoTooling: computed.custoTooling,
        desvioPar: computed.desvioPar,
        desvioPct: computed.desvioPct,
        alertaEstouro: computed.alertaEstouro,
        motivoEstouro: computed.motivoEstouro,
        estimado: computed.estimado,
        margemAlertaPct: computed.margemAlertaPct,
        overheadPct: computed.overheadPct,
        toolingTotal: computed.toolingTotal,
        custoHoraEtapasJson: computed.custoHoraEtapasJson,
        alertasJson: computed.alertasJson,
      },
    });

    await tx.shoeCostingItem.deleteMany({ where: { costingId: costing.id } });
    const createdItems = [];
    for (const item of computed.items) {
      const row = await tx.shoeCostingItem.create({
        data: {
          costingId: costing.id,
          componente: item.componente,
          descricao: item.descricao,
          qtd: item.qtd,
          precoUnit: item.precoUnit,
          total: item.total,
        },
      });
      createdItems.push(row);
    }

    return { costing, items: createdItems };
  });

  return {
    costing: serializeCosting(saved.costing),
    items: saved.items.map(serializeCostingItem),
    referenciasIndustria: INDUSTRY_COST_BENCHMARKS,
    linkDre: "/financeiro/dre",
  };
}

export async function recalculateOrderCostingSafe(companyId, talaoId) {
  try {
    return await recalculateOrderCosting(companyId, talaoId);
  } catch {
    return null;
  }
}

export function serializeCosting(costing) {
  if (!costing) return null;
  const custoMaterialReal = round2(costing.custoMaterialReal);
  const custoMaoObra = round2(costing.custoMaoObra);
  const custoBanca = round2(costing.custoBanca);
  const custoPerdaCorte = round2(costing.custoPerdaCorte);
  const custoOverhead = round2(costing.custoOverhead);
  const custoTooling = round2(costing.custoTooling);
  const custoRealTotal = round2(
    custoMaterialReal + custoMaoObra + custoBanca + custoPerdaCorte + custoOverhead + custoTooling,
  );
  return {
    ...costing,
    custoTeoricoPar: round4(costing.custoTeoricoPar),
    custoRealPar: round4(costing.custoRealPar),
    custoRealTotal,
    custoMaterialReal,
    custoMaoObra,
    custoBanca,
    custoPerdaCorte,
    custoOverhead,
    custoTooling,
    desvioPar: round4(costing.desvioPar),
    desvioPct: round2(costing.desvioPct),
    margemAlertaPct: round2(costing.margemAlertaPct),
    overheadPct: round2(costing.overheadPct),
    toolingTotal: round2(costing.toolingTotal),
  };
}

export function serializeCostingItem(item) {
  if (!item) return null;
  return {
    ...item,
    qtd: round4(item.qtd),
    precoUnit: round4(item.precoUnit),
    total: round2(item.total),
  };
}

// ============================================================================
// 2.3 ESTOQUE POR PAR — PURE RULES & DB HELPERS
// ============================================================================

export function computeStockBalanceFromMoves(moves = []) {
  let saldoPares = 0;
  let reservado = 0;

  for (const m of moves) {
    const tipo = String(m.tipo || "").toUpperCase();
    const qtd = Number(m.qtdPares || 0);
    if (tipo === "ENTRADA") {
      saldoPares += qtd;
    } else if (tipo === "SAIDA") {
      saldoPares -= qtd;
    } else if (tipo === "AJUSTE") {
      saldoPares += qtd;
    } else if (tipo === "RESERVA") {
      reservado += qtd;
    } else if (tipo === "LIBERACAO") {
      reservado -= qtd;
    }
  }

  reservado = Math.max(0, reservado);
  const disponivel = Math.max(0, saldoPares - reservado);

  return { saldoPares, reservado, disponivel };
}

export async function syncSkuStockFromMoves(tx, companyId, skuId) {
  const moves = await tx.shoeStockMove.findMany({
    where: { companyId, skuId },
    select: { tipo: true, qtdPares: true },
  });
  const balance = computeStockBalanceFromMoves(moves);
  await tx.shoeModelSku.update({
    where: { id: skuId },
    data: {
      saldoPares: balance.saldoPares,
      reservado: balance.reservado,
    },
  });
  return balance;
}

export function detectBrokenSizeRun(models = [], skus = []) {
  const skusByModel = new Map();
  for (const sku of skus) {
    if (sku.active === false) continue;
    if (sku.linha && String(sku.linha).toUpperCase() !== "PRIMEIRA") continue;
    const list = skusByModel.get(sku.modelId) || [];
    list.push(sku);
    skusByModel.set(sku.modelId, list);
  }

  const modelosComBuraco = [];

  for (const model of models) {
    const modelSkus = skusByModel.get(model.id) || [];
    const saldoPorTamanho = new Map();
    for (const s of modelSkus) {
      saldoPorTamanho.set(Number(s.tamanho), Number(s.saldoPares || 0));
    }

    const gradeInicio = Number(model.gradeInicio || 0);
    const gradeFim = Number(model.gradeFim || 0);
    const allSizes = [];
    if (gradeInicio > 0 && gradeFim >= gradeInicio) {
      for (let t = gradeInicio; t <= gradeFim; t += 1) {
        allSizes.push(t);
      }
    } else {
      const sorted = [...saldoPorTamanho.keys()].sort((a, b) => a - b);
      allSizes.push(...sorted);
    }

    const tamanhosComSaldo = allSizes.filter((t) => (saldoPorTamanho.get(t) || 0) > 0);
    const buracos = allSizes.filter((t) => (saldoPorTamanho.get(t) || 0) <= 0);

    if (tamanhosComSaldo.length > 0 && buracos.length > 0) {
      modelosComBuraco.push({
        modelId: model.id,
        code: model.code || null,
        nomeModelo: model.nomeModelo,
        corNome: model.corNome,
        gradeInicio,
        gradeFim,
        buracos,
        tamanhosComSaldo,
        exigeAprovacao: true,
      });
    }
  }

  return {
    alerta: modelosComBuraco.length > 0,
    modelos: modelosComBuraco,
  };
}
