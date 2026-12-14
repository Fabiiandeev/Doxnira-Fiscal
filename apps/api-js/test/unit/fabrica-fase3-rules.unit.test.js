import assert from "node:assert/strict";
import test from "node:test";

import {
  buildRepRanking,
  computeClientFinancialPosition,
  detectOrderBrokenGrade,
  MARKETPLACE_CANALS,
  normalizeMarketplaceCanal,
  validateMarketplaceOrderPayload,
  validateMarketplaceReturnPayload,
  validateRepOrderPayload,
  validateSalesRepPayload,
} from "../../src/modules/fabrica/fabrica-fase3.service.js";

const SAMPLE_MODEL = {
  id: "11111111-1111-4111-8111-111111111111",
  code: "TENIS-RUN",
  nomeModelo: "Tênis Runner Pro",
  corNome: "Preto",
  gradeInicio: 34,
  gradeFim: 44,
  precoVendaSugerido: 120,
};

function makeSkus(model = SAMPLE_MODEL, saldo = 50, reservado = 0, precoVenda = 120) {
  const skusById = new Map();
  for (let t = model.gradeInicio; t <= model.gradeFim; t += 1) {
    const id = `sku-${t}`;
    skusById.set(id, {
      id,
      modelId: model.id,
      sku: `${model.code}-PRETO-${t}`,
      tamanho: t,
      saldoPares: saldo,
      reservado,
      precoVenda,
    });
  }
  return skusById;
}

// ============================================================================
// 3.1 REPRESENTANTE — VALIDAÇÃO & RANKING
// ============================================================================

test("3.1 Representante: valida campos obrigatórios, comissão 0..30 e metas >= 0", () => {
  const ok = validateSalesRepPayload({
    nome: "Carlos Silva",
    email: "Carlos@Fabrica.com.br",
    telefone: "(16) 99999-1111",
    regiao: "Sul",
    comissaoPct: 8.5,
    metaParesMensal: 300,
    metaValorMensal: 36000,
  });
  assert.equal(ok.nome, "Carlos Silva");
  assert.equal(ok.email, "carlos@fabrica.com.br");
  assert.equal(ok.comissaoPct, 8.5);
  assert.equal(ok.metaParesMensal, 300);
  assert.equal(ok.metaValorMensal, 36000);

  assert.throws(
    () => validateSalesRepPayload({ email: "a@b.com", telefone: "11999999999" }),
    (err) => err.statusCode === 422 && err.code === "REP_NAME_REQUIRED",
  );
  assert.throws(
    () => validateSalesRepPayload({ nome: "Ana", email: "invalido", telefone: "11999999999" }),
    (err) => err.statusCode === 422 && err.code === "REP_EMAIL_REQUIRED",
  );
  assert.throws(
    () => validateSalesRepPayload({ nome: "Ana", email: "ana@b.com", telefone: "" }),
    (err) => err.statusCode === 422 && err.code === "REP_PHONE_REQUIRED",
  );
  assert.throws(
    () => validateSalesRepPayload({ nome: "Ana", email: "ana@b.com", telefone: "119", comissaoPct: 35 }),
    (err) => err.statusCode === 422 && err.code === "REP_COMMISSION_INVALID",
  );
  assert.throws(
    () => validateSalesRepPayload({ nome: "Ana", email: "ana@b.com", telefone: "119", comissaoPct: -1 }),
    (err) => err.statusCode === 422 && err.code === "REP_COMMISSION_INVALID",
  );
  assert.throws(
    () => validateSalesRepPayload({ nome: "Ana", email: "ana@b.com", telefone: "119", metaParesMensal: -10 }),
    (err) => err.statusCode === 422 && err.code === "REP_GOAL_INVALID",
  );
  assert.throws(
    () => validateSalesRepPayload({ nome: "Ana", email: "ana@b.com", telefone: "119", metaValorMensal: -1 }),
    (err) => err.statusCode === 422 && err.code === "REP_GOAL_INVALID",
  );
});

