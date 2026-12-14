import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import { marketplacesFabricaRouter } from "../fabrica/marketplaces-fabrica.routes.js";

export const marketplacesRouter = Router({ mergeParams: true });
marketplacesRouter.use(marketplacesFabricaRouter);

function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

const MARKETPLACE_PROVIDERS = Object.freeze([
  {
    provider: "MERCADO_LIVRE",
    label: "Mercado Livre",
    shortLabel: "ML",
    slug: "mercado-livre",
    prefix: "MLB",
    comingSoon: false,
    ugcReady: false,
    orangeCartReady: false,
    checkOAuthEnv: () => Boolean(process.env.ML_CLIENT_ID && process.env.ML_CLIENT_SECRET),
  },
  {
    provider: "SHOPEE",
    label: "Shopee",
    shortLabel: "Shopee",
    slug: "shopee",
    prefix: "SHP",
    comingSoon: false,
    ugcReady: false,
    orangeCartReady: false,
    checkOAuthEnv: () => Boolean(process.env.SHOPEE_PARTNER_ID && process.env.SHOPEE_PARTNER_KEY),
  },
  {
    provider: "AMAZON",
    label: "Amazon",
    shortLabel: "Amazon",
    slug: "amazon",
    prefix: "AMZ",
    comingSoon: false,
    ugcReady: false,
    orangeCartReady: false,
    checkOAuthEnv: () => Boolean(process.env.AMAZON_CLIENT_ID),
  },
  {
    provider: "MAGALU",
    label: "Magalu",
    shortLabel: "Magalu",
    slug: "magalu",
    prefix: "MGL",
    comingSoon: false,
    ugcReady: false,
    orangeCartReady: false,
    checkOAuthEnv: () => Boolean(process.env.MAGALU_CLIENT_ID),
  },
  {
    provider: "SHEIN",
    label: "Shein",
    shortLabel: "Shein",
    slug: "shein",
    prefix: "SHN",
    comingSoon: false,
    ugcReady: false,
    orangeCartReady: false,
    checkOAuthEnv: () => Boolean(process.env.SHEIN_CLIENT_ID),
  },
  {
    provider: "TIKTOK_SHOP",
    label: "TikTok Shop",
    shortLabel: "TikTok Shop",
    slug: "tiktok-shop",
    prefix: "TTS",
    comingSoon: false,
    ugcReady: true,
    orangeCartReady: true,
    checkOAuthEnv: () => Boolean(process.env.TIKTOK_SHOP_APP_KEY),
  },
]);

const PROVIDER_META_MAP = new Map(MARKETPLACE_PROVIDERS.map((p) => [p.provider, p]));

function getOAuthStatus() {
  return {
    hasMlOAuth: Boolean(process.env.ML_CLIENT_ID && process.env.ML_CLIENT_SECRET),
    hasShopeeOAuth: Boolean(process.env.SHOPEE_PARTNER_ID && process.env.SHOPEE_PARTNER_KEY),
    hasAmazonOAuth: Boolean(process.env.AMAZON_CLIENT_ID),
    hasMagaluOAuth: Boolean(process.env.MAGALU_CLIENT_ID),
    hasSheinOAuth: Boolean(process.env.SHEIN_CLIENT_ID),
    hasTiktokShopOAuth: Boolean(process.env.TIKTOK_SHOP_APP_KEY),
  };
}

function getMarketplaceCatalog() {
  return MARKETPLACE_PROVIDERS.map((item) => {
    const hasOAuthEnv = item.checkOAuthEnv();
    return {
      provider: item.provider,
      label: item.label,
      slug: item.slug,
      comingSoon: item.comingSoon,
      hasOAuthEnv,
      mode: hasOAuthEnv ? "OAUTH" : "DEMO",
      ugcReady: item.ugcReady,
      orangeCartReady: item.orangeCartReady,
    };
  });
}

function getProviderMeta(provider) {
  return PROVIDER_META_MAP.get(provider) || MARKETPLACE_PROVIDERS[0];
}

