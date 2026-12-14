import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import { issueBoletos } from "../boletos/boleto.service.js";

export const operationsRouter = Router({ mergeParams: true });

const DEFAULT_AUTOMATION_RULES = [
  {
    ruleType: "LOW_STOCK",
    name: "Alerta de Estoque Mínimo",
    enabled: true,
    thresholdNumber: 5,
    channel: "INTERNAL_ALERT",
  },
  {
    ruleType: "OVERDUE_BOLETO",
    name: "Alerta de Boletos Vencidos",
    enabled: true,
    thresholdNumber: 1,
    channel: "INTERNAL_ALERT",
  },
  {
    ruleType: "CERT_EXPIRING",
    name: "Alerta de Certificado Digital a Vencer",
    enabled: true,
    thresholdNumber: 30,
    channel: "INTERNAL_ALERT",
  },
  {
    ruleType: "DEFAULTING_CLIENT",
    name: "Alerta de Cliente Inadimplente",
    enabled: true,
    thresholdNumber: 15,
    channel: "INTERNAL_ALERT",
  },
];

const INSTANT_PAYMENT_METHODS = new Set([
  "PIX",
  "DINHEIRO",
  "CARTAO",
  "CARTAO_DEBITO",
  "CARTAO_CREDITO",
  "DEBITO",
  "CREDITO",
  "A_VISTA",
]);

function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function normalizeItems(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new AppError("Informe ao menos 1 item no pedido.", "ITEMS_REQUIRED", 422);
  }
  return rawItems.map((item, idx) => {
    const description = String(item.description || item.name || item.productName || "").trim();
    const quantity = Number(item.quantity ?? item.qty ?? 1);
    const unitPrice = round2(item.unitPrice ?? item.unitCost ?? item.price ?? 0);
    if (!description && !item.productId) {
      throw new AppError(`Item #${idx + 1} sem descrição ou produto.`, "INVALID_ITEM", 422);
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new AppError(`Quantidade inválida no item #${idx + 1}.`, "INVALID_ITEM_QUANTITY", 422);
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new AppError(`Valor unitário inválido no item #${idx + 1}.`, "INVALID_ITEM_PRICE", 422);
    }
    return {
      productId: item.productId || null,
      code: item.code ? String(item.code).trim() : null,
      description: description || `Item #${idx + 1}`,
      quantity,
      unitPrice,
      total: round2(quantity * unitPrice),
    };
  });
}

function serializePurchase(order) {
  if (!order) return null;
  return {
    ...order,
    items: Array.isArray(order.itemsJson) ? order.itemsJson : [],
    totalAmount: Number(order.totalAmount || 0),
  };
}

function serializeSale(order) {
  if (!order) return null;
  return {
    ...order,
    items: Array.isArray(order.itemsJson) ? order.itemsJson : [],
    subtotal: Number(order.subtotal || 0),
    discount: Number(order.discount || 0),
    totalAmount: Number(order.totalAmount || 0),
  };
}

async function ensureDefaultAutomationRules(companyId) {
  const existing = await prisma.automationRule.findMany({
    where: { companyId },
    orderBy: { createdAt: "asc" },
  });
  const existingTypes = new Set(existing.map((r) => r.ruleType));
  const missing = DEFAULT_AUTOMATION_RULES.filter((r) => !existingTypes.has(r.ruleType));

  if (missing.length > 0) {
    await prisma.automationRule.createMany({
      data: missing.map((r) => ({ companyId, ...r })),
      skipDuplicates: true,
    });
    return prisma.automationRule.findMany({
      where: { companyId },
      orderBy: { createdAt: "asc" },
    });
  }
  return existing;
}

async function createAlertIfNotDuplicateToday(companyId, { type, severity, title, message }) {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const existing = await prisma.alert.findFirst({
    where: {
      companyId,
      type,
      title,
      status: "open",
      createdAt: { gte: startOfDay },
    },
    select: { id: true },
  });

  if (existing) return null;

  return prisma.alert.create({
    data: {
      companyId,
      type,
      severity,
      title: String(title).slice(0, 180),
      message,
      status: "open",
    },
  });
}

// ============================================================================
// 1. COMMERCE OVERVIEW (100% real DB data)
// ============================================================================

