import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import {
  assertUuid,
  buildQrKits,
  calculateBomRequirements,
  detectBottleneckStage,
  nextSequentialNumber,
  round2,
} from "./fabrica.service.js";
import { computeStockBalanceFromMoves } from "./fabrica-fase2.service.js";
import {
  buildRepRanking,
  computeClientFinancialPosition,
  validateRepOrderPayload,
  validateSalesRepPayload,
} from "./fabrica-fase3.service.js";
import { blockAccountantWriteMiddleware } from "./fabrica-fase4.service.js";

export const vendasFabricaRouter = Router({ mergeParams: true });
vendasFabricaRouter.use(blockAccountantWriteMiddleware);

function serializeRep(rep) {
  if (!rep) return null;
  return {
    ...rep,
    comissaoPct: round2(rep.comissaoPct),
    metaValorMensal: round2(rep.metaValorMensal),
  };
}

function serializeRepOrder(order, extra = {}) {
  if (!order) return null;
  return {
    ...order,
    totalValor: round2(order.totalValor),
    ...extra,
  };
}

function serializeRepOrderItem(item, sku = null) {
  return {
    ...item,
    precoPar: round2(item.precoPar),
    totalItem: round2(item.totalItem),
    sku: sku?.sku || null,
    linha: sku?.linha || null,
    modelId: sku?.modelId || null,
  };
}

function formatClientName(client) {
  if (!client) return null;
  return client.nomeFantasia || client.razaoSocial || client.nome || null;
}

// ============================================================================
// REPRESENTANTES
// ============================================================================

vendasFabricaRouter.post(
  "/representantes",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const data = validateSalesRepPayload(request.body || {});

    const duplicate = await prisma.shoeSalesRep.findFirst({
      where: {
        companyId,
        OR: [{ email: data.email }, { telefone: data.telefone }],
      },
    });
    if (duplicate) {
      const field = duplicate.email === data.email ? "email" : "telefone";
      throw new AppError(
        `Já existe um representante cadastrado com este ${field}.`,
        "REP_ALREADY_EXISTS",
        409,
        [],
        { field },
      );
    }

    let created;
    try {
      created = await prisma.shoeSalesRep.create({
        data: {
          companyId,
          ...data,
        },
      });
    } catch (error) {
      if (error?.code === "P2002") {
        throw new AppError(
          "Já existe um representante cadastrado com este e-mail.",
          "REP_ALREADY_EXISTS",
          409,
          [],
          { field: "email" },
        );
      }
      throw error;
    }

    await writeAudit({
      request,
      action: "vendas.representante.create",
      companyId,
      entityType: "ShoeSalesRep",
      entityId: created.id,
      metadata: { nome: created.nome, email: created.email, regiao: created.regiao },
    });

    const serialized = serializeRep(created);
    return sendSuccess(response, { data: serialized, representante: serialized }, 201);
  }),
);

vendasFabricaRouter.get(
  "/representantes",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const where = { companyId };
    if (request.query.ativo === "true") where.ativo = true;
    if (request.query.ativo === "false") where.ativo = false;

    const [reps, orders] = await Promise.all([
      prisma.shoeSalesRep.findMany({ where, orderBy: { nome: "asc" } }),
      prisma.shoeRepOrder.findMany({
        where: { companyId },
        select: {
          id: true,
          repId: true,
          status: true,
          totalPares: true,
          totalValor: true,
          createdAt: true,
        },
      }),
    ]);

    const ranked = buildRepRanking(reps, orders);
    return sendSuccess(response, { data: ranked, representantes: ranked });
  }),
);

