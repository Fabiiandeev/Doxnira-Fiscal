import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { buildMockNfeAccessKey } from "../../utils/nfe-access-key.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import { generatePixCopyPaste, issueBoletos } from "../boletos/boleto.service.js";

export const pdvRouter = Router({ mergeParams: true });

export const PDV_PAYMENT_METHODS = Object.freeze([
  "PIX",
  "DINHEIRO",
  "CARTAO_DEBITO",
  "CARTAO_CREDITO",
  "BOLETO",
]);

const PDV_PAYMENT_METHOD_SET = new Set(PDV_PAYMENT_METHODS);
const INSTANT_PAYMENT_METHODS = new Set([
  "PIX",
  "DINHEIRO",
  "CARTAO_DEBITO",
  "CARTAO_CREDITO",
]);

function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function digitsOnly(value) {
  return String(value || "").replace(/\D/g, "");
}

function buildEmptyTotalsByMethod() {
  return {
    PIX: 0,
    DINHEIRO: 0,
    CARTAO_DEBITO: 0,
    CARTAO_CREDITO: 0,
    BOLETO: 0,
  };
}

function computeTotalsByMethod(sales = []) {
  const totals = buildEmptyTotalsByMethod();
  for (const sale of sales) {
    const method = String(sale.paymentMethod || "").toUpperCase();
    const amount = Number(sale.totalAmount || 0);
    if (Object.prototype.hasOwnProperty.call(totals, method)) {
      totals[method] = round2(totals[method] + amount);
    } else if (method) {
      totals[method] = round2((totals[method] || 0) + amount);
    }
  }
  return totals;
}

function serializeSession(session, overrideTotals = null) {
  if (!session) return null;
  const totalsByMethod =
    overrideTotals ||
    (session.totalsByMethodJson && typeof session.totalsByMethodJson === "object"
      ? { ...buildEmptyTotalsByMethod(), ...session.totalsByMethodJson }
      : buildEmptyTotalsByMethod());

  const openingAmount = round2(session.openingAmount);
  const expectedAmount =
    session.expectedAmount !== null && session.expectedAmount !== undefined
      ? round2(session.expectedAmount)
      : round2(openingAmount + Number(totalsByMethod.DINHEIRO || 0));

  return {
    id: session.id,
    companyId: session.companyId,
    openedByUserId: session.openedByUserId,
    openedByName: session.openedByName,
    closedByUserId: session.closedByUserId,
    closedByName: session.closedByName,
    status: session.status,
    openingAmount,
    closingAmount:
      session.closingAmount !== null && session.closingAmount !== undefined
        ? round2(session.closingAmount)
        : null,
    expectedAmount,
    totalsByMethod,
    totalsByMethodJson: totalsByMethod,
    salesCount: Number(session.salesCount || 0),
    totalSalesAmount: round2(session.totalSalesAmount),
    notes: session.notes,
    openedAt: session.openedAt,
    closedAt: session.closedAt,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

function serializeSale(sale) {
  if (!sale) return null;
  return {
    id: sale.id,
    companyId: sale.companyId,
    sessionId: sale.sessionId,
    number: sale.number,
    clientId: sale.clientId,
    clientName: sale.clientName,
    clientDocument: sale.clientDocument,
    items: Array.isArray(sale.itemsJson) ? sale.itemsJson : [],
    itemsJson: sale.itemsJson,
    subtotal: round2(sale.subtotal),
    discount: round2(sale.discount),
    totalAmount: round2(sale.totalAmount),
    paymentMethod: sale.paymentMethod,
    paidAmount: round2(sale.paidAmount),
    changeAmount: round2(sale.changeAmount),
    nfceDocumentId: sale.nfceDocumentId,
    nfceNumber: sale.nfceNumber,
    nfceKey: sale.nfceKey,
    nfceProtocol: sale.nfceProtocol,
    receivableId: sale.receivableId,
    boletoId: sale.boletoId,
    pixCopyPaste: sale.pixCopyPaste,
    stockDeducted: Boolean(sale.stockDeducted),
    allowNegativeStock: Boolean(sale.allowNegativeStock),
    createdAt: sale.createdAt,
  };
}

function serializeReceivable(rec) {
  if (!rec) return null;
  return {
    ...rec,
    amount: round2(rec.amount),
    paidAmount: round2(rec.paidAmount),
  };
}

async function reserveNfceNumber(tx, { companyId, documentModel = "65", serie = 1, environment = "2", documentType = "NFCE" }) {
  const where = {
    companyId_documentModel_serie_environment_documentType: {
      companyId,
      documentModel,
      serie,
      environment,
      documentType,
    },
  };

  const existing = await tx.nfeNumberSequence.findUnique({ where });
  if (existing) {
    const updated = await tx.nfeNumberSequence.update({
      where: { id: existing.id },
      data: { lastNumber: { increment: 1 } },
    });
    return updated.lastNumber;
  }

  const lastNote = await tx.nfeDocument.findFirst({
    where: {
      companyId,
      modelo: documentModel,
      serie,
      ambiente: environment,
      numero: { not: null },
    },
    orderBy: { numero: "desc" },
    select: { numero: true },
  });

  const nextNumber = Number(lastNote?.numero || 0) + 1;
  const sequence = await tx.nfeNumberSequence.create({
    data: {
      companyId,
      documentModel,
      serie,
      environment,
      documentType,
      lastNumber: nextNumber,
    },
  });
  return sequence.lastNumber;
}

// ============================================================================
// GET /session — Caixa atual aberto + vendas da sessão + últimas 10 fechadas
// ============================================================================
pdvRouter.get(
  "/session",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;

    const [openSession, recentClosed] = await Promise.all([
      prisma.pdvSession.findFirst({
        where: { companyId, status: "OPEN" },
        orderBy: { openedAt: "desc" },
      }),
      prisma.pdvSession.findMany({
        where: { companyId, status: "CLOSED" },
        orderBy: { closedAt: "desc" },
        take: 10,
      }),
    ]);

    let sales = [];
    let totalsByMethod = buildEmptyTotalsByMethod();
    if (openSession) {
      const rawSales = await prisma.pdvSale.findMany({
        where: { companyId, sessionId: openSession.id },
        orderBy: { createdAt: "desc" },
      });
      sales = rawSales.map(serializeSale);
      totalsByMethod = computeTotalsByMethod(rawSales);
    }

    const session = openSession ? serializeSession(openSession, totalsByMethod) : null;
    const recentSessions = recentClosed.map((s) => serializeSession(s));

    sendSuccess(response, {
      session,
      sales,
      totalsByMethod,
      recentSessions,
      data: {
        session,
        sales,
        totalsByMethod,
        recentSessions,
      },
    });
  }),
);