operationsRouter.get(
  "/commerce/overview",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;

    const [products, clientsCount, salesOrders, nfeDocs, marketplaceOrders] = await Promise.all([
      prisma.product.findMany({
        where: { companyId, active: true },
        select: { id: true, code: true, name: true, price: true, stock: true, stockMin: true },
      }),
      prisma.client.count({ where: { companyId } }),
      prisma.salesOrder.findMany({
        where: { companyId },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.nfeDocument.findMany({
        where: { companyId, deletedAt: null },
        include: { totals: { select: { valorTotal: true } } },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.marketplaceOrder.findMany({
        where: { companyId },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    ]);

    const activeSales = salesOrders.filter((o) => o.status !== "CANCELED");
    const salesRevenue = round2(
      activeSales.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0),
    );
    const invoicedOrdersCount = activeSales.filter((o) => o.status === "INVOICED").length;
    const openOrdersCount = activeSales.filter((o) => o.status === "OPEN").length;

    const authorizedNfes = nfeDocs.filter((n) =>
      ["AUTORIZADA", "AUTHORIZED"].includes(String(n.status || "").toUpperCase()),
    );
    const nfeRevenue = round2(
      authorizedNfes.reduce((acc, n) => acc + Number(n.totals?.valorTotal || 0), 0),
    );

    const totalRevenue = salesRevenue > 0 ? salesRevenue : nfeRevenue;
    const ordersCount = activeSales.length;
    const averageTicket = ordersCount > 0 ? round2(salesRevenue / ordersCount) : 0;

    const lowStockCount = products.filter(
      (p) => Number(p.stock || 0) <= Number(p.stockMin ?? 5),
    ).length;

    // Aggregate top products from real SalesOrder items
    const productStatsMap = new Map();
    for (const order of activeSales) {
      const items = Array.isArray(order.itemsJson) ? order.itemsJson : [];
      for (const item of items) {
        const key = item.productId || item.code || item.description || "ITEM";
        const current = productStatsMap.get(key) || {
          productId: item.productId || null,
          name: item.description || item.name || "Produto",
          quantitySold: 0,
          revenue: 0,
        };
        current.quantitySold += Number(item.quantity || 0);
        current.revenue = round2(current.revenue + Number(item.total || 0));
        productStatsMap.set(key, current);
      }
    }

    let topProducts = Array.from(productStatsMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);

    if (topProducts.length === 0 && products.length > 0) {
      topProducts = products
        .slice()
        .sort((a, b) => Number(b.price || 0) - Number(a.price || 0))
        .slice(0, 8)
        .map((p) => ({
          productId: p.id,
          code: p.code,
          name: p.name,
          quantitySold: 0,
          revenue: 0,
          stock: Number(p.stock || 0),
          price: Number(p.price || 0),
        }));
    }

    // Channel breakdown
    const channelsMap = new Map();
    for (const order of activeSales) {
      const ch = String(order.channel || "DIRECT").toUpperCase();
      const entry = channelsMap.get(ch) || { channel: ch, ordersCount: 0, revenue: 0 };
      entry.ordersCount += 1;
      entry.revenue = round2(entry.revenue + Number(order.totalAmount || 0));
      channelsMap.set(ch, entry);
    }

    const recentOrders = salesOrders.slice(0, 10).map(serializeSale);

    const payload = {
      kpis: {
        totalRevenue,
        salesRevenue,
        nfeRevenue,
        ordersCount,
        invoicedOrdersCount,
        openOrdersCount,
        averageTicket,
        activeProductsCount: products.length,
        lowStockCount,
        clientsCount,
        marketplaceOrdersCount: marketplaceOrders.length,
        nfeAuthorizedCount: authorizedNfes.length,
      },
      topProducts,
      recentOrders,
      channels: Array.from(channelsMap.values()).sort((a, b) => b.revenue - a.revenue),
    };

    sendSuccess(response, { data: payload, ...payload });
  }),
);

// ============================================================================
// 2. STOCK & MOVEMENTS
// ============================================================================

operationsRouter.get(
  "/stock",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const search = String(request.query.search || "").trim();
    const statusFilter = String(request.query.status || "").trim().toUpperCase();

    const productWhere = { companyId, active: true };
    if (search) {
      productWhere.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { code: { contains: search, mode: "insensitive" } },
        { barcode: { contains: search, mode: "insensitive" } },
      ];
    }

    const [productsRaw, movementsRaw] = await Promise.all([
      prisma.product.findMany({
        where: productWhere,
        orderBy: [{ stock: "asc" }, { name: "asc" }],
        select: {
          id: true,
          code: true,
          name: true,
          unit: true,
          price: true,
          costPrice: true,
          stock: true,
          stockMin: true,
          stockMax: true,
          updatedAt: true,
        },
      }),
      prisma.stockMovement.findMany({
        where: { companyId },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: {
          product: {
            select: { id: true, code: true, name: true, unit: true },
          },
        },
      }),
    ]);

    const mappedProducts = productsRaw.map((p) => {
      const stock = Number(p.stock || 0);
      const stockMin = Number(p.stockMin ?? 5);
      const stockStatus = stock <= 0 ? "OUT" : stock <= stockMin ? "LOW" : "OK";
      return {
        id: p.id,
        code: p.code,
        name: p.name,
        unit: p.unit,
        price: Number(p.price || 0),
        costPrice: p.costPrice != null ? Number(p.costPrice) : null,
        stock,
        stockMin,
        stockMax: p.stockMax != null ? Number(p.stockMax) : null,
        status: stockStatus,
        updatedAt: p.updatedAt,
      };
    });

    const filteredProducts =
      statusFilter && ["OK", "LOW", "OUT"].includes(statusFilter)
        ? mappedProducts.filter((p) => p.status === statusFilter)
        : mappedProducts;

    const summary = {
      totalProducts: mappedProducts.length,
      okCount: mappedProducts.filter((p) => p.status === "OK").length,
      lowCount: mappedProducts.filter((p) => p.status === "LOW").length,
      outCount: mappedProducts.filter((p) => p.status === "OUT").length,
      totalUnits: mappedProducts.reduce((acc, p) => acc + p.stock, 0),
      inventoryValue: round2(
        mappedProducts.reduce((acc, p) => acc + p.stock * (p.costPrice ?? p.price), 0),
      ),
    };

    const movements = movementsRaw.map((m) => ({
      id: m.id,
      productId: m.productId,
      productName: m.product?.name || "",
      productCode: m.product?.code || "",
      unit: m.product?.unit || "UN",
      movementType: m.movementType,
      quantity: Number(m.quantity || 0),
      unitCost: Number(m.unitCost || 0),
      totalCost: Number(m.totalCost || 0),
      previousStock: m.previousStock,
      newStock: m.newStock,
      reason: m.metadata?.reason || null,
      metadata: m.metadata,
      createdAt: m.createdAt,
    }));

    sendSuccess(response, {
      data: filteredProducts,
      products: filteredProducts,
      movements,
      summary,
    });
  }),
);