vendasFabricaRouter.get(
  "/representantes/:id",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const id = assertUuid(request.params.id, "id");

    const rep = await prisma.shoeSalesRep.findFirst({ where: { id, companyId } });
    if (!rep) {
      throw new AppError("Representante não encontrado.", "REP_NOT_FOUND", 404);
    }

    const orders = await prisma.shoeRepOrder.findMany({
      where: { companyId, repId: rep.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const [ranked] = buildRepRanking([rep], orders);
    const serializedOrders = orders.map((o) => serializeRepOrder(o));

    return sendSuccess(response, {
      data: { ...ranked, pedidos: serializedOrders },
      representante: ranked,
      pedidos: serializedOrders,
    });
  }),
);

vendasFabricaRouter.patch(
  "/representantes/:id",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const id = assertUuid(request.params.id, "id");

    const existing = await prisma.shoeSalesRep.findFirst({ where: { id, companyId } });
    if (!existing) {
      throw new AppError("Representante não encontrado.", "REP_NOT_FOUND", 404);
    }

    const patch = validateSalesRepPayload(request.body || {}, { partial: true });

    const uniqueChecks = [];
    if (patch.email && patch.email !== existing.email) uniqueChecks.push({ email: patch.email });
    if (patch.telefone && patch.telefone !== existing.telefone) {
      uniqueChecks.push({ telefone: patch.telefone });
    }

    if (uniqueChecks.length > 0) {
      const dup = await prisma.shoeSalesRep.findFirst({
        where: {
          companyId,
          id: { not: id },
          OR: uniqueChecks,
        },
      });
      if (dup) {
        throw new AppError(
          "Já existe outro representante com este e-mail ou telefone.",
          "REP_ALREADY_EXISTS",
          409,
        );
      }
    }

    const updated = await prisma.shoeSalesRep.update({
      where: { id },
      data: patch,
    });

    await writeAudit({
      request,
      action: "vendas.representante.update",
      companyId,
      entityType: "ShoeSalesRep",
      entityId: updated.id,
      metadata: { updatedFields: Object.keys(patch) },
    });

    const serialized = serializeRep(updated);
    return sendSuccess(response, { data: serialized, representante: serialized });
  }),
);

// ============================================================================
// CATÁLOGO DIGITAL COM ESTOQUE AO VIVO
// ============================================================================

vendasFabricaRouter.get(
  "/catalogo",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;

    const [models, catalogItems, skus] = await Promise.all([
      prisma.shoeModel.findMany({
        where: { companyId, status: "Ativo" },
        orderBy: { nomeModelo: "asc" },
      }),
      prisma.shoeCatalogItem.findMany({
        where: { companyId },
      }),
      prisma.shoeModelSku.findMany({
        where: { companyId, active: true, linha: "PRIMEIRA" },
        orderBy: { tamanho: "asc" },
      }),
    ]);

    const catalogByModel = new Map(catalogItems.map((c) => [c.modeloId, c]));
    const skusByModel = new Map();
    for (const sku of skus) {
      const list = skusByModel.get(sku.modelId) || [];
      list.push(sku);
      skusByModel.set(sku.modelId, list);
    }

    const items = [];
    for (const model of models) {
      const cat = catalogByModel.get(model.id);
      if (cat && cat.ativo === false) continue;

      const fotoUrl = String(cat?.fotoUrl || model.goldenSampleFoto || "").trim();
      if (!fotoUrl) continue; // Modelo sem foto NÃO aparece no catálogo

      const modelSkus = skusByModel.get(model.id) || [];
      const gradeEstoque = modelSkus.map((s) => {
        const saldoPares = Number(s.saldoPares || 0);
        const reservado = Number(s.reservado || 0);
        const disponivel = Math.max(0, saldoPares - reservado);
        return {
          skuId: s.id,
          sku: s.sku,
          tamanho: s.tamanho,
          saldoPares,
          reservado,
          disponivel,
          precoVenda: s.precoVenda !== null ? round2(s.precoVenda) : model.precoVendaSugerido !== null ? round2(model.precoVendaSugerido) : null,
        };
      });

      const estoqueTotalDisponivel = gradeEstoque.reduce((acc, g) => acc + g.disponivel, 0);

      items.push({
        catalogItemId: cat?.id || null,
        modeloId: model.id,
        code: model.code,
        nomeModelo: model.nomeModelo,
        corNome: model.corNome,
        corPantone: model.corPantone,
        construcao: model.construcao,
        gradeInicio: model.gradeInicio,
        gradeFim: model.gradeFim,
        precoVendaSugerido: model.precoVendaSugerido !== null ? round2(model.precoVendaSugerido) : null,
        fotoUrl,
        destaque: Boolean(cat?.destaque),
        ordem: Number(cat?.ordem ?? 999),
        ativo: true,
        estoqueTotalDisponivel,
        prontaEntregaDisponivel: estoqueTotalDisponivel > 0,
        gradeEstoque,
      });
    }

    items.sort((a, b) => {
      if (a.destaque !== b.destaque) return a.destaque ? -1 : 1;
      if (a.ordem !== b.ordem) return a.ordem - b.ordem;
      return String(a.nomeModelo || "").localeCompare(String(b.nomeModelo || ""));
    });

    return sendSuccess(response, { data: items, catalogo: items });
  }),
);