test("3.1 Representante: ranking ordenado por valorVendido DESC com métricas", () => {
  const reps = [
    { id: "r1", nome: "Rep A", comissaoPct: 5, metaParesMensal: 100, metaValorMensal: 10000 },
    { id: "r2", nome: "Rep B", comissaoPct: 6, metaParesMensal: 100, metaValorMensal: 10000 },
  ];
  const orders = [
    { id: "o1", repId: "r1", status: "APROVADO", totalPares: 20, totalValor: 2000 },
    { id: "o2", repId: "r1", status: "REJEITADO", totalPares: 12, totalValor: 1200 },
    { id: "o3", repId: "r2", status: "GEROU_OP", totalPares: 50, totalValor: 6000 },
  ];

  const ranked = buildRepRanking(reps, orders);
  assert.equal(ranked[0].id, "r2");
  assert.equal(ranked[0].valorVendido, 6000);
  assert.equal(ranked[0].paresVendidos, 50);
  assert.equal(ranked[0].atingimentoMetaPct, 60);
  assert.equal(ranked[0].pctDevolucao, 0);

  assert.equal(ranked[1].id, "r1");
  assert.equal(ranked[1].valorVendido, 2000);
  assert.equal(ranked[1].pctDevolucao, 50);
});

// ============================================================================
// GRADE FURADA
// ============================================================================

test("3.1/3.2 Detecção de grade furada: buracos internos, extremos 34+44 e < 3 contíguos", () => {
  // Só 34 e 44 -> buracos 35..43
  const extremes = detectOrderBrokenGrade(
    [
      { numeracao: 34, qtdPares: 6 },
      { numeracao: 44, qtdPares: 6 },
    ],
    SAMPLE_MODEL,
  );
  assert.equal(extremes.gradeFurada, true);
  assert.deepEqual(extremes.buracos, [35, 36, 37, 38, 39, 40, 41, 42, 43]);

  // Falta o 38 no meio
  const middleHole = detectOrderBrokenGrade(
    [
      { numeracao: 36, qtdPares: 3 },
      { numeracao: 37, qtdPares: 3 },
      { numeracao: 39, qtdPares: 3 },
      { numeracao: 40, qtdPares: 3 },
    ],
    SAMPLE_MODEL,
  );
  assert.equal(middleHole.gradeFurada, true);
  assert.deepEqual(middleHole.buracos, [38]);

  // Menos de 3 tamanhos contíguos quando grade do modelo é maior
  const tooFew = detectOrderBrokenGrade(
    [
      { numeracao: 38, qtdPares: 6 },
      { numeracao: 39, qtdPares: 6 },
    ],
    SAMPLE_MODEL,
  );
  assert.equal(tooFew.gradeFurada, true);
  assert.ok(tooFew.buracos.length > 0);

  // 4 tamanhos contíguos -> grade intacta
  const okRun = detectOrderBrokenGrade(
    [
      { numeracao: 37, qtdPares: 3 },
      { numeracao: 38, qtdPares: 3 },
      { numeracao: 39, qtdPares: 3 },
      { numeracao: 40, qtdPares: 3 },
    ],
    SAMPLE_MODEL,
  );
  assert.equal(okRun.gradeFurada, false);
  assert.deepEqual(okRun.buracos, []);
});

// ============================================================================
// 3.1 PEDIDO DE REPRESENTANTE — TRAVAS
// ============================================================================

