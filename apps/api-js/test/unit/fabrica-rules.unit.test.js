import assert from "node:assert/strict";
import test from "node:test";

import {
  buildQrKits,
  buildWorkshopQualityRanking,
  calculateBomRequirements,
  evaluateCutReleaseByStock,
  validateBomItems,
  validateDispatchCreation,
  validateDispatchReturn,
  validateLogoVector,
  validateModelPayload,
  validateProductionOrderRules,
  validateStageLogRules,
  validateTechSpecPayload,
  validateWorkshopPrices,
} from "../../src/modules/fabrica/fabrica.service.js";

test("1.1 Modelo: bloqueia sem grade válida com 422 GRADE_REQUIRED", () => {
  assert.throws(
    () =>
      validateModelPayload({
        nomeModelo: "RunX Pro",
        corNome: "Preto",
        corPantone: "19-4005 TCX",
        toleranciaDeltaE: 1.2,
        formaId: "FORMA-01",
        baseTamanho: 40,
        gradeInicio: 0,
        gradeFim: 44,
        construcao: "Strobel",
      }),
    (err) => err.statusCode === 422 && err.code === "GRADE_REQUIRED",
  );
});

test("1.1 Modelo: valida Pantone, Delta E <= 1.5 e construção permitida", () => {
  assert.throws(
    () =>
      validateModelPayload({
        nomeModelo: "RunX Pro",
        corNome: "Preto",
        corPantone: "AZUL-ESC",
        toleranciaDeltaE: 1.0,
        formaId: "FORMA-01",
        baseTamanho: 40,
        gradeInicio: 34,
        gradeFim: 44,
        construcao: "Strobel",
      }),
    (err) => err.statusCode === 422 && err.code === "PANTONE_INVALID",
  );

  assert.throws(
    () =>
      validateModelPayload({
        nomeModelo: "RunX Pro",
        corNome: "Preto",
        corPantone: "19-4005 TCX",
        toleranciaDeltaE: 2.0,
        formaId: "FORMA-01",
        baseTamanho: 40,
        gradeInicio: 34,
        gradeFim: 44,
        construcao: "Strobel",
      }),
    (err) => err.statusCode === 422 && err.code === "DELTA_E_EXCEEDED",
  );

  const ok = validateModelPayload({
    nomeModelo: "RunX Pro",
    corNome: "Preto",
    corPantone: "19-4005 TCX",
    toleranciaDeltaE: 1.5,
    formaId: "FORMA-01",
    baseTamanho: 40,
    gradeInicio: 34,
    gradeFim: 44,
    construcao: "Cimentada/Strobel",
  });
  assert.equal(ok.construcao, "Cimentada/Strobel");
  assert.equal(ok.toleranciaDeltaE, 1.5);
});

test("1.1 Ficha Técnica: rejeita logo JPG/PNG com 422 LOGO_VECTOR_REQUIRED e aceita SVG/AI/EPS", () => {
  assert.throws(
    () => validateLogoVector({ arquivo: "marca.png" }),
    (err) => err.statusCode === 422 && err.code === "LOGO_VECTOR_REQUIRED",
  );
  assert.throws(
    () => validateLogoVector({ arquivo: "marca.JPG" }),
    (err) => err.statusCode === 422 && err.code === "LOGO_VECTOR_REQUIRED",
  );
  assert.doesNotThrow(() => validateLogoVector({ arquivo: "marca.svg" }));
  assert.doesNotThrow(() => validateLogoVector({ arquivo: "marca.ai" }));
  assert.doesNotThrow(() => validateLogoVector({ arquivo: "marca.eps" }));

  const spec = validateTechSpecPayload({
    desenhosJson: {
      vistas: {
        lateralExterna: "a",
        lateralInterna: "b",
        frontal: "c",
        traseira: "d",
        sola: "e",
        vistaSuperior: "f",
      },
    },
    bomSummaryRef: "BOM-RUNX-v1",
    coresPantoneJson: [{ pantone: "19-4005 TCX" }],
    medidasJson: { comprimentoPalmilhaMm: 265 },
    construcaoDetalhe: "Strobel com colagem PU",
    montagemJson: { adesivo: "PU-90" },
    logoJson: { arquivo: "logo-runx.svg", posicao: "Lingua" },
    gradingJson: { sistema: "EU", incrementoMm: 6.67 },
    embalagemJson: { caixaIndividual: true },
    testesJson: { descolamentoSola: true },
  });
  assert.equal(spec.gradingJson.incrementoMm, 6.67);
});

