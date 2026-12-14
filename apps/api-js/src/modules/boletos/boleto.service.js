import crypto from "node:crypto";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import {
  assertBankCnabLayout,
  BANK_CNAB_CATALOG,
  BANK_CNAB_MAP,
  generateCnab240Remessa,
  generateCnab400Remessa,
  generateNossoNumero,
  generateSampleCnabRetorno,
  parseCnabRetorno,
} from "./cnab.service.js";

export const BOLETO_STATUSES = Object.freeze([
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

export const BOLETO_ALL_STATUSES = Object.freeze([
  ...BOLETO_STATUSES,
  "AGUARDANDO_REGISTRO",
  "REGISTRADO",
]);

export const BOLETO_STATUS_SET = new Set(BOLETO_ALL_STATUSES);

const OPEN_RECEIVABLE_BOLETO_STATUSES = new Set([
  "AGUARDANDO_EMISSAO",
  "AGUARDANDO_REGISTRO",
  "REGISTRADO",
  "EMITIDO",
  "ENVIADO",
  "VISUALIZADO",
  "VENCIDO",
  "PAGO",
]);

function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function formatCurrencyBrl(value) {
  return Number(value || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function padLeft(value, length, char = "0") {
  return String(value ?? "").padStart(length, char).slice(-length);
}

/**
 * Calcula fator de vencimento FEBRABAN (4 dígitos).
 * Base original: 07/10/1997. A partir de 22/02/2025 o ciclo reinicia em 1000.
 */
export function computeFebrabanDueDateFactor(dueDateInput) {
  const date = dueDateInput instanceof Date ? dueDateInput : new Date(dueDateInput);
  if (Number.isNaN(date.getTime())) return "1000";
  const utcDay = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const base1997 = Date.UTC(1997, 9, 7);
  const diffDays = Math.floor((utcDay - base1997) / 86_400_000);
  if (diffDays <= 0) return "0000";
  if (diffDays <= 9999) return padLeft(diffDays, 4);
  const wrapped = 1000 + ((diffDays - 10000) % 9000);
  return padLeft(wrapped, 4);
}

/**
 * Dígito verificador Módulo 11 (FEBRABAN código de barras posição 5).
 */
export function computeMod11BarcodeDv(digits43) {
  const clean = digitsOnly(digits43);
  let sum = 0;
  let weight = 2;
  for (let i = clean.length - 1; i >= 0; i -= 1) {
    sum += Number(clean[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const remainder = sum % 11;
  const dv = 11 - remainder;
  if (dv === 0 || dv === 10 || dv === 11) return "1";
  return String(dv);
}

/**
 * Dígito verificador Módulo 10 (FEBRABAN campos 1, 2 e 3 da linha digitável).
 */
export function computeMod10Dv(fieldDigits) {
  const clean = digitsOnly(fieldDigits);
  let sum = 0;
  let weight = 2;
  for (let i = clean.length - 1; i >= 0; i -= 1) {
    let prod = Number(clean[i]) * weight;
    if (prod > 9) prod = Math.floor(prod / 10) + (prod % 10);
    sum += prod;
    weight = weight === 2 ? 1 : 2;
  }
  const remainder = sum % 10;
  return remainder === 0 ? "0" : String(10 - remainder);
}

/**
 * Gera código de barras FEBRABAN válido (44 dígitos numéricos).
 */
export function generateFebrabanBarcode({
  bankCode = "001",
  currencyCode = "9",
  dueDate,
  amount,
  freeField,
} = {}) {
  const bank = padLeft(digitsOnly(bankCode) || "001", 3);
  const currency = padLeft(digitsOnly(currencyCode) || "9", 1);
  const factor = computeFebrabanDueDateFactor(dueDate || new Date());
  const cents = Math.max(0, Math.round(Number(amount || 0) * 100));
  const amountStr = padLeft(cents, 10);
  const rawFree = digitsOnly(freeField) || String(Date.now()) + String(Math.floor(Math.random() * 1e12));
  const free25 = padLeft(rawFree, 25);

  const withoutDv = `${bank}${currency}${factor}${amountStr}${free25}`;
  const dv = computeMod11BarcodeDv(withoutDv);
  return `${bank}${currency}${dv}${factor}${amountStr}${free25}`;
}

/**
 * Converte código de barras de 44 dígitos em linha digitável FEBRABAN (47 dígitos formatados).
 */
export function barcodeToDigitableLine(barcode) {
  const clean = digitsOnly(barcode);
  if (clean.length !== 44) {
    throw new AppError("Código de barras deve possuir exatamente 44 dígitos.", "INVALID_BARCODE", 400);
  }

  const bankCurrency = clean.slice(0, 4);
  const generalDv = clean.slice(4, 5);
  const factorAndAmount = clean.slice(5, 19); // 14 dígitos
  const freeField = clean.slice(19, 44); // 25 dígitos

  const field1Base = `${bankCurrency}${freeField.slice(0, 5)}`;
  const field1Dv = computeMod10Dv(field1Base);

  const field2Base = freeField.slice(5, 15);
  const field2Dv = computeMod10Dv(field2Base);

  const field3Base = freeField.slice(15, 25);
  const field3Dv = computeMod10Dv(field3Base);

  const f1 = `${field1Base.slice(0, 5)}.${field1Base.slice(5)}${field1Dv}`;
  const f2 = `${field2Base.slice(0, 5)}.${field2Base.slice(5)}${field2Dv}`;
  const f3 = `${field3Base.slice(0, 5)}.${field3Base.slice(5)}${field3Dv}`;
  const f4 = generalDv;
  const f5 = factorAndAmount;

  return `${f1} ${f2} ${f3} ${f4} ${f5}`;
}

function tlv(id, value) {
  const str = String(value ?? "");
  return `${id}${padLeft(str.length, 2)}${str}`;
}

function crc16Ccitt(payload) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function sanitizeAscii(text, maxLen) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 .-]/g, "")
    .trim()
    .slice(0, maxLen);
}

/**
 * Gera payload PIX Copia e Cola padrão EMVCo / BR Code com CRC16-CCITT válido.
 */
export function generatePixCopyPaste({
  amount,
  merchantName = "NS FISCAL COBRANCA",
  merchantCity = "SAO PAULO",
  pixKey = "cobranca@nsfiscal.com.br",
  txid,
} = {}) {
  const cleanTxid = sanitizeAscii(txid || `BOL${Date.now()}`, 25).replace(/\s+/g, "") || "BOLETO";
  const merchantAccount = tlv("00", "br.gov.bcb.pix") + tlv("01", pixKey.slice(0, 77));
  const formattedAmount = Number(amount || 0).toFixed(2);
  const additionalData = tlv("05", cleanTxid);

  const partial =
    tlv("00", "01") +
    tlv("01", "12") +
    tlv("26", merchantAccount) +
    tlv("52", "0000") +
    tlv("53", "986") +
    (Number(amount || 0) > 0 ? tlv("54", formattedAmount) : "") +
    tlv("58", "BR") +
    tlv("59", sanitizeAscii(merchantName, 25) || "NS FISCAL") +
    tlv("60", sanitizeAscii(merchantCity, 15) || "SAO PAULO") +
    tlv("62", additionalData) +
    "6304";

  return `${partial}${crc16Ccitt(partial)}`;
}

/**
 * Valida assinatura HMAC-SHA256 (`x-webhook-signature`) ou token (`x-webhook-token`)
 * quando `BOLETO_WEBHOOK_SECRET` estiver configurado.
 */
export function verifyWebhookSignature({
  rawBody,
  payload,
  headers = {},
  secret = process.env.BOLETO_WEBHOOK_SECRET || "",
} = {}) {
  const configuredSecret = String(secret || "").trim();
  if (!configuredSecret) {
    return { valid: true, mode: "unconfigured" };
  }

  const normalizedHeaders = {};
  for (const [k, v] of Object.entries(headers || {})) {
    normalizedHeaders[String(k).toLowerCase()] = Array.isArray(v) ? v[0] : v;
  }

  const tokenHeader = normalizedHeaders["x-webhook-token"];
  if (tokenHeader) {
    const a = Buffer.from(String(tokenHeader));
    const b = Buffer.from(configuredSecret);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { valid: true, mode: "token" };
    }
    return { valid: false, mode: "token" };
  }

  const signatureHeader = normalizedHeaders["x-webhook-signature"];
  if (!signatureHeader) {
    return { valid: false, mode: "missing" };
  }

  const receivedHex = String(signatureHeader).replace(/^sha256=/i, "").trim().toLowerCase();
  const bodyString = typeof rawBody === "string" ? rawBody : JSON.stringify(payload || {});
  const expectedHex = crypto.createHmac("sha256", configuredSecret).update(bodyString).digest("hex");

  const a = Buffer.from(receivedHex);
  const b = Buffer.from(expectedHex);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    return { valid: true, mode: "hmac" };
  }
  return { valid: false, mode: "hmac" };
}

function serializeBoleto(boleto) {
  if (!boleto) return null;
  return {
    ...boleto,
    amount: Number(boleto.amount),
    paidAmount: boleto.paidAmount != null ? Number(boleto.paidAmount) : null,
    interestRate: boleto.interestRate != null ? Number(boleto.interestRate) : null,
    fineRate: boleto.fineRate != null ? Number(boleto.fineRate) : null,
  };
}

function serializeReceivable(receivable) {
  if (!receivable) return null;
  const amount = Number(receivable.amount || 0);
  const paidAmount = Number(receivable.paidAmount || 0);
  const remainingAmount = receivable.status === "SETTLED" || receivable.status === "CANCELED"
    ? 0
    : round2(Math.max(0, amount - paidAmount));
  return {
    ...receivable,
    amount,
    paidAmount,
    remainingAmount,
    boleto: receivable.boleto ? serializeBoleto(receivable.boleto) : undefined,
  };
}

async function settleLinkedReceivables(
  db,
  { companyId, boletoId, paidAmount, settledAt, settlementMethod, viaWebhook = false },
) {
  if (typeof db.receivable?.findMany === "function") {
    const linked = await db.receivable.findMany({
      where: { boletoId, companyId },
    });
    if (linked.length > 0) {
      for (const rec of linked) {
        const total = round2(Number(rec.amount || 0));
        const prevPaid = round2(Number(rec.paidAmount || 0));
        const accumulated = round2(prevPaid + Number(paidAmount || 0));
        const isPartial = Number(paidAmount || 0) > 0 && accumulated < total - 0.005;

        await db.receivable.update({
          where: { id: rec.id },
          data: isPartial
            ? {
                status: "PARTIAL",
                paidAmount: accumulated,
                settlementMethod,
              }
            : {
                status: "SETTLED",
                paidAmount: total,
                settledAt,
                settlementMethod,
                ...(viaWebhook ? { settledViaWebhook: true } : {}),
              },
        });
      }
      return;
    }
  }

  await db.receivable.updateMany({
    where: { boletoId, companyId },
    data: {
      status: "SETTLED",
      paidAmount: Number(paidAmount || 0),
      settledAt,
      settlementMethod,
      ...(viaWebhook ? { settledViaWebhook: true } : {}),
    },
  });
}

export async function listBoletos(companyId, query = {}, db = prisma) {
  const where = { companyId };
  const status = query.status ? String(query.status).trim().toUpperCase() : "";
  if (status && BOLETO_STATUS_SET.has(status)) {
    where.status = status;
  }
  if (query.nfeDocumentId) {
    where.nfeDocumentId = String(query.nfeDocumentId).trim();
  }
  const q = String(query.q || "").trim();
  if (q) {
    where.OR = [
      { clientName: { contains: q, mode: "insensitive" } },
      { clientDocument: { contains: digitsOnly(q) || q } },
      { clientEmail: { contains: q, mode: "insensitive" } },
      { nfeNumber: { contains: q, mode: "insensitive" } },
      { orderId: { contains: q, mode: "insensitive" } },
      { providerId: { contains: q, mode: "insensitive" } },
      { digitableLine: { contains: q } },
    ];
  }
  if (query.from || query.to) {
    where.dueDate = {};
    if (query.from) {
      const fromDate = new Date(`${String(query.from).slice(0, 10)}T00:00:00.000Z`);
      if (!Number.isNaN(fromDate.getTime())) where.dueDate.gte = fromDate;
    }
    if (query.to) {
      const toDate = new Date(`${String(query.to).slice(0, 10)}T23:59:59.999Z`);
      if (!Number.isNaN(toDate.getTime())) where.dueDate.lte = toDate;
    }
  }

  const [rows, allCompanyBoletos] = await Promise.all([
    db.boleto.findMany({
      where,
      include: {
        events: { orderBy: { createdAt: "desc" }, take: 5 },
        receivables: { take: 1 },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 200,
    }),
    db.boleto.findMany({
      where: { companyId },
      select: {
        status: true,
        amount: true,
        paidAmount: true,
        dueDate: true,
        settledAt: true,
      },
    }),
  ]);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  let settledTodayCount = 0;
  let settledTodayAmount = 0;
  let overdueCount = 0;
  let overdueAmount = 0;
  let toReceiveCount = 0;
  let toReceiveAmount = 0;

  for (const item of allCompanyBoletos) {
    const amount = Number(item.amount || 0);
    if (item.status === "LIQUIDADO" && item.settledAt) {
      const settledDate = new Date(item.settledAt);
      if (settledDate >= startOfToday && settledDate <= endOfToday) {
        settledTodayCount += 1;
        settledTodayAmount = round2(settledTodayAmount + Number(item.paidAmount ?? amount));
      }
    }
    if (
      item.status === "VENCIDO" ||
      (OPEN_RECEIVABLE_BOLETO_STATUSES.has(item.status) &&
        item.status !== "PAGO" &&
        new Date(item.dueDate) < startOfToday)
    ) {
      overdueCount += 1;
      overdueAmount = round2(overdueAmount + amount);
    }
    if (OPEN_RECEIVABLE_BOLETO_STATUSES.has(item.status)) {
      toReceiveCount += 1;
      toReceiveAmount = round2(toReceiveAmount + amount);
    }
  }

  return {
    data: rows.map((row) => ({
      ...serializeBoleto(row),
      receivable: row.receivables?.[0] ? serializeReceivable(row.receivables[0]) : null,
    })),
    summary: {
      total: allCompanyBoletos.length,
      settledTodayCount,
      settledTodayAmount,
      overdueCount,
      overdueAmount,
      toReceiveCount,
      toReceiveAmount,
    },
  };
}

export async function issueBoletos(companyId, payload = {}, user = null, db = prisma) {
  let linkedReceivable = null;
  if (payload.receivableId) {
    linkedReceivable = await db.receivable.findFirst({
      where: { id: String(payload.receivableId), companyId },
    });
    if (!linkedReceivable) {
      throw new AppError("Conta a receber vinculada não encontrada.", "RECEIVABLE_NOT_FOUND", 404);
    }
  }

  const resolvedNfeDocumentId = payload.nfeDocumentId || linkedReceivable?.nfeDocumentId || null;
  let nfeDoc = null;
  if (resolvedNfeDocumentId) {
    nfeDoc = await db.nfeDocument.findFirst({
      where: { id: String(resolvedNfeDocumentId), companyId, deletedAt: null },
      include: { totals: true },
    });
    if (!nfeDoc && payload.nfeDocumentId) {
      throw new AppError("NF-e vinculada não encontrada.", "NFE_NOT_FOUND", 404);
    }
  }

  const company = await db.company.findUnique({ where: { id: companyId } });
  const defaultReceivableAmount = linkedReceivable
    ? round2(
        linkedReceivable.status === "PARTIAL"
          ? Math.max(0, Number(linkedReceivable.amount || 0) - Number(linkedReceivable.paidAmount || 0))
          : Number(linkedReceivable.amount || 0),
      )
    : 0;
  const totalAmount = round2(
    payload.amount != null && payload.amount !== ""
      ? Number(payload.amount)
      : defaultReceivableAmount > 0
        ? defaultReceivableAmount
        : Number(nfeDoc?.totals?.valorTotal || 0),
  );
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new AppError("Valor do boleto deve ser maior que zero.", "INVALID_AMOUNT", 400);
  }

  const clientName = String(
    payload.clientName || linkedReceivable?.clientName || nfeDoc?.destinatarioNome || "",
  ).trim();
  if (!clientName) {
    throw new AppError("Nome do pagador (cliente) é obrigatório.", "CLIENT_NAME_REQUIRED", 400);
  }

  const clientDocument = digitsOnly(
    payload.clientDocument || nfeDoc?.destinatarioCnpj || nfeDoc?.destinatarioCpf || "",
  ) || null;
  const clientEmail = payload.clientEmail ? String(payload.clientEmail).trim() : null;
  const installmentsCount = Math.min(Math.max(parseInt(payload.installments ?? 1, 10) || 1, 1), 12);
  const intervalDays = Math.min(Math.max(parseInt(payload.intervalDays ?? 30, 10) || 30, 1), 90);

  const firstDueDate = payload.dueDate
    ? new Date(payload.dueDate)
    : linkedReceivable?.dueDate
      ? new Date(linkedReceivable.dueDate)
      : new Date(Date.now() + 7 * 86_400_000);
  if (Number.isNaN(firstDueDate.getTime())) {
    throw new AppError("Data de vencimento inválida.", "INVALID_DUE_DATE", 400);
  }

  const interestRate = payload.interestRate !== undefined && payload.interestRate !== "" && payload.interestRate !== null
    ? Number(payload.interestRate)
    : null;
  const fineRate = payload.fineRate !== undefined && payload.fineRate !== "" && payload.fineRate !== null
    ? Number(payload.fineRate)
    : null;
  const instructions = payload.instructions ? String(payload.instructions).trim() : null;
  const nfeNumber = payload.nfeNumber || linkedReceivable?.nfeNumber || (nfeDoc?.numero != null ? String(nfeDoc.numero) : null);
  const cteEntryId = payload.cteEntryId || linkedReceivable?.cteEntryId || null;
  const cteNumber = payload.cteNumber || linkedReceivable?.cteNumber || null;
  const orderId = payload.orderId || linkedReceivable?.orderId || nfeDoc?.pedidoRef || null;
  const clientId = payload.clientId || linkedReceivable?.clientId || nfeDoc?.destinatarioId || null;
  const actor = user?.name || user?.email || "Sistema";

  const baseInstallmentAmount = Math.floor((totalAmount / installmentsCount) * 100) / 100;
  const created = [];

  const bankConfig =
    db.boletoBankConfig?.findUnique
      ? await db.boletoBankConfig.findUnique({ where: { companyId } })
      : null;

  const bankCode = String(payload.bankCode || bankConfig?.bankCode || "001").replace(/\D/g, "").padStart(3, "0").slice(-3);
  const cnabLayout = String(payload.cnabLayout || bankConfig?.cnabLayout || "240");
  const useBankRegistrationFlow =
    payload.requireBankRegistration === true ||
    (Boolean(bankConfig) && payload.requireBankRegistration !== false);
  let nextNossoSeq = Number(bankConfig?.nextNossoNumero || 1);

  for (let i = 0; i < installmentsCount; i += 1) {
    const installmentNumber = i + 1;
    const installmentAmount =
      installmentNumber === installmentsCount
        ? round2(totalAmount - baseInstallmentAmount * (installmentsCount - 1))
        : baseInstallmentAmount;

    const dueDate = new Date(firstDueDate.getTime() + i * intervalDays * 86_400_000);
    const issuedAt = new Date();
    const boletoId = crypto.randomUUID();
    const providerId = `BOL-${Date.now()}-${installmentNumber}${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const nnObj = generateNossoNumero(bankCode, nextNossoSeq);
    nextNossoSeq += 1;

    const barcode = generateFebrabanBarcode({
      bankCode,
      dueDate,
      amount: installmentAmount,
      freeField: `${nnObj.nossoNumero}${Date.now()}${installmentNumber}`,
    });
    const digitableLine = barcodeToDigitableLine(barcode);
    const pixCopyPaste = generatePixCopyPaste({
      amount: installmentAmount,
      merchantName: company?.tradeName || company?.legalName || "NS FISCAL",
      merchantCity: company?.city || "SAO PAULO",
      txid: `BOL${nfeNumber || boletoId.slice(0, 8)}P${installmentNumber}`,
    });
    const pdfUrl = `/api/companies/${companyId}/boletos/${boletoId}/pdf`;
    const initialStatus = useBankRegistrationFlow
      ? "AGUARDANDO_REGISTRO"
      : clientEmail
        ? "ENVIADO"
        : "EMITIDO";

    const eventsToCreate = [
      {
        companyId,
        eventType: "CREATED",
        description: `Boleto criado (${installmentNumber}/${installmentsCount}) no valor de ${formatCurrencyBrl(installmentAmount)}. Nosso Número: ${nnObj.formatted}.`,
        actor,
        metadata: {
          nfeDocumentId: nfeDoc?.id || null,
          nfeNumber,
          installmentNumber,
          totalInstallments: installmentsCount,
          nossoNumero: nnObj.nossoNumero,
          nossoNumeroDv: nnObj.dv,
          bankCode,
          cnabLayout,
        },
      },
      {
        companyId,
        eventType: useBankRegistrationFlow ? "AWAITING_BANK_REGISTRATION" : "ISSUED",
        description: useBankRegistrationFlow
          ? `Boleto gerado (CNAB ${cnabLayout} · Banco ${bankCode}) e aguardando registro/autorização bancária antes do envio ao cliente.`
          : `Boleto emitido com linha digitável e PIX copia e cola (ID provedor: ${providerId}).`,
        actor,
        metadata: { providerId, barcode, digitableLine, bankCode, cnabLayout },
      },
    ];

    if (!useBankRegistrationFlow && clientEmail) {
      eventsToCreate.push({
        companyId,
        eventType: "SENT",
        description: `Boleto enviado automaticamente por e-mail para ${clientEmail}.`,
        actor,
        channel: "email",
        metadata: { email: clientEmail },
      });
    }

    const boleto = await db.boleto.create({
      data: {
        id: boletoId,
        companyId,
        providerId,
        nfeDocumentId: nfeDoc?.id || resolvedNfeDocumentId || null,
        nfeNumber,
        cteEntryId,
        cteNumber,
        orderId,
        clientId,
        clientName,
        clientDocument,
        clientEmail,
        amount: installmentAmount,
        dueDate,
        issuedAt,
        barcode,
        digitableLine,
        pixCopyPaste,
        pdfUrl,
        status: initialStatus,
        sentAt: !useBankRegistrationFlow && clientEmail ? issuedAt : null,
        sentChannel: !useBankRegistrationFlow && clientEmail ? "email" : null,
        interestRate,
        fineRate,
        instructions,
        installmentNumber,
        totalInstallments: installmentsCount,
        nossoNumero: nnObj.nossoNumero,
        nossoNumeroDv: nnObj.dv,
        cnabLayout,
        bankCode,
        events: {
          create: eventsToCreate,
        },
      },
      include: {
        events: { orderBy: { createdAt: "asc" } },
      },
    });

    let receivable = null;
    if (linkedReceivable && i === 0) {
      receivable = await db.receivable.update({
        where: { id: linkedReceivable.id },
        data: { boletoId: boleto.id },
      });
    } else if (!linkedReceivable && installmentsCount === 1 && (resolvedNfeDocumentId || cteEntryId)) {
      const existingOpenRec = await db.receivable.findFirst({
        where: {
          companyId,
          status: { in: ["OPEN", "PARTIAL"] },
          boletoId: null,
          ...(resolvedNfeDocumentId ? { nfeDocumentId: resolvedNfeDocumentId } : { cteEntryId }),
        },
      });
      if (existingOpenRec) {
        receivable = await db.receivable.update({
          where: { id: existingOpenRec.id },
          data: { boletoId: boleto.id },
        });
      }
    }

    if (!receivable) {
      receivable = await db.receivable.create({
        data: {
          companyId,
          boletoId: boleto.id,
          nfeDocumentId: nfeDoc?.id || resolvedNfeDocumentId || null,
          nfeNumber,
          nfeKey: nfeDoc?.chaveAcesso || linkedReceivable?.nfeKey || null,
          cteEntryId,
          cteNumber,
          cteKey: linkedReceivable?.cteKey || null,
          orderId,
          clientId,
          clientName,
          description: nfeNumber
            ? `NF-e ${nfeNumber} · Boleto ${installmentNumber}/${installmentsCount}`
            : cteNumber
              ? `CT-e ${cteNumber} · Boleto ${installmentNumber}/${installmentsCount}`
              : `Boleto avulso ${installmentNumber}/${installmentsCount} - ${clientName}`,
          amount: installmentAmount,
          paidAmount: 0,
          dueDate,
          status: "OPEN",
          source: resolvedNfeDocumentId ? "NFE_AUTO" : cteEntryId ? "CTE_AUTO" : "BOLETO_MANUAL",
        },
      });
    }

    created.push({
      ...serializeBoleto(boleto),
      receivable: serializeReceivable(receivable),
    });
  }

  if (bankConfig && db.boletoBankConfig?.update) {
    await db.boletoBankConfig.update({
      where: { companyId },
      data: { nextNossoNumero: nextNossoSeq },
    });
  }

  return {
    boleto: created[0],
    data: created,
    count: created.length,
  };
}

export async function getBoletoDetail(companyId, boletoId, db = prisma) {
  const boleto = await db.boleto.findFirst({
    where: { id: boletoId, companyId },
    include: {
      events: { orderBy: { createdAt: "asc" } },
      receivables: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!boleto) {
    throw new AppError("Boleto não encontrado.", "BOLETO_NOT_FOUND", 404);
  }
  return {
    ...serializeBoleto(boleto),
    receivable: boleto.receivables?.[0] ? serializeReceivable(boleto.receivables[0]) : null,
    receivables: (boleto.receivables || []).map(serializeReceivable),
  };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderBoletoHtml(boleto, company = null) {
  const issuerName = company?.legalName || company?.tradeName || "Empresa Emissora";
  const issuerCnpj = company?.cnpj || "";
  const dueStr = boleto.dueDate ? new Date(boleto.dueDate).toLocaleDateString("pt-BR") : "—";
  const issuedStr = boleto.issuedAt ? new Date(boleto.issuedAt).toLocaleDateString("pt-BR") : "—";
  const amountStr = formatCurrencyBrl(boleto.amount);
  const barcodeDigits = digitsOnly(boleto.barcode || "");
  const bars = barcodeDigits
    .split("")
    .map((digit, idx) => {
      const width = (Number(digit) % 3) + 1;
      const color = idx % 2 === 0 ? "#111827" : "#ffffff";
      return `<span style="display:inline-block;height:56px;width:${width * 2}px;background:${color};"></span>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Boleto ${escapeHtml(boleto.providerId || boleto.id)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 24px; background: #fff; }
    .sheet { max-width: 820px; margin: 0 auto; border: 1.5px solid #111827; padding: 20px; }
    .header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 14px; }
    .bank { font-size: 20px; font-weight: 800; }
    .line { font-family: monospace; font-size: 14px; font-weight: 700; letter-spacing: 0.5px; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
    .cell { border: 1px solid #cbd5e1; padding: 8px; }
    .cell.wide { grid-column: span 2; }
    .cell.full { grid-column: span 4; }
    .label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; margin-bottom: 4px; }
    .value { font-size: 13px; font-weight: 700; }
    .pix { background: #f8fafc; border: 1px dashed #64748b; padding: 10px; font-family: monospace; font-size: 11px; word-break: break-all; margin-top: 12px; }
    .barcode-box { margin-top: 16px; padding-top: 12px; border-top: 1px dashed #94a3b8; }
    @media print { body { margin: 0; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="bank">001-9 | BOLETO BANCÁRIO</div>
      <div class="line">${escapeHtml(boleto.digitableLine || "")}</div>
    </div>
    <div class="grid">
      <div class="cell wide">
        <div class="label">Beneficiário</div>
        <div class="value">${escapeHtml(issuerName)} ${issuerCnpj ? `(${escapeHtml(issuerCnpj)})` : ""}</div>
      </div>
      <div class="cell">
        <div class="label">Vencimento</div>
        <div class="value">${escapeHtml(dueStr)}</div>
      </div>
      <div class="cell">
        <div class="label">Valor do Documento</div>
        <div class="value">${escapeHtml(amountStr)}</div>
      </div>
      <div class="cell wide">
        <div class="label">Pagador</div>
        <div class="value">${escapeHtml(boleto.clientName)} ${boleto.clientDocument ? `(${escapeHtml(boleto.clientDocument)})` : ""}</div>
      </div>
      <div class="cell">
        <div class="label">Data de Emissão</div>
        <div class="value">${escapeHtml(issuedStr)}</div>
      </div>
      <div class="cell">
        <div class="label">Parcela / NF-e</div>
        <div class="value">${boleto.installmentNumber}/${boleto.totalInstallments}${boleto.nfeNumber ? ` · NF-e ${escapeHtml(boleto.nfeNumber)}` : ""}</div>
      </div>
      <div class="cell full">
        <div class="label">Instruções / Encargos</div>
        <div class="value">${escapeHtml(boleto.instructions || "Pagável em qualquer banco até o vencimento.")}${boleto.fineRate ? ` | Multa: ${boleto.fineRate}%` : ""}${boleto.interestRate ? ` | Juros: ${boleto.interestRate}% a.m.` : ""}</div>
      </div>
    </div>
    ${boleto.pixCopyPaste ? `<div class="pix"><div class="label">PIX Copia e Cola</div>${escapeHtml(boleto.pixCopyPaste)}</div>` : ""}
    <div class="barcode-box">
      <div class="label">Código de Barras (${escapeHtml(barcodeDigits)})</div>
      <div style="margin-top:6px;">${bars}</div>
    </div>
  </div>
</body>
</html>`;
}

export async function resendBoleto(companyId, boletoId, payload = {}, user = null, db = prisma) {
  const existing = await db.boleto.findFirst({ where: { id: boletoId, companyId } });
  if (!existing) {
    throw new AppError("Boleto não encontrado.", "BOLETO_NOT_FOUND", 404);
  }
  if (existing.status === "AGUARDANDO_REGISTRO" || existing.status === "FALHA_NA_EMISSAO") {
    throw new AppError(
      "Boleto ainda não autorizado pelo banco. Aguarde a confirmação (retorno CNAB ou evento boleto_registrado) antes de enviar ao cliente.",
      "BOLETO_NOT_AUTHORIZED_BY_BANK",
      422,
    );
  }
  if (existing.status === "CANCELADO" || existing.status === "LIQUIDADO") {
    throw new AppError("Não é possível reenviar um boleto cancelado ou já liquidado.", "BOLETO_STATUS_INVALID", 409);
  }

  const channel = String(payload.channel || existing.sentChannel || "email").trim();
  const targetEmail = String(payload.email || existing.clientEmail || "").trim() || null;
  const now = new Date();
  const nextStatus = ["AGUARDANDO_EMISSAO", "EMITIDO", "REGISTRADO"].includes(existing.status) ? "ENVIADO" : existing.status;
  const actor = user?.name || user?.email || "Operador";

  const updated = await db.boleto.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      sentAt: now,
      sentChannel: channel,
      clientEmail: targetEmail,
      events: {
        create: {
          companyId,
          eventType: "SENT",
          description: targetEmail
            ? `Boleto reenviado via ${channel} para ${targetEmail}.`
            : `Boleto reenviado via ${channel}.`,
          actor,
          channel,
          metadata: { email: targetEmail, resend: true },
        },
      },
    },
    include: {
      events: { orderBy: { createdAt: "asc" } },
      receivables: { take: 1 },
    },
  });

  return {
    ...serializeBoleto(updated),
    receivable: updated.receivables?.[0] ? serializeReceivable(updated.receivables[0]) : null,
  };
}

export async function cancelBoleto(companyId, boletoId, payload = {}, user = null, db = prisma) {
  const reason = String(payload.reason || "").trim();
  if (!reason) {
    throw new AppError("Informe o motivo do cancelamento do boleto.", "CANCEL_REASON_REQUIRED", 400);
  }

  const existing = await db.boleto.findFirst({ where: { id: boletoId, companyId } });
  if (!existing) {
    throw new AppError("Boleto não encontrado.", "BOLETO_NOT_FOUND", 404);
  }
  if (existing.status === "LIQUIDADO") {
    throw new AppError("Boleto já liquidado não pode ser cancelado.", "BOLETO_ALREADY_SETTLED", 409);
  }

  const actor = String(payload.actor || user?.name || user?.email || "Operador").trim();

  const updated = await db.boleto.update({
    where: { id: existing.id },
    data: {
      status: "CANCELADO",
      cancelReason: reason,
      canceledBy: actor,
      events: {
        create: {
          companyId,
          eventType: "CANCELED",
          description: `Boleto cancelado por ${actor}. Motivo: ${reason}`,
          actor,
          reason,
        },
      },
    },
    include: {
      events: { orderBy: { createdAt: "asc" } },
    },
  });

  await db.receivable.updateMany({
    where: { boletoId: existing.id, companyId },
    data: { status: "CANCELED" },
  });

  const receivable = await db.receivable.findFirst({ where: { boletoId: existing.id, companyId } });
  return {
    ...serializeBoleto(updated),
    receivable: serializeReceivable(receivable),
  };
}

export async function manualSettleBoleto(companyId, boletoId, payload = {}, user = null, db = prisma) {
  const existing = await db.boleto.findFirst({ where: { id: boletoId, companyId } });
  if (!existing) {
    throw new AppError("Boleto não encontrado.", "BOLETO_NOT_FOUND", 404);
  }
  const linkedReceivable = await db.receivable.findFirst({ where: { boletoId: existing.id, companyId } });
  if (linkedReceivable?.settledViaWebhook || linkedReceivable?.status === "SETTLED") {
    const dtStr = linkedReceivable.settledAt
      ? new Date(linkedReceivable.settledAt).toLocaleDateString("pt-BR")
      : "data anterior";
    throw new AppError(
      `Já baixado via webhook em ${dtStr}`,
      "ALREADY_SETTLED_VIA_WEBHOOK",
      409,
    );
  }
  if (existing.status === "CANCELADO") {
    throw new AppError("Não é possível dar baixa em um boleto cancelado.", "BOLETO_CANCELED", 409);
  }
  if (existing.status === "LIQUIDADO") {
    throw new AppError("Este boleto já está liquidado.", "BOLETO_ALREADY_SETTLED", 409);
  }

  const paidAt = payload.paidAt ? new Date(payload.paidAt) : new Date();
  if (Number.isNaN(paidAt.getTime())) {
    throw new AppError("Data de pagamento inválida.", "INVALID_PAID_AT", 400);
  }

  const paidAmount = round2(
    payload.amount != null && payload.amount !== "" ? Number(payload.amount) : Number(existing.amount),
  );
  if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
    throw new AppError("Valor pago deve ser maior que zero.", "INVALID_AMOUNT", 400);
  }

  const paymentMethod = String(payload.paymentMethod || "MANUAL").trim();
  const reason = String(payload.reason || "Baixa manual registrada pelo operador").trim();
  const actor = String(payload.actor || user?.name || user?.email || "Operador").trim();
  const settledAt = new Date();

  const updated = await db.boleto.update({
    where: { id: existing.id },
    data: {
      status: "LIQUIDADO",
      paidAt,
      paidAmount,
      settledAt,
      settlementMethod: paymentMethod,
      events: {
        create: {
          companyId,
          eventType: "MANUAL_SETTLEMENT",
          description: `Baixa manual realizada por ${actor} (${paymentMethod}) no valor de ${formatCurrencyBrl(paidAmount)}. Motivo: ${reason}`,
          actor,
          reason,
          metadata: { paymentMethod, paidAt: paidAt.toISOString(), paidAmount },
        },
      },
    },
    include: {
      events: { orderBy: { createdAt: "asc" } },
    },
  });

  await settleLinkedReceivables(db, {
    companyId,
    boletoId: existing.id,
    paidAmount,
    settledAt,
    settlementMethod: paymentMethod,
    viaWebhook: false,
  });

  const nfeRef = existing.nfeNumber ? ` (NF-e ${existing.nfeNumber})` : "";
  const alert = await db.alert.create({
    data: {
      companyId,
      type: "boleto_liquidado",
      severity: "info",
      title: "Boleto liquidado!",
      message: `Boleto liquidado! O boleto de ${formatCurrencyBrl(paidAmount)} do cliente ${existing.clientName}${nfeRef} foi liquidado (${paymentMethod}).`,
      status: "open",
    },
  });

  const receivable = await db.receivable.findFirst({ where: { boletoId: existing.id, companyId } });
  return {
    ...serializeBoleto(updated),
    receivable: serializeReceivable(receivable),
    alert,
  };
}

const WEBHOOK_EVENT_ALIASES = {
  boleto_emitido: "boleto_emitido",
  issued: "boleto_emitido",
  boleto_registrado: "boleto_registrado",
  registered: "boleto_registrado",
  authorized: "boleto_registrado",
  boleto_rejeitado: "boleto_rejeitado",
  rejected: "boleto_rejeitado",
  boleto_enviado: "boleto_enviado",
  sent: "boleto_enviado",
  boleto_visualizado: "boleto_visualizado",
  viewed: "boleto_visualizado",
  boleto_pago: "boleto_pago",
  paid: "boleto_pago",
  boleto_liquidado: "boleto_liquidado",
  settled: "boleto_liquidado",
  boleto_vencido: "boleto_vencido",
  overdue: "boleto_vencido",
  boleto_cancelado: "boleto_cancelado",
  canceled: "boleto_cancelado",
  boleto_falha: "boleto_falha",
  failed: "boleto_falha",
};

export async function processBoletoWebhook({
  payload = {},
  headers = {},
  rawBody,
  secret = process.env.BOLETO_WEBHOOK_SECRET || "",
  db = prisma,
} = {}) {
  const eventId = String(payload.event_id || payload.eventId || "").trim();
  const rawEventType = String(payload.event_type || payload.eventType || payload.event || "").trim().toLowerCase();
  const eventType = WEBHOOK_EVENT_ALIASES[rawEventType] || rawEventType;
  const provider = String(payload.provider || "boleto_gateway").trim();

  const sigCheck = verifyWebhookSignature({ rawBody, payload, headers, secret });
  if (!sigCheck.valid) {
    if (eventId) {
      try {
        await db.webhookLog.create({
          data: {
            provider,
            eventId: `invalid_${eventId}_${Date.now()}`,
            eventType: eventType || "unknown",
            payload,
            signatureValid: false,
            status: "FAILED",
            errorMessage: "Assinatura/token de webhook inválido.",
          },
        });
      } catch {
        // ignore logging failure
      }
    }
    throw new AppError("Assinatura ou token do webhook inválido.", "INVALID_WEBHOOK_SIGNATURE", 401);
  }

  if (!eventId) {
    throw new AppError("event_id é obrigatório para processamento idempotente do webhook.", "WEBHOOK_EVENT_ID_REQUIRED", 400);
  }
  if (!eventType) {
    throw new AppError("event_type é obrigatório.", "WEBHOOK_EVENT_TYPE_REQUIRED", 400);
  }

  const existingLog = await db.webhookLog.findUnique({ where: { eventId } });
  if (existingLog) {
    return {
      ok: true,
      duplicate: true,
      eventId,
      eventType,
      boletoId: existingLog.boletoId || null,
    };
  }

  const boletoId = payload.boleto_id || payload.boletoId || null;
  const providerId = payload.provider_id || payload.providerId || null;

  const boleto = boletoId
    ? await db.boleto.findUnique({ where: { id: String(boletoId) } })
    : providerId
      ? await db.boleto.findFirst({ where: { providerId: String(providerId) } })
      : null;

  if (!boleto) {
    await db.webhookLog.create({
      data: {
        provider,
        eventId,
        eventType,
        boletoId: null,
        payload,
        signatureValid: true,
        status: "FAILED",
        errorMessage: "Boleto não encontrado para este evento.",
      },
    });
    throw new AppError("Boleto não encontrado para o evento informado.", "BOLETO_NOT_FOUND", 404);
  }

  const now = new Date();
  const paidAmount =
    payload.paid_amount != null || payload.paidAmount != null || payload.amount != null
      ? round2(Number(payload.paid_amount ?? payload.paidAmount ?? payload.amount))
      : Number(boleto.amount);
  const paidAt = payload.paid_at || payload.paidAt ? new Date(payload.paid_at || payload.paidAt) : now;
  const settledAt = payload.settled_at || payload.settledAt ? new Date(payload.settled_at || payload.settledAt) : now;
  const settlementMethod = String(payload.settlement_method || payload.settlementMethod || "WEBHOOK_BANCO").trim();

  let updateData = null;
  let timelineEvent = null;
  let createdAlert = null;
  let receivableAction = null; // "SETTLE" | "CANCEL" | null

  switch (eventType) {
    case "boleto_emitido":
      updateData = { status: "EMITIDO" };
      timelineEvent = {
        eventType: "ISSUED",
        description: "Confirmação de registro/emissão recebida via webhook.",
      };
      break;
    case "boleto_registrado": {
      const protocol = String(
        payload.protocol || payload.bank_protocol || payload.bankProtocol || `AUT-${Date.now().toString().slice(-8)}`,
      ).trim();
      const authorizedAt =
        payload.authorized_at || payload.authorizedAt ? new Date(payload.authorized_at || payload.authorizedAt) : now;
      updateData = {
        status: ["ENVIADO", "VISUALIZADO", "PAGO", "LIQUIDADO"].includes(boleto.status) ? boleto.status : "REGISTRADO",
        bankProtocol: protocol,
        bankAuthorizedAt: Number.isNaN(authorizedAt.getTime()) ? now : authorizedAt,
        bankRejectionReason: null,
      };
      timelineEvent = {
        eventType: "REGISTERED",
        description: `Autorizado pelo banco · Protocolo ${protocol} · Layout CNAB ${boleto.cnabLayout || "240"}.`,
      };
      break;
    }
    case "boleto_rejeitado": {
      const rejReason = String(payload.reason || payload.error || "Entrada rejeitada pelo banco").trim();
      updateData = {
        status: "FALHA_NA_EMISSAO",
        bankRejectionReason: rejReason,
        failureReason: rejReason,
      };
      timelineEvent = {
        eventType: "REJECTED",
        description: `Boleto rejeitado pelo banco: ${rejReason}`,
        reason: rejReason,
      };
      break;
    }
    case "boleto_enviado":
      updateData = {
        status: ["AGUARDANDO_EMISSAO", "EMITIDO", "REGISTRADO"].includes(boleto.status) ? "ENVIADO" : boleto.status,
        sentAt: now,
        sentChannel: String(payload.channel || "email"),
      };
      timelineEvent = {
        eventType: "SENT",
        description: `Confirmação de envio ao pagador via ${payload.channel || "email"}.`,
        channel: String(payload.channel || "email"),
      };
      break;
    case "boleto_visualizado":
      updateData = {
        status: ["AGUARDANDO_EMISSAO", "EMITIDO", "REGISTRADO", "ENVIADO"].includes(boleto.status)
          ? "VISUALIZADO"
          : boleto.status,
      };
      timelineEvent = {
        eventType: "VIEWED",
        description: "Pagador visualizou o boleto.",
      };
      break;
    case "boleto_pago":
      // Marca PAGO mas NÃO baixa Receivable (aguarda compensação/liquidação)
      updateData = {
        status: boleto.status === "LIQUIDADO" ? "LIQUIDADO" : "PAGO",
        paidAt,
        paidAmount,
      };
      timelineEvent = {
        eventType: "PAID",
        description: `Pagamento registrado (${formatCurrencyBrl(paidAmount)}). Aguardando liquidação bancária para baixa automática.`,
      };
      break;
    case "boleto_liquidado":
      updateData = {
        status: "LIQUIDADO",
        paidAt: boleto.paidAt || paidAt,
        paidAmount,
        settledAt,
        settlementMethod,
      };
      receivableAction = "SETTLE";
      timelineEvent = {
        eventType: "SETTLED",
        description: `Boleto liquidado via webhook no valor de ${formatCurrencyBrl(paidAmount)} (${settlementMethod}). Conta a receber baixada automaticamente.`,
      };
      break;
    case "boleto_vencido":
      updateData = {
        status: ["PAGO", "LIQUIDADO", "CANCELADO"].includes(boleto.status) ? boleto.status : "VENCIDO",
      };
      timelineEvent = {
        eventType: "OVERDUE",
        description: "Boleto marcado como vencido.",
      };
      break;
    case "boleto_cancelado":
      updateData = {
        status: "CANCELADO",
        cancelReason: String(payload.reason || "Cancelado via webhook"),
        canceledBy: "Webhook",
      };
      receivableAction = "CANCEL";
      timelineEvent = {
        eventType: "CANCELED",
        description: `Boleto cancelado via webhook. Motivo: ${payload.reason || "Cancelado pelo provedor"}`,
        reason: String(payload.reason || "Cancelado via webhook"),
      };
      break;
    case "boleto_falha":
      updateData = {
        status: "FALHA_NA_EMISSAO",
        failureReason: String(payload.reason || payload.error || "Falha na emissão junto ao banco"),
      };
      timelineEvent = {
        eventType: "FAILED",
        description: `Falha na emissão do boleto: ${payload.reason || payload.error || "Erro bancário"}`,
        reason: String(payload.reason || payload.error || "Falha na emissão"),
      };
      break;
    default:
      await db.webhookLog.create({
        data: {
          companyId: boleto.companyId,
          provider,
          eventId,
          eventType,
          boletoId: boleto.id,
          payload,
          signatureValid: true,
          status: "FAILED",
          errorMessage: `Tipo de evento não suportado: ${eventType}`,
        },
      });
      throw new AppError(`Tipo de evento não suportado: ${eventType}`, "UNSUPPORTED_WEBHOOK_EVENT", 400);
  }

  const updatedBoleto = await db.boleto.update({
    where: { id: boleto.id },
    data: {
      ...updateData,
      events: {
        create: {
          companyId: boleto.companyId,
          eventType: timelineEvent.eventType,
          description: timelineEvent.description,
          actor: payload.actor || `Webhook (${provider})`,
          channel: timelineEvent.channel || "webhook",
          reason: timelineEvent.reason || null,
          metadata: { eventId, eventType, payload },
        },
      },
    },
    include: {
      events: { orderBy: { createdAt: "asc" } },
    },
  });

  if (receivableAction === "SETTLE") {
    await settleLinkedReceivables(db, {
      companyId: boleto.companyId,
      boletoId: boleto.id,
      paidAmount,
      settledAt,
      settlementMethod,
      viaWebhook: true,
    });
    const nfeRef = boleto.nfeNumber ? ` (NF-e ${boleto.nfeNumber})` : "";
    createdAlert = await db.alert.create({
      data: {
        companyId: boleto.companyId,
        type: "boleto_liquidado",
        severity: "info",
        title: "Boleto liquidado!",
        message: `Boleto liquidado! O boleto de ${formatCurrencyBrl(paidAmount)} do cliente ${boleto.clientName}${nfeRef} foi liquidado e baixado automaticamente.`,
        status: "open",
      },
    });
  } else if (receivableAction === "CANCEL") {
    await db.receivable.updateMany({
      where: { boletoId: boleto.id, companyId: boleto.companyId },
      data: { status: "CANCELED" },
    });
  }

  const log = await db.webhookLog.create({
    data: {
      companyId: boleto.companyId,
      provider,
      eventId,
      eventType,
      boletoId: boleto.id,
      payload,
      signatureValid: true,
      status: "PROCESSED",
    },
  });

  const receivable = await db.receivable.findFirst({
    where: { boletoId: boleto.id, companyId: boleto.companyId },
  });

  return {
    ok: true,
    duplicate: false,
    eventId,
    eventType,
    boleto: serializeBoleto(updatedBoleto),
    receivable: serializeReceivable(receivable),
    alert: createdAlert,
    webhookLogId: log.id,
  };
}

export async function simulateBoletoWebhook(companyId, boletoId, payload = {}, user = null, db = prisma) {
  const existing = await db.boleto.findFirst({ where: { id: boletoId, companyId } });
  if (!existing) {
    throw new AppError("Boleto não encontrado.", "BOLETO_NOT_FOUND", 404);
  }

  const eventType = String(payload.eventType || payload.event_type || "boleto_liquidado").trim().toLowerCase();
  const eventId = `sim_${existing.id.slice(0, 8)}_${eventType}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const webhookPayload = {
    event_id: eventId,
    event_type: eventType,
    provider: "boleto_simulator",
    boleto_id: existing.id,
    provider_id: existing.providerId,
    amount: Number(payload.amount ?? existing.amount),
    paid_at: payload.paidAt || new Date().toISOString(),
    settled_at: payload.settledAt || new Date().toISOString(),
    settlement_method: payload.settlementMethod || "WEBHOOK_SIMULADO",
    protocol: payload.protocol || `AUT-${Date.now().toString().slice(-8)}`,
    reason: payload.reason || undefined,
    actor: user?.name || user?.email || "Simulador Webhook",
  };

  return processBoletoWebhook({
    payload: webhookPayload,
    headers: {},
    secret: "", // simulação autenticada interna
    db,
  });
}

export async function listWebhookLogs(companyId, query = {}, db = prisma) {
  const where = { companyId };
  if (query.boletoId) where.boletoId = String(query.boletoId).trim();
  if (query.eventType) where.eventType = String(query.eventType).trim();
  if (query.status) where.status = String(query.status).trim().toUpperCase();

  const logs = await db.webhookLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return { data: logs };
}

export async function listReceivables(companyId, query = {}, db = prisma) {
  const where = { companyId };
  if (query.status) where.status = String(query.status).trim().toUpperCase();
  if (query.nfeDocumentId) where.nfeDocumentId = String(query.nfeDocumentId).trim();

  const rows = await db.receivable.findMany({
    where,
    include: {
      boleto: true,
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
    take: 200,
  });

  const summary = {
    total: rows.length,
    openCount: rows.filter((r) => r.status === "OPEN").length,
    openAmount: round2(rows.filter((r) => r.status === "OPEN").reduce((s, r) => s + Number(r.amount || 0), 0)),
    settledCount: rows.filter((r) => r.status === "SETTLED").length,
    settledAmount: round2(rows.filter((r) => r.status === "SETTLED").reduce((s, r) => s + Number(r.amount || 0), 0)),
    canceledCount: rows.filter((r) => r.status === "CANCELED").length,
  };

  return {
    data: rows.map(serializeReceivable),
    summary,
  };
}

export async function getBoletoSummariesByNfeIds(companyId, nfeIds = [], db = prisma) {
  if (!nfeIds.length) return new Map();
  const boletos = await db.boleto.findMany({
    where: { companyId, nfeDocumentId: { in: nfeIds } },
    orderBy: [{ installmentNumber: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      nfeDocumentId: true,
      status: true,
      amount: true,
      dueDate: true,
      digitableLine: true,
      pixCopyPaste: true,
      pdfUrl: true,
      installmentNumber: true,
      totalInstallments: true,
      settledAt: true,
    },
  });

  const grouped = new Map();
  for (const b of boletos) {
    if (!b.nfeDocumentId) continue;
    const list = grouped.get(b.nfeDocumentId) || [];
    list.push(b);
    grouped.set(b.nfeDocumentId, list);
  }

  const summaries = new Map();
  for (const [nfeId, list] of grouped.entries()) {
    const primary = list[0];
    const settledCount = list.filter((b) => b.status === "LIQUIDADO").length;
    const canceledCount = list.filter((b) => b.status === "CANCELADO").length;
    let aggregateStatus = primary.status;
    if (settledCount === list.length) aggregateStatus = "LIQUIDADO";
    else if (canceledCount === list.length) aggregateStatus = "CANCELADO";
    else if (list.some((b) => b.status === "VENCIDO")) aggregateStatus = "VENCIDO";
    else if (list.some((b) => b.status === "PAGO")) aggregateStatus = "PAGO";

    summaries.set(nfeId, {
      id: primary.id,
      status: aggregateStatus,
      count: list.length,
      settledCount,
      totalAmount: round2(list.reduce((sum, b) => sum + Number(b.amount || 0), 0)),
      dueDate: primary.dueDate,
      digitableLine: primary.digitableLine,
      pixCopyPaste: primary.pixCopyPaste,
      pdfUrl: primary.pdfUrl,
    });
  }

  return summaries;
}

export async function getBankConfig(companyId, db = prisma) {
  const existing = await db.boletoBankConfig.findUnique({ where: { companyId } });
  const data = existing
    ? { ...existing, configured: true }
    : {
        id: null,
        companyId,
        bankCode: "001",
        bankName: "Banco do Brasil",
        cnabLayout: "240",
        agency: "0001",
        account: "000001",
        accountDv: "0",
        wallet: "17",
        agreement: "",
        beneficiaryCode: "",
        nextNossoNumero: 1,
        nextRemessaNumber: 1,
        configured: false,
      };
  return {
    data,
    catalog: BANK_CNAB_CATALOG,
  };
}

export async function saveBankConfig(companyId, payload = {}, db = prisma) {
  const bankCode = String(payload.bankCode || "001").replace(/\D/g, "").padStart(3, "0").slice(-3);
  const cnabLayout = String(payload.cnabLayout || BANK_CNAB_MAP.get(bankCode)?.defaultLayout || "240").trim();
  const check = assertBankCnabLayout(bankCode, cnabLayout);

  const agency = String(payload.agency || "0001").trim().slice(0, 20);
  const account = String(payload.account || "000001").trim().slice(0, 30);
  const accountDv = payload.accountDv != null ? String(payload.accountDv).trim().slice(0, 4) : null;
  const wallet = String(payload.wallet || check.bank.defaultWallet || "17").trim().slice(0, 10);
  const agreement = payload.agreement != null ? String(payload.agreement).trim().slice(0, 30) : null;
  const beneficiaryCode = payload.beneficiaryCode != null ? String(payload.beneficiaryCode).trim().slice(0, 30) : null;
  const nextNossoNumero = Math.max(1, Number.parseInt(String(payload.nextNossoNumero ?? 1), 10) || 1);
  const nextRemessaNumber = Math.max(1, Number.parseInt(String(payload.nextRemessaNumber ?? 1), 10) || 1);

  const saved = await db.boletoBankConfig.upsert({
    where: { companyId },
    create: {
      companyId,
      bankCode: check.bank.code,
      bankName: check.bank.name,
      cnabLayout: check.layout,
      agency,
      account,
      accountDv,
      wallet,
      agreement,
      beneficiaryCode,
      nextNossoNumero,
      nextRemessaNumber,
    },
    update: {
      bankCode: check.bank.code,
      bankName: check.bank.name,
      cnabLayout: check.layout,
      agency,
      account,
      accountDv,
      wallet,
      agreement,
      beneficiaryCode,
      nextNossoNumero,
      nextRemessaNumber,
    },
  });

  return {
    data: { ...saved, configured: true },
    catalog: BANK_CNAB_CATALOG,
  };
}

export async function generateCnabRemessaBatch(companyId, payload = {}, user = null, db = prisma) {
  const [company, bankConfig] = await Promise.all([
    db.company.findUnique({ where: { id: companyId } }),
    db.boletoBankConfig.findUnique({ where: { companyId } }),
  ]);

  const bankCode = String(payload.bankCode || bankConfig?.bankCode || "001").replace(/\D/g, "").padStart(3, "0").slice(-3);
  const layout = String(payload.layout || payload.cnabLayout || bankConfig?.cnabLayout || "240").trim();
  const check = assertBankCnabLayout(bankCode, layout);

  const boletoIds = Array.isArray(payload.boletoIds) ? payload.boletoIds.filter(Boolean) : [];
  const where = boletoIds.length
    ? { companyId, id: { in: boletoIds } }
    : {
        companyId,
        status: { in: ["AGUARDANDO_REGISTRO", "AGUARDANDO_EMISSAO", "EMITIDO"] },
      };

  const boletos = await db.boleto.findMany({
    where,
    orderBy: { createdAt: "asc" },
    take: 500,
  });

  if (!boletos.length) {
    throw new AppError(
      "Nenhum boleto elegível encontrado para gerar remessa CNAB.",
      "CNAB_NO_ELIGIBLE_BOLETOS",
      422,
    );
  }

  const sequenceNumber = Number(payload.sequenceNumber || bankConfig?.nextRemessaNumber || 1);
  let nextNossoSeq = Number(bankConfig?.nextNossoNumero || 1);
  const preparedBoletos = [];

  for (const b of boletos) {
    let nossoNumero = b.nossoNumero;
    let nossoNumeroDv = b.nossoNumeroDv;
    if (!nossoNumero) {
      const generated = generateNossoNumero(check.bank.code, nextNossoSeq);
      nextNossoSeq += 1;
      nossoNumero = generated.nossoNumero;
      nossoNumeroDv = generated.dv;
    }
    preparedBoletos.push({
      ...b,
      amount: Number(b.amount),
      nossoNumero,
      nossoNumeroDv,
    });
  }

  const configForGen = {
    bankCode: check.bank.code,
    bankName: check.bank.name,
    cnabLayout: check.layout,
    agency: bankConfig?.agency || "0001",
    account: bankConfig?.account || "000001",
    accountDv: bankConfig?.accountDv || "0",
    wallet: bankConfig?.wallet || check.bank.defaultWallet,
    agreement: bankConfig?.agreement || "",
    beneficiaryCode: bankConfig?.beneficiaryCode || "",
  };

  const remessa =
    check.layout === "400"
      ? generateCnab400Remessa({
          config: configForGen,
          company: company || {},
          boletos: preparedBoletos,
          sequenceNumber,
        })
      : generateCnab240Remessa({
          config: configForGen,
          company: company || {},
          boletos: preparedBoletos,
          sequenceNumber,
        });

  const batch = await db.cnabBatch.create({
    data: {
      companyId,
      direction: "REMESSA",
      layout: check.layout,
      bankCode: check.bank.code,
      sequenceNumber,
      fileName: remessa.fileName,
      content: remessa.content,
      boletosCount: preparedBoletos.length,
      processedSummary: {
        lineLength: remessa.lineLength,
        linesCount: remessa.linesCount,
        boletoIds: preparedBoletos.map((b) => b.id),
      },
    },
  });

  const actor = user?.name || user?.email || "Sistema";
  for (const b of preparedBoletos) {
    await db.boleto.update({
      where: { id: b.id },
      data: {
        nossoNumero: b.nossoNumero,
        nossoNumeroDv: b.nossoNumeroDv,
        cnabLayout: check.layout,
        remessaNumber: sequenceNumber,
        bankCode: check.bank.code,
        events: {
          create: {
            companyId,
            eventType: "CNAB_REMESSA",
            description: `Incluído na Remessa CNAB ${check.layout} nº ${sequenceNumber} (${remessa.fileName}).`,
            actor,
            metadata: { batchId: batch.id, layout: check.layout, sequenceNumber, fileName: remessa.fileName },
          },
        },
      },
    });
  }

  if (bankConfig) {
    await db.boletoBankConfig.update({
      where: { companyId },
      data: {
        nextRemessaNumber: sequenceNumber + 1,
        nextNossoNumero: nextNossoSeq,
      },
    });
  }

  return {
    batch,
    fileName: remessa.fileName,
    layout: check.layout,
    bankCode: check.bank.code,
    sequenceNumber,
    boletosCount: preparedBoletos.length,
    lineLength: remessa.lineLength,
    linesCount: remessa.linesCount,
    content: remessa.content,
  };
}

function normalizeNossoNumeroKey(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.replace(/^0+/, "") || "0";
}

export async function processCnabRetornoBatch(companyId, payload = {}, user = null, db = prisma) {
  let content = String(payload.content || "");
  let fileName = String(payload.fileName || "").trim();

  if (payload.generateSample) {
    const [company, bankConfig, candidateBoletos] = await Promise.all([
      db.company.findUnique({ where: { id: companyId } }),
      db.boletoBankConfig.findUnique({ where: { companyId } }),
      db.boleto.findMany({
        where: {
          companyId,
          status: { in: ["AGUARDANDO_REGISTRO", "REGISTRADO", "EMITIDO", "ENVIADO", "VISUALIZADO", "VENCIDO"] },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

    if (!candidateBoletos.length) {
      throw new AppError(
        "Não há boletos em aberto para gerar arquivo de retorno de teste.",
        "CNAB_NO_BOLETOS_FOR_SAMPLE_RETURN",
        422,
      );
    }

    const occCode = String(payload.occurrenceCode || "02").padStart(2, "0").slice(-2);
    const sample = generateSampleCnabRetorno({
      config: bankConfig || { bankCode: "001", cnabLayout: "240" },
      company: company || {},
      boletos: candidateBoletos.map((b) => ({ ...b, amount: Number(b.amount) })),
      occurrenceCode: occCode,
      sequenceNumber: Number(bankConfig?.nextRemessaNumber || 1),
    });
    content = sample.content;
    fileName = fileName || sample.fileName;
  }

  if (!content.trim()) {
    throw new AppError("Conteúdo do arquivo de retorno (.RET) é obrigatório.", "CNAB_RET_CONTENT_REQUIRED", 400);
  }

  const parsed = parseCnabRetorno(content);
  const allCompanyBoletos = await db.boleto.findMany({
    where: { companyId },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const boletoByNosso = new Map();
  for (const b of allCompanyBoletos) {
    if (b.nossoNumero) {
      boletoByNosso.set(normalizeNossoNumeroKey(b.nossoNumero), b);
    }
  }

  const actor = user?.name || user?.email || "CNAB Retorno";
  const summary = {
    layout: parsed.layout,
    bankCode: parsed.bankCode,
    sequenceNumber: parsed.sequenceNumber,
    totalOccurrences: parsed.occurrences.length,
    authorizedCount: 0,
    rejectedCount: 0,
    settledCount: 0,
    canceledCount: 0,
    unmatchedCount: 0,
    details: [],
  };

  for (const occ of parsed.occurrences) {
    const boleto = boletoByNosso.get(normalizeNossoNumeroKey(occ.nossoNumero));
    if (!boleto) {
      summary.unmatchedCount += 1;
      summary.details.push({
        nossoNumero: occ.nossoNumero,
        occurrenceCode: occ.occurrenceCode,
        status: "UNMATCHED",
        message: "Nosso Número não encontrado nos boletos da empresa.",
      });
      continue;
    }

    const occurredAt = occ.occurredAt instanceof Date && !Number.isNaN(occ.occurredAt.getTime())
      ? occ.occurredAt
      : new Date();

    if (occ.occurrenceCode === "02") {
      await db.boleto.update({
        where: { id: boleto.id },
        data: {
          status: ["ENVIADO", "VISUALIZADO", "PAGO", "LIQUIDADO"].includes(boleto.status) ? boleto.status : "REGISTRADO",
          bankProtocol: occ.protocol,
          bankAuthorizedAt: occurredAt,
          bankRejectionReason: null,
          cnabLayout: parsed.layout,
          events: {
            create: {
              companyId,
              eventType: "REGISTERED",
              description: `Autorizado pelo banco via Retorno CNAB ${parsed.layout} · Protocolo ${occ.protocol}.`,
              actor,
              metadata: { occurrenceCode: "02", protocol: occ.protocol, layout: parsed.layout },
            },
          },
        },
      });
      summary.authorizedCount += 1;
      summary.details.push({
        boletoId: boleto.id,
        nossoNumero: occ.nossoNumero,
        occurrenceCode: "02",
        status: "REGISTRADO",
        protocol: occ.protocol,
      });
    } else if (occ.occurrenceCode === "03") {
      const reason = occ.rejectionReason || "Entrada rejeitada pelo banco (ocorrência 03)";
      await db.boleto.update({
        where: { id: boleto.id },
        data: {
          status: "FALHA_NA_EMISSAO",
          bankRejectionReason: reason,
          failureReason: reason,
          events: {
            create: {
              companyId,
              eventType: "REJECTED",
              description: `Entrada rejeitada via Retorno CNAB ${parsed.layout}: ${reason}`,
              actor,
              reason,
              metadata: { occurrenceCode: "03", layout: parsed.layout },
            },
          },
        },
      });
      summary.rejectedCount += 1;
      summary.details.push({
        boletoId: boleto.id,
        nossoNumero: occ.nossoNumero,
        occurrenceCode: "03",
        status: "FALHA_NA_EMISSAO",
        reason,
      });
    } else if (occ.occurrenceCode === "06") {
      const paidAmount = occ.paidAmount > 0 ? occ.paidAmount : Number(boleto.amount);
      await db.boleto.update({
        where: { id: boleto.id },
        data: {
          status: "LIQUIDADO",
          paidAt: boleto.paidAt || occurredAt,
          paidAmount,
          settledAt: occurredAt,
          settlementMethod: `CNAB_${parsed.layout}_RETORNO`,
          events: {
            create: {
              companyId,
              eventType: "SETTLED",
              description: `Boleto liquidado via Retorno CNAB ${parsed.layout} (${formatCurrencyBrl(paidAmount)}). Conta a receber baixada automaticamente.`,
              actor,
              metadata: { occurrenceCode: "06", paidAmount, layout: parsed.layout },
            },
          },
        },
      });

      await settleLinkedReceivables(db, {
        companyId,
        boletoId: boleto.id,
        paidAmount,
        settledAt: occurredAt,
        settlementMethod: `CNAB_${parsed.layout}_RETORNO`,
        viaWebhook: false,
      });

      const nfeRef = boleto.nfeNumber ? ` (NF-e ${boleto.nfeNumber})` : "";
      await db.alert.create({
        data: {
          companyId,
          type: "boleto_liquidado",
          severity: "info",
          title: "Boleto liquidado!",
          message: `Boleto liquidado! O boleto de ${formatCurrencyBrl(paidAmount)} do cliente ${boleto.clientName}${nfeRef} foi liquidado via Retorno CNAB ${parsed.layout}.`,
          status: "open",
        },
      });

      summary.settledCount += 1;
      summary.details.push({
        boletoId: boleto.id,
        nossoNumero: occ.nossoNumero,
        occurrenceCode: "06",
        status: "LIQUIDADO",
        paidAmount,
      });
    } else if (occ.occurrenceCode === "09" || occ.occurrenceCode === "10") {
      const reason = `Baixa bancária via Retorno CNAB ${parsed.layout} (ocorrência ${occ.occurrenceCode})`;
      await db.boleto.update({
        where: { id: boleto.id },
        data: {
          status: "CANCELADO",
          cancelReason: reason,
          canceledBy: "CNAB Retorno",
          events: {
            create: {
              companyId,
              eventType: "CANCELED",
              description: reason,
              actor,
              reason,
              metadata: { occurrenceCode: occ.occurrenceCode, layout: parsed.layout },
            },
          },
        },
      });
      await db.receivable.updateMany({
        where: { boletoId: boleto.id, companyId },
        data: { status: "CANCELED" },
      });
      summary.canceledCount += 1;
      summary.details.push({
        boletoId: boleto.id,
        nossoNumero: occ.nossoNumero,
        occurrenceCode: occ.occurrenceCode,
        status: "CANCELADO",
      });
    }
  }

  const batch = await db.cnabBatch.create({
    data: {
      companyId,
      direction: "RETORNO",
      layout: parsed.layout,
      bankCode: parsed.bankCode,
      sequenceNumber: parsed.sequenceNumber,
      fileName: fileName || `RETORNO_${parsed.bankCode}_${parsed.layout}_${Date.now()}.RET`,
      content,
      boletosCount: parsed.occurrences.length,
      processedSummary: summary,
    },
  });

  return {
    batch,
    summary,
  };
}

export async function listCnabBatches(companyId, query = {}, db = prisma) {
  const where = { companyId };
  if (query.direction) {
    where.direction = String(query.direction).trim().toUpperCase();
  }
  const rows = await db.cnabBatch.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      companyId: true,
      direction: true,
      layout: true,
      bankCode: true,
      sequenceNumber: true,
      fileName: true,
      boletosCount: true,
      processedSummary: true,
      createdAt: true,
    },
  });
  return { data: rows };
}