test("3.1 Pedido Representante: trava numeração fora da grade, sem preço e soma divergente", () => {
  const skusById = makeSkus();
  const modelsById = new Map([[SAMPLE_MODEL.id, SAMPLE_MODEL]]);

  // Fora da grade (46)
  assert.throws(
    () =>
      validateRepOrderPayload({
        body: {
          repId: "rep-1",
          clienteId: "cli-1",
          itens: [{ skuId: "sku-38", numeracao: 46, qtdPares: 12, precoPar: 100 }],
        },
        skusById,
        modelsById,
      }),
    (err) => err.statusCode === 422 && err.message.includes("Numeracao fora da grade"),
  );

  // Sem preço
  const noPriceModel = { ...SAMPLE_MODEL, precoVendaSugerido: null };
  const noPriceSkus = makeSkus(noPriceModel, 50, 0, null);
  assert.throws(
    () =>
      validateRepOrderPayload({
        body: {
          repId: "rep-1",
          clienteId: "cli-1",
          itens: [
            { skuId: "sku-37", numeracao: 37, qtdPares: 4 },
            { skuId: "sku-38", numeracao: 38, qtdPares: 4 },
            { skuId: "sku-39", numeracao: 39, qtdPares: 4 },
          ],
        },
        skusById: noPriceSkus,
        modelsById: new Map([[noPriceModel.id, noPriceModel]]),
      }),
    (err) => err.statusCode === 422 && err.message.includes("Sem preco"),
  );

  // Soma divergente
  assert.throws(
    () =>
      validateRepOrderPayload({
        body: {
          repId: "rep-1",
          clienteId: "cli-1",
          totalPares: 20,
          itens: [
            { skuId: "sku-37", numeracao: 37, qtdPares: 4, precoPar: 100 },
            { skuId: "sku-38", numeracao: 38, qtdPares: 4, precoPar: 100 },
            { skuId: "sku-39", numeracao: 39, qtdPares: 4, precoPar: 100 },
          ],
        },
        skusById,
        modelsById,
      }),
    (err) => err.statusCode === 422 && err.code === "TOTAL_PAIRS_MISMATCH",
  );
});

test("3.1 Pedido Representante: pronta entrega valida estoque real por numeração", () => {
  const skusById = makeSkus(SAMPLE_MODEL, 4, 0, 120);
  const modelsById = new Map([[SAMPLE_MODEL.id, SAMPLE_MODEL]]);

  assert.throws(
    () =>
      validateRepOrderPayload({
        body: {
          repId: "rep-1",
          clienteId: "cli-1",
          prontaEntrega: true,
          itens: [
            { skuId: "sku-37", numeracao: 37, qtdPares: 4, precoPar: 120 },
            { skuId: "sku-38", numeracao: 38, qtdPares: 10, precoPar: 120 },
            { skuId: "sku-39", numeracao: 39, qtdPares: 4, precoPar: 120 },
          ],
        },
        skusById,
        modelsById,
      }),
    (err) =>
      err.statusCode === 422 &&
      err.code === "INSUFFICIENT_READY_STOCK" &&
      err.message.includes("Sem pronta entrega para 38: precisa 10, tem 4"),
  );
});