test("1.2 BOM: bloqueia sem perdaPct, bloqueia sola/palmilha sem equivalência e calcula 5.28 + 10% = 5.81", () => {
  const model = { gradeInicio: 38, gradeFim: 40 };

  assert.throws(
    () =>
      validateBomItems(
        [
          {
            material: "Couro Vaqueta",
            categoriaInsumo: "couro",
            unidadeCanonica: "m2",
            consumoPorParBase: 0.22,
            consumoPorTamanhoJson: { 38: 0.21, 39: 0.22, 40: 0.23 },
          },
        ],
        model,
      ),
    (err) => err.statusCode === 422 && err.code === "BOM_LOSS_REQUIRED",
  );

  assert.throws(
    () =>
      validateBomItems(
        [
          {
            material: "Sola TR",
            categoriaInsumo: "sola",
            unidadeCanonica: "par",
            consumoPorParBase: 1,
            consumoPorTamanhoJson: { 38: 1, 39: 1, 40: 1 },
            perdaPct: 2,
          },
        ],
        model,
      ),
    (err) => err.statusCode === 422 && err.code === "EQUIVALENCE_REQUIRED",
  );

  const incomplete = validateBomItems(
    [
      {
        material: "Couro Vaqueta",
        categoriaInsumo: "couro",
        unidadeCanonica: "m2",
        consumoPorParBase: 0.22,
        consumoPorTamanhoJson: { 38: 0.22, 39: 0.22 }, // falta 40
        perdaPct: 10,
      },
    ],
    model,
  );
  assert.equal(incomplete.status, "INCOMPLETA");

  const calc = calculateBomRequirements(
    [
      {
        id: "item-1",
        material: "Couro Vaqueta",
        categoriaInsumo: "couro",
        unidadeCanonica: "m2",
        consumoPorParBase: 0.22,
        consumoPorTamanhoJson: { 38: 0.22, 39: 0.22, 40: 0.22 },
        perdaPct: 10,
        custoUnitario: 100,
      },
    ],
    { 38: 8, 39: 8, 40: 8 }, // 24 pares * 0.22 = 5.28 m2 + 10% = 5.808 -> 5.81 m2
  );
  assert.equal(calc.totalPares, 24);
  assert.equal(calc.itensCalculados[0].consumoLiquido, 5.28);
  assert.equal(calc.itensCalculados[0].totalCompra, 5.81);
});

test("1.3 PCP/Talão: travas de soma, grade mínima 12, BOM completa e liberação parcial de corte", () => {
  const bomCompleta = { status: "COMPLETA" };

  assert.throws(
    () =>
      validateProductionOrderRules({
        qtdTotalPares: 12,
        qtdPorNumeracao: { 38: 4, 39: 4 },
        bom: bomCompleta,
      }),
    (err) => err.statusCode === 422 && err.code === "GRADE_SUM_MISMATCH",
  );

  assert.throws(
    () =>
      validateProductionOrderRules({
        qtdTotalPares: 8,
        qtdPorNumeracao: { 38: 4, 39: 4 },
        bom: bomCompleta,
      }),
    (err) => err.statusCode === 422 && err.code === "MIN_GRADE_12_REQUIRED",
  );

  assert.doesNotThrow(() =>
    validateProductionOrderRules({
      qtdTotalPares: 8,
      qtdPorNumeracao: { 38: 4, 39: 4 },
      excecaoGradeMinima: true,
      excecaoAprovador: "Diretor PCP",
      excecaoMotivo: "Mostruário VIP",
      bom: bomCompleta,
    }),
  );

  assert.throws(
    () =>
      validateProductionOrderRules({
        qtdTotalPares: 12,
        qtdPorNumeracao: { 38: 6, 39: 6 },
        bom: { status: "INCOMPLETA" },
      }),
    (err) => err.statusCode === 422 && err.code === "BOM_INCOMPLETE_BLOCKS_OP",
  );

  const kits = buildQrKits("TAL-2026-001", { code: "RUNX", corNome: "Preto" }, { 38: 2 });
  assert.equal(kits.length, 2);
  assert.equal(kits[0].kitCode, "TAL-2026-001|RUNX|PRETO|38|01-ED");

  const cut = evaluateCutReleaseByStock(
    { 37: 4, 38: 4, 39: 4 },
    [
      { categoria: "sola", tamanho: 37, saldo: 10 },
      { categoria: "sola", tamanho: 38, saldo: 2 },
      { categoria: "sola", tamanho: 39, saldo: 8 },
    ],
  );
  assert.equal(cut.liberados.length, 2);
  assert.equal(cut.bloqueados.length, 1);
  assert.equal(cut.bloqueados[0].mensagem, "Falta sola 38: precisa 4, tem 2");
  assert.equal(cut.podeGerarCompra, true);
});