function normalizeProvider(raw) {
  const value = String(raw || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (value === "ML" || value === "MERCADOLIVRE" || value === "MERCADO_LIVRE") {
    return "MERCADO_LIVRE";
  }
  if (value === "SHOPEE" || value === "SHP") {
    return "SHOPEE";
  }
  if (value === "AMAZON" || value === "AMZ") {
    return "AMAZON";
  }
  if (value === "MAGALU" || value === "MAGAZINE_LUIZA" || value === "MAGAZINELUIZA" || value === "MGL") {
    return "MAGALU";
  }
  if (value === "SHEIN" || value === "SHN") {
    return "SHEIN";
  }
  if (value === "TIKTOK_SHOP" || value === "TIKTOKSHOP" || value === "TIKTOK" || value === "TTS") {
    return "TIKTOK_SHOP";
  }
  throw new AppError(
    "Provedor de marketplace inválido. Use MERCADO_LIVRE, SHOPEE, AMAZON, MAGALU, SHEIN ou TIKTOK_SHOP.",
    "INVALID_MARKETPLACE_PROVIDER",
    422,
  );
}

function serializeOrder(order) {
  if (!order) return null;
  return {
    ...order,
    totalAmount: Number(order.totalAmount || 0),
    items: Array.isArray(order.itemsJson) ? order.itemsJson : [],
  };
}

async function createMarketplaceOrderGraph(tx, { companyId, provider, externalOrderId, buyerName, buyerDoc, items, totalAmount, paid = false }) {
  const salesCount = await tx.salesOrder.count({ where: { companyId } });
  const number = `PV-${new Date().getFullYear()}-${String(salesCount + 1).padStart(4, "0")}`;
  const now = new Date();
  const dueDate = paid ? now : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const receivable = await tx.receivable.create({
    data: {
      companyId,
      orderId: number,
      clientName: buyerName.slice(0, 255),
      description: `Marketplace ${provider} #${externalOrderId} - ${buyerName}`.slice(0, 255),
      amount: totalAmount,
      paidAmount: paid ? totalAmount : 0,
      dueDate,
      status: paid ? "SETTLED" : "OPEN",
      source: `MARKETPLACE_${provider}`.slice(0, 40),
      paymentMethod: "MARKETPLACE",
      settledAt: paid ? now : null,
      settlementMethod: paid ? provider : null,
      settledViaWebhook: paid,
    },
  });

  const salesOrder = await tx.salesOrder.create({
    data: {
      companyId,
      number,
      channel: provider,
      externalId: externalOrderId,
      clientName: buyerName.slice(0, 255),
      clientDoc: buyerDoc ? String(buyerDoc).replace(/\D/g, "").slice(0, 20) : null,
      itemsJson: items,
      subtotal: totalAmount,
      discount: 0,
      totalAmount,
      paymentMethod: "MARKETPLACE",
      dueDate,
      status: "INVOICED",
      receivableId: receivable.id,
      stockDeducted: false,
      notes: `Importado automaticamente de ${provider} (${externalOrderId})`,
    },
  });

  const marketplaceOrder = await tx.marketplaceOrder.create({
    data: {
      companyId,
      provider,
      externalOrderId,
      buyerName: buyerName.slice(0, 255),
      buyerDoc: buyerDoc ? String(buyerDoc).replace(/\D/g, "").slice(0, 20) : null,
      totalAmount,
      itemsJson: items,
      status: paid ? "PAID" : "IMPORTED",
      salesOrderId: salesOrder.id,
      receivableId: receivable.id,
    },
  });

  return { marketplaceOrder, salesOrder, receivable };
}

marketplacesRouter.get(
  "/accounts",
  asyncHandler(async (request, response) => {
    const accounts = await prisma.marketplaceAccount.findMany({
      where: { companyId: request.company.id },
      orderBy: { createdAt: "asc" },
    });
    const oauth = getOAuthStatus();
    const catalog = getMarketplaceCatalog();
    sendSuccess(response, {
      data: accounts,
      accounts,
      catalog,
      ...oauth,
    });
  }),
);

marketplacesRouter.post(
  "/accounts/connect",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};
    const provider = normalizeProvider(body.provider);
    const meta = getProviderMeta(provider);
    const oauth = getOAuthStatus();
    const isOAuth = meta.checkOAuthEnv();
    const mode = isOAuth ? "OAUTH" : "DEMO";

    const defaultShopName = `${request.company.tradeName || request.company.legalName} (${meta.shortLabel})`;
    const shopName = String(body.shopName || defaultShopName).trim().slice(0, 160);
    const sellerId = body.sellerId
      ? String(body.sellerId).trim().slice(0, 80)
      : `${meta.prefix}-${companyId.slice(0, 8).toUpperCase()}`;

    const account = await prisma.$transaction(async (tx) => {
      const upserted = await tx.marketplaceAccount.upsert({
        where: { companyId_provider: { companyId, provider } },
        create: {
          companyId,
          provider,
          mode,
          shopName,
          sellerId,
          status: "CONNECTED",
        },
        update: {
          mode,
          shopName,
          sellerId,
          status: "CONNECTED",
        },
      });

      await tx.marketplaceSyncLog.create({
        data: {
          companyId,
          provider,
          syncType: "CONNECT",
          status: "SUCCESS",
          itemsAffected: 0,
          message: `Conta ${shopName} conectada em modo ${mode}.`,
        },
      });

      return upserted;
    });

    await writeAudit({
      request,
      action: "marketplace.connected",
      companyId,
      entityType: "MarketplaceAccount",
      entityId: account.id,
      metadata: { provider, mode, shopName },
    });

    sendSuccess(
      response,
      {
        data: account,
        account,
        ...oauth,
        message: `Conta ${provider} conectada com sucesso (${mode}).`,
      },
      201,
    );
  }),
);

