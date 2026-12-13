import crypto from "node:crypto";

import { AppError } from "../../utils/app-error.js";
import { round2 } from "./fabrica.service.js";

// ============================================================================
// CONSTANTS
// ============================================================================

export const MARKETPLACE_CANALS = Object.freeze([
  "ML",
  "SHOPEE",
  "SHEIN",
  "TIKTOK",
  "AMAZON",
]);

export const MARKETPLACE_CANAL_LABELS = Object.freeze({
  ML: "Mercado Livre",
  SHOPEE: "Shopee",
  SHEIN: "Shein",
  TIKTOK: "TikTok Shop",
  AMAZON: "Amazon",
});

export const REP_ORDER_STATUSES = Object.freeze([
  "RASCUNHO",
  "AGUARDANDO_APROVACAO",
  "APROVADO",
  "REJEITADO",
  "GEROU_OP",
  "CANCELADO",
]);

export const MARKETPLACE_ORDER_STATUSES = Object.freeze([
  "NOVO",
  "SEPARADO",
  "FATURADO",
  "EXPEDIDO",
  "DEVOLVIDO_PARCIAL",
  "DEVOLVIDO",
  "CANCELADO",
]);

export const RETURNABLE_ORDER_STATUSES = Object.freeze([
  "FATURADO",
  "EXPEDIDO",
  "DEVOLVIDO_PARCIAL",
]);

export const MIN_REP_ORDER_PAIRS = 12;

// ============================================================================
// 3.1 REPRESENTANTE — VALIDATION & RANKING
// ============================================================================

export function validateSalesRepPayload(body = {}, { partial = false } = {}) {
  const result = {};

  if (!partial || body.nome !== undefined) {
    const nome = String(body.nome || "").trim();
    if (!nome) {
      throw new AppError("Nome do representante é obrigatório.", "REP_NAME_REQUIRED", 422, [], {
        field: "nome",
      });
    }
    result.nome = nome.slice(0, 180);
  }

  if (!partial || body.email !== undefined) {
    const email = String(body.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      throw new AppError("E-mail válido do representante é obrigatório.", "REP_EMAIL_REQUIRED", 422, [], {
        field: "email",
      });
    }
    result.email = email.slice(0, 180);
  }

  if (!partial || body.telefone !== undefined) {
    const telefone = String(body.telefone || "").trim();
    if (!telefone) {
      throw new AppError("Telefone do representante é obrigatório.", "REP_PHONE_REQUIRED", 422, [], {
        field: "telefone",
      });
    }
    result.telefone = telefone.slice(0, 30);
  }

  if (!partial || body.regiao !== undefined) {
    result.regiao = body.regiao ? String(body.regiao).trim().slice(0, 120) : null;
  }

  if (!partial || body.comissaoPct !== undefined) {
    const rawComissao = body.comissaoPct === undefined || body.comissaoPct === null || body.comissaoPct === ""
      ? 5
      : Number(body.comissaoPct);
    if (!Number.isFinite(rawComissao) || rawComissao < 0 || rawComissao > 30) {
      throw new AppError(
        "Comissão do representante deve estar entre 0% e 30%.",
        "REP_COMMISSION_INVALID",
        422,
        [],
        { field: "comissaoPct" },
      );
    }
    result.comissaoPct = round2(rawComissao);
  }

  if (!partial || body.metaParesMensal !== undefined) {
    const rawMetaPares =
      body.metaParesMensal === undefined || body.metaParesMensal === null || body.metaParesMensal === ""
        ? 0
        : Number(body.metaParesMensal);
    if (!Number.isInteger(rawMetaPares) || rawMetaPares < 0) {
      throw new AppError(
        "Meta mensal de pares deve ser um número inteiro >= 0.",
        "REP_GOAL_INVALID",
        422,
        [],
        { field: "metaParesMensal" },
      );
    }
    result.metaParesMensal = rawMetaPares;
  }

  if (!partial || body.metaValorMensal !== undefined) {
    const rawMetaValor =
      body.metaValorMensal === undefined || body.metaValorMensal === null || body.metaValorMensal === ""
        ? 0
        : Number(body.metaValorMensal);
    if (!Number.isFinite(rawMetaValor) || rawMetaValor < 0) {
      throw new AppError(
        "Meta mensal de valor deve ser um número >= 0.",
        "REP_GOAL_INVALID",
        422,
        [],
        { field: "metaValorMensal" },
      );
    }
    result.metaValorMensal = round2(rawMetaValor);
  }

  if (!partial || body.ativo !== undefined) {
    result.ativo = body.ativo === undefined ? true : Boolean(body.ativo);
  }

  return result;
}

