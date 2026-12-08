import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";

import {
  assertBankCnabLayout,
  generateCnab240Remessa,
  generateCnab400Remessa,
  generateNossoNumero,
  generateSampleCnabRetorno,
  parseCnabRetorno,
  validateBankCnabLayout,
} from "../../src/modules/boletos/cnab.service.js";
import {
  issueBoletos,
  processBoletoWebhook,
  processCnabRetornoBatch,
  resendBoleto,
} from "../../src/modules/boletos/boleto.service.js";
import {
  applySpedLineCorrection,
  compareSpedCtesWithSystem,
  parseSpedCteContent,
} from "../../src/modules/cte/cte-sped-import.service.js";

function createInMemoryBoletoDb() {
  const state = {
    boletos: new Map(),
    events: [],
    receivables: new Map(),
    webhookLogs: new Map(),
    alerts: [],
    cnabBatches: [],
    bankConfig: {
      id: crypto.randomUUID(),
      companyId: null,
      bankCode: "001",
      bankName: "Banco do Brasil",
      cnabLayout: "240",
      agency: "0001",
      account: "123456",
      accountDv: "7",
      wallet: "17",
      agreement: "1234567",
      beneficiaryCode: "1234567",
      nextNossoNumero: 100,
      nextRemessaNumber: 1,
    },
  };

  return {
    state,
    company: {
      async findUnique({ where }) {
        return {
          id: where.id,
          legalName: "NS Sistemas Demo Ltda",
          tradeName: "NS Sistemas",
          city: "Sao Paulo",
          uf: "SP",
          cnpj: "42851930000177",
        };
      },
    },
    nfeDocument: {
      async findFirst() {
        return null;
      },
    },
    boletoBankConfig: {
      async findUnique({ where }) {
        return { ...state.bankConfig, companyId: where.companyId };
      },
      async update({ data }) {
        Object.assign(state.bankConfig, data);
        return state.bankConfig;
      },
    },
    cnabBatch: {
      async create({ data }) {
        const rec = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        state.cnabBatches.push(rec);
        return rec;
      },
    },
    boleto: {
      async create({ data }) {
        const { events, ...fields } = data;
        const record = { ...fields, createdAt: new Date(), updatedAt: new Date() };
        state.boletos.set(record.id, record);
        const createdEvents = (events?.create || []).map((ev, idx) => {
          const evRec = { id: `ev-${state.events.length + idx + 1}`, boletoId: record.id, ...ev, createdAt: new Date() };
          state.events.push(evRec);
          return evRec;
        });
        return { ...record, events: createdEvents };
      },
      async findMany({ where }) {
        return [...state.boletos.values()].filter((b) => !where.companyId || b.companyId === where.companyId);
      },
      async findFirst({ where }) {
        for (const b of state.boletos.values()) {
          if (where.id && b.id !== where.id) continue;
          if (where.companyId && b.companyId !== where.companyId) continue;
          return {
            ...b,
            events: state.events.filter((e) => e.boletoId === b.id),
            receivables: [...state.receivables.values()].filter((r) => r.boletoId === b.id),
          };
        }
        return null;
      },
      async findUnique({ where }) {
        const b = state.boletos.get(where.id);
        return b ? { ...b, events: state.events.filter((e) => e.boletoId === b.id) } : null;
      },
      async update({ where, data }) {
        const current = state.boletos.get(where.id);
        const { events, ...rest } = data;
        const updated = { ...current, ...rest, updatedAt: new Date() };
        state.boletos.set(where.id, updated);
        if (events?.create) {
          const list = Array.isArray(events.create) ? events.create : [events.create];
          for (const ev of list) {
            state.events.push({ id: `ev-${state.events.length + 1}`, boletoId: where.id, ...ev, createdAt: new Date() });
          }
        }
        return { ...updated, events: state.events.filter((e) => e.boletoId === where.id) };
      },
    },
    receivable: {
      async create({ data }) {
        const rec = { id: crypto.randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.receivables.set(rec.id, rec);
        return rec;
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, rec] of state.receivables.entries()) {
          if (where.boletoId && rec.boletoId !== where.boletoId) continue;
          if (where.companyId && rec.companyId !== where.companyId) continue;
          state.receivables.set(id, { ...rec, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      },
      async findFirst({ where }) {
        for (const rec of state.receivables.values()) {
          if (where.boletoId && rec.boletoId !== where.boletoId) continue;
          if (where.companyId && rec.companyId !== where.companyId) continue;
          return rec;
        }
        return null;
      },
    },
    webhookLog: {
      async findUnique({ where }) {
        return state.webhookLogs.get(where.eventId) || null;
      },
      async create({ data }) {
        const rec = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        state.webhookLogs.set(rec.eventId, rec);
        return rec;
      },
    },
    alert: {
      async create({ data }) {
        const rec = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        state.alerts.push(rec);
        return rec;
      },
    },
  };
}

describe("CNAB 240 / 400 — Catálogo, Remessa, Retorno e Trava de Autorização Bancária", () => {
  it("valida catálogo de bancos e exige CNAB 240 para Caixa (104)", () => {
    const okCaixa = validateBankCnabLayout("104", "240");
    assert.equal(okCaixa.valid, true);
    assert.equal(okCaixa.bank.code, "104");

    const invalidCaixa = validateBankCnabLayout("104", "400");
    assert.equal(invalidCaixa.valid, false);
    assert.match(invalidCaixa.error, /240/);
    assert.throws(() => assertBankCnabLayout("104", "400"), /240/);

    const okBradesco400 = validateBankCnabLayout("237", "400");
    assert.equal(okBradesco400.valid, true);
  });

  it("gera Nosso Número sequencial com dígito verificador Módulo 11", () => {
    const nn = generateNossoNumero("001", 42);
    assert.equal(nn.nossoNumero, "0000000042");
    assert.match(nn.dv, /^\d$/);
    assert.equal(nn.formatted, `0000000042-${nn.dv}`);
  });

  it("gera remessa CNAB 240 com exatamente 240 caracteres por linha (Header 0, Lote 1, P, Q, Trailer 5, 9)", () => {
    const remessa = generateCnab240Remessa({
      config: { bankCode: "001", bankName: "Banco do Brasil", agency: "0001", account: "123456", accountDv: "7", wallet: "17" },
      company: { cnpj: "42851930000177", legalName: "NS Sistemas Demo Ltda", city: "Sao Paulo", uf: "SP" },
      boletos: [
        {
          id: "bol-1",
          clientName: "Cliente Alpha LTDA",
          clientDocument: "11222333000181",
          amount: 1250.5,
          dueDate: "2026-12-28T00:00:00.000Z",
          nossoNumero: "00000000100",
          nossoNumeroDv: "5",
          nfeNumber: "1001",
        },
      ],
      sequenceNumber: 1,
    });

    const lines = remessa.content.split("\r\n");
    assert.equal(lines.length, 6); // 0, 1, P, Q, 5, 9
    for (const line of lines) {
      assert.equal(line.length, 240);
    }
    assert.equal(lines[0][7], "0");
    assert.equal(lines[1][7], "1");
    assert.equal(lines[2][13], "P");
    assert.equal(lines[3][13], "Q");
    assert.equal(lines[4][7], "5");
    assert.equal(lines[5][7], "9");
  });

  it("gera remessa CNAB 400 com exatamente 400 caracteres por linha (Header 0, Detalhe 1, Trailer 9)", () => {
    const remessa = generateCnab400Remessa({
      config: { bankCode: "237", bankName: "Bradesco", agency: "0001", account: "123456", accountDv: "7", wallet: "09" },
      company: { cnpj: "42851930000177", legalName: "NS Sistemas Demo Ltda" },
      boletos: [
        {
          id: "bol-2",
          clientName: "Cliente Beta SA",
          clientDocument: "22333444000192",
          amount: 890.0,
          dueDate: "2026-12-30T00:00:00.000Z",
          nossoNumero: "00000000101",
          nossoNumeroDv: "3",
          nfeNumber: "1002",
        },
      ],
      sequenceNumber: 2,
    });

    const lines = remessa.content.split("\r\n");
    assert.equal(lines.length, 3); // 0, 1, 9
    for (const line of lines) {
      assert.equal(line.length, 400);
    }
    assert.equal(lines[0][0], "0");
    assert.equal(lines[1][0], "1");
    assert.equal(lines[2][0], "9");
  });

  it("interpreta retorno CNAB 240 e 400 para ocorrências 02, 03, 06 e 09", () => {
    const boleto = { id: "b1", amount: 500, dueDate: "2026-12-25", nossoNumero: "00000000100", nossoNumeroDv: "5" };

    for (const layout of ["240", "400"]) {
      for (const occ of ["02", "03", "06", "09"]) {
        const ret = generateSampleCnabRetorno({
          config: { bankCode: "001", cnabLayout: layout },
          company: { cnpj: "42851930000177", legalName: "NS Sistemas Demo" },
          boletos: [boleto],
          occurrenceCode: occ,
          sequenceNumber: 3,
        });
        const parsed = parseCnabRetorno(ret.content);
        assert.equal(parsed.layout, layout);
        assert.equal(parsed.occurrences.length, 1);
        assert.equal(parsed.occurrences[0].occurrenceCode, occ);
        assert.equal(parsed.occurrences[0].nossoNumero, "00000000100");
        if (occ === "06") {
          assert.equal(parsed.occurrences[0].paidAmount, 500);
        }
        if (occ === "03") {
          assert.ok(parsed.occurrences[0].rejectionReason);
        }
      }
    }
  });

  it("trava envio antes da autorização bancária (422) e libera após boleto_registrado; retorno 06 liquida e cria alerta", async () => {
    const db = createInMemoryBoletoDb();
    const companyId = crypto.randomUUID();

    const issued = await issueBoletos(
      companyId,
      {
        clientName: "Cliente Gamma LTDA",
        clientDocument: "11222333000181",
        clientEmail: "financeiro@gamma.com.br",
        amount: 750,
        dueDate: "2026-12-28",
        requireBankRegistration: true,
      },
      { name: "Operador" },
      db,
    );

    const boleto = issued.boleto;
    assert.equal(boleto.status, "AGUARDANDO_REGISTRO");

    // Trava envio antes da autorização
    await assert.rejects(
      () => resendBoleto(companyId, boleto.id, {}, { name: "Operador" }, db),
      (err) => err.statusCode === 422 && err.code === "BOLETO_NOT_AUTHORIZED_BY_BANK",
    );

    // Autoriza via webhook boleto_registrado
    const reg = await processBoletoWebhook({
      payload: {
        event_id: "evt_reg_001",
        event_type: "boleto_registrado",
        boleto_id: boleto.id,
        protocol: "PROT-998877",
      },
      db,
    });
    assert.equal(reg.boleto.status, "REGISTRADO");
    assert.equal(reg.boleto.bankProtocol, "PROT-998877");
    assert.ok(reg.boleto.bankAuthorizedAt);

    // Agora envio é permitido!
    const sent = await resendBoleto(companyId, boleto.id, {}, { name: "Operador" }, db);
    assert.equal(sent.status, "ENVIADO");

    // Processa retorno CNAB 240 ocorrência 06 (liquidação)
    const ret = generateSampleCnabRetorno({
      config: { bankCode: "001", cnabLayout: "240" },
      company: { cnpj: "42851930000177", legalName: "NS Sistemas Demo" },
      boletos: [{ ...boleto, amount: 750 }],
      occurrenceCode: "06",
      sequenceNumber: 1,
    });
    const batchRes = await processCnabRetornoBatch(
      companyId,
      { fileName: ret.fileName, content: ret.content },
      { name: "Operador" },
      db,
    );
    assert.equal(batchRes.summary.settledCount, 1);
    assert.equal(db.state.boletos.get(boleto.id).status, "LIQUIDADO");
    assert.equal([...db.state.receivables.values()][0].status, "SETTLED");
    assert.equal(db.state.alerts.length, 1);
    assert.equal(db.state.alerts[0].type, "boleto_liquidado");
  });
});

describe("CT-e SPED — Parse, Validação de Pipes, Comparação e Correção/Regeneração", () => {
  it("rejeita layout SPED com linha sem pipes informando o número da linha", () => {
    const broken = "|0000|018|0|01122026|31122026|EMPRESA|42851930000177||\nLINHA_SEM_PIPES\n|9999|3|";
    assert.throws(
      () => parseSpedCteContent(broken),
      (err) => err.statusCode === 422 && err.message.includes("linha 2"),
    );
  });

  it("compara D100/D190 do SPED com CT-es do sistema e regenera SPED corrigido válido", () => {
    const key1 = "35261242851930000177570010000001011000001015";
    const key2 = "35261242851930000177570010000001021000001026";
    const key3 = "35261242851930000177570010000001031000001037";

    const spedTxt = [
      "|0000|018|0|01122026|31122026|NS SISTEMAS DEMO|42851930000177||SP|110042490114|3550308|||A|1|",
      "|0001|0|",
      "|0990|2|",
      "|D001|0|",
      `|D100|1|0||57|00|1||101|${key1}|03122026|03122026|0||790,00|0,00|0|790,00|790,00|0,00|0,00|0,00||`,
      "|D190|000|5353|12,00|790,00|790,00|94,80|0,00||",
      `|D100|1|0||57|00|1||103|${key3}|04122026|04122026|0||460,00|0,00|0|460,00|460,00|0,00|0,00|0,00||`,
      "|D190|000|5353|12,00|460,00|460,00|55,20|0,00||",
      "|D990|6|",
      "|9001|0|",
      "|9900|0000|1|",
      "|9990|3|",
      "|9999|13|",
    ].join("\n");

    const parsed = parseSpedCteContent(spedTxt);
    assert.equal(parsed.periodLabel, "12/2026");
    assert.equal(parsed.cnpj, "42851930000177");
    assert.equal(parsed.cteRecords.length, 2);

    const systemCtes = [
      { id: "cte-1", accessKey: key1, number: "101", series: "1", totalAmount: 850.0, rawXml: "<CFOP>5353</CFOP>" },
      { id: "cte-2", accessKey: key2, number: "102", series: "1", totalAmount: 1240.0, rawXml: "<CFOP>6353</CFOP>" },
    ];

    const divs = compareSpedCtesWithSystem(parsed.cteRecords, systemCtes);
    const valMismatch = divs.find((d) => d.type === "VALUE_MISMATCH");
    const missingSys = divs.find((d) => d.type === "MISSING_IN_SYSTEM");
    const missingSped = divs.find((d) => d.type === "MISSING_IN_SPED");

    assert.ok(valMismatch);
    assert.equal(valMismatch.spedAmount, 790);
    assert.equal(valMismatch.systemAmount, 850);
    assert.ok(missingSys);
    assert.equal(missingSys.number, "103");
    assert.ok(missingSped);
    assert.equal(missingSped.number, "102");

    // Aplica correção de valor e verifica regeneração do SPED
    const corrected = applySpedLineCorrection(spedTxt, valMismatch, { field: "amount", newValue: 850 });
    assert.ok(corrected.includes("|850,00|"));
    assert.ok(corrected.includes("|9999|"));
  });
});