// ============================================================================
// POST /session/open — Abrir nova sessão de caixa
// ============================================================================
pdvRouter.post(
  "/session/open",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const existingOpen = await prisma.pdvSession.findFirst({
      where: { companyId, status: "OPEN" },
      select: { id: true },
    });
    if (existingOpen) {
      throw new AppError(
        "Já existe um caixa aberto para esta empresa. Feche o caixa atual antes de abrir outro.",
        "PDV_SESSION_ALREADY_OPEN",
        409,
      );
    }

    const rawOpening = body.openingAmount ?? 0;
    const openingAmount = round2(rawOpening);
    if (!Number.isFinite(Number(rawOpening)) || openingAmount < 0) {
      throw new AppError(
        "Valor de abertura (fundo de troco) deve ser um número maior ou igual a zero.",
        "INVALID_OPENING_AMOUNT",
        422,
      );
    }

    const notes = body.notes ? String(body.notes).trim().slice(0, 1000) : null;
    const emptyTotals = buildEmptyTotalsByMethod();

    const created = await prisma.pdvSession.create({
      data: {
        companyId,
        openedByUserId: request.user?.id || null,
        openedByName: (request.user?.name || request.user?.email || "Operador").slice(0, 160),
        status: "OPEN",
        openingAmount,
        expectedAmount: openingAmount,
        totalsByMethodJson: emptyTotals,
        salesCount: 0,
        totalSalesAmount: 0,
        notes,
        openedAt: new Date(),
      },
    });

    await writeAudit({
      request,
      action: "pdv.session.opened",
      companyId,
      entityType: "PdvSession",
      entityId: created.id,
      metadata: {
        openingAmount,
        notes,
      },
    });

    const session = serializeSession(created, emptyTotals);
    sendSuccess(
      response,
      {
        session,
        data: session,
        message: "Caixa aberto com sucesso.",
      },
      201,
    );
  }),
);