export function buildRepRanking(reps = [], orders = []) {
  const ordersByRep = new Map();
  for (const order of orders) {
    const list = ordersByRep.get(order.repId) || [];
    list.push(order);
    ordersByRep.set(order.repId, list);
  }

  const ranked = reps.map((rep) => {
    const repOrders = ordersByRep.get(rep.id) || [];
    const validOrders = repOrders.filter((o) => o.status === "APROVADO" || o.status === "GEROU_OP");
    const rejectedOrCanceled = repOrders.filter((o) => o.status === "REJEITADO" || o.status === "CANCELADO");

    const paresVendidos = validOrders.reduce((acc, o) => acc + Number(o.totalPares || 0), 0);
    const valorVendido = round2(validOrders.reduce((acc, o) => acc + Number(o.totalValor || 0), 0));
    const totalPedidos = repOrders.length;
    const pctDevolucao = totalPedidos > 0 ? round2((rejectedOrCanceled.length / totalPedidos) * 100) : 0;
    const pctPrazo = totalPedidos > 0 ? round2((validOrders.length / totalPedidos) * 100) : 100;

    const metaValor = Number(rep.metaValorMensal || 0);
    const metaPares = Number(rep.metaParesMensal || 0);
    let atingimentoMetaPct = 0;
    if (metaValor > 0) {
      atingimentoMetaPct = round2((valorVendido / metaValor) * 100);
    } else if (metaPares > 0) {
      atingimentoMetaPct = round2((paresVendidos / metaPares) * 100);
    }

    return {
      ...rep,
      comissaoPct: round2(rep.comissaoPct),
      metaValorMensal: round2(rep.metaValorMensal),
      totalPedidos,
      paresVendidos,
      valorVendido,
      pctDevolucao,
      pctPrazo,
      atingimentoMetaPct,
    };
  });

  ranked.sort((a, b) => {
    if (b.valorVendido !== a.valorVendido) return b.valorVendido - a.valorVendido;
    if (b.paresVendidos !== a.paresVendidos) return b.paresVendidos - a.paresVendidos;
    return String(a.nome || "").localeCompare(String(b.nome || ""));
  });

  return ranked;
}

// ============================================================================
// GRADE FURADA DETECTION
// ============================================================================