operationsRouter.post(
  "/stock/movements",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const productId = String(body.productId || "").trim();
    const type = String(body.type || body.movementType || "").trim().toUpperCase();
    const quantity = Number(body.quantity);
    const reason = String(body.reason || "").trim() || "Movimentação manual de estoque";

    if (!productId) {
      throw new AppError("Informe o produto.", "PRODUCT_REQUIRED", 422);
    }
    if (!["IN", "OUT", "ADJUSTMENT"].includes(type)) {
      throw new AppError("Tipo de movimentação inválido. Use IN, OUT ou ADJUSTMENT.", "INVALID_MOVEMENT_TYPE", 422);
    }
    if (!Number.isFinite(quantity) || (type === "ADJUSTMENT" ? quantity < 0 : quantity <= 0)) {
      throw new AppError("Quantidade inválida para movimentação.", "INVALID_QUANTITY", 422);
    }

    const product = await prisma.product.findFirst({
      where: { id: productId, companyId },
    });
    if (!product) {
      throw new AppError("Produto não encontrado.", "PRODUCT_NOT_FOUND", 404);
    }

    const previousStock = Number(product.stock || 0);
    const qtyInt = Math.round(quantity);
    let newStock = previousStock;

    if (type === "IN") {
      newStock = previousStock + qtyInt;
    } else if (type === "OUT") {
      newStock = Math.max(0, previousStock - qtyInt);
    } else {
      newStock = Math.max(0, qtyInt);
    }

    const unitCost =
      body.unitCost !== undefined && body.unitCost !== null && body.unitCost !== ""
        ? round2(body.unitCost)
        : Number(product.costPrice ?? product.price ?? 0);
    const totalCost = round2(Math.abs(newStock - previousStock) * unitCost);

    const result = await prisma.$transaction(async (tx) => {
      const updatedProduct = await tx.product.update({
        where: { id: product.id },
        data: { stock: newStock },
      });

      const movement = await tx.stockMovement.create({
        data: {
          companyId,
          productId: product.id,
          movementType: type,
          quantity: qtyInt,
          unitCost,
          totalCost,
          previousStock,
          newStock,
          metadata: {
            reason,
            actorUserId: request.user?.id || null,
          },
        },
      });

      return { updatedProduct, movement };
    });

    let alert = null;
    const stockMin = Number(product.stockMin ?? 5);
    if (newStock <= stockMin) {
      alert = await createAlertIfNotDuplicateToday(companyId, {
        type: "estoque_minimo",
        severity: newStock <= 0 ? "high" : "medium",
        title: `Estoque baixo: ${product.name}`,
        message: `O produto ${product.name} (${product.code}) ficou com saldo ${newStock} ${product.unit} (mínimo configurado: ${stockMin}).`,
      });
    }

    await writeAudit({
      request,
      action: "stock.movement.created",
      companyId,
      entityType: "StockMovement",
      entityId: result.movement.id,
      metadata: { productId: product.id, type, quantity: qtyInt, previousStock, newStock, reason },
    });

    sendSuccess(
      response,
      {
        data: {
          ...result.movement,
          quantity: Number(result.movement.quantity),
          unitCost: Number(result.movement.unitCost),
          totalCost: Number(result.movement.totalCost),
        },
        product: {
          id: result.updatedProduct.id,
          code: result.updatedProduct.code,
          name: result.updatedProduct.name,
          stock: result.updatedProduct.stock,
          stockMin,
        },
        alert,
        message: "Movimentação de estoque registrada com sucesso.",
      },
      201,
    );
  }),
);