vendasFabricaRouter.post(
  "/catalogo",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const modeloId = assertUuid(body.modeloId || body.modelId, "modeloId");
    const model = await prisma.shoeModel.findFirst({ where: { id: modeloId, companyId } });
    if (!model) {
      throw new AppError("Modelo de calçado não encontrado.", "MODEL_NOT_FOUND", 404);
    }

    const fotoUrl = String(body.fotoUrl || "").trim();
    if (!fotoUrl) {
      throw new AppError(
        "fotoUrl é obrigatória para publicar modelo no catálogo digital.",
        "CATALOG_PHOTO_REQUIRED",
        422,
        [],
        { field: "fotoUrl" },
      );
    }

    const destaque = Boolean(body.destaque);
    const ordem = Number.isInteger(Number(body.ordem)) ? Number(body.ordem) : 0;
    const ativo = body.ativo === undefined ? true : Boolean(body.ativo);

    const saved = await prisma.shoeCatalogItem.upsert({
      where: { companyId_modeloId: { companyId, modeloId } },
      create: {
        companyId,
        modeloId,
        fotoUrl,
        destaque,
        ordem,
        ativo,
      },
      update: {
        fotoUrl,
        destaque,
        ordem,
        ativo,
      },
    });

    await writeAudit({
      request,
      action: "vendas.catalogo.upsert",
      companyId,
      entityType: "ShoeCatalogItem",
      entityId: saved.id,
      metadata: { modeloId, destaque, ordem, ativo },
    });

    return sendSuccess(response, { data: saved, catalogoItem: saved }, 201);
  }),
);

// ============================================================================
// POSIÇÃO FINANCEIRA DO CLIENTE
// ============================================================================

vendasFabricaRouter.get(
  "/clientes/:clienteId/posicao-financeira",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const clienteId = assertUuid(request.params.clienteId, "clienteId");

    const client = await prisma.client.findFirst({
      where: { id: clienteId, companyId },
    });
    if (!client) {
      throw new AppError("Cliente não encontrado.", "CLIENT_NOT_FOUND", 404);
    }

    const receivables = await prisma.receivable.findMany({
      where: {
        companyId,
        clientId: clienteId,
        status: { in: ["OPEN", "OVERDUE"] },
      },
      select: {
        id: true,
        amount: true,
        paidAmount: true,
        dueDate: true,
        status: true,
      },
    });

    const limite = request.query.limite !== undefined ? Number(request.query.limite) : 5000;
    const posicaoFinanceira = computeClientFinancialPosition(receivables, limite);

    return sendSuccess(response, {
      data: posicaoFinanceira,
      posicaoFinanceira,
      cliente: {
        id: client.id,
        nome: formatClientName(client),
        cnpj: client.cnpj,
        cpf: client.cpf,
      },
    });
  }),
);

// ============================================================================
// PEDIDOS DE REPRESENTANTE
// ============================================================================