export function detectOrderBrokenGrade(items = [], model = null) {
  const orderedSet = new Set();
  for (const item of items) {
    const qty = Number(item?.qtdPares || 0);
    const size = Number(item?.numeracao);
    if (qty > 0 && Number.isInteger(size) && size > 0) {
      orderedSet.add(size);
    }
  }

  const orderedSizes = [...orderedSet].sort((a, b) => a - b);
  const gradeInicio = Number(model?.gradeInicio ?? orderedSizes[0] ?? 0);
  const gradeFim = Number(model?.gradeFim ?? orderedSizes[orderedSizes.length - 1] ?? 0);

  if (orderedSizes.length === 0) {
    return {
      gradeFurada: false,
      buracos: [],
      tamanhosPedidos: [],
      gradeInicio,
      gradeFim,
    };
  }

  const fullSizes = [];
  if (gradeInicio > 0 && gradeFim >= gradeInicio) {
    for (let t = gradeInicio; t <= gradeFim; t += 1) {
      fullSizes.push(t);
    }
  }

  // Check internal holes between min and max ordered sizes
  const minOrdered = orderedSizes[0];
  const maxOrdered = orderedSizes[orderedSizes.length - 1];
  const internalHoles = [];
  for (let t = minOrdered + 1; t < maxOrdered; t += 1) {
    if (!orderedSet.has(t)) {
      internalHoles.push(t);
    }
  }

  // Compute longest contiguous run
  let maxContiguous = 1;
  let currentRun = 1;
  for (let i = 1; i < orderedSizes.length; i += 1) {
    if (orderedSizes[i] === orderedSizes[i - 1] + 1) {
      currentRun += 1;
      if (currentRun > maxContiguous) maxContiguous = currentRun;
    } else {
      currentRun = 1;
    }
  }

  const modelMissing = fullSizes.filter((t) => !orderedSet.has(t));
  const hasInternalHoles = internalHoles.length > 0;
  const tooFewContiguous =
    fullSizes.length > orderedSizes.length && maxContiguous < Math.min(3, fullSizes.length);

  const gradeFurada = hasInternalHoles || tooFewContiguous;
  const buracos = hasInternalHoles ? internalHoles : tooFewContiguous ? modelMissing : [];

  return {
    gradeFurada,
    buracos,
    tamanhosPedidos: orderedSizes,
    gradeInicio,
    gradeFim,
  };
}

// ============================================================================
// FINANCIAL POSITION HELPER
// ============================================================================

export function computeClientFinancialPosition(receivables = [], limiteCliente = 5000, now = new Date()) {
  const limite = round2(Math.max(0, Number(limiteCliente ?? 5000)));
  let aReceber = 0;
  let vencido = 0;

  for (const r of receivables) {
    const status = String(r.status || "").toUpperCase();
    if (status !== "OPEN" && status !== "OVERDUE") continue;
    const remaining = Math.max(0, Number(r.amount || 0) - Number(r.paidAmount || 0));
    aReceber += remaining;
    const isPastDue = r.dueDate ? new Date(r.dueDate).getTime() < now.getTime() : false;
    if (status === "OVERDUE" || isPastDue) {
      vencido += remaining;
    }
  }

  aReceber = round2(aReceber);
  vencido = round2(vencido);

  return {
    aReceber,
    vencido,
    limite,
    excedeuLimite: vencido > limite,
  };
}

// ============================================================================
// 3.1 PEDIDO DE REPRESENTANTE — VALIDATION
// ============================================================================