marketplacesRouter.delete(
  "/accounts/:id",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const account = await prisma.marketplaceAccount.findFirst({
      where: { id: request.params.id, companyId },
    });
    if (!account) {
      throw new AppError("Conta de marketplace não encontrada.", "MARKETPLACE_ACCOUNT_NOT_FOUND", 404);
    }

    await prisma.$transaction(async (tx) => {
      await tx.marketplaceAccount.delete({ where: { id: account.id } });
      await tx.marketplaceSyncLog.create({
        data: {
          companyId,
          provider: account.provider,
          syncType: "DISCONNECT",
          status: "SUCCESS",
          itemsAffected: 0,
          message: `Conta ${account.shopName} desconectada.`,
        },
      });
    });

    await writeAudit({
      request,
      action: "marketplace.disconnected",
      companyId,
      entityType: "MarketplaceAccount",
      entityId: account.id,
      metadata: { provider: account.provider, shopName: account.shopName },
    });

    sendSuccess(response, {
      data: { id: account.id, provider: account.provider },
      message: "Conta de marketplace desconectada com sucesso.",
    });
  }),
);

marketplacesRouter.get(
  "/orders",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const where = { companyId };
    if (request.query.provider && request.query.provider !== "ALL") {
      where.provider = normalizeProvider(request.query.provider);
    }
    if (request.query.status && request.query.status !== "ALL") {
      where.status = String(request.query.status).trim().toUpperCase();
    }

    const orders = await prisma.marketplaceOrder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    const items = orders.map(serializeOrder);
    sendSuccess(response, { data: items, orders: items, items });
  }),
);

marketplacesRouter.get(
  "/sync-logs",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const where = { companyId };
    if (request.query.provider && request.query.provider !== "ALL") {
      where.provider = normalizeProvider(request.query.provider);
    }

    const logs = await prisma.marketplaceSyncLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    sendSuccess(response, { data: logs, logs });
  }),
);

