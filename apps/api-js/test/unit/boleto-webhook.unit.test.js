import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";

import {
  BOLETO_STATUSES,
  barcodeToDigitableLine,
  cancelBoleto,
  computeMod10Dv,
  computeMod11BarcodeDv,
  generateFebrabanBarcode,
  generatePixCopyPaste,
  issueBoletos,
  manualSettleBoleto,
  processBoletoWebhook,
  verifyWebhookSignature,
} from "../../src/modules/boletos/boleto.service.js";

function createInMemoryDb() {
  const state = {
    boletos: new Map(),
    events: [],
    receivables: new Map(),
    webhookLogs: new Map(),
    alerts: [],
  };

  const db = {
    state,
    company: {
      async findUnique({ where }) {
        return {
          id: where.id,
          legalName: "Empresa Teste LTDA",
          tradeName: "Empresa Teste",
          city: "Sao Paulo",
          cnpj: "11222333000181",
        };
      },
    },
    nfeDocument: {
      async findFirst() {
        return null;
      },
    },
    boleto: {
      async create({ data }) {
        const { events, ...fields } = data;
        const record = {
          ...fields,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.boletos.set(record.id, record);
        const createdEvents = (events?.create || []).map((ev, idx) => {
          const eventRecord = {
            id: `ev-${state.events.length + idx + 1}`,
            boletoId: record.id,
            ...ev,
            createdAt: new Date(),
          };
          state.events.push(eventRecord);
          return eventRecord;
        });
        return { ...record, events: createdEvents };
      },
      async findFirst({ where }) {
        for (const item of state.boletos.values()) {
          if (where.id && item.id !== where.id) continue;
          if (where.companyId && item.companyId !== where.companyId) continue;
          if (where.providerId && item.providerId !== where.providerId) continue;
          return {
            ...item,
            events: state.events.filter((e) => e.boletoId === item.id),
            receivables: [...state.receivables.values()].filter((r) => r.boletoId === item.id),
          };
        }
        return null;
      },
      async findUnique({ where }) {
        const item = state.boletos.get(where.id);
        if (!item) return null;
        return {
          ...item,
          events: state.events.filter((e) => e.boletoId === item.id),
        };
      },
      async update({ where, data }) {
        const current = state.boletos.get(where.id);
        if (!current) throw new Error("Boleto not found");
        const { events, ...rest } = data;
        const updated = { ...current, ...rest, updatedAt: new Date() };
        state.boletos.set(where.id, updated);
        if (events?.create) {
          const evList = Array.isArray(events.create) ? events.create : [events.create];
          for (const ev of evList) {
            state.events.push({
              id: `ev-${state.events.length + 1}`,
              boletoId: where.id,
              ...ev,
              createdAt: new Date(),
            });
          }
        }
        return {
          ...updated,
          events: state.events.filter((e) => e.boletoId === where.id),
        };
      },
    },
    receivable: {
      async create({ data }) {
        const record = {
          id: crypto.randomUUID(),
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.receivables.set(record.id, record);
        return record;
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
        const record = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        state.webhookLogs.set(record.eventId, record);
        return record;
      },
    },
    alert: {
      async create({ data }) {
        const record = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        state.alerts.push(record);
        return record;
      },
    },
  };

  return db;
}

describe("Boleto FEBRABAN, PIX e 9 Status", () => {
  it("expõe exatamente os 9 status obrigatórios do ciclo de vida do boleto", () => {
    assert.deepEqual(BOLETO_STATUSES, [
      "AGUARDANDO_EMISSAO",
      "EMITIDO",
      "ENVIADO",
      "VISUALIZADO",
      "VENCIDO",
      "PAGO",
      "LIQUIDADO",
      "CANCELADO",
      "FALHA_NA_EMISSAO",
    ]);
  });

  it("gera código de barras FEBRABAN válido de 44 dígitos e linha digitável de 47 dígitos", () => {
    const barcode = generateFebrabanBarcode({
      bankCode: "001",
      dueDate: "2026-12-20T00:00:00.000Z",
      amount: 1250.75,
      freeField: "1234567890123456789012345",
    });

    assert.equal(barcode.length, 44);
    assert.match(barcode, /^\d{44}$/);

    // Verifica DV Módulo 11 na posição 5 (index 4)
    const withoutDv = barcode.slice(0, 4) + barcode.slice(5);
    assert.equal(barcode[4], computeMod11BarcodeDv(withoutDv));

    const digitableLine = barcodeToDigitableLine(barcode);
    const digitableDigits = digitableLine.replace(/\D/g, "");
    assert.equal(digitableDigits.length, 47);

    // Verifica DV Módulo 10 do campo 1
    const field1WithoutDv = digitableDigits.slice(0, 9);
    assert.equal(digitableDigits[9], computeMod10Dv(field1WithoutDv));
  });

  it("gera payload PIX copia e cola EMV BR Code com CRC16 válido", () => {
    const pix = generatePixCopyPaste({
      amount: 349.9,
      merchantName: "NS FISCAL LTDA",
      merchantCity: "SAO PAULO",
      txid: "BOL12345",
    });

    assert.ok(pix.startsWith("000201"));
    assert.ok(pix.includes("br.gov.bcb.pix"));
    assert.ok(pix.includes("5303986"));
    assert.ok(pix.includes("5406349.90"));
    assert.match(pix, /6304[0-9A-F]{4}$/);
  });

  it("valida assinatura HMAC-SHA256 e token de webhook", () => {
    const secret = "segredo-super-seguro-webhook";
    const payload = { event_id: "evt_1", event_type: "boleto_liquidado" };
    const rawBody = JSON.stringify(payload);
    const hmac = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

    assert.equal(
      verifyWebhookSignature({ rawBody, payload, headers: { "x-webhook-signature": `sha256=${hmac}` }, secret }).valid,
      true,
    );
    assert.equal(
      verifyWebhookSignature({ rawBody, payload, headers: { "x-webhook-token": secret }, secret }).valid,
      true,
    );
    assert.equal(
      verifyWebhookSignature({ rawBody, payload, headers: { "x-webhook-signature": "sha256=deadbeef" }, secret }).valid,
      false,
    );
  });
});

describe("Webhook Idempotente, Liquidação Automática e Baixa Manual", () => {
  it("emite boleto com Receivable OPEN, processa boleto_pago sem baixar e boleto_liquidado baixando com alerta + idempotência", async () => {
    const db = createInMemoryDb();
    const companyId = crypto.randomUUID();

    const issued = await issueBoletos(
      companyId,
      {
        clientName: "Cliente Alpha LTDA",
        clientDocument: "12345678000199",
        clientEmail: "financeiro@alpha.com.br",
        amount: 500,
        dueDate: "2026-12-30",
        installments: 1,
        nfeNumber: "1024",
      },
      { name: "Operador Teste" },
      db,
    );

    const boleto = issued.boleto;
    assert.equal(boleto.status, "ENVIADO");
    assert.equal(boleto.receivable.status, "OPEN");

    // 1) Evento boleto_pago -> marca PAGO mas NÃO baixa Receivable nem cria alerta de liquidação
    const pagoRes = await processBoletoWebhook({
      payload: {
        event_id: "evt_pago_001",
        event_type: "boleto_pago",
        boleto_id: boleto.id,
        amount: 500,
      },
      db,
    });
    assert.equal(pagoRes.ok, true);
    assert.equal(pagoRes.duplicate, false);
    assert.equal(pagoRes.boleto.status, "PAGO");
    assert.equal(pagoRes.receivable.status, "OPEN");
    assert.equal(db.state.alerts.length, 0);

    // 2) Evento boleto_liquidado -> marca LIQUIDADO, baixa Receivable e cria Alert boleto_liquidado
    const liqRes = await processBoletoWebhook({
      payload: {
        event_id: "evt_liq_001",
        event_type: "boleto_liquidado",
        boleto_id: boleto.id,
        amount: 500,
      },
      db,
    });
    assert.equal(liqRes.ok, true);
    assert.equal(liqRes.duplicate, false);
    assert.equal(liqRes.boleto.status, "LIQUIDADO");
    assert.equal(liqRes.receivable.status, "SETTLED");
    assert.equal(db.state.alerts.length, 1);
    assert.equal(db.state.alerts[0].type, "boleto_liquidado");
    assert.ok(db.state.alerts[0].message.includes("Boleto liquidado!"));

    // 3) Reenvio do mesmo event_id -> idempotência estrita (duplicate: true, não duplica alerta)
    const dupRes = await processBoletoWebhook({
      payload: {
        event_id: "evt_liq_001",
        event_type: "boleto_liquidado",
        boleto_id: boleto.id,
        amount: 500,
      },
      db,
    });
    assert.equal(dupRes.ok, true);
    assert.equal(dupRes.duplicate, true);
    assert.equal(db.state.alerts.length, 1);
  });

  it("realiza baixa manual atualizando para LIQUIDADO, baixando Receivable, criando Alert e evento MANUAL_SETTLEMENT", async () => {
    const db = createInMemoryDb();
    const companyId = crypto.randomUUID();

    const issued = await issueBoletos(
      companyId,
      {
        clientName: "Cliente Beta SA",
        amount: 900,
        dueDate: "2026-12-25",
        installments: 1,
      },
      { name: "Operador Teste" },
      db,
    );

    const boleto = issued.boleto;
    assert.equal(boleto.status, "EMITIDO");

    const settled = await manualSettleBoleto(
      companyId,
      boleto.id,
      {
        paidAt: "2026-12-10T14:00:00.000Z",
        amount: 900,
        paymentMethod: "PIX_DIRETO",
        reason: "Cliente enviou comprovante PIX",
        actor: "Maria Financeiro",
      },
      { name: "Maria Financeiro" },
      db,
    );

    assert.equal(settled.status, "LIQUIDADO");
    assert.equal(settled.receivable.status, "SETTLED");
    assert.equal(settled.settlementMethod, "PIX_DIRETO");
    assert.equal(db.state.alerts.length, 1);
    assert.equal(db.state.alerts[0].type, "boleto_liquidado");
    assert.ok(settled.events.some((e) => e.eventType === "MANUAL_SETTLEMENT"));
  });

  it("exige motivo no cancelamento e cancela o Receivable vinculado", async () => {
    const db = createInMemoryDb();
    const companyId = crypto.randomUUID();

    const issued = await issueBoletos(
      companyId,
      {
        clientName: "Cliente Gama ME",
        amount: 250,
        dueDate: "2026-12-28",
        installments: 1,
      },
      { name: "Operador Teste" },
      db,
    );

    await assert.rejects(
      () => cancelBoleto(companyId, issued.boleto.id, { reason: "" }, { name: "Operador" }, db),
      /motivo/i,
    );

    const canceled = await cancelBoleto(
      companyId,
      issued.boleto.id,
      { reason: "Pedido cancelado pelo cliente" },
      { name: "Operador" },
      db,
    );
    assert.equal(canceled.status, "CANCELADO");
    assert.equal(canceled.receivable.status, "CANCELED");
  });
});