test("3.1 Pedido Representante: grade furada, < 12 pares, financeiro vencido e idempotência offline", () => {
  const skusById = makeSkus();
  const modelsById = new Map([[SAMPLE_MODEL.id, SAMPLE_MODEL]]);

  // Grade furada sem aprovador => 422
  assert.throws(
    () =>
      validateRepOrderPayload({
        body: {
          repId: "rep-1",
          clienteId: "cli-1",
          itens: [
            { skuId: "sku-34", numeracao: 34, qtdPares: 6, precoPar: 120 },
            { skuId: "sku-44", numeracao: 44, qtdPares: 6, precoPar: 120 },
          ],
        },
        skusById,
        modelsById,
      }),
    (err) => err.statusCode === 422 && err.code === "BROKEN_GRADE_APPROVAL_REQUIRED",
  );

  // Grade furada COM aprovador + motivo => AGUARDANDO_APROVACAO
  const brokenApproved = validateRepOrderPayload({
    body: {
      repId: "rep-1",
      clienteId: "cli-1",
      aprovadorId: "gerente-1",
      motivoAprovacao: "Reposição de vitrine",
      itens: [
        { skuId: "sku-34", numeracao: 34, qtdPares: 6, precoPar: 120 },
        { skuId: "sku-44", numeracao: 44, qtdPares: 6, precoPar: 120 },
      ],
    },
    skusById,
    modelsById,
  });
  assert.equal(brokenApproved.gradeFurada, true);
  assert.equal(brokenApproved.status, "AGUARDANDO_APROVACAO");

  // < 12 pares sem aprovador => 422
  assert.throws(
    () =>
      validateRepOrderPayload({
        body: {
          repId: "rep-1",
          clienteId: "cli-1",
          itens: [
            { skuId: "sku-37", numeracao: 37, qtdPares: 2, precoPar: 120 },
            { skuId: "sku-38", numeracao: 38, qtdPares: 2, precoPar: 120 },
            { skuId: "sku-39", numeracao: 39, qtdPares: 2, precoPar: 120 },
          ],
        },
        skusById,
        modelsById,
      }),
    (err) => err.statusCode === 422 && err.code === "MIN_GRADE_APPROVAL_REQUIRED",
  );

  // Financeiro vencido > limite => AGUARDANDO_APROVACAO (não bloqueia 422)
  const finPos = computeClientFinancialPosition(
    [{ status: "OVERDUE", amount: 7500, paidAmount: 0, dueDate: "2025-01-01T00:00:00Z" }],
    5000,
  );
  assert.equal(finPos.excedeuLimite, true);
  const overdueOrder = validateRepOrderPayload({
    body: {
      repId: "rep-1",
      clienteId: "cli-1",
      offlineId: "OFF-2026-001",
      itens: [
        { skuId: "sku-37", numeracao: 37, qtdPares: 4, precoPar: 120 },
        { skuId: "sku-38", numeracao: 38, qtdPares: 4, precoPar: 120 },
        { skuId: "sku-39", numeracao: 39, qtdPares: 4, precoPar: 120 },
      ],
    },
    skusById,
    modelsById,
    financialPosition: finPos,
  });
  assert.equal(overdueOrder.status, "AGUARDANDO_APROVACAO");
  assert.equal(overdueOrder.offlineId, "OFF-2026-001");
  assert.equal(overdueOrder.idempotencyKey, "rep-offline:OFF-2026-001");
  assert.ok(overdueOrder.motivoAprovacao.includes("Financeiro vencido"));

  // Pedido normal >= 12 pares, grade intacta, dentro do limite => APROVADO
  const normalOrder = validateRepOrderPayload({
    body: {
      repId: "rep-1",
      clienteId: "cli-1",
      itens: [
        { skuId: "sku-37", numeracao: 37, qtdPares: 4, precoPar: 120 },
        { skuId: "sku-38", numeracao: 38, qtdPares: 4, precoPar: 120 },
        { skuId: "sku-39", numeracao: 39, qtdPares: 4, precoPar: 120 },
      ],
    },
    skusById,
    modelsById,
    financialPosition: { aReceber: 500, vencido: 0, limite: 5000, excedeuLimite: false },
  });
  assert.equal(normalOrder.status, "APROVADO");
  assert.equal(normalOrder.totalPares, 12);
  assert.equal(normalOrder.totalValor, 1440);
});

// ============================================================================
// 3.2 MARKETPLACE 5 CANAIS — VALIDAÇÃO & DEVOLUÇÃO
// ============================================================================