marketplacesRouter.post(
  "/sync",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const accountWhere = { companyId, status: "CONNECTED" };
    if (body.provider) {
      accountWhere.provider = normalizeProvider(body.provider);
    }

    const accounts = await prisma.marketplaceAccount.findMany({ where: accountWhere });
    if (accounts.length === 0) {
      throw new AppError(
        "Nenhuma conta de marketplace conectada para sincronizar.",
        "NO_MARKETPLACE_CONNECTED",
        404,
      );
    }

    const products = await prisma.product.findMany({
      where: { companyId, active: true },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: { id: true, code: true, name: true, price: true, stock: true },
    });

    const results = [];
    for (const account of accounts) {
      const sampleProduct = products[0] || null;
      const unitPrice = sampleProduct && Number(sampleProduct.price) > 0 ? Number(sampleProduct.price) : 149.9;
      const items = [
        {
          productId: sampleProduct?.id || null,
          code: sampleProduct?.code || `${account.provider}-SKU`,
          description: sampleProduct?.name || `Pedido Sincronizado ${account.provider}`,
          quantity: 1,
          unitPrice: round2(unitPrice),
          total: round2(unitPrice),
        },
      ];
      const totalAmount = round2(unitPrice);
      const meta = getProviderMeta(account.provider);
      const externalOrderId = `${meta.prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const buyerName = `Comprador ${meta.label} #${externalOrderId.slice(-4)}`;

      const synced = await prisma.$transaction(async (tx) => {
        const graph = await createMarketplaceOrderGraph(tx, {
          companyId,
          provider: account.provider,
          externalOrderId,
          buyerName,
          buyerDoc: null,
          items,
          totalAmount,
          paid: false,
        });

        const updatedAccount = await tx.marketplaceAccount.update({
          where: { id: account.id },
          data: {
            lastSyncAt: new Date(),
            syncedItems: products.length,
          },
        });

        const syncLog = await tx.marketplaceSyncLog.create({
          data: {
            companyId,
            provider: account.provider,
            syncType: "FULL_SYNC",
            status: "SUCCESS",
            itemsAffected: products.length + 1,
            message: `${products.length} produto(s) sincronizado(s) e pedido ${externalOrderId} importado.`,
          },
        });

        return { ...graph, account: updatedAccount, syncLog };
      });

      results.push({
        provider: account.provider,
        syncedProductsCount: products.length,
        order: serializeOrder(synced.marketplaceOrder),
        salesOrderId: synced.salesOrder.id,
        receivableId: synced.receivable.id,
        syncLog: synced.syncLog,
      });
    }

    await writeAudit({
      request,
      action: "marketplace.synced",
      companyId,
      entityType: "MarketplaceAccount",
      metadata: {
        providers: results.map((r) => r.provider),
        syncedProductsCount: products.length,
      },
    });

    sendSuccess(response, {
      data: results,
      results,
      syncedCount: results.length,
      message: `Sincronização concluída em ${results.length} canal(is).`,
    });
  }),
);