test("1.4 Banca de Pesponto: trava CFOP, modelo atendido, retorno QC e cálculo somente aprovados", () => {
  assert.throws(
    () => validateWorkshopPrices({ simples: 10, medio: 0, complexo: 20 }),
    (err) => err.statusCode === 422 && err.code === "WORKSHOP_PRICE_REQUIRED",
  );

  const banca = { nome: "Banca Central", modelosAtendidosJson: ["mod-1"] };
  const talao = { modelId: "mod-1", qtdTotalPares: 12 };

  assert.throws(
    () =>
      validateDispatchCreation({
        banca: { nome: "Banca B", modelosAtendidosJson: ["mod-2"] },
        talao,
        kitsEnviadosJson: { 38: 6, 39: 6 },
        jaEnviado: 0,
        cfopRemessa: "5901",
        cfopRetorno: "5902",
      }),
    (err) => err.statusCode === 422 && err.code === "WORKSHOP_DOES_NOT_SERVE_MODEL",
  );

  assert.throws(
    () =>
      validateDispatchCreation({
        banca,
        talao,
        kitsEnviadosJson: { 38: 6, 39: 6 },
        jaEnviado: 0,
        cfopRemessa: "",
        cfopRetorno: "",
      }),
    (err) =>
      err.statusCode === 422 &&
      err.code === "CFOP_VALIDATE_WITH_ACCOUNTANT" &&
      err.message.includes("Validar com contador"),
  );

  const remessa = { totalEnviado: 12, precoPorPar: 15 };
  assert.throws(
    () =>
      validateDispatchReturn(remessa, {
        aprovados: 10,
        retrabalho: 2,
        reprovados: 0,
        perda: 0,
        qcConcluido: false,
      }),
    (err) => err.statusCode === 422 && err.code === "DEFECT_REASON_REQUIRED",
  );

  const ret = validateDispatchReturn(remessa, {
    aprovados: 10,
    retrabalho: 2,
    reprovados: 0,
    perda: 0,
    motivosDefeitoJson: [{ motivo: "Ponto solto", qtd: 2 }],
    qcConcluido: false,
  });
  assert.equal(ret.saldoBanca, 2);
  assert.equal(ret.valorAPagar, 150); // SOMENTE 10 aprovados * 15
  assert.equal(ret.status, "EM_RETRABALHO");

  const ranking = buildWorkshopQualityRanking([
    { totalEnviado: 12, totalRetornado: 12, aprovados: 10, retrabalho: 2, reprovados: 0, perda: 0, status: "EM_RETRABALHO" },
  ]);
  assert.equal(ranking.pctAprovados, 83.33);
});

test("1.5 Apontamento: ordem obrigatória, operador, lote no corte, defeito com foto, detector metal e bipagem caixa", () => {
  const talaoBase = {
    qtdTotalPares: 12,
    cortados: 0,
    retornados: 0,
    montados: 0,
    acabados: 0,
    expedidos: 0,
  };
  const modelMetal = { detectorMetalObrig: true };

  assert.throws(
    () =>
      validateStageLogRules({
        talao: talaoBase,
        model: modelMetal,
        body: { etapa: "corte", qtdApontada: 6, loteMaterial: "LOTE-01" },
      }),
    (err) => err.statusCode === 422 && err.code === "OPERATOR_REQUIRED",
  );

  assert.throws(
    () =>
      validateStageLogRules({
        talao: talaoBase,
        model: modelMetal,
        body: { etapa: "montagem", operadorId: "op-1", qtdApontada: 6 },
      }),
    (err) => err.statusCode === 422 && err.code === "STAGE_ORDER_VIOLATION",
  );

  assert.throws(
    () =>
      validateStageLogRules({
        talao: talaoBase,
        model: modelMetal,
        body: { etapa: "corte", operadorId: "op-1", qtdApontada: 6 },
      }),
    (err) => err.statusCode === 422 && err.code === "MATERIAL_LOT_REQUIRED",
  );

  assert.throws(
    () =>
      validateStageLogRules({
        talao: { ...talaoBase, cortados: 12, retornados: 12, montados: 12 },
        model: modelMetal,
        body: { etapa: "acabamento", operadorId: "op-1", qtdApontada: 12, detalhesJson: {} },
      }),
    (err) => err.statusCode === 422 && err.code === "METAL_DETECTOR_REQUIRED",
  );

  assert.throws(
    () =>
      validateStageLogRules({
        talao: { ...talaoBase, cortados: 12, retornados: 12, montados: 12, acabados: 12 },
        model: modelMetal,
        body: { etapa: "expedicao", operadorId: "op-1", qtdApontada: 12, detalhesJson: {} },
      }),
    (err) => err.statusCode === 422 && err.code === "BOX_SCAN_REQUIRED",
  );
});
