import assert from "node:assert/strict";
import test from "node:test";

import { buildZipBuffer } from "../../src/modules/accountant/accountant-zip.service.js";
import {
  aggregateDashboardCards,
  blockAccountantWriteMiddleware,
  buildContadorZipEntries,
  buildContadorZipFileName,
  contadorReadOnlyGuard,
  isOpAtrasada,
  resolveDashboardPeriod,
  validateMesAno,
  validateZipTipo,
} from "../../src/modules/fabrica/fabrica-fase4.service.js";

const REF_NOW = new Date(2026, 5, 15, 14, 0, 0); // 2026-06-15 14:00:00

// ============================================================================
// 4.1 DASHBOARD — PERIODO
// ============================================================================

test("4.1 Dashboard: resolve períodos válidos (hoje, 7d, 30d, mes, custom) e rejeita inválidos com 422", () => {
  const pDefault = resolveDashboardPeriod({ now: REF_NOW });
  assert.equal(pDefault.periodo, "30d");
  assert.ok(pDefault.startDate < pDefault.endDate);
  assert.ok(pDefault.prevEndDate < pDefault.startDate);

  const pHoje = resolveDashboardPeriod({ periodo: "hoje", now: REF_NOW });
  assert.equal(pHoje.periodo, "hoje");
  assert.equal(pHoje.startDate.getDate(), 15);
  assert.equal(pHoje.endDate.getDate(), 15);

  const p7d = resolveDashboardPeriod({ periodo: "7d", now: REF_NOW });
  assert.equal(p7d.periodo, "7d");

  const pMes = resolveDashboardPeriod({ periodo: "mes", now: REF_NOW });
  assert.equal(pMes.periodo, "mes");
  assert.equal(pMes.startDate.getDate(), 1);
  assert.equal(pMes.startDate.getMonth(), 5);

  const pCustom = resolveDashboardPeriod({
    periodo: "custom",
    inicio: "2026-05-01",
    fim: "2026-05-31",
    now: REF_NOW,
  });
  assert.equal(pCustom.periodo, "custom");
  assert.equal(pCustom.startDate.getMonth(), 4);
  assert.equal(pCustom.endDate.getMonth(), 4);

  assert.throws(
    () => resolveDashboardPeriod({ periodo: "90d", now: REF_NOW }),
    (err) => err.statusCode === 422 && err.code === "INVALID_PERIOD",
  );
  assert.throws(
    () => resolveDashboardPeriod({ periodo: "custom", inicio: "2026-05-01", now: REF_NOW }),
    (err) => err.statusCode === 422 && err.code === "INVALID_PERIOD",
  );
  assert.throws(
    () => resolveDashboardPeriod({ periodo: "custom", inicio: "2026-06-10", fim: "2026-06-01", now: REF_NOW }),
    (err) => err.statusCode === 422 && err.code === "INVALID_PERIOD",
  );
});

// ============================================================================
// 4.1 DASHBOARD — AGREGACAO 7 CARDS (EMPRESA VAZIA => ZERO SEM NULL)
// ============================================================================

test("4.1 Dashboard: empresa vazia retorna 7 cards zerados sem nenhum null", () => {
  const cards = aggregateDashboardCards({ now: REF_NOW });

  assert.deepEqual(Object.keys(cards), [
    "producao",
    "estoque",
    "qualidade",
    "custeio",
    "vendas_representante",
    "marketplace",
    "financeiro_fabrica",
  ]);

  // Verify no null values anywhere in the 7 cards
  const serialized = JSON.stringify(cards);
  assert.equal(serialized.includes(":null"), false, "Nenhum campo dos 7 cards pode ser null");

  assert.equal(cards.producao.programado_pares, 0);
  assert.equal(cards.producao.pct_conclusao, 0);
  assert.equal(cards.estoque.total_pares_estoque, 0);
  assert.equal(cards.estoque.modelos_com_grade_furada, 0);
  assert.equal(cards.qualidade.total_inspecoes, 0);
  assert.equal(cards.qualidade.pct_aprovacao, 0);
  assert.equal(cards.qualidade.defeito_mais_comum, "");
  assert.equal(cards.custeio.custo_real_medio_par, 0);
  assert.deepEqual(cards.custeio.lote_com_maior_desvio, { talaoNumero: "", desvioPct: 0 });
  assert.equal(cards.vendas_representante.pedidos_rep_total, 0);
  assert.equal(cards.marketplace.pedidos_marketplace_total, 0);
  assert.deepEqual(Object.keys(cards.marketplace.por_canal), [
    "ML",
    "SHOPEE",
    "SHEIN",
    "TIKTOK",
    "AMAZON",
  ]);
  assert.equal(cards.financeiro_fabrica.aviso, "Sem vinculo financeiro");
});