// ============================================================================
// 3. PURCHASE ORDERS
// ============================================================================

operationsRouter.get(
  "/purchases",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const status = String(request.query.status || "").trim().toUpperCase();
    const search = String(request.query.search || "").trim();

    const where = { companyId };
    if (status && status !== "ALL" && status !== "TODOS") {
      where.status = status;
    }
    if (search) {
      where.OR = [
        { number: { contains: search, mode: "insensitive" } },
        { supplierName: { contains: search, mode: "insensitive" } },
        { supplierCnpj: { contains: search, mode: "insensitive" } },
      ];
    }

    const [orders, allOrders] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.purchaseOrder.findMany({
        where: { companyId },
        select: { status: true, totalAmount: true },
      }),
    ]);

    const summary = {
      total: allOrders.length,
      openCount: allOrders.filter((o) => o.status === "OPEN").length,
      receivedCount: allOrders.filter((o) => o.status === "RECEIVED").length,
      totalAmount: round2(allOrders.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0)),
    };

    const items = orders.map(serializePurchase);
    sendSuccess(response, { data: items, items, summary });
  }),
);

operationsRouter.post(
  "/purchases",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const supplierName = String(body.supplierName || "").trim();
    if (!supplierName) {
      throw new AppError("Informe o nome do fornecedor.", "SUPPLIER_NAME_REQUIRED", 422);
    }

    const items = normalizeItems(body.items);
    const totalAmount = round2(items.reduce((acc, item) => acc + item.total, 0));

    let dueDate = null;
    if (body.dueDate) {
      dueDate = new Date(body.dueDate);
      if (Number.isNaN(dueDate.getTime())) {
        throw new AppError("Data de vencimento inválida.", "INVALID_DUE_DATE", 422);
      }
    }

    const count = await prisma.purchaseOrder.count({ where: { companyId } });
    const number = `PC-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`;

    const created = await prisma.purchaseOrder.create({
      data: {
        companyId,
        number,
        supplierId: body.supplierId || null,
        supplierName: supplierName.slice(0, 255),
        supplierCnpj: body.supplierCnpj
          ? String(body.supplierCnpj).replace(/\D/g, "").slice(0, 20)
          : null,
        itemsJson: items,
        totalAmount,
        dueDate,
        status: "OPEN",
        notes: body.notes ? String(body.notes).trim() : null,
      },
    });

    await writeAudit({
      request,
      action: "purchase_order.created",
      companyId,
      entityType: "PurchaseOrder",
      entityId: created.id,
      metadata: { number: created.number, supplierName, totalAmount },
    });

    const serialized = serializePurchase(created);
    sendSuccess(
      response,
      {
        data: serialized,
        purchase: serialized,
        message: `Pedido de compra ${created.number} criado com sucesso.`,
      },
      201,
    );
  }),
);