vendasFabricaRouter.post(
  "/pedidos-representante",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const repId = assertUuid(body.repId, "repId");
    const clienteId = assertUuid(body.clienteId, "clienteId");

    const [rep, client] = await Promise.all([
      prisma.shoeSalesRep.findFirst({ where: { id: repId, companyId } }),
      prisma.client.findFirst({ where: { id: clienteId, companyId } }),
    ]);

    if (!rep) {
      throw new AppError("Representante não encontrado.", "REP_NOT_FOUND", 404);
    }
    if (!client) {
      throw new AppError("Cliente não encontrado na empresa.", "CLIENT_NOT_FOUND", 404);
    }

    // Check offline / idempotency duplicates early
    const offlineId = body.offlineId ? String(body.offlineId).trim() : null;
    if (offlineId) {
      const existingOffline = await prisma.shoeRepOrder.findUnique({ where: { offlineId } });
      if (existingOffline) {
        throw new AppError(
          `Pedido offline "${offlineId}" já foi sincronizado anteriormente.`,
          "REP_ORDER_OFFLINE_DUPLICATE",
          409,
          [],
          { offlineId, existingOrderId: existingOffline.id },
        );
      }
    }

    if (body.idempotencyKey) {
      const key = String(body.idempotencyKey).trim();
      const existingKey = await prisma.shoeRepOrder.findUnique({ where: { idempotencyKey: key } });
      if (existingKey) {
        throw new AppError(
          `Pedido duplicado para idempotencyKey "${key}".`,
          "REP_ORDER_OFFLINE_DUPLICATE",
          409,
          [],
          { idempotencyKey: key, existingOrderId: existingKey.id },
        );
      }
    }

    const rawItens = Array.isArray(body.itens) ? body.itens : Array.isArray(body.items) ? body.items : [];
    const skuIds = [...new Set(rawItens.map((i) => String(i?.skuId || "").trim()).filter(Boolean))];

    const skus = skuIds.length
      ? await prisma.shoeModelSku.findMany({
          where: { companyId, id: { in: skuIds } },
        })
      : [];
    const skusById = new Map(skus.map((s) => [s.id, s]));

    const modelIds = [...new Set(skus.map((s) => s.modelId))];
    const models = modelIds.length
      ? await prisma.shoeModel.findMany({
          where: { companyId, id: { in: modelIds } },
        })
      : [];
    const modelsById = new Map(models.map((m) => [m.id, m]));

    // Live stock calculation when prontaEntrega === true
    let stockBySkuId = null;
    if (Boolean(body.prontaEntrega) && skuIds.length > 0) {
      const moves = await prisma.shoeStockMove.findMany({
        where: { companyId, skuId: { in: skuIds } },
        select: { skuId: true, tipo: true, qtdPares: true },
      });
      const movesBySku = new Map();
      for (const m of moves) {
        const list = movesBySku.get(m.skuId) || [];
        list.push(m);
        movesBySku.set(m.skuId, list);
      }

      stockBySkuId = new Map();
      for (const sku of skus) {
        const skuMoves = movesBySku.get(sku.id) || [];
        if (skuMoves.length > 0) {
          stockBySkuId.set(sku.id, computeStockBalanceFromMoves(skuMoves).disponivel);
        } else {
          stockBySkuId.set(sku.id, Math.max(0, Number(sku.saldoPares || 0) - Number(sku.reservado || 0)));
        }
      }
    }

    // Client financial position from existing Receivable table
    const receivables = await prisma.receivable.findMany({
      where: {
        companyId,
        clientId: clienteId,
        status: { in: ["OPEN", "OVERDUE"] },
      },
      select: { amount: true, paidAmount: true, dueDate: true, status: true },
    });
    const financialPosition = computeClientFinancialPosition(
      receivables,
      Number(body.limiteCliente ?? 5000),
    );

    const validated = validateRepOrderPayload({
      body,
      skusById,
      modelsById,
      stockBySkuId,
      financialPosition,
    });

    let created;
    try {
      created = await prisma.$transaction(async (tx) => {
        const order = await tx.shoeRepOrder.create({
          data: {
            companyId,
            repId: validated.repId,
            clienteId: validated.clienteId,
            modelId: validated.modelId,
            status: validated.status,
            totalPares: validated.totalPares,
            totalValor: validated.totalValor,
            prontaEntrega: validated.prontaEntrega,
            gradeFurada: validated.gradeFurada,
            posicaoFinanceiraSnapshot: validated.posicaoFinanceiraSnapshot,
            motivoAprovacao: validated.motivoAprovacao,
            aprovadorId: validated.aprovadorId,
            offlineId: validated.offlineId,
            idempotencyKey: validated.idempotencyKey,
          },
        });

        const createdItems = [];
        for (const item of validated.itens) {
          const row = await tx.shoeRepOrderItem.create({
            data: {
              orderId: order.id,
              skuId: item.skuId,
              numeracao: item.numeracao,
              qtdPares: item.qtdPares,
              precoPar: item.precoPar,
              totalItem: item.totalItem,
            },
          });
          createdItems.push(row);
        }

        return { order, items: createdItems };
      });
    } catch (error) {
      if (error?.code === "P2002") {
        throw new AppError(
          "Pedido duplicado (offlineId ou idempotencyKey já registrado).",
          "REP_ORDER_OFFLINE_DUPLICATE",
          409,
        );
      }
      throw error;
    }

    await writeAudit({
      request,
      action: "vendas.pedido_representante.create",
      companyId,
      entityType: "ShoeRepOrder",
      entityId: created.order.id,
      metadata: {
        repId: created.order.repId,
        clienteId: created.order.clienteId,
        status: created.order.status,
        totalPares: created.order.totalPares,
        totalValor: round2(created.order.totalValor),
        gradeFurada: created.order.gradeFurada,
        prontaEntrega: created.order.prontaEntrega,
      },
    });

    const serialized = serializeRepOrder(created.order, {
      itens: created.items.map((i) => serializeRepOrderItem(i, skusById.get(i.skuId))),
      representante: { id: rep.id, nome: rep.nome },
      cliente: { id: client.id, nome: formatClientName(client) },
    });

    return sendSuccess(response, { data: serialized, pedido: serialized }, 201);
  }),
);

