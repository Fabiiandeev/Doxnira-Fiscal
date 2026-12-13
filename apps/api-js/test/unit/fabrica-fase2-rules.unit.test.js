import assert from "node:assert/strict";
import test from "node:test";

import {
  assertNoSalePriceAsCost,
  computeGatesStatus,
  computeOrderCosting,
  computeStockBalanceFromMoves,
  detectBrokenSizeRun,
  evaluateLabTest,
  getIso2859SampleSize,
  validateGateOrder,
  validateQualityInspectionPayload,
} from "../../src/modules/fabrica/fabrica-fase2.service.js";

test("2.1 Qualidade: tabela ISO 2859-1 Nível II para todas as faixas de lote", () => {
  assert.equal(getIso2859SampleSize(1), 1);
  assert.equal(getIso2859SampleSize(2), 2);
  assert.equal(getIso2859SampleSize(8), 2);
  assert.equal(getIso2859SampleSize(9), 3);
  assert.equal(getIso2859SampleSize(15), 3);
  assert.equal(getIso2859SampleSize(16), 5);
  assert.equal(getIso2859SampleSize(25), 5);
  assert.equal(getIso2859SampleSize(26), 8);
  assert.equal(getIso2859SampleSize(50), 8);
  assert.equal(getIso2859SampleSize(51), 13);
  assert.equal(getIso2859SampleSize(90), 13);
  assert.equal(getIso2859SampleSize(91), 20);
  assert.equal(getIso2859SampleSize(150), 20);
  assert.equal(getIso2859SampleSize(151), 32);
  assert.equal(getIso2859SampleSize(280), 32);
  assert.equal(getIso2859SampleSize(281), 50);
  assert.equal(getIso2859SampleSize(500), 50);
  assert.equal(getIso2859SampleSize(501), 80);
  assert.equal(getIso2859SampleSize(1200), 80);
  assert.equal(getIso2859SampleSize(1201), 125);
  assert.equal(getIso2859SampleSize(3200), 125);
  assert.equal(getIso2859SampleSize(3201), 200);
  assert.equal(getIso2859SampleSize(10000), 200);
  assert.equal(getIso2859SampleSize(10001), 315);

  assert.throws(
    () => getIso2859SampleSize(0),
    (err) => err.statusCode === 422 && err.code === "INVALID_LOT_SIZE",
  );
});

test("2.1 Qualidade: ordem obrigatória dos gates IQC -> IPC -> PSI", () => {
  assert.equal(validateGateOrder("IQC", []), "IQC");

  assert.throws(
    () => validateGateOrder("IPC", []),
    (err) => err.statusCode === 422 && err.message.includes("IQC nao aprovado"),
  );

  assert.throws(
    () => validateGateOrder("IPC", [{ gate: "IQC", decisao: "RETRABALHO" }]),
    (err) => err.statusCode === 422 && err.message.includes("IQC nao aprovado"),
  );

  const afterIqc = [{ gate: "IQC", decisao: "APROVADO", createdAt: "2026-01-01T10:00:00Z" }];
  assert.equal(validateGateOrder("IPC", afterIqc), "IPC");
  assert.equal(computeGatesStatus(afterIqc).proximoGate, "IPC");

  assert.throws(
    () => validateGateOrder("PSI", afterIqc),
    (err) => err.statusCode === 422 && err.message.includes("IPC nao aprovado"),
  );

  const afterIpc = [
    ...afterIqc,
    { gate: "IPC", decisao: "APROVADO", createdAt: "2026-01-01T12:00:00Z" },
  ];
  assert.equal(validateGateOrder("PSI", afterIpc), "PSI");
  assert.equal(computeGatesStatus(afterIpc).proximoGate, "PSI");
});