operationsRouter.post(
  "/purchases/:id/receive",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const order = await prisma.purchaseOrder.findFirst({
      where: { id: request.params.id, companyId },
    });
    if (!order) {
      throw new AppError("Pedido de compra não encontrado.", "PURCHASE_ORDER_NOT_FOUND", 404);
    }

    // Idempotent check
    if (order.status === "RECEIVED" && order.payableId) {
      const existingPayable = await prisma.payable.findFirst({
        where: { id: order.payableId, companyId },
      });
      const serialized = serializePurchase(order);
      sendSuccess(response, {
        data: serialized,
        purchase: serialized,
        payable: existingPayable
          ? { ...existingPayable, amount: Number(existingPayable.amount || 0) }
          : null,
        idempotent: true,
        message: "Pedido de compra já havia sido recebido.",
      });
      return;
    }

    const dueDate = order.dueDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const items = Array.isArray(order.itemsJson) ? order.itemsJson : [];

    const result = await prisma.$transaction(async (tx) => {
      const payable = await tx.payable.create({
        data: {
          companyId,
          supplierId: order.supplierId || null,
          supplierName: order.supplierName,
          supplierCnpj: order.supplierCnpj ? order.supplierCnpj.slice(0, 14) : null,
          description: `Pedido de Compra ${order.number} - ${order.supplierName}`.slice(0, 255),
          category: "Fornecedor",
          dueDate,
          amount: order.totalAmount,
          status: "OPEN",
          source: "PURCHASE",
          notes: order.notes || null,
        },
      });

      let stockMovementsCount = 0;
      for (const item of items) {
        if (!item.productId) continue;
        const product = await tx.product.findFirst({
          where: { id: item.productId, companyId },
        });
        if (!product) continue;

        const qtyInt = Math.max(1, Math.round(Number(item.quantity || 0)));
        const previousStock = Number(product.stock || 0);
        const newStock = previousStock + qtyInt;
        const unitCost = round2(item.unitPrice || product.costPrice || 0);

        await tx.product.update({
          where: { id: product.id },
          data: { stock: newStock, ...(unitCost > 0 ? { costPrice: unitCost } : {}) },
        });

        await tx.stockMovement.create({
          data: {
            companyId,
            productId: product.id,
            movementType: "PURCHASE_IN",
            quantity: qtyInt,
            unitCost,
            totalCost: round2(qtyInt * unitCost),
            previousStock,
            newStock,
            metadata: {
              purchaseOrderId: order.id,
              purchaseOrderNumber: order.number,
              reason: `Recebimento ${order.number}`,
            },
          },
        });
        stockMovementsCount += 1;
      }

      const updatedOrder = await tx.purchaseOrder.update({
        where: { id: order.id },
        data: {
          status: "RECEIVED",
          payableId: payable.id,
          receivedAt: new Date(),
        },
      });

      return { updatedOrder, payable, stockMovementsCount };
    });

    await writeAudit({
      request,
      action: "purchase_order.received",
      companyId,
      entityType: "PurchaseOrder",
      entityId: order.id,
      metadata: {
        number: order.number,
        payableId: result.payable.id,
        stockMovementsCount: result.stockMovementsCount,
      },
    });

    const serialized = serializePurchase(result.updatedOrder);
    sendSuccess(response, {
      data: serialized,
      purchase: serialized,
      payable: { ...result.payable, amount: Number(result.payable.amount || 0) },
      stockMovementsCount: result.stockMovementsCount,
      message: `Recebimento do pedido ${order.number} confirmado.`,
    });
  }),
);

// ============================================================================
// 4. SALES ORDERS
// ============================================================================

operationsRouter.get(
  "/sales",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const status = String(request.query.status || "").trim().toUpperCase();
    const channel = String(request.query.channel || "").trim().toUpperCase();
    const search = String(request.query.search || "").trim();

    const where = { companyId };
    if (status && status !== "ALL" && status !== "TODOS") {
      where.status = status;
    }
    if (channel && channel !== "ALL" && channel !== "TODOS") {
      where.channel = channel;
    }
    if (search) {
      where.OR = [
        { number: { contains: search, mode: "insensitive" } },
        { clientName: { contains: search, mode: "insensitive" } },
        { clientDoc: { contains: search, mode: "insensitive" } },
      ];
    }

    const [orders, allOrders] = await Promise.all([
      prisma.salesOrder.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.salesOrder.findMany({
        where: { companyId },
        select: { status: true, totalAmount: true },
      }),
    ]);

    const summary = {
      total: allOrders.length,
      openCount: allOrders.filter((o) => o.status === "OPEN").length,
      invoicedCount: allOrders.filter((o) => o.status === "INVOICED").length,
      totalAmount: round2(
        allOrders
          .filter((o) => o.status !== "CANCELED")
          .reduce((acc, o) => acc + Number(o.totalAmount || 0), 0),
      ),
    };

    const items = orders.map(serializeSale);
    sendSuccess(response, { data: items, items, summary });
  }),
);

operationsRouter.post(
  "/sales",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const clientName = String(body.clientName || "").trim();
    if (!clientName) {
      throw new AppError("Informe o nome do cliente.", "CLIENT_NAME_REQUIRED", 422);
    }

    const items = normalizeItems(body.items);
    const subtotal = round2(items.reduce((acc, item) => acc + item.total, 0));
    const discount = Math.max(0, round2(body.discount || 0));
    const totalAmount = round2(Math.max(0, subtotal - discount));
    const paymentMethod = String(body.paymentMethod || "BOLETO").trim().toUpperCase().slice(0, 40);
    const channel = String(body.channel || "DIRECT").trim().toUpperCase().slice(0, 40);

    let dueDate = null;
    if (body.dueDate) {
      dueDate = new Date(body.dueDate);
      if (Number.isNaN(dueDate.getTime())) {
        throw new AppError("Data de vencimento inválida.", "INVALID_DUE_DATE", 422);
      }
    }

    const count = await prisma.salesOrder.count({ where: { companyId } });
    const number = `PV-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`;

    const created = await prisma.salesOrder.create({
      data: {
        companyId,
        number,
        channel,
        clientId: body.clientId || null,
        clientName: clientName.slice(0, 255),
        clientDoc: body.clientDoc ? String(body.clientDoc).replace(/\D/g, "").slice(0, 20) : null,
        sellerUserId: request.user?.id || null,
        itemsJson: items,
        subtotal,
        discount,
        totalAmount,
        paymentMethod,
        dueDate,
        status: "OPEN",
        notes: body.notes ? String(body.notes).trim() : null,
      },
    });

    await writeAudit({
      request,
      action: "sales_order.created",
      companyId,
      entityType: "SalesOrder",
      entityId: created.id,
      metadata: { number: created.number, clientName, totalAmount, paymentMethod },
    });

    const serialized = serializeSale(created);
    sendSuccess(
      response,
      {
        data: serialized,
        sale: serialized,
        message: `Pedido de venda ${created.number} criado com sucesso.`,
      },
      201,
    );
  }),
);