// ============================================================================
// 4.1 DASHBOARD — AGREGACAO 7 CARDS COM DADOS REAIS
// ============================================================================

test("4.1 Dashboard: agrega corretamente todos os 7 cards com dados completos", () => {
  const model = {
    id: "m1",
    code: "BOTA-01",
    nomeModelo: "Bota Couro",
    corNome: "Preto",
    gradeInicio: 38,
    gradeFim: 40,
  };
  const skus = [
    { id: "s38", modelId: "m1", tamanho: 38, linha: "PRIMEIRA", saldoPares: 20, reservado: 5, active: true },
    { id: "s39", modelId: "m1", tamanho: 39, linha: "PRIMEIRA", saldoPares: 0, reservado: 0, active: true },
    { id: "s40", modelId: "m1", tamanho: 40, linha: "PRIMEIRA", saldoPares: 10, reservado: 2, active: true },
  ];

  const orders = [
    {
      id: "op1",
      talaoNumero: "OP-001",
      modelId: "m1",
      qtdTotalPares: 100,
      acabados: 60,
      expedidos: 40,
      statusPcp: "Em producao",
      dataPrevistaEntrega: new Date(2026, 5, 10), // overdue
      custoTeoricoTotal: 4000,
    },
    {
      id: "op2",
      talaoNumero: "OP-002",
      modelId: "m1",
      qtdTotalPares: 50,
      acabados: 50,
      expedidos: 50,
      statusPcp: "Concluído",
      dataPrevistaEntrega: new Date(2026, 5, 1), // past due but concluded => NOT overdue
      custoTeoricoTotal: 2000,
    },
  ];
  const prevOrders = [{ id: "op0", acabados: 100, expedidos: 100 }];

  const inspections = [
    { id: "i1", productionOrderId: "op1", decisao: "APROVADO" },
    { id: "i2", productionOrderId: "op1", decisao: "RETRABALHO" },
    { id: "i3", productionOrderId: "op2", decisao: "APROVADO" },
    { id: "i4", productionOrderId: "op2", decisao: "SEGUNDA_LINHA" },
  ];
  const defects = [
    { id: "d1", inspectionId: "i2", tipoDefeito: "Costura aberta" },
    { id: "d2", inspectionId: "i2", tipoDefeito: "Costura aberta" },
    { id: "d3", inspectionId: "i4", tipoDefeito: "Mancha de cola" },
  ];

  const costings = [
    {
      id: "c1",
      productionOrderId: "op1",
      custoTeoricoPar: 40,
      custoRealPar: 46,
      custoMaterialReal: 3000,
      custoMaoObra: 800,
      custoBanca: 600,
      custoPerdaCorte: 100,
      custoOverhead: 100,
      custoTooling: 0,
      desvioPct: 15,
      alertaEstouro: true,
    },
    {
      id: "c2",
      productionOrderId: "op2",
      custoTeoricoPar: 40,
      custoRealPar: 42,
      custoMaterialReal: 1500,
      custoMaoObra: 400,
      custoBanca: 200,
      custoPerdaCorte: 0,
      custoOverhead: 0,
      custoTooling: 0,
      desvioPct: 5,
      alertaEstouro: false,
    },
  ];

  const salesReps = [
    { id: "r1", nome: "João Rep" },
    { id: "r2", nome: "Maria Rep" },
  ];
  const repOrders = [
    { id: "ro1", repId: "r1", status: "APROVADO", totalPares: 30, totalValor: 3600 },
    { id: "ro2", repId: "r2", status: "GEROU_OP", totalPares: 20, totalValor: 2600 },
    { id: "ro3", repId: "r1", status: "RASCUNHO", totalPares: 99, totalValor: 9999 }, // MUST NOT COUNT
    { id: "ro4", repId: "r2", status: "REJEITADO", totalPares: 50, totalValor: 5000 }, // MUST NOT COUNT
  ];

  const mktOrders = [
    { id: "mo1", canal: "ML", status: "FATURADO", totalPares: 10, total: 1500 },
    { id: "mo2", canal: "SHOPEE", status: "EXPEDIDO", totalPares: 5, total: 700 },
    { id: "mo3", canal: "AMAZON", status: "NOVO", totalPares: 100, total: 15000 }, // MUST NOT COUNT
  ];
  const mktReturns = [
    { id: "ret1", orderId: "mo1", skuId: "s38", qtdPares: 3, status: "APROVADA" },
  ];

  const receivables = [
    { id: "rec1", amount: 1500, paidAmount: 500, dueDate: new Date(2026, 5, 10), status: "OPEN" }, // overdue 1000
    { id: "rec2", amount: 2000, paidAmount: 0, dueDate: new Date(2026, 5, 25), status: "OPEN" }, // open 2000
    { id: "rec3", amount: 900, paidAmount: 900, dueDate: new Date(2026, 5, 1), status: "SETTLED" }, // settled
  ];
  const payables = [
    { id: "pay1", amount: 600, status: "OPEN", dueDate: new Date(2026, 5, 20) },
    { id: "pay2", amount: 400, status: "PAID", dueDate: new Date(2026, 5, 1) },
  ];

  const cards = aggregateDashboardCards({
    models: [model],
    skus,
    orders,
    prevOrders,
    inspections,
    defects,
    costings,
    repOrders,
    salesReps,
    mktOrders,
    mktReturns,
    receivables,
    payables,
    now: REF_NOW,
  });

  // 1. Producao
  assert.equal(cards.producao.programado_pares, 150);
  assert.equal(cards.producao.produzido_pares, 110);
  assert.equal(cards.producao.a_produzir_pares, 40);
  assert.equal(cards.producao.pct_conclusao, 73.33);
  assert.equal(cards.producao.ops_ativas, 1);
  assert.equal(cards.producao.ops_atrasadas, 1);
  assert.equal(cards.producao.variacao_pct, 10);
  assert.equal(isOpAtrasada(orders[0], REF_NOW), true);
  assert.equal(isOpAtrasada(orders[1], REF_NOW), false);

  // 2. Estoque (size 39 = 0 => broken size run!)
  assert.equal(cards.estoque.total_pares_estoque, 30);
  assert.equal(cards.estoque.total_pares_reservado, 7);
  assert.equal(cards.estoque.total_pares_disponivel, 23);
  assert.equal(cards.estoque.modelos_com_grade_furada, 1);
  assert.deepEqual(cards.estoque.lista_grade_furada[0].buracos, [39]);

  // 3. Qualidade
  assert.equal(cards.qualidade.total_inspecoes, 4);
  assert.equal(cards.qualidade.aprovados, 2);
  assert.equal(cards.qualidade.retrabalho, 1);
  assert.equal(cards.qualidade.segunda_linha, 1);
  assert.equal(cards.qualidade.sucata, 0);
  assert.equal(cards.qualidade.pct_aprovacao, 50);
  assert.equal(cards.qualidade.pct_retrabalho, 25);
  assert.equal(cards.qualidade.defeito_mais_comum, "Costura aberta");

  // 4. Custeio
  assert.equal(cards.custeio.custo_teorico_medio_par, 40);
  assert.equal(cards.custeio.custo_real_medio_par, 44);
  assert.equal(cards.custeio.desvio_medio_pct, 10);
  assert.equal(cards.custeio.total_alertas_estouro, 1);
  assert.deepEqual(cards.custeio.lote_com_maior_desvio, { talaoNumero: "OP-001", desvioPct: 15 });

  // 5. Vendas Representante
  assert.equal(cards.vendas_representante.pedidos_rep_total, 2);
  assert.equal(cards.vendas_representante.pares_vendidos_rep, 50);
  assert.equal(cards.vendas_representante.valor_vendido_rep, 6200);
  assert.equal(cards.vendas_representante.ticket_medio_par, 124);
  assert.equal(cards.vendas_representante.top_representante.nome, "João Rep");

  // 6. Marketplace
  assert.equal(cards.marketplace.pedidos_marketplace_total, 2);
  assert.equal(cards.marketplace.pares_vendidos_mkt, 15);
  assert.equal(cards.marketplace.valor_vendido_mkt, 2200);
  assert.equal(cards.marketplace.por_canal.ML.valor, 1500);
  assert.equal(cards.marketplace.por_canal.SHOPEE.pares, 5);
  assert.equal(cards.marketplace.por_canal.AMAZON.pedidos, 0);
  assert.equal(cards.marketplace.devolucoes_pares, 3);
  assert.equal(cards.marketplace.pct_devolucao, 20);

  // 7. Financeiro Fabrica
  assert.equal(cards.financeiro_fabrica.a_receber_fabrica, 3000);
  assert.equal(cards.financeiro_fabrica.vencido_fabrica, 1000);
  assert.equal(cards.financeiro_fabrica.a_pagar_banca, 600);
  assert.equal(cards.financeiro_fabrica.custo_producao_total_periodo, 6700);
  assert.equal(cards.financeiro_fabrica.margem_estimada, 1700); // (6200 + 2200) - 6700
  assert.equal(cards.financeiro_fabrica.aviso, "");
});