export function validateRepOrderPayload({
  body = {},
  skusById = new Map(),
  modelsById = new Map(),
  stockBySkuId = null,
  financialPosition = null,
}) {
  const repId = String(body.repId || "").trim();
  if (!repId) {
    throw new AppError("Representante (repId) é obrigatório.", "REP_REQUIRED", 422, [], {
      field: "repId",
    });
  }

  const clienteId = String(body.clienteId || "").trim();
  if (!clienteId) {
    throw new AppError("Cliente (clienteId) é obrigatório.", "CLIENT_REQUIRED", 422, [], {
      field: "clienteId",
    });
  }

  const rawItens = Array.isArray(body.itens) ? body.itens : Array.isArray(body.items) ? body.items : [];
  if (rawItens.length === 0) {
    throw new AppError("Pedido deve conter ao menos 1 item.", "ORDER_ITEMS_REQUIRED", 422, [], {
      field: "itens",
    });
  }

  const normalizedItems = [];
  const itemsByModel = new Map();
  const requestedBySku = new Map();
  let totalParesCalc = 0;
  let totalValorCalc = 0;

  for (let i = 0; i < rawItens.length; i += 1) {
    const raw = rawItens[i] || {};
    const skuId = String(raw.skuId || "").trim();
    if (!skuId) {
      throw new AppError(`Item ${i + 1}: skuId é obrigatório.`, "SKU_REQUIRED", 422, [], {
        field: `itens[${i}].skuId`,
      });
    }

    const sku = skusById.get(skuId);
    if (!sku) {
      throw new AppError(`Item ${i + 1}: SKU ${skuId} não encontrado.`, "SKU_NOT_FOUND", 422, [], {
        field: `itens[${i}].skuId`,
      });
    }

    const model = modelsById.get(sku.modelId);
    if (!model) {
      throw new AppError(
        `Item ${i + 1}: modelo do SKU ${sku.sku || skuId} não encontrado.`,
        "MODEL_NOT_FOUND",
        422,
        [],
        { field: `itens[${i}].skuId` },
      );
    }

    const numeracao =
      raw.numeracao !== undefined && raw.numeracao !== null && raw.numeracao !== ""
        ? Number(raw.numeracao)
        : Number(sku.tamanho);

    const gradeInicio = Number(model.gradeInicio);
    const gradeFim = Number(model.gradeFim);
    if (!Number.isInteger(numeracao) || numeracao < gradeInicio || numeracao > gradeFim) {
      throw new AppError(
        `Numeracao fora da grade (${gradeInicio}-${gradeFim}) para o item ${i + 1} (informado: ${raw.numeracao ?? sku.tamanho}).`,
        "SIZE_OUT_OF_GRADE",
        422,
        [],
        { field: `itens[${i}].numeracao`, numeracao, gradeInicio, gradeFim },
      );
    }

    const qtdPares = Number(raw.qtdPares);
    if (!Number.isInteger(qtdPares) || qtdPares <= 0) {
      throw new AppError(
        `Item ${i + 1}: qtdPares deve ser um inteiro maior que zero.`,
        "INVALID_QTY",
        422,
        [],
        { field: `itens[${i}].qtdPares` },
      );
    }

    const precoRaw =
      raw.precoPar !== undefined && raw.precoPar !== null && raw.precoPar !== ""
        ? Number(raw.precoPar)
        : Number(sku.precoVenda ?? model.precoVendaSugerido ?? 0);

    if (!Number.isFinite(precoRaw) || precoRaw <= 0) {
      throw new AppError(
        `Sem preco para o item ${i + 1} (SKU ${sku.sku || skuId}). Informe precoPar > 0 ou cadastre preço no modelo/SKU.`,
        "PRICE_REQUIRED",
        422,
        [],
        { field: `itens[${i}].precoPar` },
      );
    }

    const precoPar = round2(precoRaw);
    const totalItem = round2(qtdPares * precoPar);

    totalParesCalc += qtdPares;
    totalValorCalc = round2(totalValorCalc + totalItem);

    const itemObj = {
      skuId,
      modelId: model.id,
      numeracao,
      qtdPares,
      precoPar,
      totalItem,
    };
    normalizedItems.push(itemObj);

    const modelList = itemsByModel.get(model.id) || [];
    modelList.push(itemObj);
    itemsByModel.set(model.id, modelList);

    requestedBySku.set(skuId, (requestedBySku.get(skuId) || 0) + qtdPares);
  }

  if (body.totalPares !== undefined && body.totalPares !== null && body.totalPares !== "") {
    const sentTotal = Number(body.totalPares);
    if (!Number.isInteger(sentTotal) || sentTotal !== totalParesCalc) {
      throw new AppError(
        `Soma dos pares dos itens (${totalParesCalc}) difere de totalPares (${body.totalPares}).`,
        "TOTAL_PAIRS_MISMATCH",
        422,
        [],
        { field: "totalPares", totalParesCalc },
      );
    }
  }

  // Pronta entrega stock verification
  const prontaEntrega = Boolean(body.prontaEntrega);
  if (prontaEntrega) {
    const faltas = [];
    for (const [skuId, precisa] of requestedBySku.entries()) {
      const sku = skusById.get(skuId);
      const tem =
        stockBySkuId && stockBySkuId.has(skuId)
          ? Number(stockBySkuId.get(skuId))
          : Math.max(0, Number(sku.saldoPares || 0) - Number(sku.reservado || 0));

      if (tem < precisa) {
        faltas.push({
          skuId,
          sku: sku.sku,
          numeracao: Number(sku.tamanho),
          precisa,
          tem,
          mensagem: `Sem pronta entrega para ${sku.tamanho}: precisa ${precisa}, tem ${tem}`,
        });
      }
    }

    if (faltas.length > 0) {
      throw new AppError(
        faltas.map((f) => f.mensagem).join("; "),
        "INSUFFICIENT_READY_STOCK",
        422,
        faltas,
        { field: "prontaEntrega", faltas },
      );
    }
  }

  // Broken grade detection across models in the order
  let gradeFurada = false;
  const buracosPorModelo = [];
  for (const [modelId, mItems] of itemsByModel.entries()) {
    const model = modelsById.get(modelId);
    const check = detectOrderBrokenGrade(mItems, model);
    if (check.gradeFurada) {
      gradeFurada = true;
      buracosPorModelo.push({
        modelId,
        nomeModelo: model?.nomeModelo || null,
        ...check,
      });
    }
  }

  const aprovadorId = body.aprovadorId ? String(body.aprovadorId).trim() : null;
  let motivoAprovacao = body.motivoAprovacao ? String(body.motivoAprovacao).trim() : null;
  const motivosPendencia = [];

  if (gradeFurada) {
    if (!aprovadorId || !motivoAprovacao) {
      throw new AppError(
        "Grade furada detectada no pedido: exige aprovadorId e motivoAprovacao para prosseguir.",
        "BROKEN_GRADE_APPROVAL_REQUIRED",
        422,
        buracosPorModelo,
        { field: "aprovadorId", buracosPorModelo },
      );
    }
    motivosPendencia.push("Grade furada");
  }

  if (totalParesCalc < MIN_REP_ORDER_PAIRS) {
    if (!aprovadorId || !motivoAprovacao) {
      throw new AppError(
        `Pedido abaixo da grade mínima (${MIN_REP_ORDER_PAIRS} pares): exige aprovadorId e motivoAprovacao.`,
        "MIN_GRADE_APPROVAL_REQUIRED",
        422,
        [],
        { field: "aprovadorId", totalPares: totalParesCalc, minimo: MIN_REP_ORDER_PAIRS },
      );
    }
    motivosPendencia.push(`Grade mínima (< ${MIN_REP_ORDER_PAIRS} pares)`);
  }

  const finPos = financialPosition || {
    aReceber: 0,
    vencido: 0,
    limite: round2(Number(body.limiteCliente ?? 5000)),
    excedeuLimite: false,
  };

  if (Number(finPos.vencido || 0) > Number(finPos.limite || 0)) {
    const autoReason = `Financeiro vencido (R$ ${Number(finPos.vencido).toFixed(2)}) excede limite (R$ ${Number(finPos.limite).toFixed(2)})`;
    motivoAprovacao = motivoAprovacao ? `${motivoAprovacao} | ${autoReason}` : autoReason;
    motivosPendencia.push("Financeiro vencido acima do limite");
  }

  let status = "APROVADO";
  if (motivosPendencia.length > 0) {
    status = "AGUARDANDO_APROVACAO";
  } else if (body.salvarComoRascunho === true) {
    status = "RASCUNHO";
  } else if (body.enviarParaAprovacao === true) {
    status = "AGUARDANDO_APROVACAO";
  }

  const offlineId = body.offlineId ? String(body.offlineId).trim().slice(0, 160) : null;
  const idempotencyKey = body.idempotencyKey
    ? String(body.idempotencyKey).trim().slice(0, 160)
    : offlineId
      ? `rep-offline:${offlineId}`.slice(0, 160)
      : `rep-order:${crypto.randomUUID()}`;

  const primaryModelId = body.modelId ? String(body.modelId).trim() : normalizedItems[0]?.modelId || null;

  return {
    repId,
    clienteId,
    modelId: primaryModelId,
    status,
    totalPares: totalParesCalc,
    totalValor: totalValorCalc,
    prontaEntrega,
    gradeFurada,
    buracosPorModelo,
    posicaoFinanceiraSnapshot: finPos,
    motivoAprovacao,
    aprovadorId,
    offlineId,
    idempotencyKey,
    itens: normalizedItems,
    motivosPendencia,
  };
}