operationsRouter.post(
  "/sales/:id/invoice",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const order = await prisma.salesOrder.findFirst({
      where: { id: request.params.id, companyId },
    });
    if (!order) {
      throw new AppError("Pedido de venda não encontrado.", "SALES_ORDER_NOT_FOUND", 404);
    }

    // Idempotent check
    if (order.status === "INVOICED" && order.receivableId) {
      const [existingReceivable, existingBoleto] = await Promise.all([
        prisma.receivable.findFirst({ where: { id: order.receivableId, companyId } }),
        order.boletoId
          ? prisma.boleto.findFirst({ where: { id: order.boletoId, companyId } })
          : Promise.resolve(null),
      ]);
      const serialized = serializeSale(order);
      sendSuccess(response, {
        data: serialized,
        sale: serialized,
        receivable: existingReceivable
          ? {
              ...existingReceivable,
              amount: Number(existingReceivable.amount || 0),
              paidAmount: Number(existingReceivable.paidAmount || 0),
            }
          : null,
        boleto: existingBoleto,
        idempotent: true,
        message: "Pedido de venda já havia sido faturado.",
      });
      return;
    }

    const paymentMethod = String(order.paymentMethod || "BOLETO").toUpperCase();
    const isInstant = INSTANT_PAYMENT_METHODS.has(paymentMethod);
    const now = new Date();
    const dueDate = order.dueDate || (isInstant ? now : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));
    const items = Array.isArray(order.itemsJson) ? order.itemsJson : [];
    const lowStockProducts = [];

    const txResult = await prisma.$transaction(async (tx) => {
      const receivable = await tx.receivable.create({
        data: {
          companyId,
          orderId: order.number,
          clientId: order.clientId || null,
          clientName: order.clientName,
          description: `Pedido de Venda ${order.number} - ${order.clientName}`.slice(0, 255),
          amount: order.totalAmount,
          paidAmount: isInstant ? order.totalAmount : 0,
          dueDate,
          status: isInstant ? "SETTLED" : "OPEN",
          source: "SALES_ORDER",
          paymentMethod,
          settledAt: isInstant ? now : null,
          settlementMethod: isInstant ? paymentMethod : null,
        },
      });

      let stockDeducted = order.stockDeducted;
      if (!stockDeducted) {
        for (const item of items) {
          if (!item.productId) continue;
          const product = await tx.product.findFirst({
            where: { id: item.productId, companyId },
          });
          if (!product) continue;

          const qtyInt = Math.max(1, Math.round(Number(item.quantity || 0)));
          const previousStock = Number(product.stock || 0);
          const newStock = Math.max(0, previousStock - qtyInt);
          const unitCost = round2(product.costPrice ?? item.unitPrice ?? 0);

          await tx.product.update({
            where: { id: product.id },
            data: { stock: newStock },
          });

          await tx.stockMovement.create({
            data: {
              companyId,
              productId: product.id,
              movementType: "SALE_OUT",
              quantity: qtyInt,
              unitCost,
              totalCost: round2(qtyInt * unitCost),
              previousStock,
              newStock,
              metadata: {
                salesOrderId: order.id,
                salesOrderNumber: order.number,
                reason: `Faturamento ${order.number}`,
              },
            },
          });

          const stockMin = Number(product.stockMin ?? 5);
          if (newStock <= stockMin) {
            lowStockProducts.push({ product, newStock, stockMin });
          }
        }
        stockDeducted = true;
      }

      const updatedOrder = await tx.salesOrder.update({
        where: { id: order.id },
        data: {
          status: "INVOICED",
          receivableId: receivable.id,
          stockDeducted,
        },
      });

      return { updatedOrder, receivable };
    });

    for (const item of lowStockProducts) {
      await createAlertIfNotDuplicateToday(companyId, {
        type: "estoque_minimo",
        severity: item.newStock <= 0 ? "high" : "medium",
        title: `Estoque baixo: ${item.product.name}`,
        message: `Após faturamento do pedido ${order.number}, o produto ${item.product.name} (${item.product.code}) ficou com saldo ${item.newStock} ${item.product.unit} (mínimo: ${item.stockMin}).`,
      });
    }

    let boleto = null;
    let finalOrder = txResult.updatedOrder;

    if (Boolean(body.generateBoleto) && !isInstant && txResult.receivable.status === "OPEN") {
      const boletoResult = await issueBoletos(
        companyId,
        {
          receivableId: txResult.receivable.id,
          orderId: order.number,
          clientId: order.clientId || undefined,
          clientName: order.clientName,
          clientDocument: order.clientDoc || undefined,
          amount: Number(order.totalAmount),
          dueDate,
          installments: 1,
        },
        request.user,
      );
      boleto = boletoResult.boleto || null;
      if (boleto?.id) {
        finalOrder = await prisma.salesOrder.update({
          where: { id: order.id },
          data: { boletoId: boleto.id },
        });
      }
    }

    await writeAudit({
      request,
      action: "sales_order.invoiced",
      companyId,
      entityType: "SalesOrder",
      entityId: order.id,
      metadata: {
        number: order.number,
        receivableId: txResult.receivable.id,
        receivableStatus: txResult.receivable.status,
        boletoId: boleto?.id || null,
      },
    });

    const serialized = serializeSale(finalOrder);
    sendSuccess(response, {
      data: serialized,
      sale: serialized,
      receivable: {
        ...txResult.receivable,
        amount: Number(txResult.receivable.amount || 0),
        paidAmount: Number(txResult.receivable.paidAmount || 0),
      },
      boleto,
      message: `Pedido ${order.number} faturado com sucesso.`,
    });
  }),
);