// ============================================================================
// 4.2 PORTAL DO CONTADOR — VALIDACAO MES_ANO, NOME ZIP E CONTEUDO ZIP
// ============================================================================

test("4.2 Contador: valida mes_ano (rejeita formato inválido e mês futuro com 422)", () => {
  const okCurrent = validateMesAno("2026-06", REF_NOW);
  assert.equal(okCurrent.mesAno, "2026-06");
  assert.equal(okCurrent.isCurrentMonth, true);

  const okPast = validateMesAno("2026-01", REF_NOW);
  assert.equal(okPast.isCurrentMonth, false);

  assert.throws(
    () => validateMesAno("2026-07", REF_NOW),
    (err) => err.statusCode === 422 && err.code === "FUTURE_MONTH_NOT_ALLOWED",
  );
  assert.throws(
    () => validateMesAno("2027-01", REF_NOW),
    (err) => err.statusCode === 422 && err.code === "FUTURE_MONTH_NOT_ALLOWED",
  );
  assert.throws(
    () => validateMesAno("2026-13", REF_NOW),
    (err) => err.statusCode === 422 && err.code === "INVALID_MES_ANO",
  );
  assert.throws(
    () => validateMesAno("06/2026", REF_NOW),
    (err) => err.statusCode === 422 && err.code === "INVALID_MES_ANO",
  );
});