// ============================================================================
// 3.2 MARKETPLACE 5 CANAIS — VALIDATION
// ============================================================================

export function normalizeMarketplaceCanal(raw) {
  const canal = String(raw || "").trim().toUpperCase();
  if (!MARKETPLACE_CANALS.includes(canal)) {
    throw new AppError(
      `Canal de marketplace inválido ("${raw || ""}"). Use: ${MARKETPLACE_CANALS.join(", ")}.`,
      "INVALID_MARKETPLACE_CANAL",
      422,
      [],
      { field: "canal" },
    );
  }
  return canal;
}

export function validateMarketplaceOrderPayload({
  body = {},
  skusById = new Map(),
  modelsById = new Map(),
}) {
  const canal = normalizeMarketplaceCanal(body.canal);

  const pedidoExternoId = String(body.pedidoExternoId || "").trim();
  if (!pedidoExternoId) {
    throw new AppError(
      "pedidoExternoId é obrigatório para importar pedido de marketplace.",
      "EXTERNAL_ORDER_ID_REQUIRED",
      422,
      [],
      { field: "pedidoExternoId" },
    );
  }

  const clienteNome = String(body.clienteNome || "").trim();
  if (!clienteNome) {
    throw new AppError("clienteNome é obrigatório.", "CLIENT_NAME_REQUIRED", 422, [], {
      field: "clienteNome",
    });
  }

  const rawItens = Array.isArray(body.itens) ? body.itens : Array.isArray(body.items) ? body.items : [];
  if (rawItens.length === 0) {
    throw new AppError("Pedido de marketplace deve conter ao menos 1 item.", "ORDER_ITEMS_REQUIRED", 422, [], {
      field: "itens",
    });
  }

  const normalizedItems = [];
  const itemsByModel = new Map();
  let totalParesCalc = 0;
  let somaItens = 0;

  for (let i = 0; i < rawItens.length; i += 1) {
    const raw = rawItens[i] || {};
    const skuId = String(raw.skuId || "").trim();
    if (!skuId) {
      throw new AppError(`Item ${i + 1}: skuId é obrigatório.`, "SKU_REQUIRED", 422, [], {
        field: `itens[${i}].skuId`,
      });
    }

    const sku = skusById.get(skuId);
    if (!sku) {
      throw new AppError(`Item ${i + 1}: SKU ${skuId} não encontrado.`, "SKU_NOT_FOUND", 422, [], {
        field: `itens[${i}].skuId`,
      });
    }

    const model = modelsById.get(sku.modelId);
    if (!model) {
      throw new AppError(
        `Item ${i + 1}: modelo do SKU ${sku.sku || skuId} não encontrado.`,
        "MODEL_NOT_FOUND",
        422,
        [],
        { field: `itens[${i}].skuId` },
      );
    }

    const numeracao =
      raw.numeracao !== undefined && raw.numeracao !== null && raw.numeracao !== ""
        ? Number(raw.numeracao)
        : Number(sku.tamanho);

    const gradeInicio = Number(model.gradeInicio);
    const gradeFim = Number(model.gradeFim);
    if (!Number.isInteger(numeracao) || numeracao < gradeInicio || numeracao > gradeFim) {
      throw new AppError(
        `Numeracao fora da grade (${gradeInicio}-${gradeFim}) para o item ${i + 1}.`,
        "SIZE_OUT_OF_GRADE",
        422,
        [],
        { field: `itens[${i}].numeracao`, numeracao, gradeInicio, gradeFim },
      );
    }

    const qtdPares = Number(raw.qtdPares);
    if (!Number.isInteger(qtdPares) || qtdPares <= 0) {
      throw new AppError(
        `Item ${i + 1}: qtdPares deve ser um inteiro maior que zero.`,
        "INVALID_QTY",
        422,
        [],
        { field: `itens[${i}].qtdPares` },
      );
    }

    const precoRaw =
      raw.precoPar !== undefined && raw.precoPar !== null && raw.precoPar !== ""
        ? Number(raw.precoPar)
        : Number(sku.precoVenda ?? model.precoVendaSugerido ?? 0);

    if (!Number.isFinite(precoRaw) || precoRaw <= 0) {
      throw new AppError(
        `Sem preco para o item ${i + 1} (SKU ${sku.sku || skuId}).`,
        "PRICE_REQUIRED",
        422,
        [],
        { field: `itens[${i}].precoPar` },
      );
    }

    const precoPar = round2(precoRaw);
    const totalItem = round2(qtdPares * precoPar);

    totalParesCalc += qtdPares;
    somaItens = round2(somaItens + totalItem);

    const itemObj = {
      skuId,
      modelId: model.id,
      numeracao,
      qtdPares,
      precoPar,
      totalItem,
    };
    normalizedItems.push(itemObj);

    const list = itemsByModel.get(model.id) || [];
    list.push(itemObj);
    itemsByModel.set(model.id, list);
  }

  if (body.totalPares !== undefined && body.totalPares !== null && body.totalPares !== "") {
    const sentPares = Number(body.totalPares);
    if (!Number.isInteger(sentPares) || sentPares !== totalParesCalc) {
      throw new AppError(
        `Soma dos pares (${totalParesCalc}) difere de totalPares (${body.totalPares}).`,
        "TOTAL_PAIRS_MISMATCH",
        422,
        [],
        { field: "totalPares", totalParesCalc },
      );
    }
  }

  const frete = round2(Number(body.frete ?? 0));
  const desconto = round2(Number(body.desconto ?? 0));
  if (!Number.isFinite(frete) || frete < 0) {
    throw new AppError("Frete deve ser >= 0.", "INVALID_FREIGHT", 422, [], { field: "frete" });
  }
  if (!Number.isFinite(desconto) || desconto < 0) {
    throw new AppError("Desconto deve ser >= 0.", "INVALID_DISCOUNT", 422, [], { field: "desconto" });
  }

  const totalCalc = round2(somaItens + frete - desconto);
  if (totalCalc < 0) {
    throw new AppError("Total do pedido não pode ser negativo.", "INVALID_TOTAL", 422, [], {
      field: "total",
    });
  }

  if (body.total !== undefined && body.total !== null && body.total !== "") {
    const sentTotal = round2(Number(body.total));
    if (!Number.isFinite(sentTotal) || Math.abs(sentTotal - totalCalc) > 0.02) {
      throw new AppError(
        `Total informado (${sentTotal.toFixed(2)}) difere do cálculo (itens ${somaItens.toFixed(2)} + frete ${frete.toFixed(2)} - desconto ${desconto.toFixed(2)} = ${totalCalc.toFixed(2)}).`,
        "ORDER_TOTAL_MISMATCH",
        422,
        [],
        { field: "total", totalCalc, sentTotal },
      );
    }
  }

  // Non-blocking broken grade detection for marketplaces
  let gradeFurada = false;
  const alertaGrade = [];
  for (const [modelId, mItems] of itemsByModel.entries()) {
    const model = modelsById.get(modelId);
    const check = detectOrderBrokenGrade(mItems, model);
    if (check.gradeFurada) {
      gradeFurada = true;
      alertaGrade.push({
        modelId,
        nomeModelo: model?.nomeModelo || null,
        ...check,
      });
    }
  }

  const idempotencyKey = body.idempotencyKey
    ? String(body.idempotencyKey).trim().slice(0, 160)
    : `mkt:${canal}:${pedidoExternoId}`.slice(0, 160);

  return {
    canal,
    pedidoExternoId: pedidoExternoId.slice(0, 120),
    clienteNome: clienteNome.slice(0, 180),
    clienteDoc: body.clienteDoc ? String(body.clienteDoc).replace(/\D/g, "").slice(0, 30) : null,
    endereco: body.endereco ? String(body.endereco).trim() : null,
    status: "NOVO",
    gradeFurada,
    alertaGradeJson: alertaGrade.length > 0 ? alertaGrade : null,
    totalPares: totalParesCalc,
    frete,
    desconto,
    total: totalCalc,
    idempotencyKey,
    itens: normalizedItems,
  };
}