// ============================================================================
// 5. AUTOMATION RULES
// ============================================================================

operationsRouter.get(
  "/automation/rules",
  asyncHandler(async (request, response) => {
    const rules = await ensureDefaultAutomationRules(request.company.id);
    sendSuccess(response, { data: rules, rules });
  }),
);

operationsRouter.put(
  "/automation/rules",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};
    const incoming = Array.isArray(body.rules) ? body.rules : body.ruleType ? [body] : [];

    if (incoming.length === 0) {
      throw new AppError("Informe ao menos uma regra para atualizar.", "RULES_REQUIRED", 422);
    }

    for (const rule of incoming) {
      const ruleType = String(rule.ruleType || "").trim().toUpperCase();
      if (!["LOW_STOCK", "OVERDUE_BOLETO", "CERT_EXPIRING", "DEFAULTING_CLIENT"].includes(ruleType)) {
        throw new AppError(`Tipo de regra inválido: ${ruleType}`, "INVALID_RULE_TYPE", 422);
      }

      const defaultDef = DEFAULT_AUTOMATION_RULES.find((d) => d.ruleType === ruleType);
      const thresholdNumber =
        rule.thresholdNumber !== undefined && rule.thresholdNumber !== null && rule.thresholdNumber !== ""
          ? Math.max(0, Math.round(Number(rule.thresholdNumber)))
          : defaultDef.thresholdNumber;

      await prisma.automationRule.upsert({
        where: { companyId_ruleType: { companyId, ruleType } },
        create: {
          companyId,
          ruleType,
          name: rule.name ? String(rule.name).trim().slice(0, 140) : defaultDef.name,
          enabled: rule.enabled !== undefined ? Boolean(rule.enabled) : true,
          thresholdNumber,
          channel: rule.channel ? String(rule.channel).trim().slice(0, 40) : "INTERNAL_ALERT",
        },
        update: {
          ...(rule.name ? { name: String(rule.name).trim().slice(0, 140) } : {}),
          ...(rule.enabled !== undefined ? { enabled: Boolean(rule.enabled) } : {}),
          thresholdNumber,
          ...(rule.channel ? { channel: String(rule.channel).trim().slice(0, 40) } : {}),
        },
      });
    }

    const rules = await ensureDefaultAutomationRules(companyId);
    await writeAudit({
      request,
      action: "automation.rules.updated",
      companyId,
      entityType: "AutomationRule",
      metadata: { updatedCount: incoming.length },
    });

    sendSuccess(response, {
      data: rules,
      rules,
      message: "Regras de automação atualizadas com sucesso.",
    });
  }),
);