vendasFabricaRouter.get(
  "/pedidos-representante",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const where = { companyId };
    if (request.query.repId) where.repId = assertUuid(request.query.repId, "repId");
    if (request.query.clienteId) where.clienteId = assertUuid(request.query.clienteId, "clienteId");
    if (request.query.status && request.query.status !== "ALL") {
      where.status = String(request.query.status).trim().toUpperCase();
    }

    const orders = await prisma.shoeRepOrder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    if (orders.length === 0) {
      return sendSuccess(response, { data: [], pedidos: [] });
    }

    const orderIds = orders.map((o) => o.id);
    const repIds = [...new Set(orders.map((o) => o.repId))];
    const clientIds = [...new Set(orders.map((o) => o.clienteId))];
    const modelIds = [...new Set(orders.map((o) => o.modelId).filter(Boolean))];

    const [allItems, reps, clients, models] = await Promise.all([
      prisma.shoeRepOrderItem.findMany({ where: { orderId: { in: orderIds } } }),
      prisma.shoeSalesRep.findMany({ where: { companyId, id: { in: repIds } } }),
      prisma.client.findMany({ where: { companyId, id: { in: clientIds } } }),
      modelIds.length
        ? prisma.shoeModel.findMany({ where: { companyId, id: { in: modelIds } } })
        : [],
    ]);

    const skuIds = [...new Set(allItems.map((i) => i.skuId))];
    const skus = skuIds.length
      ? await prisma.shoeModelSku.findMany({ where: { companyId, id: { in: skuIds } } })
      : [];

    const skusById = new Map(skus.map((s) => [s.id, s]));
    const repsById = new Map(reps.map((r) => [r.id, r]));
    const clientsById = new Map(clients.map((c) => [c.id, c]));
    const modelsById = new Map(models.map((m) => [m.id, m]));
    const itemsByOrder = new Map();
    for (const item of allItems) {
      const list = itemsByOrder.get(item.orderId) || [];
      list.push(serializeRepOrderItem(item, skusById.get(item.skuId)));
      itemsByOrder.set(item.orderId, list);
    }

    const enriched = orders.map((o) => {
      const rep = repsById.get(o.repId);
      const client = clientsById.get(o.clienteId);
      const model = o.modelId ? modelsById.get(o.modelId) : null;
      return serializeRepOrder(o, {
        itens: itemsByOrder.get(o.id) || [],
        representante: rep ? { id: rep.id, nome: rep.nome, email: rep.email } : null,
        cliente: client ? { id: client.id, nome: formatClientName(client) } : null,
        modelo: model ? { id: model.id, code: model.code, nomeModelo: model.nomeModelo, corNome: model.corNome } : null,
      });
    });

    return sendSuccess(response, { data: enriched, pedidos: enriched });
  }),
);