// ============================================================================
// POST /session/close — Fechar sessão de caixa aberta
// ============================================================================
pdvRouter.post(
  "/session/close",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const openSession = await prisma.pdvSession.findFirst({
      where: { companyId, status: "OPEN" },
      orderBy: { openedAt: "desc" },
    });
    if (!openSession) {
      throw new AppError(
        "Nenhum caixa aberto encontrado para fechamento.",
        "PDV_SESSION_CLOSED",
        409,
      );
    }

    const sales = await prisma.pdvSale.findMany({
      where: { companyId, sessionId: openSession.id },
      orderBy: { createdAt: "desc" },
    });

    const totalsByMethod = computeTotalsByMethod(sales);
    const salesCount = sales.length;
    const totalSalesAmount = round2(
      sales.reduce((acc, s) => acc + Number(s.totalAmount || 0), 0),
    );
    const openingAmount = round2(openSession.openingAmount);
    const expectedAmount = round2(openingAmount + Number(totalsByMethod.DINHEIRO || 0));

    let closingAmount = expectedAmount;
    if (body.closingAmount !== undefined && body.closingAmount !== null && body.closingAmount !== "") {
      const parsedClosing = Number(body.closingAmount);
      if (!Number.isFinite(parsedClosing) || parsedClosing < 0) {
        throw new AppError(
          "Valor de fechamento deve ser um número maior ou igual a zero.",
          "INVALID_CLOSING_AMOUNT",
          422,
        );
      }
      closingAmount = round2(parsedClosing);
    }

    const differenceAmount = round2(closingAmount - expectedAmount);
    const closeNotes = body.notes ? String(body.notes).trim().slice(0, 1000) : openSession.notes;
    const closedAt = new Date();

    const closed = await prisma.pdvSession.update({
      where: { id: openSession.id },
      data: {
        status: "CLOSED",
        closedByUserId: request.user?.id || null,
        closedByName: (request.user?.name || request.user?.email || "Operador").slice(0, 160),
        closingAmount,
        expectedAmount,
        totalsByMethodJson: totalsByMethod,
        salesCount,
        totalSalesAmount,
        notes: closeNotes,
        closedAt,
      },
    });

    await writeAudit({
      request,
      action: "pdv.session.closed",
      companyId,
      entityType: "PdvSession",
      entityId: closed.id,
      metadata: {
        openingAmount,
        closingAmount,
        expectedAmount,
        differenceAmount,
        salesCount,
        totalSalesAmount,
        totalsByMethod,
      },
    });

    const session = serializeSession(closed, totalsByMethod);
    const summary = {
      sessionId: closed.id,
      openingAmount,
      expectedAmount,
      closingAmount,
      differenceAmount,
      salesCount,
      totalSalesAmount,
      totalsByMethod,
      openedAt: closed.openedAt,
      closedAt: closed.closedAt,
    };

    sendSuccess(response, {
      session,
      summary,
      data: { session, summary },
      message: "Caixa fechado com sucesso.",
    });
  }),
);

// ============================================================================
// GET /products — Busca rápida de produtos ativos para o PDV (?q=)
// ============================================================================
pdvRouter.get(
  "/products",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const q = String(request.query.q || "").trim();

    const where = {
      companyId,
      active: true,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { code: { contains: q, mode: "insensitive" } },
              { barcode: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const rows = await prisma.product.findMany({
      where,
      orderBy: [{ name: "asc" }],
      take: 40,
      select: {
        id: true,
        name: true,
        code: true,
        barcode: true,
        price: true,
        stock: true,
        stockMin: true,
        ncm: true,
        unit: true,
      },
    });

    const products = rows.map((p) => ({
      id: p.id,
      name: p.name,
      code: p.code,
      barcode: p.barcode,
      price: round2(p.price),
      stock: Number(p.stock || 0),
      minStock: p.stockMin !== null && p.stockMin !== undefined ? Number(p.stockMin) : 0,
      ncm: p.ncm,
      unit: p.unit || "UN",
    }));

    sendSuccess(response, {
      products,
      items: products,
      data: products,
    });
  }),
);