test("4.2 Contador: valida tipo e gera nome exato {CNPJ}_{YYYY-MM}_{tipo}.zip", () => {
  assert.equal(validateZipTipo("fiscal"), "FISCAL");
  assert.equal(validateZipTipo("FABRICA"), "FABRICA");
  assert.equal(validateZipTipo("completo"), "COMPLETO");

  assert.throws(
    () => validateZipTipo("OUTRO"),
    (err) => err.statusCode === 422 && err.code === "INVALID_ZIP_TYPE",
  );

  const fileName = buildContadorZipFileName("12.345.678/0001-99", "2026-05", "COMPLETO");
  assert.equal(fileName, "12345678000199_2026-05_COMPLETO.zip");
});

test("4.2 Contador: ZIP sem movimentação inclui README.txt + CSVs com cabeçalho e assinatura PK válida", () => {
  const { entries, hasMovement } = buildContadorZipEntries({
    tipo: "COMPLETO",
    mesAno: "2026-04",
    company: { cnpj: "12345678000199", legalName: "Calçados Teste Ltda" },
  });

  assert.equal(hasMovement, false);
  const names = entries.map((e) => e.name);
  assert.ok(names.includes("README.txt"));
  assert.ok(names.includes("notas_fiscais.csv"));
  assert.ok(names.includes("ops.csv"));
  assert.ok(names.includes("estoque_por_par.csv"));
  assert.ok(names.includes("custeio.csv"));
  assert.ok(names.includes("qualidade_laudos.csv"));
  assert.ok(names.includes("vendas_representante.csv"));
  assert.ok(names.includes("vendas_marketplace.csv"));

  const readme = entries.find((e) => e.name === "README.txt");
  assert.ok(readme.content.includes("Sem movimentacao neste mes"));

  const zipBuf = buildZipBuffer(entries);
  assert.ok(zipBuf.length > 0);
  // PK\x03\x04 local file header signature
  assert.equal(zipBuf[0], 0x50);
  assert.equal(zipBuf[1], 0x4b);
  assert.equal(zipBuf[2], 0x03);
  assert.equal(zipBuf[3], 0x04);
});