vendasFabricaRouter.get(
  "/pedidos-representante/:id",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const id = assertUuid(request.params.id, "id");

    const order = await prisma.shoeRepOrder.findFirst({ where: { id, companyId } });
    if (!order) {
      throw new AppError("Pedido de representante não encontrado.", "REP_ORDER_NOT_FOUND", 404);
    }

    const [items, rep, client, model, talao] = await Promise.all([
      prisma.shoeRepOrderItem.findMany({ where: { orderId: order.id }, orderBy: { numeracao: "asc" } }),
      prisma.shoeSalesRep.findFirst({ where: { id: order.repId, companyId } }),
      prisma.client.findFirst({ where: { id: order.clienteId, companyId } }),
      order.modelId ? prisma.shoeModel.findFirst({ where: { id: order.modelId, companyId } }) : null,
      order.talaoId ? prisma.shoeProductionOrder.findFirst({ where: { id: order.talaoId, companyId } }) : null,
    ]);

    const skuIds = [...new Set(items.map((i) => i.skuId))];
    const skus = skuIds.length
      ? await prisma.shoeModelSku.findMany({ where: { companyId, id: { in: skuIds } } })
      : [];
    const skusById = new Map(skus.map((s) => [s.id, s]));

    const serialized = serializeRepOrder(order, {
      itens: items.map((i) => serializeRepOrderItem(i, skusById.get(i.skuId))),
      representante: rep ? serializeRep(rep) : null,
      cliente: client
        ? { id: client.id, nome: formatClientName(client), cnpj: client.cnpj, cpf: client.cpf }
        : null,
      modelo: model
        ? {
            id: model.id,
            code: model.code,
            nomeModelo: model.nomeModelo,
            corNome: model.corNome,
            gradeInicio: model.gradeInicio,
            gradeFim: model.gradeFim,
          }
        : null,
      talao: talao
        ? {
            id: talao.id,
            talaoNumero: talao.talaoNumero,
            statusPcp: talao.statusPcp,
            qtdTotalPares: talao.qtdTotalPares,
          }
        : null,
    });

    return sendSuccess(response, { data: serialized, pedido: serialized });
  }),
);

vendasFabricaRouter.post(
  "/pedidos-representante/:id/aprovar",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const id = assertUuid(request.params.id, "id");
    const body = request.body || {};

    const order = await prisma.shoeRepOrder.findFirst({ where: { id, companyId } });
    if (!order) {
      throw new AppError("Pedido de representante não encontrado.", "REP_ORDER_NOT_FOUND", 404);
    }

    if (order.status === "APROVADO" || order.status === "GEROU_OP") {
      throw new AppError("Pedido já foi aprovado anteriormente.", "REP_ORDER_ALREADY_APPROVED", 409);
    }
    if (order.status !== "AGUARDANDO_APROVACAO" && order.status !== "RASCUNHO") {
      throw new AppError(
        `Pedido em status "${order.status}" não pode ser aprovado.`,
        "REP_ORDER_INVALID_STATUS",
        422,
      );
    }

    const aprovadorId = String(body.aprovadorId || request.user?.id || "").trim();
    if (!aprovadorId) {
      throw new AppError("aprovadorId é obrigatório para aprovar o pedido.", "APPROVER_REQUIRED", 422);
    }

    const updated = await prisma.shoeRepOrder.update({
      where: { id: order.id },
      data: {
        status: "APROVADO",
        aprovadorId,
        motivoAprovacao: body.motivoAprovacao
          ? String(body.motivoAprovacao).trim()
          : order.motivoAprovacao,
      },
    });

    await writeAudit({
      request,
      action: "vendas.pedido_representante.approve",
      companyId,
      entityType: "ShoeRepOrder",
      entityId: updated.id,
      metadata: { aprovadorId, statusAnterior: order.status },
    });

    const serialized = serializeRepOrder(updated);
    return sendSuccess(response, { data: serialized, pedido: serialized });
  }),
);