// ============================================================================
// POST /checkout — Venda completa PDV -> NFC-e 65 + Receivable + Boleto/PIX + Estoque
// ============================================================================
pdvRouter.post(
  "/checkout",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    // 1. Exigir sessão de caixa aberta
    const openSession = await prisma.pdvSession.findFirst({
      where: { companyId, status: "OPEN" },
      orderBy: { openedAt: "desc" },
    });
    if (!openSession) {
      throw new AppError(
        "O caixa está fechado. Abra o caixa antes de registrar vendas no PDV.",
        "PDV_SESSION_CLOSED",
        409,
      );
    }

    // 2. Validar paymentMethod
    const paymentMethod = String(body.paymentMethod || "").trim().toUpperCase();
    if (!PDV_PAYMENT_METHOD_SET.has(paymentMethod)) {
      throw new AppError(
        `Forma de pagamento inválida. Use: ${PDV_PAYMENT_METHODS.join(", ")}.`,
        "INVALID_PAYMENT_METHOD",
        422,
      );
    }

    // 3. Validar discount
    const rawDiscount = body.discount ?? 0;
    const discount = round2(rawDiscount);
    if (!Number.isFinite(Number(rawDiscount)) || discount < 0) {
      throw new AppError("Desconto deve ser maior ou igual a zero.", "INVALID_DISCOUNT", 422);
    }

    // 4. Validar items
    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw new AppError("Informe ao menos 1 item para finalizar a venda.", "ITEMS_REQUIRED", 422);
    }

    const allowNegativeStock = Boolean(body.allowNegativeStock);
    const productIds = Array.from(
      new Set(
        body.items
          .map((item) => (item?.productId ? String(item.productId).trim() : null))
          .filter(Boolean),
      ),
    );

    const dbProducts = productIds.length
      ? await prisma.product.findMany({
          where: { companyId, id: { in: productIds } },
          select: {
            id: true,
            name: true,
            code: true,
            barcode: true,
            price: true,
            costPrice: true,
            stock: true,
            stockMin: true,
            ncm: true,
            unit: true,
          },
        })
      : [];
    const productMap = new Map(dbProducts.map((p) => [p.id, p]));

    const normalizedItems = [];
    const requestedByProduct = new Map();

    for (let i = 0; i < body.items.length; i += 1) {
      const raw = body.items[i] || {};
      const productId = raw.productId ? String(raw.productId).trim() : null;
      const product = productId ? productMap.get(productId) : null;

      if (productId && !product) {
        throw new AppError(
          `Produto do item #${i + 1} não encontrado na empresa ativa.`,
          "PRODUCT_NOT_FOUND",
          404,
        );
      }

      const quantity = Number(raw.quantity ?? 0);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new AppError(
          `Quantidade inválida no item #${i + 1}. Informe um valor maior que zero.`,
          "INVALID_ITEM_QUANTITY",
          422,
        );
      }

      const rawPrice =
        raw.unitPrice !== undefined && raw.unitPrice !== null && raw.unitPrice !== ""
          ? Number(raw.unitPrice)
          : product
            ? Number(product.price || 0)
            : NaN;
      if (!Number.isFinite(rawPrice) || rawPrice < 0) {
        throw new AppError(
          `Preço unitário inválido no item #${i + 1}.`,
          "INVALID_ITEM_PRICE",
          422,
        );
      }
      const unitPrice = round2(rawPrice);
      const description = String(
        raw.description || raw.name || product?.name || `Item #${i + 1}`,
      )
        .trim()
        .slice(0, 255);

      normalizedItems.push({
        productId: product?.id || null,
        code: product?.code || (raw.code ? String(raw.code).trim() : null),
        barcode: product?.barcode || null,
        description,
        ncm: product?.ncm || (raw.ncm ? String(raw.ncm).trim() : "00000000"),
        unit: product?.unit || (raw.unit ? String(raw.unit).trim() : "UN"),
        quantity,
        unitPrice,
        total: round2(quantity * unitPrice),
      });

      if (product) {
        requestedByProduct.set(
          product.id,
          (requestedByProduct.get(product.id) || 0) + quantity,
        );
      }
    }

    // 5. Verificar estoque de todos os itens com productId
    const insufficientDetails = [];
    for (const [productId, requested] of requestedByProduct.entries()) {
      const product = productMap.get(productId);
      const available = Number(product?.stock || 0);
      if (available < requested) {
        insufficientDetails.push({
          productId,
          name: product.name,
          available,
          requested,
        });
      }
    }

    if (insufficientDetails.length > 0 && !allowNegativeStock) {
      throw new AppError(
        "Estoque insuficiente para um ou mais produtos. Confirme a venda com estoque negativo (allowNegativeStock: true) para prosseguir.",
        "INSUFFICIENT_STOCK",
        422,
        insufficientDetails,
      );
    }

    // 6. Calcular valores
    const subtotal = round2(normalizedItems.reduce((sum, item) => sum + item.total, 0));
    const totalAmount = round2(Math.max(0, subtotal - discount));

    const hasPaidAmount =
      body.paidAmount !== undefined && body.paidAmount !== null && body.paidAmount !== "";
    const paidAmount = hasPaidAmount ? round2(body.paidAmount) : totalAmount;
    if (!Number.isFinite(paidAmount) || paidAmount < 0) {
      throw new AppError("Valor pago inválido.", "INVALID_PAID_AMOUNT", 422);
    }
    const changeAmount =
      paymentMethod === "DINHEIRO" ? round2(Math.max(0, paidAmount - totalAmount)) : 0;

    const clientId = body.clientId ? String(body.clientId).trim() : null;
    const clientName = String(body.clientName || "Consumidor Final").trim().slice(0, 255) || "Consumidor Final";
    const clientDocument = digitsOnly(body.clientDocument || "") || null;
    const now = new Date();
    const boletoDueDate = body.dueDate
      ? new Date(body.dueDate)
      : new Date(now.getTime() + 7 * 86_400_000);
    if (paymentMethod === "BOLETO" && Number.isNaN(boletoDueDate.getTime())) {
      throw new AppError("Data de vencimento do boleto inválida.", "INVALID_DUE_DATE", 422);
    }

    const ambiente =
      request.company.environment === "production" || request.company.environment === "1"
        ? "1"
        : "2";

    // 7. Executar transação atômica
    const result = await prisma.$transaction(async (tx) => {
      const salesCountBefore = await tx.pdvSale.count({ where: { companyId } });
      const saleNumber = `PDV-${now.getFullYear()}-${String(salesCountBefore + 1).padStart(5, "0")}`;

      // 7.1 NFC-e Modelo 65
      const nfceNumero = await reserveNfceNumber(tx, {
        companyId,
        documentModel: "65",
        serie: 1,
        environment: ambiente,
        documentType: "NFCE",
      });

      const chaveAcesso = buildMockNfeAccessKey({
        uf: request.company.state || "SP",
        issuerCnpj: request.company.cnpj,
        invoiceNumber: nfceNumero,
        series: "1",
        model: "65",
        issuedAt: now,
        seed: `${companyId}:pdv:${saleNumber}:${nfceNumero}`,
      });
      const protocolo = `135${String(now.getFullYear()).slice(-2)}${String(Date.now()).slice(-10)}`;

      const nfce = await tx.nfeDocument.create({
        data: {
          companyId,
          userId: request.user.id,
          status: "AUTORIZADA",
          numero: nfceNumero,
          serie: 1,
          modelo: "65",
          naturezaOperacao: "VENDA A CONSUMIDOR (PDV)",
          cfop: "5102",
          tipoOperacao: "1",
          finalidade: "1",
          consumoFinal: true,
          indicadorPresenca: "1",
          idDest: "1",
          ambiente,
          chaveAcesso,
          protocolo,
          dataEmissao: now,
          pedidoRef: saleNumber,
          destinatarioId: clientId,
          destinatarioNome: clientName,
          destinatarioCnpj: clientDocument && clientDocument.length === 14 ? clientDocument : null,
          destinatarioCpf: clientDocument && clientDocument.length === 11 ? clientDocument : null,
          cStat: "100",
          xMotivo: "Autorizado o uso da NFC-e",
          canTransmit: true,
          totals: {
            create: {
              companyId,
              valorProdutos: subtotal,
              valorTotal: totalAmount,
              desconto: discount,
            },
          },
          items: {
            create: normalizedItems.map((item, idx) => ({
              companyId,
              itemNumber: idx + 1,
              productId: item.productId,
              productCode: item.code,
              ean: item.barcode,
              description: item.description,
              ncm: item.ncm || "00000000",
              cfop: "5102",
              csosn: "102",
              origem: 0,
              unidade: item.unit || "UN",
              quantidade: item.quantity,
              valorUnitario: item.unitPrice,
              valorTotal: item.total,
            })),
          },
        },
        include: {
          totals: true,
          items: true,
        },
      });

      // 7.2 Receivable automático
      const isInstant = INSTANT_PAYMENT_METHODS.has(paymentMethod);
      let receivable = await tx.receivable.create({
        data: {
          companyId,
          nfeDocumentId: nfce.id,
          nfeNumber: String(nfceNumero),
          nfeKey: chaveAcesso,
          orderId: saleNumber,
          clientId,
          clientName,
          description: `PDV ${saleNumber} · NFC-e #${nfceNumero}`.slice(0, 255),
          amount: totalAmount,
          paidAmount: isInstant ? totalAmount : 0,
          dueDate: isInstant ? now : boletoDueDate,
          status: isInstant ? "SETTLED" : "OPEN",
          source: "PDV_NFCE",
          paymentMethod,
          settledAt: isInstant ? now : null,
          settlementMethod: isInstant ? paymentMethod : null,
        },
      });

      // 7.3 Boleto opcional quando paymentMethod === "BOLETO"
      let boleto = null;
      if (paymentMethod === "BOLETO" && body.generateBoleto !== false && totalAmount > 0) {
        const issued = await issueBoletos(
          companyId,
          {
            receivableId: receivable.id,
            nfeDocumentId: nfce.id,
            nfeNumber: String(nfceNumero),
            orderId: saleNumber,
            clientId,
            clientName,
            clientDocument,
            clientEmail: body.clientEmail || null,
            amount: totalAmount,
            dueDate: boletoDueDate,
            installments: 1,
          },
          request.user,
          tx,
        );
        boleto = issued?.boleto || null;
        if (boleto?.id) {
          receivable = await tx.receivable.findUnique({ where: { id: receivable.id } }) || receivable;
        }
      }

      // 7.4 Baixa de estoque + StockMovement + Alert estoque_minimo
      for (const item of normalizedItems) {
        if (!item.productId) continue;
        const freshProduct = await tx.product.findFirst({
          where: { id: item.productId, companyId },
          select: { id: true, name: true, code: true, stock: true, stockMin: true, costPrice: true, price: true },
        });
        if (!freshProduct) continue;

        const qtyInt = Math.max(1, Math.round(item.quantity));
        const previousStock = Number(freshProduct.stock || 0);
        const newStock = previousStock - qtyInt;
        const unitCost = round2(freshProduct.costPrice ?? item.unitPrice ?? freshProduct.price ?? 0);

        await tx.product.update({
          where: { id: freshProduct.id },
          data: { stock: newStock },
        });

        await tx.stockMovement.create({
          data: {
            companyId,
            productId: freshProduct.id,
            movementType: "OUT",
            quantity: item.quantity,
            unitCost,
            totalCost: round2(item.quantity * unitCost),
            previousStock,
            newStock,
            metadata: {
              reason: `PDV Venda #${saleNumber}`,
              saleNumber,
              sessionId: openSession.id,
              nfceDocumentId: nfce.id,
              allowNegativeStock,
            },
          },
        });

        const minStock =
          freshProduct.stockMin !== null && freshProduct.stockMin !== undefined
            ? Number(freshProduct.stockMin)
            : null;
        if (minStock !== null && newStock <= minStock) {
          await tx.alert.create({
            data: {
              companyId,
              type: "estoque_minimo",
              severity: newStock <= 0 ? "high" : "medium",
              title: `Estoque mínimo atingido: ${freshProduct.name}`.slice(0, 180),
              message: `O produto ${freshProduct.name} (${freshProduct.code}) atingiu estoque ${newStock} (mínimo configurado: ${minStock}) após a venda ${saleNumber} no PDV.`,
              status: "open",
            },
          });
        }
      }

      // 7.5 PIX Copia e Cola (BR Code EMV)
      let pixCopyPaste = null;
      if (paymentMethod === "PIX") {
        pixCopyPaste = generatePixCopyPaste({
          amount: totalAmount,
          merchantName: request.company.tradeName || request.company.legalName || "DOXNIRA PDV",
          merchantCity: request.company.city || "SAO PAULO",
          pixKey: body.pixKey || digitsOnly(request.company.cnpj) || "pdv@doxnira.com.br",
          txid: `PDV${nfceNumero}${String(Date.now()).slice(-6)}`,
        });
      }

      // 7.6 Criar PdvSale
      const sale = await tx.pdvSale.create({
        data: {
          companyId,
          sessionId: openSession.id,
          number: saleNumber,
          clientId,
          clientName,
          clientDocument,
          itemsJson: normalizedItems,
          subtotal,
          discount,
          totalAmount,
          paymentMethod,
          paidAmount,
          changeAmount,
          nfceDocumentId: nfce.id,
          nfceNumber: String(nfceNumero),
          nfceKey: chaveAcesso,
          nfceProtocol: protocolo,
          receivableId: receivable.id,
          boletoId: boleto?.id || null,
          pixCopyPaste,
          stockDeducted: true,
          allowNegativeStock,
        },
      });

      // 7.7 Atualizar totais da PdvSession
      const currentTotals =
        openSession.totalsByMethodJson && typeof openSession.totalsByMethodJson === "object"
          ? { ...buildEmptyTotalsByMethod(), ...openSession.totalsByMethodJson }
          : buildEmptyTotalsByMethod();
      currentTotals[paymentMethod] = round2(Number(currentTotals[paymentMethod] || 0) + totalAmount);

      await tx.pdvSession.update({
        where: { id: openSession.id },
        data: {
          salesCount: { increment: 1 },
          totalSalesAmount: { increment: totalAmount },
          totalsByMethodJson: currentTotals,
          expectedAmount: round2(Number(openSession.openingAmount || 0) + Number(currentTotals.DINHEIRO || 0)),
        },
      });

      return { sale, nfce, receivable, boleto, pixCopyPaste };
    });

    await writeAudit({
      request,
      action: "pdv.sale.completed",
      companyId,
      entityType: "PdvSale",
      entityId: result.sale.id,
      metadata: {
        saleNumber: result.sale.number,
        sessionId: openSession.id,
        paymentMethod,
        totalAmount,
        nfceNumber: result.sale.nfceNumber,
        nfceKey: result.sale.nfceKey,
        receivableId: result.receivable.id,
        boletoId: result.boleto?.id || null,
        allowNegativeStock,
      },
    });

    const serializedSale = serializeSale(result.sale);
    const serializedReceivable = serializeReceivable(result.receivable);
    const nfcePayload = {
      id: result.nfce.id,
      modelo: result.nfce.modelo,
      serie: result.nfce.serie,
      numero: result.nfce.numero,
      status: result.nfce.status,
      chaveAcesso: result.nfce.chaveAcesso,
      protocolo: result.nfce.protocolo,
      destinatarioNome: result.nfce.destinatarioNome,
      dataEmissao: result.nfce.dataEmissao,
      totals: result.nfce.totals
        ? {
            valorProdutos: round2(result.nfce.totals.valorProdutos),
            valorTotal: round2(result.nfce.totals.valorTotal),
            desconto: round2(result.nfce.totals.desconto),
          }
        : null,
      itemsCount: result.nfce.items?.length || 0,
    };

    sendSuccess(
      response,
      {
        sale: serializedSale,
        nfce: nfcePayload,
        receivable: serializedReceivable,
        boleto: result.boleto,
        pixCopyPaste: result.pixCopyPaste,
        data: {
          sale: serializedSale,
          nfce: nfcePayload,
          receivable: serializedReceivable,
          boleto: result.boleto,
          pixCopyPaste: result.pixCopyPaste,
        },
        message: `Venda ${serializedSale.number} finalizada e NFC-e #${nfcePayload.numero} autorizada.`,
      },
      201,
    );
  }),
);