marketplacesRouter.post(
  "/webhooks/:provider",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const provider = normalizeProvider(request.params.provider);
    const body = request.body || {};

    const eventType = String(body.eventType || body.event || "").trim().toLowerCase();
    const externalOrderId = String(body.externalOrderId || body.orderId || "").trim();

    if (!["order_created", "payment_confirmed", "order_canceled"].includes(eventType)) {
      throw new AppError(
        "Evento de webhook inválido. Use order_created, payment_confirmed ou order_canceled.",
        "INVALID_WEBHOOK_EVENT",
        422,
      );
    }
    if (!externalOrderId) {
      throw new AppError("Informe externalOrderId no payload do webhook.", "EXTERNAL_ORDER_ID_REQUIRED", 422);
    }

    const existing = await prisma.marketplaceOrder.findUnique({
      where: {
        companyId_provider_externalOrderId: {
          companyId,
          provider,
          externalOrderId,
        },
      },
    });

    if (eventType === "order_created") {
      if (existing) {
        sendSuccess(response, {
          data: serializeOrder(existing),
          order: serializeOrder(existing),
          idempotent: true,
          message: "Pedido já importado anteriormente (idempotente).",
        });
        return;
      }

      const buyerName = String(body.buyerName || `Cliente ${provider}`).trim();
      const rawItems = Array.isArray(body.items) && body.items.length > 0
        ? body.items.map((item, idx) => {
            const quantity = Number(item.quantity || 1);
            const unitPrice = round2(item.unitPrice ?? item.price ?? 0);
            return {
              productId: item.productId || null,
              description: String(item.description || item.name || `Item ${idx + 1}`),
              quantity,
              unitPrice,
              total: round2(quantity * unitPrice),
            };
          })
        : [
            {
              productId: null,
              description: `Pedido ${provider} #${externalOrderId}`,
              quantity: 1,
              unitPrice: round2(body.totalAmount || 100),
              total: round2(body.totalAmount || 100),
            },
          ];

      const totalAmount =
        body.totalAmount !== undefined && Number(body.totalAmount) > 0
          ? round2(body.totalAmount)
          : round2(rawItems.reduce((acc, i) => acc + i.total, 0));

      const created = await prisma.$transaction(async (tx) => {
        const graph = await createMarketplaceOrderGraph(tx, {
          companyId,
          provider,
          externalOrderId,
          buyerName,
          buyerDoc: body.buyerDoc || null,
          items: rawItems,
          totalAmount,
          paid: false,
        });

        await tx.marketplaceSyncLog.create({
          data: {
            companyId,
            provider,
            syncType: "WEBHOOK_ORDER_CREATED",
            status: "SUCCESS",
            itemsAffected: 1,
            message: `Webhook order_created processado para pedido ${externalOrderId}.`,
          },
        });

        return graph;
      });

      sendSuccess(
        response,
        {
          data: serializeOrder(created.marketplaceOrder),
          order: serializeOrder(created.marketplaceOrder),
          salesOrderId: created.salesOrder.id,
          receivableId: created.receivable.id,
          message: "Webhook order_created processado com sucesso.",
        },
        201,
      );
      return;
    }

    if (eventType === "payment_confirmed") {
      const updated = await prisma.$transaction(async (tx) => {
        let order = existing;
        if (!order) {
          const buyerName = String(body.buyerName || `Cliente ${provider}`).trim();
          const totalAmount = round2(body.totalAmount || 100);
          const graph = await createMarketplaceOrderGraph(tx, {
            companyId,
            provider,
            externalOrderId,
            buyerName,
            buyerDoc: body.buyerDoc || null,
            items: [
              {
                productId: null,
                description: `Pedido ${provider} #${externalOrderId}`,
                quantity: 1,
                unitPrice: totalAmount,
                total: totalAmount,
              },
            ],
            totalAmount,
            paid: true,
          });
          order = graph.marketplaceOrder;
        } else {
          order = await tx.marketplaceOrder.update({
            where: { id: order.id },
            data: { status: "PAID" },
          });

          if (order.salesOrderId) {
            await tx.salesOrder.update({
              where: { id: order.salesOrderId },
              data: { status: "INVOICED" },
            });
          }

          if (order.receivableId) {
            const rec = await tx.receivable.findFirst({
              where: { id: order.receivableId, companyId },
            });
            if (rec && rec.status !== "SETTLED" && rec.status !== "CANCELED") {
              await tx.receivable.update({
                where: { id: rec.id },
                data: {
                  status: "SETTLED",
                  paidAmount: rec.amount,
                  settledAt: new Date(),
                  settlementMethod: provider,
                  settledViaWebhook: true,
                },
              });
            }
          }
        }

        await tx.marketplaceSyncLog.create({
          data: {
            companyId,
            provider,
            syncType: "WEBHOOK_PAYMENT_CONFIRMED",
            status: "SUCCESS",
            itemsAffected: 1,
            message: `Pagamento confirmado via webhook para pedido ${externalOrderId}.`,
          },
        });

        return order;
      });

      sendSuccess(response, {
        data: serializeOrder(updated),
        order: serializeOrder(updated),
        message: "Webhook payment_confirmed processado com sucesso.",
      });
      return;
    }

    // order_canceled
    if (!existing) {
      throw new AppError(
        "Pedido de marketplace não encontrado para cancelamento.",
        "MARKETPLACE_ORDER_NOT_FOUND",
        404,
      );
    }

    if (existing.status === "CANCELED") {
      sendSuccess(response, {
        data: serializeOrder(existing),
        order: serializeOrder(existing),
        idempotent: true,
        message: "Pedido já estava cancelado (idempotente).",
      });
      return;
    }

    const canceled = await prisma.$transaction(async (tx) => {
      const order = await tx.marketplaceOrder.update({
        where: { id: existing.id },
        data: { status: "CANCELED" },
      });

      if (order.salesOrderId) {
        await tx.salesOrder.update({
          where: { id: order.salesOrderId },
          data: { status: "CANCELED" },
        });
      }

      if (order.receivableId) {
        await tx.receivable.update({
          where: { id: order.receivableId },
          data: {
            status: "CANCELED",
            canceledAt: new Date(),
            cancelReason: `Cancelamento/estorno via webhook ${provider} (${externalOrderId})`,
          },
        });
      }

      await tx.marketplaceSyncLog.create({
        data: {
          companyId,
          provider,
          syncType: "WEBHOOK_ORDER_CANCELED",
          status: "SUCCESS",
          itemsAffected: 1,
          message: `Pedido ${externalOrderId} cancelado e recebível estornado via webhook.`,
        },
      });

      return order;
    });

    sendSuccess(response, {
      data: serializeOrder(canceled),
      order: serializeOrder(canceled),
      message: "Webhook order_canceled processado com sucesso.",
    });
  }),
);