vendasFabricaRouter.post(
  "/pedidos-representante/:id/rejeitar",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const id = assertUuid(request.params.id, "id");
    const body = request.body || {};

    const order = await prisma.shoeRepOrder.findFirst({ where: { id, companyId } });
    if (!order) {
      throw new AppError("Pedido de representante não encontrado.", "REP_ORDER_NOT_FOUND", 404);
    }

    if (order.status === "GEROU_OP") {
      throw new AppError("Pedido que já gerou OP não pode ser rejeitado.", "REP_ORDER_ALREADY_HAS_OP", 422);
    }

    const motivoRejeicao = String(body.motivoRejeicao || body.motivo || "").trim();
    if (!motivoRejeicao) {
      throw new AppError(
        "motivoRejeicao é obrigatório para rejeitar o pedido.",
        "REJECT_REASON_REQUIRED",
        422,
        [],
        { field: "motivoRejeicao" },
      );
    }

    const updated = await prisma.shoeRepOrder.update({
      where: { id: order.id },
      data: {
        status: "REJEITADO",
        motivoRejeicao,
        aprovadorId: String(body.aprovadorId || request.user?.id || order.aprovadorId || "").trim() || null,
      },
    });

    await writeAudit({
      request,
      action: "vendas.pedido_representante.reject",
      companyId,
      entityType: "ShoeRepOrder",
      entityId: updated.id,
      metadata: { motivoRejeicao },
    });

    const serialized = serializeRepOrder(updated);
    return sendSuccess(response, { data: serialized, pedido: serialized });
  }),
);

