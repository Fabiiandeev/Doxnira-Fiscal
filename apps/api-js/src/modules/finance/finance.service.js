import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { issueBoletos } from "../boletos/boleto.service.js";

const NFCE_CASH_METHODS = new Set([
  "PIX",
  "DINHEIRO",
  "CARTAO",
  "CARTAO_DEBITO",
  "CARTAO_CREDITO",
  "01",
  "03",
  "04",
  "17",
]);

const SETTLED_STATUSES = new Set(["SETTLED", "PAID", "PAGO", "LIQUIDADO"]);

function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

function addDays(dateInput, days) {
  const base = dateInput instanceof Date && !Number.isNaN(dateInput.getTime())
    ? dateInput
    : new Date(dateInput || Date.now());
  const safeBase = Number.isNaN(base.getTime()) ? new Date() : base;
  return new Date(safeBase.getTime() + days * 86_400_000);
}

function startOfDay(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function endOfDay(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

function parseMonthRange(monthParam) {
  const now = new Date();
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() + 1;

  if (monthParam && /^\d{4}-\d{2}$/.test(String(monthParam).trim())) {
    const [y, m] = String(monthParam).trim().split("-").map(Number);
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12) {
      year = y;
      month = m;
    }
  }

  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  const monthStr = `${year}-${String(month).padStart(2, "0")}`;
  return { year, month, monthStr, start, end };
}

export function serializeBoletoBasic(boleto) {
  if (!boleto) return null;
  return {
    ...boleto,
    amount: Number(boleto.amount || 0),
    paidAmount: boleto.paidAmount != null ? Number(boleto.paidAmount) : null,
    interestRate: boleto.interestRate != null ? Number(boleto.interestRate) : null,
    fineRate: boleto.fineRate != null ? Number(boleto.fineRate) : null,
  };
}

export function serializeReceivableRich(receivable, now = new Date()) {
  if (!receivable) return null;
  const amount = round2(receivable.amount || 0);
  const paidAmount = round2(receivable.paidAmount || 0);
  const remainingAmount = receivable.status === "SETTLED" || receivable.status === "CANCELED"
    ? 0
    : round2(Math.max(0, amount - paidAmount));
  const todayStart = startOfDay(now);
  const isOverdue =
    (receivable.status === "OPEN" || receivable.status === "PARTIAL") &&
    receivable.dueDate != null &&
    new Date(receivable.dueDate) < todayStart;

  return {
    ...receivable,
    amount,
    paidAmount,
    remainingAmount,
    isOverdue,
    boleto: receivable.boleto ? serializeBoletoBasic(receivable.boleto) : null,
  };
}

export function serializePayableRich(payable, now = new Date()) {
  if (!payable) return null;
  const amount = round2(payable.amount || 0);
  const todayStart = startOfDay(now);
  const isOverdue =
    payable.status === "OPEN" &&
    payable.dueDate != null &&
    new Date(payable.dueDate) < todayStart;

  return {
    ...payable,
    amount,
    isOverdue,
    supplier: payable.supplier || null,
  };
}

// ============================================================================
// 1. AUTOMATIC FINANCIAL BINDING FUNCTIONS (NF-e / NFC-e / CT-e / NF-e Entrada)
// ============================================================================

export async function createAutoReceivableFromNfe(companyId, nfeDoc, db = prisma) {
  if (!companyId || !nfeDoc?.id) return null;

  const existing = await db.receivable.findFirst({
    where: {
      companyId,
      nfeDocumentId: nfeDoc.id,
      status: { not: "CANCELED" },
    },
  });
  if (existing) {
    return serializeReceivableRich(existing);
  }

  const totalValue = round2(
    nfeDoc.totals?.valorTotal ??
      nfeDoc.totalValue ??
      nfeDoc.valorTotal ??
      nfeDoc.billing?.valorPagamento ??
      0,
  );
  if (!Number.isFinite(totalValue) || totalValue <= 0) {
    return null;
  }

  const model = String(nfeDoc.modelo || nfeDoc.model || "55").trim();
  const emissionDate = nfeDoc.dataEmissao
    ? new Date(nfeDoc.dataEmissao)
    : nfeDoc.emissionDate
      ? new Date(nfeDoc.emissionDate)
      : new Date();
  const safeEmissionDate = Number.isNaN(emissionDate.getTime()) ? new Date() : emissionDate;

  const firstInstallmentDue = nfeDoc.billing?.installments?.[0]?.dataVencimento;
  const rawDueDate = nfeDoc.dueDate || firstInstallmentDue || addDays(safeEmissionDate, 30);
  const dueDate = new Date(rawDueDate);
  const safeDueDate = Number.isNaN(dueDate.getTime()) ? addDays(safeEmissionDate, 30) : dueDate;

  const nfeNumber = nfeDoc.numero != null
    ? String(nfeDoc.numero)
    : nfeDoc.nfeNumber
      ? String(nfeDoc.nfeNumber)
      : null;
  const rawKey = digitsOnly(nfeDoc.chaveAcesso || nfeDoc.nfeKey || nfeDoc.accessKey || "");
  const nfeKey = rawKey.length === 44 ? rawKey : null;
  const clientId = nfeDoc.destinatarioId || nfeDoc.clientId || null;
  const clientName = String(
    nfeDoc.destinatarioNome || nfeDoc.clientName || (model === "65" ? "Consumidor Final" : "Cliente NF-e"),
  ).trim().slice(0, 255);

  const firstItemDesc =
    nfeDoc.items?.[0]?.descricao ||
    nfeDoc.items?.[0]?.description ||
    nfeDoc.naturezaOperacao ||
    "Mercadorias";
  const itemSummary = String(firstItemDesc).trim().slice(0, 80);

  const rawPaymentMethod = String(
    nfeDoc.billing?.formaPagamento || nfeDoc.paymentMethod || "",
  ).trim().toUpperCase();

  const isNfce = model === "65";
  const isNfceCash = isNfce && NFCE_CASH_METHODS.has(rawPaymentMethod);

  const docLabel = isNfce ? "NFC-e" : "NF-e";
  const description = `${docLabel} nº ${nfeNumber || "S/N"} - ${clientName} - ${itemSummary}`.slice(0, 255);

  const created = await db.receivable.create({
    data: {
      companyId,
      nfeDocumentId: nfeDoc.id,
      nfeNumber,
      nfeKey,
      orderId: nfeDoc.pedidoRef || null,
      clientId,
      clientName,
      description,
      amount: totalValue,
      paidAmount: isNfceCash ? totalValue : 0,
      dueDate: isNfceCash ? safeEmissionDate : safeDueDate,
      status: isNfceCash ? "SETTLED" : "OPEN",
      source: isNfce ? "NFCE_AUTO" : "NFE_AUTO",
      paymentMethod: rawPaymentMethod || null,
      settledAt: isNfceCash ? safeEmissionDate : null,
      settlementMethod: isNfceCash ? rawPaymentMethod : null,
      settledViaWebhook: false,
    },
  });

  return serializeReceivableRich(created);
}

export async function handleNfeCanceledFinance(companyId, nfeDoc, reason = "NF-e cancelada", db = prisma) {
  if (!companyId || !nfeDoc?.id) return { canceledReceivables: 0, canceledBoletos: 0, alert: null };

  const [receivables, boletos] = await Promise.all([
    db.receivable.findMany({ where: { companyId, nfeDocumentId: nfeDoc.id } }),
    db.boleto.findMany({ where: { companyId, nfeDocumentId: nfeDoc.id } }),
  ]);

  const hasPaidReceivable = receivables.some(
    (r) => SETTLED_STATUSES.has(String(r.status).toUpperCase()) || Number(r.paidAmount || 0) > 0,
  );
  const hasPaidBoleto = boletos.some((b) => SETTLED_STATUSES.has(String(b.status).toUpperCase()));

  const nfeNum = nfeDoc.numero != null ? String(nfeDoc.numero) : (nfeDoc.nfeNumber || nfeDoc.id.slice(0, 8));

  if (hasPaidReceivable || hasPaidBoleto) {
    const alert = await db.alert.create({
      data: {
        companyId,
        type: "nfe_cancelada_boleto_pago",
        severity: "high",
        title: "NF-e cancelada mas boleto já pago",
        message: `NF-e nº ${nfeNum} cancelada, porém o boleto/recebível já foi pago — gerar estorno / devolução manual.`,
        status: "open",
      },
    });
    return { canceledReceivables: 0, canceledBoletos: 0, paidConflict: true, alert };
  }

  const now = new Date();
  const cancelReason = String(reason || "NF-e cancelada").trim();

  const [recResult, bolResult] = await Promise.all([
    db.receivable.updateMany({
      where: {
        companyId,
        nfeDocumentId: nfeDoc.id,
        status: { notIn: ["SETTLED", "PAID", "CANCELED"] },
      },
      data: {
        status: "CANCELED",
        canceledAt: now,
        cancelReason,
      },
    }),
    db.boleto.updateMany({
      where: {
        companyId,
        nfeDocumentId: nfeDoc.id,
        status: { notIn: ["PAGO", "LIQUIDADO", "CANCELADO"] },
      },
      data: {
        status: "CANCELADO",
        cancelReason,
        canceledBy: "Sistema (Cancelamento NF-e)",
      },
    }),
  ]);

  return {
    canceledReceivables: recResult.count,
    canceledBoletos: bolResult.count,
    paidConflict: false,
    alert: null,
  };
}

export async function handleNfeCceValueChange(companyId, nfeDoc, newAmount, correctionText = "", db = prisma) {
  if (!companyId || !nfeDoc?.id) return null;
  const parsedAmount = round2(Number(newAmount));
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return null;

  const openReceivables = await db.receivable.findMany({
    where: {
      companyId,
      nfeDocumentId: nfeDoc.id,
      status: "OPEN",
    },
  });

  if (!openReceivables.length) return null;

  await db.receivable.updateMany({
    where: {
      companyId,
      nfeDocumentId: nfeDoc.id,
      status: "OPEN",
    },
    data: {
      amount: parsedAmount,
    },
  });

  const nfeNum = nfeDoc.numero != null ? String(nfeDoc.numero) : (nfeDoc.nfeNumber || nfeDoc.id.slice(0, 8));
  const alert = await db.alert.create({
    data: {
      companyId,
      type: "nfe_cce_valor_alterado",
      severity: "info",
      title: `CC-e atualizou valor da NF-e nº ${nfeNum}`,
      message: `Carta de Correção na NF-e nº ${nfeNum} atualizou o valor em aberto para R$ ${parsedAmount.toFixed(2)}.${correctionText ? ` Correção: ${String(correctionText).slice(0, 200)}` : ""}`,
      status: "open",
    },
  });

  return { updatedCount: openReceivables.length, newAmount: parsedAmount, alert };
}

export async function createAutoFinanceFromCte(companyId, cteDoc, direction = "RECEIVABLE", db = prisma) {
  if (!companyId || !cteDoc?.id) return null;

  const normalizedDirection = String(direction || "RECEIVABLE").toUpperCase();
  const freightValue = round2(Number(cteDoc.freightAmount ?? cteDoc.totalAmount ?? 0));
  if (!Number.isFinite(freightValue) || freightValue <= 0) {
    return null;
  }

  const cteEntryId = cteDoc.id;
  const cteNumber = cteDoc.number != null ? String(cteDoc.number) : null;
  const rawKey = digitsOnly(cteDoc.accessKey || "");
  const cteKey = rawKey.length === 44 ? rawKey : null;
  const emissionDate = cteDoc.emissionDate || cteDoc.issueDate || new Date();
  const dueDate = cteDoc.dueDate ? new Date(cteDoc.dueDate) : addDays(emissionDate, 30);
  const safeDueDate = Number.isNaN(dueDate.getTime()) ? addDays(new Date(), 30) : dueDate;

  if (normalizedDirection === "PAYABLE") {
    const existingPayable = await db.payable.findFirst({
      where: {
        companyId,
        cteEntryId,
        status: { not: "CANCELED" },
      },
    });
    if (existingPayable) {
      return serializePayableRich(existingPayable);
    }

    const carrierName = String(cteDoc.carrierName || cteDoc.issuerName || "Transportadora").trim().slice(0, 255);
    const supplierCnpj = digitsOnly(cteDoc.carrierCnpj || cteDoc.issuerCnpj || "") || null;

    let supplierId = cteDoc.supplierId || null;
    if (!supplierId && supplierCnpj && supplierCnpj.length === 14) {
      const supplier = await db.fornecedor.findFirst({
        where: { companyId, cnpj: supplierCnpj },
        select: { id: true },
      });
      if (supplier) supplierId = supplier.id;
    }

    const description = `CT-e nº ${cteNumber || "S/N"} - Frete a pagar para ${carrierName}`.slice(0, 255);

    const created = await db.payable.create({
      data: {
        companyId,
        cteEntryId,
        cteNumber,
        cteKey,
        supplierId,
        supplierName: carrierName,
        supplierCnpj,
        description,
        category: "Frete",
        installmentNumber: "1/1",
        amount: freightValue,
        dueDate: safeDueDate,
        status: "OPEN",
        source: "CTE_AUTO",
      },
    });

    return serializePayableRich(created);
  }

  // RECEIVABLE (transportadora/emitente)
  const existingReceivable = await db.receivable.findFirst({
    where: {
      companyId,
      cteEntryId,
      status: { not: "CANCELED" },
    },
  });
  if (existingReceivable) {
    return serializeReceivableRich(existingReceivable);
  }

  const tomadorName = String(
    cteDoc.tomadorName || cteDoc.recipientName || "Tomador CT-e",
  ).trim().slice(0, 255);
  const origem = String(cteDoc.origem || cteDoc.originUf || cteDoc.remUf || "Origem").trim();
  const destino = String(cteDoc.destino || cteDoc.destUf || "Destino").trim();
  const description = `CT-e nº ${cteNumber || "S/N"} - Frete ${origem} -> ${destino} - Tomador ${tomadorName}`.slice(0, 255);

  const created = await db.receivable.create({
    data: {
      companyId,
      cteEntryId,
      cteNumber,
      cteKey,
      clientName: tomadorName,
      description,
      amount: freightValue,
      paidAmount: 0,
      dueDate: safeDueDate,
      status: "OPEN",
      source: "CTE_AUTO",
      settledViaWebhook: false,
    },
  });

  return serializeReceivableRich(created);
}

export async function handleCteCanceledFinance(companyId, cteDoc, reason = "CT-e cancelado", db = prisma) {
  if (!companyId || !cteDoc?.id) {
    return { canceledReceivables: 0, canceledPayables: 0, canceledBoletos: 0, alert: null };
  }

  const [receivables, payables, boletos] = await Promise.all([
    db.receivable.findMany({ where: { companyId, cteEntryId: cteDoc.id } }),
    db.payable.findMany({ where: { companyId, cteEntryId: cteDoc.id } }),
    db.boleto.findMany({ where: { companyId, cteEntryId: cteDoc.id } }),
  ]);

  const hasPaid =
    receivables.some((r) => SETTLED_STATUSES.has(String(r.status).toUpperCase()) || Number(r.paidAmount || 0) > 0) ||
    payables.some((p) => SETTLED_STATUSES.has(String(p.status).toUpperCase())) ||
    boletos.some((b) => SETTLED_STATUSES.has(String(b.status).toUpperCase()));

  const cteNum = cteDoc.number != null ? String(cteDoc.number) : cteDoc.id.slice(0, 8);
  const now = new Date();
  const cancelReason = String(reason || "CT-e cancelado").trim();

  let alert = null;
  if (hasPaid) {
    alert = await db.alert.create({
      data: {
        companyId,
        type: "cte_cancelado_financeiro_pago",
        severity: "high",
        title: "CT-e cancelado com título já pago",
        message: `CT-e nº ${cteNum} cancelado, porém existem contas a receber/pagar ou boletos já pagos vinculados — gerar estorno manual.`,
        status: "open",
      },
    });
  }

  const [recResult, payResult, bolResult] = await Promise.all([
    db.receivable.updateMany({
      where: {
        companyId,
        cteEntryId: cteDoc.id,
        status: "OPEN",
      },
      data: {
        status: "CANCELED",
        canceledAt: now,
        cancelReason,
      },
    }),
    db.payable.updateMany({
      where: {
        companyId,
        cteEntryId: cteDoc.id,
        status: "OPEN",
      },
      data: {
        status: "CANCELED",
        canceledAt: now,
        cancelReason,
      },
    }),
    db.boleto.updateMany({
      where: {
        companyId,
        cteEntryId: cteDoc.id,
        status: { notIn: ["PAGO", "LIQUIDADO", "CANCELADO"] },
      },
      data: {
        status: "CANCELADO",
        cancelReason,
        canceledBy: "Sistema (Cancelamento CT-e)",
      },
    }),
  ]);

  return {
    canceledReceivables: recResult.count,
    canceledPayables: payResult.count,
    canceledBoletos: bolResult.count,
    paidConflict: hasPaid,
    alert,
  };
}

export async function createAutoPayableFromNfeEntry(companyId, nfeEntry, db = prisma) {
  if (!companyId || !nfeEntry?.id) return null;

  const existing = await db.payable.findFirst({
    where: {
      companyId,
      nfeEntryId: nfeEntry.id,
      status: { not: "CANCELED" },
    },
  });
  if (existing) return serializePayableRich(existing);

  const amount = round2(Number(nfeEntry.totalAmount || 0));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const dueDate = addDays(nfeEntry.issueDate || new Date(), 30);
  const supplierName = String(nfeEntry.supplierName || "Fornecedor").trim().slice(0, 255);
  const description = `NF-e Entrada nº ${nfeEntry.number || "S/N"} - ${supplierName}`.slice(0, 255);

  const created = await db.payable.create({
    data: {
      companyId,
      nfeEntryId: nfeEntry.id,
      supplierId: nfeEntry.supplierId || null,
      supplierName,
      supplierCnpj: digitsOnly(nfeEntry.supplierCnpj || "") || null,
      description,
      category: "Compras / Mercadorias",
      installmentNumber: "1/1",
      dueDate,
      amount,
      status: "OPEN",
      source: "NFE_ENTRY",
    },
  });

  return serializePayableRich(created);
}

// ============================================================================
// 2. RECEIVABLES CRUD & OPERATIONS
// ============================================================================

export async function listReceivablesRich(companyId, query = {}, db = prisma) {
  const now = new Date();
  const todayStart = startOfDay(now);
  const statusFilter = query.status ? String(query.status).trim().toUpperCase() : "";
  const search = String(query.search || query.q || "").trim();

  const where = { companyId };
  if (query.nfeDocumentId) where.nfeDocumentId = String(query.nfeDocumentId).trim();
  if (query.cteEntryId) where.cteEntryId = String(query.cteEntryId).trim();

  if (statusFilter === "OVERDUE") {
    where.status = { in: ["OPEN", "PARTIAL"] };
    where.dueDate = { lt: todayStart };
  } else if (statusFilter && ["OPEN", "SETTLED", "PARTIAL", "CANCELED"].includes(statusFilter)) {
    where.status = statusFilter;
  }

  if (search) {
    where.OR = [
      { clientName: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
      { nfeNumber: { contains: search, mode: "insensitive" } },
      { cteNumber: { contains: search, mode: "insensitive" } },
      { nfeKey: { contains: search } },
      { cteKey: { contains: search } },
    ];
  }

  const [rows, allCompany] = await Promise.all([
    db.receivable.findMany({
      where,
      include: { boleto: true },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      take: 300,
    }),
    db.receivable.findMany({
      where: { companyId },
      select: { status: true, amount: true, paidAmount: true, dueDate: true },
    }),
  ]);

  let openCount = 0;
  let openAmount = 0;
  let partialCount = 0;
  let partialRemainingAmount = 0;
  let overdueCount = 0;
  let overdueAmount = 0;
  let settledCount = 0;
  let settledAmount = 0;
  let canceledCount = 0;

  for (const r of allCompany) {
    const amt = round2(r.amount || 0);
    const paid = round2(r.paidAmount || 0);
    const remaining = round2(Math.max(0, amt - paid));

    if (r.status === "SETTLED") {
      settledCount += 1;
      settledAmount = round2(settledAmount + (paid > 0 ? paid : amt));
    } else if (r.status === "CANCELED") {
      canceledCount += 1;
    } else if (r.status === "PARTIAL") {
      partialCount += 1;
      partialRemainingAmount = round2(partialRemainingAmount + remaining);
      openAmount = round2(openAmount + remaining);
      if (r.dueDate && new Date(r.dueDate) < todayStart) {
        overdueCount += 1;
        overdueAmount = round2(overdueAmount + remaining);
      }
    } else {
      openCount += 1;
      openAmount = round2(openAmount + remaining);
      if (r.dueDate && new Date(r.dueDate) < todayStart) {
        overdueCount += 1;
        overdueAmount = round2(overdueAmount + remaining);
      }
    }
  }

  return {
    data: rows.map((row) => serializeReceivableRich(row, now)),
    summary: {
      total: allCompany.length,
      openCount,
      openAmount,
      partialCount,
      partialRemainingAmount,
      overdueCount,
      overdueAmount,
      settledCount,
      settledAmount,
      canceledCount,
    },
  };
}

export async function createManualReceivable(companyId, payload = {}, db = prisma) {
  const clientName = String(payload.clientName || "").trim();
  if (!clientName) {
    throw new AppError("Nome do cliente é obrigatório.", "CLIENT_NAME_REQUIRED", 400);
  }
  const description = String(payload.description || `Recebível - ${clientName}`).trim().slice(0, 255);
  const amount = round2(Number(payload.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError("Valor deve ser maior que zero.", "INVALID_AMOUNT", 400);
  }
  const dueDate = payload.dueDate ? new Date(payload.dueDate) : addDays(new Date(), 30);
  if (Number.isNaN(dueDate.getTime())) {
    throw new AppError("Data de vencimento inválida.", "INVALID_DUE_DATE", 400);
  }

  const created = await db.receivable.create({
    data: {
      companyId,
      clientId: payload.clientId || null,
      clientName: clientName.slice(0, 255),
      description,
      amount,
      paidAmount: 0,
      dueDate,
      status: "OPEN",
      source: String(payload.source || "MANUAL").trim().toUpperCase(),
      paymentMethod: payload.paymentMethod ? String(payload.paymentMethod).trim() : null,
      bankAccount: payload.bankAccount ? String(payload.bankAccount).trim() : null,
      nfeDocumentId: payload.nfeDocumentId || null,
      nfeNumber: payload.nfeNumber ? String(payload.nfeNumber) : null,
      nfeKey: payload.nfeKey ? digitsOnly(payload.nfeKey).slice(0, 44) : null,
      cteEntryId: payload.cteEntryId || null,
      cteNumber: payload.cteNumber ? String(payload.cteNumber) : null,
      cteKey: payload.cteKey ? digitsOnly(payload.cteKey).slice(0, 44) : null,
    },
    include: { boleto: true },
  });

  return serializeReceivableRich(created);
}

export async function updateReceivable(companyId, receivableId, payload = {}, db = prisma) {
  const existing = await db.receivable.findFirst({
    where: { id: receivableId, companyId },
    include: { boleto: true },
  });
  if (!existing) {
    throw new AppError("Conta a receber não encontrada.", "RECEIVABLE_NOT_FOUND", 404);
  }
  if (existing.status !== "OPEN") {
    throw new AppError(
      "Somente contas a receber com status OPEN podem ser editadas.",
      "RECEIVABLE_NOT_EDITABLE",
      409,
    );
  }

  const data = {};
  if (payload.description !== undefined) {
    const desc = String(payload.description).trim();
    if (!desc) throw new AppError("Descrição não pode ser vazia.", "INVALID_DESCRIPTION", 400);
    data.description = desc.slice(0, 255);
  }
  if (payload.dueDate !== undefined) {
    const dt = new Date(payload.dueDate);
    if (Number.isNaN(dt.getTime())) throw new AppError("Data de vencimento inválida.", "INVALID_DUE_DATE", 400);
    data.dueDate = dt;
  }
  if (payload.amount !== undefined) {
    const amt = round2(Number(payload.amount));
    if (!Number.isFinite(amt) || amt <= 0) throw new AppError("Valor deve ser maior que zero.", "INVALID_AMOUNT", 400);
    data.amount = amt;
  }
  if (payload.paymentMethod !== undefined) {
    data.paymentMethod = payload.paymentMethod ? String(payload.paymentMethod).trim() : null;
  }
  if (payload.bankAccount !== undefined) {
    data.bankAccount = payload.bankAccount ? String(payload.bankAccount).trim() : null;
  }

  const updated = await db.receivable.update({
    where: { id: existing.id },
    data,
    include: { boleto: true },
  });

  return serializeReceivableRich(updated);
}

export async function settleReceivable(companyId, receivableId, payload = {}, user = null, db = prisma) {
  const existing = await db.receivable.findFirst({
    where: { id: receivableId, companyId },
    include: { boleto: true },
  });
  if (!existing) {
    throw new AppError("Conta a receber não encontrada.", "RECEIVABLE_NOT_FOUND", 404);
  }
  if (existing.settledViaWebhook) {
    const dtStr = existing.settledAt
      ? new Date(existing.settledAt).toLocaleDateString("pt-BR")
      : "data anterior";
    throw new AppError(
      `Já baixado via webhook em ${dtStr}`,
      "ALREADY_SETTLED_VIA_WEBHOOK",
      409,
    );
  }
  if (existing.status === "SETTLED") {
    throw new AppError("Esta conta a receber já foi liquidada.", "RECEIVABLE_ALREADY_SETTLED", 409);
  }
  if (existing.status === "CANCELED") {
    throw new AppError("Não é possível baixar uma conta a receber cancelada.", "RECEIVABLE_CANCELED", 409);
  }

  const totalAmount = round2(existing.amount);
  const alreadyPaid = round2(existing.paidAmount || 0);
  const remaining = round2(Math.max(0, totalAmount - alreadyPaid));

  const incomingPaid =
    payload.paidAmount != null && payload.paidAmount !== ""
      ? round2(Number(payload.paidAmount))
      : payload.amount != null && payload.amount !== ""
        ? round2(Number(payload.amount))
        : remaining;

  if (!Number.isFinite(incomingPaid) || incomingPaid <= 0) {
    throw new AppError("Valor pago deve ser maior que zero.", "INVALID_AMOUNT", 400);
  }

  const newPaidTotal = round2(alreadyPaid + incomingPaid);
  const isFullSettlement = newPaidTotal >= totalAmount - 0.005;
  const settledAt = payload.settledAt || payload.paidAt
    ? new Date(payload.settledAt || payload.paidAt)
    : new Date();
  if (Number.isNaN(settledAt.getTime())) {
    throw new AppError("Data de baixa inválida.", "INVALID_SETTLED_AT", 400);
  }

  const settlementMethod = String(
    payload.settlementMethod || payload.paymentMethod || "MANUAL",
  ).trim();
  const bankAccount = payload.bankAccount !== undefined
    ? (payload.bankAccount ? String(payload.bankAccount).trim() : null)
    : existing.bankAccount;
  const receiptUrl = payload.receiptUrl !== undefined
    ? (payload.receiptUrl ? String(payload.receiptUrl).trim() : null)
    : existing.receiptUrl;

  const updated = await db.receivable.update({
    where: { id: existing.id },
    data: {
      status: isFullSettlement ? "SETTLED" : "PARTIAL",
      paidAmount: isFullSettlement ? totalAmount : newPaidTotal,
      settledAt: isFullSettlement ? settledAt : existing.settledAt,
      settlementMethod,
      paymentMethod: payload.paymentMethod ? String(payload.paymentMethod).trim() : existing.paymentMethod,
      bankAccount,
      receiptUrl,
    },
    include: { boleto: true },
  });

  // If linked boleto exists and receivable is now fully settled, settle the boleto too
  if (isFullSettlement && existing.boletoId && existing.boleto && existing.boleto.status !== "LIQUIDADO" && existing.boleto.status !== "CANCELADO") {
    const actor = user?.name || user?.email || "Operador";
    await db.boleto.update({
      where: { id: existing.boletoId },
      data: {
        status: "LIQUIDADO",
        paidAt: existing.boleto.paidAt || settledAt,
        paidAmount: totalAmount,
        settledAt,
        settlementMethod,
        events: {
          create: {
            companyId,
            eventType: "MANUAL_SETTLEMENT",
            description: `Liquidado via baixa manual da conta a receber por ${actor} (${settlementMethod}).`,
            actor,
          },
        },
      },
    });
  }

  const refreshed = await db.receivable.findUnique({
    where: { id: updated.id },
    include: { boleto: true },
  });

  return serializeReceivableRich(refreshed);
}

export async function cancelReceivable(companyId, receivableId, payload = {}, user = null, db = prisma) {
  const existing = await db.receivable.findFirst({
    where: { id: receivableId, companyId },
    include: { boleto: true },
  });
  if (!existing) {
    throw new AppError("Conta a receber não encontrada.", "RECEIVABLE_NOT_FOUND", 404);
  }
  if (existing.status === "SETTLED") {
    throw new AppError("Conta a receber já liquidada não pode ser cancelada.", "RECEIVABLE_ALREADY_SETTLED", 409);
  }
  if (existing.status === "CANCELED") {
    throw new AppError("Esta conta a receber já está cancelada.", "RECEIVABLE_ALREADY_CANCELED", 409);
  }

  const reason = String(payload.reason || "Cancelamento manual").trim();
  const actor = user?.name || user?.email || "Operador";

  const updated = await db.receivable.update({
    where: { id: existing.id },
    data: {
      status: "CANCELED",
      canceledAt: new Date(),
      cancelReason: reason,
    },
    include: { boleto: true },
  });

  if (existing.boletoId && existing.boleto && !["PAGO", "LIQUIDADO", "CANCELADO"].includes(existing.boleto.status)) {
    await db.boleto.update({
      where: { id: existing.boletoId },
      data: {
        status: "CANCELADO",
        cancelReason: reason,
        canceledBy: actor,
        events: {
          create: {
            companyId,
            eventType: "CANCELED",
            description: `Boleto cancelado automaticamente ao cancelar conta a receber. Motivo: ${reason}`,
            actor,
            reason,
          },
        },
      },
    });
  }

  const refreshed = await db.receivable.findUnique({
    where: { id: updated.id },
    include: { boleto: true },
  });

  return serializeReceivableRich(refreshed);
}

export async function generateBoletoForReceivable(companyId, receivableId, payload = {}, user = null, db = prisma) {
  const receivable = await db.receivable.findFirst({
    where: { id: receivableId, companyId },
    include: { boleto: true },
  });
  if (!receivable) {
    throw new AppError("Conta a receber não encontrada.", "RECEIVABLE_NOT_FOUND", 404);
  }
  if (receivable.status === "SETTLED") {
    throw new AppError("Conta a receber já liquidada não pode gerar boleto.", "RECEIVABLE_ALREADY_SETTLED", 409);
  }
  if (receivable.status === "CANCELED") {
    throw new AppError("Conta a receber cancelada não pode gerar boleto.", "RECEIVABLE_CANCELED", 409);
  }

  const totalAmount = round2(receivable.amount);
  const paidAmount = round2(receivable.paidAmount || 0);
  const targetAmount = receivable.status === "PARTIAL"
    ? round2(Math.max(0, totalAmount - paidAmount))
    : totalAmount;

  if (targetAmount <= 0) {
    throw new AppError("Saldo restante insuficiente para gerar boleto.", "INVALID_AMOUNT", 400);
  }

  const result = await issueBoletos(
    companyId,
    {
      ...payload,
      receivableId: receivable.id,
      nfeDocumentId: receivable.nfeDocumentId || undefined,
      nfeNumber: receivable.nfeNumber || undefined,
      cteEntryId: receivable.cteEntryId || undefined,
      cteNumber: receivable.cteNumber || undefined,
      clientId: receivable.clientId || undefined,
      clientName: payload.clientName || receivable.clientName,
      amount: targetAmount,
      dueDate: payload.dueDate || receivable.dueDate,
      installments: 1,
      requireBankRegistration: true,
    },
    user,
    db,
  );

  return result;
}

// ============================================================================
// 3. PAYABLES CRUD & OPERATIONS
// ============================================================================

export async function listPayables(companyId, query = {}, db = prisma) {
  const now = new Date();
  const todayStart = startOfDay(now);
  const statusFilter = query.status ? String(query.status).trim().toUpperCase() : "";
  const search = String(query.search || query.q || "").trim();

  const where = { companyId };
  if (query.category) where.category = String(query.category).trim();
  if (query.cteEntryId) where.cteEntryId = String(query.cteEntryId).trim();
  if (query.nfeEntryId) where.nfeEntryId = String(query.nfeEntryId).trim();
  if (query.supplierId) where.supplierId = String(query.supplierId).trim();

  if (statusFilter === "OVERDUE") {
    where.status = "OPEN";
    where.dueDate = { lt: todayStart };
  } else if (statusFilter && ["OPEN", "PAID", "CANCELED"].includes(statusFilter)) {
    where.status = statusFilter;
  }

  if (search) {
    where.OR = [
      { supplierName: { contains: search, mode: "insensitive" } },
      { supplierCnpj: { contains: digitsOnly(search) || search } },
      { description: { contains: search, mode: "insensitive" } },
      { category: { contains: search, mode: "insensitive" } },
      { cteNumber: { contains: search, mode: "insensitive" } },
    ];
  }

  const [rows, allCompany] = await Promise.all([
    db.payable.findMany({
      where,
      include: {
        supplier: {
          select: { id: true, razaoSocial: true, nomeFantasia: true, nome: true, cnpj: true, cpf: true },
        },
      },
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      take: 300,
    }),
    db.payable.findMany({
      where: { companyId },
      select: { status: true, amount: true, dueDate: true },
    }),
  ]);

  let openCount = 0;
  let openAmount = 0;
  let overdueCount = 0;
  let overdueAmount = 0;
  let paidCount = 0;
  let paidAmount = 0;
  let canceledCount = 0;

  for (const p of allCompany) {
    const amt = round2(p.amount || 0);
    if (p.status === "PAID") {
      paidCount += 1;
      paidAmount = round2(paidAmount + amt);
    } else if (p.status === "CANCELED") {
      canceledCount += 1;
    } else {
      openCount += 1;
      openAmount = round2(openAmount + amt);
      if (p.dueDate && new Date(p.dueDate) < todayStart) {
        overdueCount += 1;
        overdueAmount = round2(overdueAmount + amt);
      }
    }
  }

  return {
    data: rows.map((row) => serializePayableRich(row, now)),
    summary: {
      total: allCompany.length,
      openCount,
      openAmount,
      overdueCount,
      overdueAmount,
      paidCount,
      paidAmount,
      canceledCount,
    },
  };
}

export async function createPayable(companyId, payload = {}, db = prisma) {
  const amount = round2(Number(payload.amount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new AppError("Valor da conta a pagar deve ser maior que zero.", "INVALID_AMOUNT", 400);
  }
  const dueDate = payload.dueDate ? new Date(payload.dueDate) : null;
  if (!dueDate || Number.isNaN(dueDate.getTime())) {
    throw new AppError("Data de vencimento é obrigatória e deve ser válida.", "INVALID_DUE_DATE", 400);
  }

  let supplierId = payload.supplierId || null;
  let supplierName = payload.supplierName ? String(payload.supplierName).trim() : null;
  let supplierCnpj = payload.supplierCnpj ? digitsOnly(payload.supplierCnpj).slice(0, 14) : null;

  if (supplierId) {
    const supplier = await db.fornecedor.findFirst({
      where: { id: supplierId, companyId },
      select: { id: true, razaoSocial: true, nomeFantasia: true, nome: true, cnpj: true },
    });
    if (supplier) {
      supplierName = supplierName || supplier.razaoSocial || supplier.nomeFantasia || supplier.nome || null;
      supplierCnpj = supplierCnpj || supplier.cnpj || null;
    } else {
      supplierId = null;
    }
  } else if (supplierCnpj && supplierCnpj.length === 14) {
    const supplier = await db.fornecedor.findFirst({
      where: { companyId, cnpj: supplierCnpj },
      select: { id: true, razaoSocial: true, nomeFantasia: true },
    });
    if (supplier) {
      supplierId = supplier.id;
      supplierName = supplierName || supplier.razaoSocial || supplier.nomeFantasia || null;
    }
  }

  const description = String(
    payload.description || (supplierName ? `Conta a pagar - ${supplierName}` : "Despesa manual"),
  ).trim().slice(0, 255);

  const created = await db.payable.create({
    data: {
      companyId,
      supplierId,
      supplierName: supplierName ? supplierName.slice(0, 255) : null,
      supplierCnpj,
      description,
      category: String(payload.category || "Outros").trim().slice(0, 60),
      costCenter: payload.costCenter ? String(payload.costCenter).trim().slice(0, 80) : null,
      installmentNumber: String(payload.installmentNumber || "1/1").trim().slice(0, 20),
      amount,
      dueDate,
      paymentMethod: payload.paymentMethod ? String(payload.paymentMethod).trim().slice(0, 60) : null,
      notes: payload.notes ? String(payload.notes).trim() : null,
      status: "OPEN",
      source: String(payload.source || "MANUAL").trim().toUpperCase(),
    },
    include: {
      supplier: {
        select: { id: true, razaoSocial: true, nomeFantasia: true, nome: true, cnpj: true, cpf: true },
      },
    },
  });

  return serializePayableRich(created);
}

export async function payPayable(companyId, payableId, payload = {}, db = prisma) {
  const existing = await db.payable.findFirst({
    where: { id: payableId, companyId },
  });
  if (!existing) {
    throw new AppError("Conta a pagar não encontrada.", "PAYABLE_NOT_FOUND", 404);
  }
  if (existing.status === "PAID") {
    throw new AppError("Esta conta a pagar já foi paga.", "PAYABLE_ALREADY_PAID", 409);
  }
  if (existing.status === "CANCELED") {
    throw new AppError("Não é possível pagar uma conta cancelada.", "PAYABLE_CANCELED", 409);
  }

  const paidAt = payload.paidAt ? new Date(payload.paidAt) : new Date();
  if (Number.isNaN(paidAt.getTime())) {
    throw new AppError("Data de pagamento inválida.", "INVALID_PAID_AT", 400);
  }

  const updated = await db.payable.update({
    where: { id: existing.id },
    data: {
      status: "PAID",
      paidAt,
      paymentMethod: payload.paymentMethod ? String(payload.paymentMethod).trim().slice(0, 60) : existing.paymentMethod,
      bankAccount: payload.bankAccount ? String(payload.bankAccount).trim().slice(0, 120) : existing.bankAccount,
      receiptUrl: payload.receiptUrl ? String(payload.receiptUrl).trim().slice(0, 500) : existing.receiptUrl,
      notes: payload.notes !== undefined ? (payload.notes ? String(payload.notes).trim() : null) : existing.notes,
    },
    include: {
      supplier: {
        select: { id: true, razaoSocial: true, nomeFantasia: true, nome: true, cnpj: true, cpf: true },
      },
    },
  });

  return serializePayableRich(updated);
}

export async function cancelPayable(companyId, payableId, payload = {}, db = prisma) {
  const existing = await db.payable.findFirst({
    where: { id: payableId, companyId },
  });
  if (!existing) {
    throw new AppError("Conta a pagar não encontrada.", "PAYABLE_NOT_FOUND", 404);
  }
  if (existing.status === "PAID") {
    throw new AppError("Conta a pagar já paga não pode ser cancelada.", "PAYABLE_ALREADY_PAID", 409);
  }
  if (existing.status === "CANCELED") {
    throw new AppError("Esta conta a pagar já está cancelada.", "PAYABLE_ALREADY_CANCELED", 409);
  }

  const reason = String(payload.reason || "Cancelamento manual").trim();
  const updated = await db.payable.update({
    where: { id: existing.id },
    data: {
      status: "CANCELED",
      canceledAt: new Date(),
      cancelReason: reason,
    },
    include: {
      supplier: {
        select: { id: true, razaoSocial: true, nomeFantasia: true, nome: true, cnpj: true, cpf: true },
      },
    },
  });

  return serializePayableRich(updated);
}

// ============================================================================
// 4. CASH FLOW, DRE & DASHBOARD SUMMARY
// ============================================================================

export async function getCashFlow(companyId, query = {}, db = prisma) {
  const { year, month, monthStr, start, end } = parseMonthRange(query.month);

  const [receivables, payables] = await Promise.all([
    db.receivable.findMany({
      where: {
        companyId,
        status: { in: ["SETTLED", "PARTIAL"] },
        OR: [
          { settledAt: { gte: start, lte: end } },
          { settledAt: null, updatedAt: { gte: start, lte: end } },
        ],
      },
      select: {
        id: true,
        amount: true,
        paidAmount: true,
        status: true,
        source: true,
        settledAt: true,
        updatedAt: true,
        description: true,
        clientName: true,
      },
    }),
    db.payable.findMany({
      where: {
        companyId,
        status: "PAID",
        paidAt: { gte: start, lte: end },
      },
      select: {
        id: true,
        amount: true,
        category: true,
        paidAt: true,
        description: true,
        supplierName: true,
      },
    }),
  ]);

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dailyMap = new Map();
  for (let d = 1; d <= daysInMonth; d += 1) {
    const key = `${monthStr}-${String(d).padStart(2, "0")}`;
    dailyMap.set(key, { date: key, inflows: 0, outflows: 0, balance: 0, accumulatedBalance: 0 });
  }

  let totalInflows = 0;
  let nfceCashInflows = 0;
  let receivablesInflows = 0;

  for (const r of receivables) {
    const val = round2(Number(r.paidAmount || 0) > 0 ? Number(r.paidAmount) : Number(r.amount || 0));
    const dt = new Date(r.settledAt || r.updatedAt);
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
    totalInflows = round2(totalInflows + val);
    if (r.source === "NFCE_AUTO") {
      nfceCashInflows = round2(nfceCashInflows + val);
    } else {
      receivablesInflows = round2(receivablesInflows + val);
    }
    if (dailyMap.has(key)) {
      const entry = dailyMap.get(key);
      entry.inflows = round2(entry.inflows + val);
    }
  }

  let totalOutflows = 0;
  for (const p of payables) {
    const val = round2(p.amount || 0);
    const dt = new Date(p.paidAt);
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
    totalOutflows = round2(totalOutflows + val);
    if (dailyMap.has(key)) {
      const entry = dailyMap.get(key);
      entry.outflows = round2(entry.outflows + val);
    }
  }

  let running = 0;
  const dailySeries = [];
  for (const entry of dailyMap.values()) {
    entry.balance = round2(entry.inflows - entry.outflows);
    running = round2(running + entry.balance);
    entry.accumulatedBalance = running;
    dailySeries.push(entry);
  }

  return {
    month: monthStr,
    totalInflows,
    receivablesInflows,
    nfceCashInflows,
    totalOutflows,
    netBalance: round2(totalInflows - totalOutflows),
    dailySeries,
  };
}

export async function getDre(companyId, query = {}, db = prisma) {
  const { monthStr, start, end } = parseMonthRange(query.month);

  const [receivables, payables, shoeCostings] = await Promise.all([
    db.receivable.findMany({
      where: {
        companyId,
        status: { not: "CANCELED" },
        dueDate: { gte: start, lte: end },
      },
      select: {
        amount: true,
        paidAmount: true,
        status: true,
        source: true,
      },
    }),
    db.payable.findMany({
      where: {
        companyId,
        status: { not: "CANCELED" },
        dueDate: { gte: start, lte: end },
      },
      select: {
        amount: true,
        category: true,
        status: true,
      },
    }),
    db.shoeCosting
      ? db.shoeCosting.findMany({
          where: {
            companyId,
            updatedAt: { gte: start, lte: end },
          },
          select: {
            custoMaterialReal: true,
            custoMaoObra: true,
            custoBanca: true,
            custoPerdaCorte: true,
            custoOverhead: true,
            custoTooling: true,
          },
        })
      : Promise.resolve([]),
  ]);

  let nfeRevenue = 0;
  let nfceRevenue = 0;
  let cteRevenue = 0;
  let otherRevenue = 0;

  for (const r of receivables) {
    const amt = round2(r.amount || 0);
    if (r.source === "NFE_AUTO") nfeRevenue = round2(nfeRevenue + amt);
    else if (r.source === "NFCE_AUTO") nfceRevenue = round2(nfceRevenue + amt);
    else if (r.source === "CTE_AUTO") cteRevenue = round2(cteRevenue + amt);
    else otherRevenue = round2(otherRevenue + amt);
  }

  const totalRevenue = round2(nfeRevenue + nfceRevenue + cteRevenue + otherRevenue);

  const expensesByCategoryMap = new Map();
  let totalExpenses = 0;
  for (const p of payables) {
    const amt = round2(p.amount || 0);
    const cat = String(p.category || "Outros").trim() || "Outros";
    totalExpenses = round2(totalExpenses + amt);
    expensesByCategoryMap.set(cat, round2((expensesByCategoryMap.get(cat) || 0) + amt));
  }

  let custoProducaoFabrica = 0;
  for (const c of shoeCostings) {
    const loteTotal = round2(
      Number(c.custoMaterialReal || 0) +
        Number(c.custoMaoObra || 0) +
        Number(c.custoBanca || 0) +
        Number(c.custoPerdaCorte || 0) +
        Number(c.custoOverhead || 0) +
        Number(c.custoTooling || 0),
    );
    custoProducaoFabrica = round2(custoProducaoFabrica + loteTotal);
  }

  if (custoProducaoFabrica > 0) {
    const fabricaCat = "Custo de Produção (Fábrica)";
    totalExpenses = round2(totalExpenses + custoProducaoFabrica);
    expensesByCategoryMap.set(
      fabricaCat,
      round2((expensesByCategoryMap.get(fabricaCat) || 0) + custoProducaoFabrica),
    );
  }

  const expensesByCategory = Array.from(expensesByCategoryMap.entries())
    .map(([category, amount]) => ({
      category,
      amount,
      percentage: totalExpenses > 0 ? round2((amount / totalExpenses) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const profit = round2(totalRevenue - totalExpenses);
  const profitMarginPercent = totalRevenue > 0 ? round2((profit / totalRevenue) * 100) : 0;

  return {
    month: monthStr,
    revenues: {
      nfe: nfeRevenue,
      nfce: nfceRevenue,
      cte: cteRevenue,
      other: otherRevenue,
      total: totalRevenue,
    },
    expenses: {
      byCategory: expensesByCategory,
      total: totalExpenses,
    },
    custoProducaoFabrica,
    profit,
    profitMarginPercent,
  };
}

export async function getFinanceSummary(companyId, db = prisma) {
  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);
  const in7Days = endOfDay(addDays(now, 7));
  const { start: monthStart, end: monthEnd } = parseMonthRange();

  const [receivables, payables, boletos] = await Promise.all([
    db.receivable.findMany({
      where: { companyId, status: { not: "CANCELED" } },
      select: { status: true, amount: true, paidAmount: true, dueDate: true, settledAt: true },
    }),
    db.payable.findMany({
      where: { companyId, status: { not: "CANCELED" } },
      select: { status: true, amount: true, dueDate: true, paidAt: true },
    }),
    db.boleto.findMany({
      where: { companyId, status: { not: "CANCELADO" } },
      select: { status: true, amount: true, paidAmount: true, dueDate: true, settledAt: true },
    }),
  ]);

  let receivableDueToday = 0;
  let receivableOverdue = 0;
  let overdueReceivablesCount = 0;
  let monthInflows = 0;

  for (const r of receivables) {
    const amt = round2(r.amount || 0);
    const paid = round2(r.paidAmount || 0);
    const remaining = round2(Math.max(0, amt - paid));
    const due = r.dueDate ? new Date(r.dueDate) : null;

    if (r.status === "OPEN" || r.status === "PARTIAL") {
      if (due && due >= todayStart && due <= todayEnd) {
        receivableDueToday = round2(receivableDueToday + remaining);
      } else if (due && due < todayStart) {
        receivableOverdue = round2(receivableOverdue + remaining);
        overdueReceivablesCount += 1;
      }
    }
    if ((r.status === "SETTLED" || r.status === "PARTIAL") && r.settledAt) {
      const s = new Date(r.settledAt);
      if (s >= monthStart && s <= monthEnd) {
        monthInflows = round2(monthInflows + (paid > 0 ? paid : amt));
      }
    }
  }

  let payableDueToday = 0;
  let payableOverdue = 0;
  let overduePayablesCount = 0;
  let monthOutflows = 0;

  for (const p of payables) {
    const amt = round2(p.amount || 0);
    const due = p.dueDate ? new Date(p.dueDate) : null;

    if (p.status === "OPEN") {
      if (due && due >= todayStart && due <= todayEnd) {
        payableDueToday = round2(payableDueToday + amt);
      } else if (due && due < todayStart) {
        payableOverdue = round2(payableOverdue + amt);
        overduePayablesCount += 1;
      }
    }
    if (p.status === "PAID" && p.paidAt) {
      const paidDt = new Date(p.paidAt);
      if (paidDt >= monthStart && paidDt <= monthEnd) {
        monthOutflows = round2(monthOutflows + amt);
      }
    }
  }

  let boletosDueSoon = 0;
  let boletosSettledToday = 0;

  for (const b of boletos) {
    const amt = round2(b.amount || 0);
    const due = b.dueDate ? new Date(b.dueDate) : null;

    if (b.status === "LIQUIDADO" && b.settledAt) {
      const s = new Date(b.settledAt);
      if (s >= todayStart && s <= todayEnd) {
        boletosSettledToday = round2(boletosSettledToday + round2(b.paidAmount ?? amt));
      }
    } else if (!["LIQUIDADO", "PAGO", "CANCELADO"].includes(b.status) && due && due >= todayStart && due <= in7Days) {
      boletosDueSoon = round2(boletosDueSoon + amt);
    }
  }

  return {
    receivableDueToday,
    receivableOverdue,
    payableDueToday,
    payableOverdue,
    boletosDueSoon,
    boletosSettledToday,
    monthBalance: round2(monthInflows - monthOutflows),
    overduePayablesCount,
    overdueReceivablesCount,
  };
}