operationsRouter.post(
  "/automation/run",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const rules = await ensureDefaultAutomationRules(companyId);
    const now = new Date();
    const details = [];
    let totalAlertsCreated = 0;

    for (const rule of rules) {
      if (!rule.enabled) {
        details.push({ ruleType: rule.ruleType, skipped: true, alertsCreated: 0 });
        continue;
      }

      let createdForRule = 0;
      const threshold = Number(rule.thresholdNumber ?? 5);

      if (rule.ruleType === "LOW_STOCK") {
        const products = await prisma.product.findMany({
          where: { companyId, active: true },
          select: { id: true, code: true, name: true, stock: true, stockMin: true, unit: true },
        });
        const lowProducts = products.filter(
          (p) => Number(p.stock || 0) <= Number(p.stockMin ?? threshold),
        );
        for (const p of lowProducts.slice(0, 20)) {
          const created = await createAlertIfNotDuplicateToday(companyId, {
            type: "estoque_minimo",
            severity: Number(p.stock || 0) <= 0 ? "high" : "medium",
            title: `Estoque baixo: ${p.name}`,
            message: `Produto ${p.name} (${p.code}) com saldo ${p.stock} ${p.unit} (limite: ${p.stockMin ?? threshold}).`,
          });
          if (created) createdForRule += 1;
        }
      } else if (rule.ruleType === "OVERDUE_BOLETO") {
        const cutoff = new Date(now.getTime() - threshold * 24 * 60 * 60 * 1000);
        const overdueBoletos = await prisma.boleto.findMany({
          where: {
            companyId,
            status: { notIn: ["PAGO", "LIQUIDADO", "CANCELADO", "BAIXADO"] },
            dueDate: { lt: cutoff },
          },
          take: 20,
        });
        for (const b of overdueBoletos) {
          const created = await createAlertIfNotDuplicateToday(companyId, {
            type: "boleto_vencido",
            severity: "high",
            title: `Boleto vencido: ${b.clientName}`,
            message: `Boleto de R$ ${Number(b.amount || 0).toFixed(2)} (${b.clientName}) venceu em ${new Date(b.dueDate).toLocaleDateString("pt-BR")}.`,
          });
          if (created) createdForRule += 1;
        }
      } else if (rule.ruleType === "CERT_EXPIRING") {
        const limitDate = new Date(now.getTime() + threshold * 24 * 60 * 60 * 1000);
        const cert = await prisma.digitalCertificate.findFirst({
          where: { companyId, status: "active" },
          orderBy: { createdAt: "desc" },
          select: { id: true, validUntil: true, issuer: true },
        });
        if (cert?.validUntil && new Date(cert.validUntil) <= limitDate) {
          const daysLeft = Math.ceil((new Date(cert.validUntil).getTime() - now.getTime()) / 86_400_000);
          const created = await createAlertIfNotDuplicateToday(companyId, {
            type: "certificado_expirando",
            severity: "high",
            title: daysLeft < 0 ? "Certificado digital A1 vencido" : "Certificado digital A1 próximo do vencimento",
            message:
              daysLeft < 0
                ? `O certificado digital A1 venceu em ${new Date(cert.validUntil).toLocaleDateString("pt-BR")}.`
                : `O certificado digital A1 vence em ${daysLeft} dia(s) (${new Date(cert.validUntil).toLocaleDateString("pt-BR")}).`,
          });
          if (created) createdForRule += 1;
        }
      } else if (rule.ruleType === "DEFAULTING_CLIENT") {
        const cutoff = new Date(now.getTime() - threshold * 24 * 60 * 60 * 1000);
        const overdueReceivables = await prisma.receivable.findMany({
          where: {
            companyId,
            status: { in: ["OPEN", "PARTIAL"] },
            dueDate: { lt: cutoff },
          },
          take: 50,
        });
        const byClient = new Map();
        for (const rec of overdueReceivables) {
          const cur = byClient.get(rec.clientName) || { count: 0, total: 0 };
          cur.count += 1;
          cur.total = round2(cur.total + Math.max(0, Number(rec.amount || 0) - Number(rec.paidAmount || 0)));
          byClient.set(rec.clientName, cur);
        }
        for (const [clientName, info] of byClient.entries()) {
          const created = await createAlertIfNotDuplicateToday(companyId, {
            type: "cliente_inadimplente",
            severity: "high",
            title: `Cliente inadimplente: ${clientName}`,
            message: `${clientName} possui ${info.count} título(s) vencido(s) há mais de ${threshold} dia(s), totalizando R$ ${info.total.toFixed(2)}.`,
          });
          if (created) createdForRule += 1;
        }
      }

      await prisma.automationRule.update({
        where: { id: rule.id },
        data: {
          lastRunAt: now,
          lastAlertsCount: createdForRule,
        },
      });

      totalAlertsCreated += createdForRule;
      details.push({ ruleType: rule.ruleType, skipped: false, alertsCreated: createdForRule });
    }

    const updatedRules = await ensureDefaultAutomationRules(companyId);

    await writeAudit({
      request,
      action: "automation.rules.executed",
      companyId,
      entityType: "AutomationRule",
      metadata: { totalAlertsCreated, details },
    });

    sendSuccess(response, {
      data: {
        executedRules: details.filter((d) => !d.skipped).length,
        totalAlertsCreated,
        details,
        rules: updatedRules,
      },
      executedRules: details.filter((d) => !d.skipped).length,
      totalAlertsCreated,
      details,
      rules: updatedRules,
      message: `Automação executada: ${totalAlertsCreated} alerta(s) gerado(s).`,
    });
  }),
);