vendasFabricaRouter.post(
  "/pedidos-representante/:id/gerar-op",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const id = assertUuid(request.params.id, "id");
    const body = request.body || {};

    const order = await prisma.shoeRepOrder.findFirst({ where: { id, companyId } });
    if (!order) {
      throw new AppError("Pedido de representante não encontrado.", "REP_ORDER_NOT_FOUND", 404);
    }

    if (order.talaoId || order.status === "GEROU_OP") {
      throw new AppError(
        "Este pedido já gerou uma Ordem de Produção (talão).",
        "REP_ORDER_OP_ALREADY_GENERATED",
        409,
        [],
        { talaoId: order.talaoId },
      );
    }

    if (order.status !== "APROVADO") {
      throw new AppError(
        `Apenas pedidos APROVADOS podem gerar OP (status atual: ${order.status}).`,
        "REP_ORDER_NOT_APPROVED",
        422,
      );
    }

    const items = await prisma.shoeRepOrderItem.findMany({ where: { orderId: order.id } });
    if (items.length === 0) {
      throw new AppError("Pedido sem itens para gerar OP.", "ORDER_ITEMS_REQUIRED", 422);
    }

    let modelId = order.modelId;
    if (!modelId) {
      const firstSku = await prisma.shoeModelSku.findFirst({
        where: { id: items[0].skuId, companyId },
        select: { modelId: true },
      });
      modelId = firstSku?.modelId || null;
    }

    const model = modelId
      ? await prisma.shoeModel.findFirst({ where: { id: modelId, companyId } })
      : null;
    if (!model) {
      throw new AppError("Modelo do pedido não encontrado para gerar OP.", "MODEL_NOT_FOUND", 404);
    }

    const qtdPorNumeracaoJson = {};
    for (const item of items) {
      const key = String(item.numeracao);
      qtdPorNumeracaoJson[key] = (qtdPorNumeracaoJson[key] || 0) + Number(item.qtdPares || 0);
    }

    const bom =
      (await prisma.shoeBom.findFirst({
        where: { companyId, modelId: model.id, fichaVersao: model.currentTechVersion },
      })) ||
      (await prisma.shoeBom.findFirst({
        where: { companyId, modelId: model.id },
        orderBy: { fichaVersao: "desc" },
      }));

    let custoTeoricoTotal = 0;
    if (bom) {
      const bomItems = await prisma.shoeBomItem.findMany({ where: { companyId, bomId: bom.id } });
      if (bomItems.length > 0) {
        const calc = calculateBomRequirements(bomItems, qtdPorNumeracaoJson);
        custoTeoricoTotal = calc.custoTotalEstimado;
      }
    }

    const talaoNumero = await nextSequentialNumber(
      companyId,
      "TAL",
      "shoeProductionOrder",
      "talaoNumero",
    );
    const qrKitsJson = buildQrKits(talaoNumero, model, qtdPorNumeracaoJson);
    const gargaloSugerido = detectBottleneckStage(model);

    const result = await prisma.$transaction(async (tx) => {
      const freshOrder = await tx.shoeRepOrder.findFirst({ where: { id: order.id, companyId } });
      if (freshOrder?.talaoId || freshOrder?.status === "GEROU_OP") {
        throw new AppError(
          "Este pedido já gerou uma Ordem de Produção (talão).",
          "REP_ORDER_OP_ALREADY_GENERATED",
          409,
          [],
          { talaoId: freshOrder.talaoId },
        );
      }

      await tx.shoeTechSpec.updateMany({
        where: {
          companyId,
          modelId: model.id,
          version: model.currentTechVersion,
        },
        data: { frozen: true },
      });

      const talao = await tx.shoeProductionOrder.create({
        data: {
          companyId,
          talaoNumero,
          cicloPbc: body.cicloPbc ? String(body.cicloPbc).trim() : null,
          pedidoId: order.id,
          modelId: model.id,
          modeloNomeSnapshot: model.nomeModelo,
          corSnapshot: model.corNome,
          fichaVersaoCongelada: model.currentTechVersion,
          fotoModeloSnapshot: model.goldenSampleFoto || null,
          qtdTotalPares: order.totalPares,
          qtdPorNumeracaoJson,
          quantidadeFormas: Math.max(0, Number.parseInt(body.quantidadeFormas ?? 0, 10) || 0),
          qrKitsJson,
          statusPcp: "Programado",
          gargaloSugerido,
          sequenciaConfirmada: false,
          excecaoGradeMinima: order.totalPares < 12,
          excecaoAprovador: order.aprovadorId,
          excecaoMotivo: order.motivoAprovacao,
          dataPrevistaEntrega: body.dataPrevistaEntrega ? new Date(body.dataPrevistaEntrega) : null,
          custoTeoricoTotal,
        },
      });

      const updatedOrder = await tx.shoeRepOrder.update({
        where: { id: order.id },
        data: {
          status: "GEROU_OP",
          talaoId: talao.id,
        },
      });

      return { talao, order: updatedOrder };
    });

    await writeAudit({
      request,
      action: "vendas.pedido_representante.gerar_op",
      companyId,
      entityType: "ShoeProductionOrder",
      entityId: result.talao.id,
      metadata: {
        pedidoId: order.id,
        talaoNumero: result.talao.talaoNumero,
        qtdTotalPares: result.talao.qtdTotalPares,
      },
    });

    const pedidoSerialized = serializeRepOrder(result.order);
    return sendSuccess(
      response,
      {
        data: { pedido: pedidoSerialized, ordem: result.talao, talao: result.talao },
        pedido: pedidoSerialized,
        ordem: result.talao,
        talao: result.talao,
      },
      201,
    );
  }),
);