// ============================================================================
// 3.2 MARKETPLACE DEVOLUÇÃO — VALIDATION
// ============================================================================

export function validateMarketplaceReturnPayload({
  body = {},
  order,
  orderItems = [],
  existingReturns = [],
}) {
  if (!order) {
    throw new AppError("Pedido de marketplace não encontrado.", "MARKETPLACE_ORDER_NOT_FOUND", 404);
  }

  const orderStatus = String(order.status || "").toUpperCase();
  if (!RETURNABLE_ORDER_STATUSES.includes(orderStatus)) {
    throw new AppError(
      `Pedido em status "${orderStatus}" não permite devolução. Status permitidos: ${RETURNABLE_ORDER_STATUSES.join(", ")}.`,
      "RETURN_ORDER_INVALID_STATUS",
      422,
      [],
      { field: "orderId", status: orderStatus },
    );
  }

  const skuId = String(body.skuId || "").trim();
  if (!skuId) {
    throw new AppError("skuId é obrigatório para solicitar devolução.", "SKU_REQUIRED", 422, [], {
      field: "skuId",
    });
  }

  const matchingItems = orderItems.filter((item) => item.skuId === skuId);
  if (matchingItems.length === 0) {
    throw new AppError(
      `SKU ${skuId} não pertence ao pedido ${order.pedidoExternoId || order.id}.`,
      "RETURN_SKU_NOT_IN_ORDER",
      422,
      [],
      { field: "skuId" },
    );
  }

  const qtdPares = Number(body.qtdPares);
  if (!Number.isInteger(qtdPares) || qtdPares <= 0) {
    throw new AppError("qtdPares deve ser um inteiro maior que zero.", "INVALID_QTY", 422, [], {
      field: "qtdPares",
    });
  }

  const motivo = String(body.motivo || "").trim();
  if (!motivo) {
    throw new AppError("Motivo da devolução é obrigatório.", "RETURN_REASON_REQUIRED", 422, [], {
      field: "motivo",
    });
  }

  const qtdOriginalSku = matchingItems.reduce((acc, item) => acc + Number(item.qtdPares || 0), 0);
  const jaDevolvidoSku = existingReturns
    .filter((ret) => ret.skuId === skuId && String(ret.status || "").toUpperCase() !== "REJEITADA")
    .reduce((acc, ret) => acc + Number(ret.qtdPares || 0), 0);

  if (qtdPares + jaDevolvidoSku > qtdOriginalSku) {
    throw new AppError(
      `Quantidade de devolução (${qtdPares}) somada às devoluções já registradas (${jaDevolvidoSku}) excede a quantidade original do SKU no pedido (${qtdOriginalSku}).`,
      "RETURN_QTY_EXCEEDS_ORDER",
      422,
      [],
      { field: "qtdPares", qtdOriginalSku, jaDevolvidoSku, solicitado: qtdPares },
    );
  }

  if (body.semEtiqueta === true || body.etiquetaUrl === "") {
    throw new AppError(
      "Etiqueta de devolução (etiquetaUrl) é obrigatória para confirmar a devolução.",
      "RETURN_LABEL_REQUIRED",
      422,
      [],
      { field: "etiquetaUrl" },
    );
  }

  const precoPar = Number(matchingItems[0]?.precoPar || 0);
  const estornoValor = round2(qtdPares * precoPar);

  return {
    orderId: order.id,
    skuId,
    qtdPares,
    motivo,
    estornoValor,
    qtdOriginalSku,
    jaDevolvidoSku,
  };
}