test("2.1 Qualidade: amostra mínima ISO, motivo+defeitos obrigatórios e bloqueio lab reprovado", () => {
  const talao = { qtdTotalPares: 100 }; // ISO sugere 20

  assert.throws(
    () =>
      validateQualityInspectionPayload({
        talao,
        existingInspections: [],
        body: { gate: "IQC", loteTamanho: 80, decisao: "APROVADO" },
      }),
    (err) => err.statusCode === 422 && err.code === "LOT_SIZE_MISMATCH",
  );

  assert.throws(
    () =>
      validateQualityInspectionPayload({
        talao,
        existingInspections: [],
        body: { gate: "IQC", amostraTamanho: 10, decisao: "APROVADO" },
      }),
    (err) => err.statusCode === 422 && err.code === "AQL_SAMPLE_TOO_SMALL",
  );

  assert.throws(
    () =>
      validateQualityInspectionPayload({
        talao,
        existingInspections: [],
        body: { gate: "IQC", decisao: "RETRABALHO", motivo: "Costura torta", defeitos: [] },
      }),
    (err) => err.statusCode === 422 && err.code === "QUALITY_DEFECTS_REQUIRED",
  );

  assert.throws(
    () =>
      validateQualityInspectionPayload({
        talao,
        existingInspections: [],
        body: {
          gate: "IQC",
          decisao: "APROVADO",
          labTests: [{ teste: "PEEL", subtipo: "tenis", resultadoValor: 3.2 }],
        },
      }),
    (err) => err.statusCode === 422 && err.message.includes("Teste lab reprovado"),
  );

  const ok = validateQualityInspectionPayload({
    talao,
    existingInspections: [],
    body: { gate: "IQC", amostraTamanho: 25, decisao: "APROVADO" },
  });
  assert.equal(ok.loteTamanho, 100);
  assert.equal(ok.amostraSugerida, 20);
  assert.equal(ok.amostraTamanho, 25);
});

test("2.1 Qualidade: validação dos 7 testes laboratoriais com limites fixos", () => {
  // 1. PEEL
  assert.equal(evaluateLabTest({ teste: "PEEL", subtipo: "tenis", resultadoValor: 4.0 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "PEEL", subtipo: "tenis", resultadoValor: 3.9 }).aprovado, false);
  assert.equal(evaluateLabTest({ teste: "PEEL", subtipo: "casual", resultadoValor: 3.0 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "PEEL", subtipo: "casual", resultadoValor: 2.9 }).aprovado, false);

  // 2. FLEXAO
  assert.equal(evaluateLabTest({ teste: "FLEXAO", resultadoValor: 2.0 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "FLEXAO", trincaMm: 2.1 }).aprovado, false);

  // 3. ABRASAO
  assert.equal(evaluateLabTest({ teste: "ABRASAO", resultadoValor: 180 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "ABRASAO", resultadoValor: 181 }).aprovado, false);

  // 4. HIDROLISE
  assert.equal(evaluateLabTest({ teste: "HIDROLISE", resultadoValor: 3.0 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "HIDROLISE", resultadoValor: 2.8 }).aprovado, false);

  // 5. QUIMICO
  assert.equal(evaluateLabTest({ teste: "QUIMICO", subtipo: "svhc", resultadoValor: 0.05 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "QUIMICO", subtipo: "svhc", resultadoValor: 0.1 }).aprovado, false);
  assert.equal(evaluateLabTest({ teste: "QUIMICO", subtipo: "cr6", resultadoValor: 2.9 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "QUIMICO", subtipo: "cr6", resultadoValor: 3 }).aprovado, false);
  assert.equal(evaluateLabTest({ teste: "QUIMICO", subtipo: "azo", resultadoValor: 29.9 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "QUIMICO", subtipo: "azo", resultadoValor: 30 }).aprovado, false);
  assert.equal(evaluateLabTest({ teste: "QUIMICO", subtipo: "ftalato", resultadoValor: 999 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "QUIMICO", subtipo: "ftalato", resultadoValor: 1000 }).aprovado, false);
  assert.equal(evaluateLabTest({ teste: "QUIMICO", subtipo: "dmf", resultadoValor: 0 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "QUIMICO", subtipo: "dmf", resultadoValor: 0.1 }).aprovado, false);

  // 6. COSTURA
  assert.equal(evaluateLabTest({ teste: "COSTURA", resultadoValor: 15 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "COSTURA", resultadoValor: 14.9 }).aprovado, false);

  // 7. ILHOS
  assert.equal(evaluateLabTest({ teste: "ILHOS", resultadoValor: 250 }).aprovado, true);
  assert.equal(evaluateLabTest({ teste: "ILHOS", resultadoValor: 249 }).aprovado, false);
});