test("3.2 Marketplace: 5 canais oficiais, soma/total e grade furada não bloqueante", () => {
  assert.deepEqual(MARKETPLACE_CANALS, ["ML", "SHOPEE", "SHEIN", "TIKTOK", "AMAZON"]);
  assert.equal(normalizeMarketplaceCanal("shopee"), "SHOPEE");
  assert.equal(normalizeMarketplaceCanal("ml"), "ML");
  assert.throws(
    () => normalizeMarketplaceCanal("BLING"),
    (err) => err.statusCode === 422 && err.code === "INVALID_MARKETPLACE_CANAL",
  );

  const skusById = makeSkus();
  const modelsById = new Map([[SAMPLE_MODEL.id, SAMPLE_MODEL]]);

  // Grade furada em marketplace NÃO bloqueia, apenas marca gradeFurada = true
  const mktOrder = validateMarketplaceOrderPayload({
    body: {
      canal: "tiktok",
      pedidoExternoId: "TTS-99001",
      clienteNome: "Maria Souza",
      frete: 25,
      desconto: 10,
      total: 255, // 2*120 + 25 - 10 = 255
      totalPares: 2,
      itens: [
        { skuId: "sku-34", numeracao: 34, qtdPares: 1, precoPar: 120 },
        { skuId: "sku-44", numeracao: 44, qtdPares: 1, precoPar: 120 },
      ],
    },
    skusById,
    modelsById,
  });
  assert.equal(mktOrder.canal, "TIKTOK");
  assert.equal(mktOrder.gradeFurada, true);
  assert.ok(Array.isArray(mktOrder.alertaGradeJson) && mktOrder.alertaGradeJson.length === 1);
  assert.equal(mktOrder.total, 255);

  // Total divergente => 422
  assert.throws(
    () =>
      validateMarketplaceOrderPayload({
        body: {
          canal: "AMAZON",
          pedidoExternoId: "AMZ-1",
          clienteNome: "João",
          frete: 10,
          desconto: 0,
          total: 999,
          itens: [{ skuId: "sku-38", numeracao: 38, qtdPares: 1, precoPar: 120 }],
        },
        skusById,
        modelsById,
      }),
    (err) => err.statusCode === 422 && err.code === "ORDER_TOTAL_MISMATCH",
  );
});

test("3.2 Marketplace Devolução: bloqueia > original, status inválido, motivo vazio e sem etiqueta", () => {
  const order = {
    id: "ord-1",
    pedidoExternoId: "ML-500",
    status: "FATURADO",
    totalPares: 12,
  };
  const orderItems = [
    { skuId: "sku-38", numeracao: 38, qtdPares: 6, precoPar: 120 },
    { skuId: "sku-39", numeracao: 39, qtdPares: 6, precoPar: 120 },
  ];

  // Devolução parcial válida (2 pares de 6)
  const ok = validateMarketplaceReturnPayload({
    body: { skuId: "sku-38", qtdPares: 2, motivo: "Tamanho apertado" },
    order,
    orderItems,
    existingReturns: [],
  });
  assert.equal(ok.qtdPares, 2);
  assert.equal(ok.estornoValor, 240);

  // Excede quantidade original considerando devolução anterior (2 + 5 > 6)
  assert.throws(
    () =>
      validateMarketplaceReturnPayload({
        body: { skuId: "sku-38", qtdPares: 5, motivo: "Defeito" },
        order,
        orderItems,
        existingReturns: [{ skuId: "sku-38", qtdPares: 2, status: "APROVADA" }],
      }),
    (err) => err.statusCode === 422 && err.code === "RETURN_QTY_EXCEEDS_ORDER",
  );

  // Pedido NOVO não permite devolução
  assert.throws(
    () =>
      validateMarketplaceReturnPayload({
        body: { skuId: "sku-38", qtdPares: 1, motivo: "Desistência" },
        order: { ...order, status: "NOVO" },
        orderItems,
        existingReturns: [],
      }),
    (err) => err.statusCode === 422 && err.code === "RETURN_ORDER_INVALID_STATUS",
  );

  // Sem motivo => 422
  assert.throws(
    () =>
      validateMarketplaceReturnPayload({
        body: { skuId: "sku-38", qtdPares: 1, motivo: "" },
        order,
        orderItems,
        existingReturns: [],
      }),
    (err) => err.statusCode === 422 && err.code === "RETURN_REASON_REQUIRED",
  );

  // Sem etiqueta => 422
  assert.throws(
    () =>
      validateMarketplaceReturnPayload({
        body: { skuId: "sku-38", qtdPares: 1, motivo: "Troca", etiquetaUrl: "" },
        order,
        orderItems,
        existingReturns: [],
      }),
    (err) => err.statusCode === 422 && err.code === "RETURN_LABEL_REQUIRED",
  );
});
