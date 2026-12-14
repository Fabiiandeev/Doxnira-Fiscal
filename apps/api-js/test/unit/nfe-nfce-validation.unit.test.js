import test, { after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/config/prisma.js";

after(async () => {
  await prisma.$disconnect();
});

import { buildMockNfeAccessKey, isValidNfeAccessKey } from "../../src/utils/nfe-access-key.js";
import {
  computeCsrtHash,
  isTaxReformEnabled,
  isValidGtin,
  isValidIbgeMunicipioCode,
  runNfeValidation,
  sanitizeXmlText,
} from "../../src/services/nfe-validation/nfe-validation-engine.js";
import {
  appendNfePaymentXml,
  buildNfePreviewXml,
  resolveContingencyFallback,
  runSefazSelfHealingLoop,
} from "../../src/modules/nfe/nfe.routes.js";

const VALID_CNPJ_1 = "11222333000181";
const VALID_CNPJ_2 = "11444777000161";

function basePayload(overrides = {}) {
  return {
    versao: "4.00",
    mock: true,
    modelo: "55",
    serie: 1,
    numero: 100,
    naturezaOperacao: "Venda de mercadoria",
    tipoOperacao: "1",
    finalidadeEmissao: "1",
    ambiente: "2",
    ufAutorizadora: "SP",
    idDest: "1",
    dataEmissao: "2026-06-01T10:00:00-03:00",
    emitente: {
      cnpj: VALID_CNPJ_1,
      ie: "110042490114",
      crt: "1",
      razaoSocial: "Empresa Emitente Ltda",
      uf: "SP",
      municipio: "Sao Paulo",
      codigoIbge: "3550308",
    },
    destinatario: {
      tipoPessoa: "PJ",
      cnpj: VALID_CNPJ_2,
      razaoSocial: "Cliente Teste Ltda",
      uf: "SP",
      codigoIbge: "3550308",
      indicadorIe: "1",
      ie: "110042490114",
    },
    itens: [
      {
        ncm: "84713012",
        cfop: "5102",
        descricao: "Notebook Corporativo",
        quantidade: 1,
        valorUnitario: 100,
        valorTotal: 100,
        unidade: "UN",
        origem: 0,
        csosn: "102",
        cEAN: "7891000315507",
      },
    ],
    totais: {
      valorProdutos: 100,
      valorNota: 100,
    },
    transporte: { modalidadeFrete: "9" },
    pagamento: {
      formaPagamento: "0",
      detPag: [{ tPag: "01", vPag: 100 }],
    },
    ...overrides,
  };
}

const mockCompany = { id: "00000000-0000-4000-8000-000000000001", uf: "SP", environment: "homologation" };

test("Chave de acesso aceita modelo 65 e tpEmis (1, 6, 7, 9)", () => {
  for (const tpEmis of ["1", "6", "7", "9"]) {
    const key = buildMockNfeAccessKey({
      uf: "SP",
      issuerCnpj: VALID_CNPJ_1,
      invoiceNumber: 42,
      series: 1,
      model: "65",
      tpEmis,
      issuedAt: new Date("2026-05-10T12:00:00Z"),
      seed: "seed-nfce",
    });
    assert.equal(key.length, 44);
    assert.equal(key.slice(20, 22), "65");
    assert.equal(key.slice(34, 35), tpEmis);
    assert.equal(isValidNfeAccessKey(key), true);
  }
});

test("IBGE 7 digitos valida comprimento e prefixo da UF e nao faz auto-fix de 2 digitos", async () => {
  assert.equal(isValidIbgeMunicipioCode("3550308", "SP"), true);
  assert.equal(isValidIbgeMunicipioCode("35", "SP"), false);
  assert.equal(isValidIbgeMunicipioCode("3304557", "SP"), false);

  const payload = basePayload({
    emitente: { ...basePayload().emitente, codigoIbge: "35" },
  });
  const result = await runNfeValidation(payload, mockCompany);
  const issue = result.issues.find((i) => i.code === "EMIT-009");
  assert.ok(issue);
  assert.equal(issue.severity, "CRITICAL");
  assert.equal(issue.autoCorrectAvailable, false);
});

test("GTIN Modulo 10 valida cEAN e cEANTrib e aceita SEM GTIN", async () => {
  assert.equal(isValidGtin("7891000315507"), true);
  assert.equal(isValidGtin("SEM GTIN"), true);
  assert.equal(isValidGtin("7891000315508"), false);

  const payload = basePayload({
    itens: [{ ...basePayload().itens[0], cEAN: "7891000315508" }],
  });
  const result = await runNfeValidation(payload, mockCompany);
  assert.ok(result.issues.some((i) => i.code === "PROD-012" && i.severity === "CRITICAL"));
});

test("Sanitizacao XSD detecta espacos duplos, quebras de linha e mascaras", async () => {
  assert.equal(sanitizeXmlText("Venda  de\nmercadoria\t"), "Venda de mercadoria");
  const payload = basePayload({
    naturezaOperacao: "Venda  de\nmercadoria",
    emitente: { ...basePayload().emitente, cnpj: "11.222.333/0001-81" },
  });
  const result = await runNfeValidation(payload, mockCompany);
  assert.ok(result.issues.some((i) => i.code === "XML-SAN-NATOP" && i.autoCorrectAvailable));
  assert.ok(result.issues.some((i) => i.code === "EMIT-SAN-CNPJ" && i.autoCorrectAvailable));
});

test("Batimento matematico vNF inclui ICMSST, FCPST, IBS, CBS, IS e valida detPag/vTroco", async () => {
  const payload = basePayload({
    itens: [
      {
        ...basePayload().itens[0],
        valorTotal: 100,
        icmsStAmount: 10,
        fcpStAmount: 2,
        ibsAmount: 5,
        cbsAmount: 3,
        isAmount: 1,
      },
    ],
    totais: { valorProdutos: 100, valorNota: 121 },
    pagamento: {
      formaPagamento: "0",
      detPag: [{ tPag: "01", vPag: 150 }],
      vTroco: 29,
    },
  });
  const okResult = await runNfeValidation(payload, mockCompany);
  assert.equal(okResult.issues.some((i) => i.code === "TOT-NOTA"), false);
  assert.equal(okResult.issues.some((i) => i.code === "COB-006" || i.code === "COB-007"), false);

  const missingTroco = basePayload({
    totais: { valorProdutos: 100, valorNota: 100 },
    pagamento: { formaPagamento: "0", detPag: [{ tPag: "01", vPag: 120 }] },
  });
  const errResult = await runNfeValidation(missingTroco, mockCompany);
  assert.ok(errResult.issues.some((i) => i.code === "COB-006" && i.autoCorrectValue === 20));
});

test("Regras cruzadas: CRT x CSOSN/CST, CFOP x idDest e indIEDest bloqueante", async () => {
  const payload = basePayload({
    idDest: "2",
    emitente: { ...basePayload().emitente, crt: "1" },
    destinatario: { ...basePayload().destinatario, indicadorIe: "9", ie: "110042490114" },
    itens: [{ ...basePayload().itens[0], csosn: "102", cst: "00", cfop: "5102" }],
  });
  const result = await runNfeValidation(payload, mockCompany);
  assert.ok(result.issues.some((i) => i.code === "TRIB-002" && i.severity === "CRITICAL"));
  assert.ok(result.issues.some((i) => i.code === "TRIB-008" && i.severity === "CRITICAL"));
  assert.ok(result.issues.some((i) => i.code === "DEST-009" && i.severity === "CRITICAL"));
});

test("NFC-e valida indPres, limite CPF, PJ com IE e card obrigatorio para tPag 03/04/17", async () => {
  const payload = basePayload({
    modelo: "65",
    indPres: "2",
    totais: { valorProdutos: 12000, valorNota: 12000 },
    itens: [{ ...basePayload().itens[0], valorUnitario: 12000, valorTotal: 12000 }],
    destinatario: { tipoPessoa: "", uf: "SP", indicadorIe: "9" },
    pagamento: {
      formaPagamento: "0",
      detPag: [{ tPag: "03", vPag: 12000 }],
    },
  });
  const result = await runNfeValidation(payload, mockCompany);
  assert.ok(result.issues.some((i) => i.code === "NFCE-001" && i.severity === "CRITICAL"));
  assert.ok(result.issues.some((i) => i.code === "NFCE-002" && i.severity === "CRITICAL"));
  assert.ok(result.issues.some((i) => i.code === "COB-008" && i.severity === "CRITICAL"));
});

test("Reforma Tributaria (IBS/CBS/IS) respeita trava temporal dhEmi >= 2026-01-01 em producao", async () => {
  assert.equal(isTaxReformEnabled({ ambiente: "1", dataEmissao: "2025-12-31T23:59:59Z" }), false);
  assert.equal(isTaxReformEnabled({ ambiente: "1", dataEmissao: "2026-01-01T00:00:00Z" }), true);
  assert.equal(isTaxReformEnabled({ ambiente: "2", dataEmissao: "2025-06-01T00:00:00Z" }), true);

  const payload = basePayload({
    ambiente: "1",
    dataEmissao: "2025-10-01T10:00:00-03:00",
    itens: [{ ...basePayload().itens[0], ibsAmount: 5 }],
  });
  const result = await runNfeValidation(payload, mockCompany);
  assert.ok(result.issues.some((i) => i.code === "TRIB-011" && i.severity === "CRITICAL"));
});

test("CSRT e infRespTec validados para UFs que exigem CSRT (ex: PR)", async () => {
  const key = buildMockNfeAccessKey({
    uf: "PR",
    issuerCnpj: VALID_CNPJ_1,
    invoiceNumber: 1,
    model: "55",
  });
  const hash = computeCsrtHash("MEU-TOKEN-CSRT", key);
  assert.match(hash, /^[A-Za-z0-9+/]{27}=$/);

  const missingCsrt = basePayload({
    ufAutorizadora: "PR",
    chaveAcesso: key,
    emitente: { ...basePayload().emitente, uf: "PR", codigoIbge: "4106902" },
    destinatario: { ...basePayload().destinatario, uf: "PR", codigoIbge: "4106902" },
  });
  const result = await runNfeValidation(missingCsrt, { ...mockCompany, uf: "PR" });
  assert.ok(result.issues.some((i) => i.code === "CSRT-001"));
  assert.ok(result.issues.some((i) => i.code === "CSRT-002"));
  assert.ok(result.issues.some((i) => i.code === "CSRT-003"));
});

test("buildNfePreviewXml e appendNfePaymentXml geram NFC-e, ICMSSN, IBSCBS, card, vTroco e infRespTec", () => {
  const key = buildMockNfeAccessKey({
    uf: "PR",
    issuerCnpj: VALID_CNPJ_1,
    invoiceNumber: 10,
    model: "65",
    tpEmis: "9",
  });
  const note = {
    modelo: "65",
    tpEmis: "9",
    serie: 1,
    numero: 10,
    naturezaOperacao: "Venda  presencial\n",
    ambiente: "2",
    dataEmissao: "2026-06-01T12:00:00-03:00",
    indicadorPresenca: "1",
    items: [
      {
        itemNumber: 1,
        productCode: "SKU-1",
        description: "Cafe  Especial",
        ncm: "0901.21.00",
        cfop: "5102",
        csosn: "102",
        quantidade: 1,
        valorUnitario: 50,
        valorTotal: 50,
        ibsBase: 50,
        ibsRate: 0.1,
        ibsAmount: 0.05,
        cbsBase: 50,
        cbsRate: 0.9,
        cbsAmount: 0.45,
      },
    ],
    totals: { valorProdutos: 50, valorTotal: 50.5, fcpStAmount: 1.5, ibsAmount: 0.05, cbsAmount: 0.45 },
    billing: {
      formaPagamento: "0",
      meioPagamento: "03",
      valorPagamento: 60,
      trocoAmount: 9.5,
      tpIntegra: "1",
      cardCnpj: VALID_CNPJ_2,
      cardAuthCode: "AUTH123",
    },
    infRespTec: {
      CNPJ: VALID_CNPJ_1,
      xContato: "Suporte Tecnico",
      email: "suporte@empresa.com",
      fone: "41999998888",
      idCSRT: "01",
      csrt: "TOKEN-CSRT",
    },
  };
  const emitter = {
    cnpj: "11.222.333/0001-81",
    legalName: "Empresa  Teste",
    stateRegistration: "123.456.789",
    crt: "1",
    uf: "PR",
    codigoIbge: "4106902",
  };
  const xml = appendNfePaymentXml(buildNfePreviewXml(note, emitter, null, key), note);
  assert.ok(xml.includes("<mod>65</mod>"));
  assert.ok(xml.includes("<tpImp>4</tpImp>"));
  assert.ok(xml.includes("<tpEmis>9</tpEmis>"));
  assert.ok(xml.includes("<ICMSSN102>"));
  assert.ok(xml.includes("<vFCPST>1.50</vFCPST>"));
  assert.ok(xml.includes("<IBSCBS>"));
  assert.ok(xml.includes("<card><tpIntegra>1</tpIntegra>"));
  assert.ok(xml.includes("<vTroco>9.50</vTroco>"));
  assert.ok(xml.includes("<infRespTec>"));
  assert.ok(xml.includes("<hashCSRT>"));
});

test("Self-healing loop corrige cStat 204/225/539/610/694/778 em ate 3 tentativas e aciona contingencia em 108/109", async () => {
  let calls = 0;
  const healed = await runSefazSelfHealingLoop({
    initialState: { numero: 10, tpEmis: "1", totals: { valorProdutos: 100, valorTotal: 90 } },
    modelo: "55",
    uf: "SP",
    maxAttempts: 3,
    transmitFn: async (st) => {
      calls += 1;
      if (calls === 1) return { cStat: "204", xMotivo: "Duplicidade" };
      if (calls === 2) return { cStat: "610", xMotivo: "Total NF difere" };
      return { cStat: "100", xMotivo: "Autorizado", numero: st.numero };
    },
  });
  assert.equal(healed.authorized, true);
  assert.equal(healed.attempts, 3);
  assert.equal(healed.state.numero, 11);
  assert.equal(healed.state.totals.valorTotal, 100);

  assert.deepEqual(resolveContingencyFallback({ modelo: "55", uf: "SP" }), { mode: "SVC-AN", tpEmis: "6" });
  assert.deepEqual(resolveContingencyFallback({ modelo: "55", uf: "PR" }), { mode: "SVC-RS", tpEmis: "7" });
  assert.deepEqual(resolveContingencyFallback({ modelo: "65", uf: "SP" }), { mode: "OFFLINE_NFCE", tpEmis: "9" });

  let contCalls = 0;
  const contResult = await runSefazSelfHealingLoop({
    initialState: { numero: 20, tpEmis: "1" },
    modelo: "65",
    uf: "SP",
    transmitFn: async (st) => {
      contCalls += 1;
      if (contCalls === 1) return { cStat: "108", xMotivo: "Servico paralisado" };
      return { cStat: "100", xMotivo: "Autorizado offline", tpEmis: st.tpEmis };
    },
  });
  assert.equal(contResult.authorized, true);
  assert.equal(contResult.contingency.tpEmis, "9");
  assert.equal(contResult.state.tpEmis, "9");
});