test("2.2 Custeio: trava preço de venda != custo e cálculo de desvio/estouro", () => {
  assert.throws(
    () => assertNoSalePriceAsCost({ precoVenda: 199.9 }),
    (err) => err.statusCode === 422 && err.code === "SALE_PRICE_NOT_COST",
  );
  assert.throws(
    () => assertNoSalePriceAsCost({ copiarPrecoVenda: true }),
    (err) => err.statusCode === 422 && err.code === "SALE_PRICE_NOT_COST",
  );
  assert.throws(
    () => assertNoSalePriceAsCost({ usarPrecoVenda: true }),
    (err) => err.statusCode === 422 && err.code === "SALE_PRICE_NOT_COST",
  );

  const talao = {
    qtdTotalPares: 20,
    custoTeoricoTotal: 1000, // R$ 50,00 / par
    qtdPorNumeracaoJson: { 38: 10, 39: 10 },
  };
  const bomItems = [
    {
      id: "bom-1",
      material: "Couro",
      categoriaInsumo: "couro",
      unidadeCanonica: "m2",
      consumoPorParBase: 0.5,
      consumoPorTamanhoJson: { 38: 0.5, 39: 0.5 },
      perdaPct: 10,
      custoUnitario: 100,
    },
  ];
  const stageLogs = [
    {
      etapa: "corte",
      defeito: false,
      detalhesJson: { consumoReal: { Couro: 11 }, horas: 4 }, // 11 * 100 = 1100
    },
  ];
  const dispatches = [{ remessaNumero: "REM-001", status: "FECHADA", aprovados: 20, precoPorPar: 10, valorAPagar: 200 }];

  const result = computeOrderCosting({
    talao,
    bomItems,
    stageLogs,
    dispatches,
    defects: [],
    params: {
      custoHoraEtapas: { corte: 25 }, // 4 * 25 = 100
      overheadPct: 10, // 10% de (1100 + 100) = 120
      toolingTotal: 80,
      margemAlertaPct: 10,
    },
  });

  // Total real = 1100 + 100 + 200 + 0 + 120 + 80 = 1600 -> R$ 80 / par vs R$ 50 teórico (+60%)
  assert.equal(result.estimado, false);
  assert.equal(result.custoTeoricoPar, 50);
  assert.equal(result.custoRealPar, 80);
  assert.equal(result.desvioPar, 30);
  assert.equal(result.desvioPct, 60);
  assert.equal(result.alertaEstouro, true);

  assert.throws(
    () =>
      computeOrderCosting({
        talao,
        bomItems,
        stageLogs,
        dispatches,
        params: { exigirMotivo: true, margemAlertaPct: 10 },
      }),
    (err) => err.statusCode === 422 && err.code === "COST_OVERRUN_REASON_REQUIRED",
  );
});

test("2.3 Estoque por par: saldo por movimentações e detecção de grade furada", () => {
  const balance = computeStockBalanceFromMoves([
    { tipo: "ENTRADA", qtdPares: 20 },
    { tipo: "RESERVA", qtdPares: 6 },
    { tipo: "LIBERACAO", qtdPares: 2 },
    { tipo: "SAIDA", qtdPares: 5 },
    { tipo: "AJUSTE", qtdPares: 1 },
  ]);
  // saldo = 20 - 5 + 1 = 16; reservado = 6 - 2 = 4; disponivel = 12
  assert.equal(balance.saldoPares, 16);
  assert.equal(balance.reservado, 4);
  assert.equal(balance.disponivel, 12);

  const models = [
    { id: "m1", code: "RUNX", nomeModelo: "RunX", corNome: "Preto", gradeInicio: 34, gradeFim: 38 },
    { id: "m2", code: "FULL", nomeModelo: "Full", corNome: "Branco", gradeInicio: 38, gradeFim: 40 },
  ];
  const skus = [
    // m1 tem 36, 37, 38 com saldo > 0, mas 34 e 35 com saldo 0 (grade furada)
    { modelId: "m1", tamanho: 34, linha: "PRIMEIRA", saldoPares: 0, active: true },
    { modelId: "m1", tamanho: 35, linha: "PRIMEIRA", saldoPares: 0, active: true },
    { modelId: "m1", tamanho: 36, linha: "PRIMEIRA", saldoPares: 5, active: true },
    { modelId: "m1", tamanho: 37, linha: "PRIMEIRA", saldoPares: 4, active: true },
    { modelId: "m1", tamanho: 38, linha: "PRIMEIRA", saldoPares: 3, active: true },
    // m2 tem grade completa
    { modelId: "m2", tamanho: 38, linha: "PRIMEIRA", saldoPares: 2, active: true },
    { modelId: "m2", tamanho: 39, linha: "PRIMEIRA", saldoPares: 2, active: true },
    { modelId: "m2", tamanho: 40, linha: "PRIMEIRA", saldoPares: 2, active: true },
  ];

  const report = detectBrokenSizeRun(models, skus);
  assert.equal(report.alerta, true);
  assert.equal(report.modelos.length, 1);
  assert.equal(report.modelos[0].modelId, "m1");
  assert.deepEqual(report.modelos[0].buracos, [34, 35]);
  assert.equal(report.modelos[0].exigeAprovacao, true);
});