test("4.2 Contador: ZIP com movimentação inclui XMLs (real e fallback) e não inclui README.txt", () => {
  const { entries, hasMovement } = buildContadorZipEntries({
    tipo: "FISCAL",
    mesAno: "2026-05",
    company: { cnpj: "12345678000199", legalName: "Calçados Teste Ltda" },
    notas: [
      {
        numero: "101",
        modelo: "55",
        serie: "1",
        dataEmissao: "2026-05-10T10:00:00Z",
        valor: 1500,
        status: "AUTORIZADA",
        chaveAcesso: "35260512345678000199550010000001011000001011",
        xmlDisponivel: false,
        xmlContent: null,
      },
    ],
  });

  assert.equal(hasMovement, true);
  const names = entries.map((e) => e.name);
  assert.equal(names.includes("README.txt"), false);
  assert.ok(names.includes("notas_fiscais.csv"));
  assert.ok(names.some((n) => n.startsWith("xml/nfe_") && n.endsWith(".xml")));

  const xmlEntry = entries.find((e) => nStartsWith(e.name, "xml/nfe_"));
  assert.ok(xmlEntry.content.includes("<nfeResumo>"));

  const zipBuf = buildZipBuffer(entries);
  assert.equal(zipBuf.subarray(0, 2).toString("ascii"), "PK");
});

function nStartsWith(str, prefix) {
  return String(str || "").startsWith(prefix);
}

// ============================================================================
// 4.2 TRAVAS READ-ONLY (PORTAL DO CONTADOR + ACCOUNTANT EM MODULOS FABRICA)
// ============================================================================

test("4.2 Trava Read-Only: contadorReadOnlyGuard permite GET e POST /zip e bloqueia demais mutações com 403", () => {
  let errCaptured = null;
  const runGuard = (method, path) => {
    errCaptured = null;
    contadorReadOnlyGuard({ method, path }, {}, (err) => {
      errCaptured = err || null;
    });
    return errCaptured;
  };

  assert.equal(runGuard("GET", "/resumo"), null);
  assert.equal(runGuard("GET", "/ops"), null);
  assert.equal(runGuard("POST", "/zip"), null);

  for (const [method, path] of [
    ["POST", "/ops"],
    ["PUT", "/notas"],
    ["PATCH", "/custeio"],
    ["DELETE", "/resumo"],
  ]) {
    const err = runGuard(method, path);
    assert.ok(err, `${method} ${path} deve ser bloqueado`);
    assert.equal(err.statusCode, 403);
    assert.equal(err.code, "METHOD_NOT_ALLOWED");
    assert.equal(err.message, "Portal do Contador é somente leitura.");
  }
});

test("4.2 Trava Read-Only: blockAccountantWriteMiddleware bloqueia escrita de ACCOUNTANT com 403 e permite GET / OWNER", () => {
  const runMw = (role, method) => {
    let errCaptured = null;
    blockAccountantWriteMiddleware({ user: { role }, method }, {}, (err) => {
      errCaptured = err || null;
    });
    return errCaptured;
  };

  // ACCOUNTANT GET allowed
  assert.equal(runMw("ACCOUNTANT", "GET"), null);

  // ACCOUNTANT writes blocked with 403 ACCOUNTANT_READ_ONLY
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const err = runMw("ACCOUNTANT", method);
    assert.ok(err, `ACCOUNTANT ${method} deve ser bloqueado`);
    assert.equal(err.statusCode, 403);
    assert.equal(err.code, "ACCOUNTANT_READ_ONLY");
  }

  // OWNER / ADMIN writes allowed
  assert.equal(runMw("OWNER", "POST"), null);
  assert.equal(runMw("ADMIN", "DELETE"), null);
});
