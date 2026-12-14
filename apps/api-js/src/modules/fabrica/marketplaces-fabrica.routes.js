import crypto from "node:crypto";
import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { buildMockNfeAccessKey } from "../../utils/nfe-access-key.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import { assertUuid, digitsOnly, round2 } from "./fabrica.service.js";
import { computeStockBalanceFromMoves, syncSkuStockFromMoves } from "./fabrica-fase2.service.js";
import {
  MARKETPLACE_CANALS,
  MARKETPLACE_CANAL_LABELS,
  normalizeMarketplaceCanal,
  validateMarketplaceOrderPayload,
  validateMarketplaceReturnPayload,
} from "./fabrica-fase3.service.js";
import { blockAccountantWriteMiddleware } from "./fabrica-fase4.service.js";

export const marketplacesFabricaRouter = Router({ mergeParams: true });
marketplacesFabricaRouter.use(blockAccountantWriteMiddleware);

function serializeMarketplaceOrder(order, extra = {}) {
  if (!order) return null;
  return {
    ...order,
    frete: round2(order.frete),
    desconto: round2(order.desconto),
    total: round2(order.total),
    ...extra,
  };
}

function serializeMarketplaceItem(item, sku = null) {
  return {
    ...item,
    precoPar: round2(item.precoPar),
    totalItem: round2(item.totalItem),
    sku: sku?.sku || null,
    modelId: sku?.modelId || null,
  };
}

function serializeReturn(ret, extra = {}) {
  if (!ret) return null;
  return {
    ...ret,
    estornoValor: round2(ret.estornoValor),
    ...extra,
  };
}

async function reserveNextNfeNumber(
  tx,
  { companyId, documentModel = "55", serie = 1, environment = "2", documentType = "NFE" },
) {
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
  const created = await tx.nfeNumberSequence.create({
    data: {
      companyId,
      documentModel,
      serie,
      environment,
      documentType,
      lastNumber: nextNumber,
    },
  });
  return created.lastNumber;
}

// ============================================================================
// CANAIS (5 CANAIS: ML, SHOPEE, SHEIN, TIKTOK, AMAZON)
// ============================================================================

marketplacesFabricaRouter.get(
  "/canais",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;

    const [orders, returns] = await Promise.all([
      prisma.shoeMarketplaceOrder.findMany({
        where: { companyId },
        select: {
          id: true,
          canal: true,
          status: true,
          totalPares: true,
          total: true,
          gradeFurada: true,
        },
      }),
      prisma.shoeMarketplaceReturn.findMany({
        where: { companyId },
        select: {
          id: true,
          orderId: true,
          qtdPares: true,
          status: true,
          estornoValor: true,
        },
      }),
    ]);

    const orderCanalMap = new Map(orders.map((o) => [o.id, o.canal]));

    const canais = MARKETPLACE_CANALS.map((canal) => {
      const canalOrders = orders.filter((o) => o.canal === canal);
      const canalReturns = returns.filter((r) => orderCanalMap.get(r.orderId) === canal);

      const totalPedidos = canalOrders.length;
      const novos = canalOrders.filter((o) => o.status === "NOVO" || o.status === "SEPARADO").length;
      const faturados = canalOrders.filter((o) => o.status === "FATURADO" || o.status === "EXPEDIDO").length;
      const devolvidos = canalOrders.filter(
        (o) => o.status === "DEVOLVIDO" || o.status === "DEVOLVIDO_PARCIAL",
      ).length;
      const totalPares = canalOrders.reduce((acc, o) => acc + Number(o.totalPares || 0), 0);
      const totalVendido = round2(canalOrders.reduce((acc, o) => acc + Number(o.total || 0), 0));
      const alertasGradeFurada = canalOrders.filter((o) => o.gradeFurada).length;

      return {
        canal,
        label: MARKETPLACE_CANAL_LABELS[canal] || canal,
        totalPedidos,
        novos,
        faturados,
        devolvidos,
        totalPares,
        totalVendido,
        alertasGradeFurada,
        totalDevolucoes: canalReturns.length,
        paresDevolvidos: canalReturns.reduce((acc, r) => acc + Number(r.qtdPares || 0), 0),
        valorEstornado: round2(canalReturns.reduce((acc, r) => acc + Number(r.estornoValor || 0), 0)),
      };
    });

    return sendSuccess(response, { data: canais, canais });
  }),
);

// ============================================================================
// PEDIDOS DE MARKETPLACE
// ============================================================================

marketplacesFabricaRouter.post(
  "/pedidos",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const rawItens = Array.isArray(body.itens) ? body.itens : Array.isArray(body.items) ? body.items : [];
    const skuIds = [...new Set(rawItens.map((i) => String(i?.skuId || "").trim()).filter(Boolean))];

    const skus = skuIds.length
      ? await prisma.shoeModelSku.findMany({ where: { companyId, id: { in: skuIds } } })
      : [];
    const skusById = new Map(skus.map((s) => [s.id, s]));

    const modelIds = [...new Set(skus.map((s) => s.modelId))];
    const models = modelIds.length
      ? await prisma.shoeModel.findMany({ where: { companyId, id: { in: modelIds } } })
      : [];
    const modelsById = new Map(models.map((m) => [m.id, m]));

    const validated = validateMarketplaceOrderPayload({ body, skusById, modelsById });

    // Idempotency check on (companyId, canal, pedidoExternoId) and idempotencyKey
    const existing = await prisma.shoeMarketplaceOrder.findFirst({
      where: {
        OR: [
          {
            companyId,
            canal: validated.canal,
            pedidoExternoId: validated.pedidoExternoId,
          },
          { idempotencyKey: validated.idempotencyKey },
        ],
      },
    });
    if (existing) {
      throw new AppError(
        `Pedido ${validated.canal} #${validated.pedidoExternoId} já foi importado anteriormente.`,
        "MARKETPLACE_ORDER_DUPLICATE",
        409,
        [],
        { existingOrderId: existing.id, canal: validated.canal, pedidoExternoId: validated.pedidoExternoId },
      );
    }

    let created;
    try {
      created = await prisma.$transaction(async (tx) => {
        const order = await tx.shoeMarketplaceOrder.create({
          data: {
            companyId,
            canal: validated.canal,
            pedidoExternoId: validated.pedidoExternoId,
            clienteNome: validated.clienteNome,
            clienteDoc: validated.clienteDoc,
            endereco: validated.endereco,
            status: "NOVO",
            gradeFurada: validated.gradeFurada,
            alertaGradeJson: validated.alertaGradeJson,
            totalPares: validated.totalPares,
            frete: validated.frete,
            desconto: validated.desconto,
            total: validated.total,
            idempotencyKey: validated.idempotencyKey,
          },
        });

        const createdItems = [];
        for (const item of validated.itens) {
          const row = await tx.shoeMarketplaceItem.create({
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

        // Non-blocking alert for broken grade
        let alert = null;
        if (validated.gradeFurada) {
          const buracosResumo = (validated.alertaGradeJson || [])
            .map((b) => `${b.nomeModelo || b.modelId}: buracos [${(b.buracos || []).join(", ")}]`)
            .join("; ");
          alert = await tx.alert.create({
            data: {
              companyId,
              type: "MARKETPLACE_GRADE_FURADA",
              severity: "warning",
              title: `Grade furada em pedido ${validated.canal} #${validated.pedidoExternoId}`.slice(0, 180),
              message: `Pedido importado sem bloqueio com grade furada (${buracosResumo}).`,
              status: "open",
            },
          });
        }

        return { order, items: createdItems, alert };
      });
    } catch (error) {
      if (error?.code === "P2002") {
        throw new AppError(
          `Pedido ${validated.canal} #${validated.pedidoExternoId} já foi importado anteriormente.`,
          "MARKETPLACE_ORDER_DUPLICATE",
          409,
        );
      }
      throw error;
    }

    await writeAudit({
      request,
      action: "marketplaces.fabrica.pedido.create",
      companyId,
      entityType: "ShoeMarketplaceOrder",
      entityId: created.order.id,
      metadata: {
        canal: created.order.canal,
        pedidoExternoId: created.order.pedidoExternoId,
        totalPares: created.order.totalPares,
        total: round2(created.order.total),
        gradeFurada: created.order.gradeFurada,
      },
    });

    const serialized = serializeMarketplaceOrder(created.order, {
      itens: created.items.map((i) => serializeMarketplaceItem(i, skusById.get(i.skuId))),
      alertaId: created.alert?.id || null,
    });

    return sendSuccess(response, { data: serialized, pedido: serialized }, 201);
  }),
);

marketplacesFabricaRouter.get(
  "/pedidos",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const where = { companyId };
    if (request.query.canal && request.query.canal !== "ALL") {
      where.canal = normalizeMarketplaceCanal(request.query.canal);
    }
    if (request.query.status && request.query.status !== "ALL") {
      where.status = String(request.query.status).trim().toUpperCase();
    }

    const orders = await prisma.shoeMarketplaceOrder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    if (orders.length === 0) {
      return sendSuccess(response, { data: [], pedidos: [] });
    }

    const orderIds = orders.map((o) => o.id);
    const items = await prisma.shoeMarketplaceItem.findMany({
      where: { orderId: { in: orderIds } },
      orderBy: { numeracao: "asc" },
    });

    const skuIds = [...new Set(items.map((i) => i.skuId))];
    const skus = skuIds.length
      ? await prisma.shoeModelSku.findMany({ where: { companyId, id: { in: skuIds } } })
      : [];
    const skusById = new Map(skus.map((s) => [s.id, s]));

    const itemsByOrder = new Map();
    for (const item of items) {
      const list = itemsByOrder.get(item.orderId) || [];
      list.push(serializeMarketplaceItem(item, skusById.get(item.skuId)));
      itemsByOrder.set(item.orderId, list);
    }

    const enriched = orders.map((o) => {
      const orderItems = itemsByOrder.get(o.id) || [];
      const gradeResumo = {};
      for (const it of orderItems) {
        gradeResumo[String(it.numeracao)] = (gradeResumo[String(it.numeracao)] || 0) + Number(it.qtdPares || 0);
      }
      return serializeMarketplaceOrder(o, {
        itens: orderItems,
        gradeResumo,
      });
    });

    return sendSuccess(response, { data: enriched, pedidos: enriched });
  }),
);

marketplacesFabricaRouter.get(
  "/pedidos/:id",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const id = assertUuid(request.params.id, "id");

    const order = await prisma.shoeMarketplaceOrder.findFirst({ where: { id, companyId } });
    if (!order) {
      throw new AppError("Pedido de marketplace não encontrado.", "MARKETPLACE_ORDER_NOT_FOUND", 404);
    }

    const [items, devolucoes, nfe, receivable] = await Promise.all([
      prisma.shoeMarketplaceItem.findMany({
        where: { orderId: order.id },
        orderBy: { numeracao: "asc" },
      }),
      prisma.shoeMarketplaceReturn.findMany({
        where: { companyId, orderId: order.id },
        orderBy: { createdAt: "desc" },
      }),
      order.nfId
        ? prisma.nfeDocument.findFirst({
            where: { id: order.nfId, companyId },
            select: {
              id: true,
              numero: true,
              serie: true,
              modelo: true,
              status: true,
              chaveAcesso: true,
              protocolo: true,
              dataEmissao: true,
            },
          })
        : null,
      order.receivableId
        ? prisma.receivable.findFirst({
            where: { id: order.receivableId, companyId },
            select: {
              id: true,
              amount: true,
              paidAmount: true,
              status: true,
              dueDate: true,
            },
          })
        : null,
    ]);

    const skuIds = [...new Set(items.map((i) => i.skuId))];
    const skus = skuIds.length
      ? await prisma.shoeModelSku.findMany({ where: { companyId, id: { in: skuIds } } })
      : [];
    const skusById = new Map(skus.map((s) => [s.id, s]));

    const serialized = serializeMarketplaceOrder(order, {
      itens: items.map((i) => serializeMarketplaceItem(i, skusById.get(i.skuId))),
      nfe,
      receivable: receivable
        ? {
            ...receivable,
            amount: round2(receivable.amount),
            paidAmount: round2(receivable.paidAmount),
          }
        : null,
      devolucoes: devolucoes.map((d) => serializeReturn(d)),
    });

    return sendSuccess(response, { data: serialized, pedido: serialized });
  }),
);

// ============================================================================
// NF-E EM LOTE (1 NF POR PEDIDO + RECEBÍVEL + BAIXA ESTOQUE POR PAR)
// ============================================================================

marketplacesFabricaRouter.post(
  "/nota-lote",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};
    const rawPedidoIds = Array.isArray(body.pedidoIds) ? body.pedidoIds : [];

    if (rawPedidoIds.length === 0) {
      throw new AppError(
        "Informe ao menos 1 pedido em pedidoIds[] para emissão de NF em lote.",
        "PEDIDO_IDS_REQUIRED",
        422,
        [],
        { field: "pedidoIds" },
      );
    }

    const uniqueIds = [...new Set(rawPedidoIds.map((id) => assertUuid(id, "pedidoIds")))];
    const marcarComoPago = Boolean(body.marcarComoPago);
    const exigirEstoque = Boolean(body.exigirEstoque);
    const ambiente =
      request.company.environment === "production" || request.company.environment === "1"
        ? "1"
        : "2";

    const sucessos = [];
    const pulados = [];
    const falhas = [];

    for (const pedidoId of uniqueIds) {
      try {
        const outcome = await prisma.$transaction(async (tx) => {
          const order = await tx.shoeMarketplaceOrder.findFirst({
            where: { id: pedidoId, companyId },
          });

          if (!order) {
            return {
              kind: "falha",
              entry: {
                pedidoId,
                codigo: "MARKETPLACE_ORDER_NOT_FOUND",
                motivo: "Pedido não encontrado.",
              },
            };
          }

          if (order.nfId || order.status === "FATURADO" || order.status === "EXPEDIDO") {
            return {
              kind: "pulado",
              entry: {
                pedidoId: order.id,
                pedidoExternoId: order.pedidoExternoId,
                canal: order.canal,
                nfId: order.nfId,
                motivo: "Pedido já faturado (NF não duplicada).",
              },
            };
          }

          if (order.status !== "NOVO" && order.status !== "SEPARADO") {
            return {
              kind: "falha",
              entry: {
                pedidoId: order.id,
                pedidoExternoId: order.pedidoExternoId,
                canal: order.canal,
                codigo: "INVALID_ORDER_STATUS",
                motivo: `Status "${order.status}" não permite faturamento.`,
              },
            };
          }

          const orderItems = await tx.shoeMarketplaceItem.findMany({
            where: { orderId: order.id },
            orderBy: { numeracao: "asc" },
          });
          if (orderItems.length === 0) {
            return {
              kind: "falha",
              entry: {
                pedidoId: order.id,
                pedidoExternoId: order.pedidoExternoId,
                canal: order.canal,
                codigo: "ORDER_ITEMS_REQUIRED",
                motivo: "Pedido sem itens para faturar.",
              },
            };
          }

          const skuIds = [...new Set(orderItems.map((i) => i.skuId))];
          const skus = await tx.shoeModelSku.findMany({
            where: { companyId, id: { in: skuIds } },
          });
          const skusById = new Map(skus.map((s) => [s.id, s]));

          // Aggregate qty by SKU for stock deduction
          const qtyBySku = new Map();
          for (const item of orderItems) {
            qtyBySku.set(item.skuId, (qtyBySku.get(item.skuId) || 0) + Number(item.qtdPares || 0));
          }

          if (exigirEstoque) {
            for (const [skuId, precisa] of qtyBySku.entries()) {
              const moves = await tx.shoeStockMove.findMany({
                where: { companyId, skuId },
                select: { tipo: true, qtdPares: true },
              });
              const sku = skusById.get(skuId);
              const disponivel =
                moves.length > 0
                  ? computeStockBalanceFromMoves(moves).disponivel
                  : Math.max(0, Number(sku?.saldoPares || 0) - Number(sku?.reservado || 0));

              if (disponivel < precisa) {
                return {
                  kind: "falha",
                  entry: {
                    pedidoId: order.id,
                    pedidoExternoId: order.pedidoExternoId,
                    canal: order.canal,
                    codigo: "INSUFFICIENT_STOCK",
                    motivo: `Sem estoque suficiente para SKU ${sku?.sku || skuId} (tam ${sku?.tamanho ?? "?"}): precisa ${precisa}, tem ${disponivel}.`,
                  },
                };
              }
            }
          }

          const now = new Date();
          const nfeNumero = await reserveNextNfeNumber(tx, {
            companyId,
            documentModel: "55",
            serie: 1,
            environment: ambiente,
            documentType: "NFE",
          });

          const chaveAcesso = buildMockNfeAccessKey({
            uf: request.company.state || "SP",
            issuerCnpj: request.company.cnpj,
            invoiceNumber: nfeNumero,
            series: "1",
            model: "55",
            issuedAt: now,
            seed: `${companyId}:mkt:${order.id}:${nfeNumero}`,
          });
          const protocolo = `135${String(now.getFullYear()).slice(-2)}${String(Date.now()).slice(-10)}`;

          const docDigits = digitsOnly(order.clienteDoc);
          const valorProdutos = round2(
            orderItems.reduce((acc, i) => acc + Number(i.totalItem || 0), 0),
          );

          const nfe = await tx.nfeDocument.create({
            data: {
              companyId,
              userId: request.user.id,
              status: "AUTHORIZED",
              numero: nfeNumero,
              serie: 1,
              modelo: "55",
              naturezaOperacao: `VENDA MARKETPLACE ${order.canal}`,
              cfop: "5102",
              tipoOperacao: "1",
              finalidade: "1",
              consumoFinal: true,
              indicadorPresenca: "2",
              idDest: "1",
              ambiente,
              chaveAcesso,
              protocolo,
              dataEmissao: now,
              pedidoRef: order.pedidoExternoId.slice(0, 80),
              destinatarioNome: order.clienteNome.slice(0, 255),
              destinatarioCnpj: docDigits.length === 14 ? docDigits : null,
              destinatarioCpf: docDigits.length === 11 ? docDigits : null,
              cStat: "100",
              xMotivo: "Autorizado o uso da NF-e",
              canTransmit: true,
              totals: {
                create: {
                  companyId,
                  valorProdutos,
                  frete: round2(order.frete),
                  desconto: round2(order.desconto),
                  valorTotal: round2(order.total),
                },
              },
              items: {
                create: orderItems.map((item, idx) => {
                  const sku = skusById.get(item.skuId);
                  return {
                    companyId,
                    itemNumber: idx + 1,
                    productCode: sku?.sku || item.skuId.slice(0, 32),
                    ean: sku?.barcode || null,
                    description: `${sku?.etiqueta || sku?.sku || "Calçado"} Tam ${item.numeracao}`.slice(0, 255),
                    ncm: "64039990",
                    cfop: "5102",
                    csosn: "102",
                    origem: 0,
                    unidade: "PAR",
                    quantidade: item.qtdPares,
                    valorUnitario: round2(item.precoPar),
                    valorTotal: round2(item.totalItem),
                  };
                }),
              },
            },
          });

          const dueDate = marcarComoPago ? now : new Date(now.getTime() + 7 * 86_400_000);
          const receivable = await tx.receivable.create({
            data: {
              companyId,
              nfeDocumentId: nfe.id,
              nfeNumber: String(nfeNumero),
              nfeKey: chaveAcesso,
              orderId: order.pedidoExternoId.slice(0, 80),
              clientName: order.clienteNome.slice(0, 255),
              description: `NF-e #${nfeNumero} Marketplace ${order.canal} (${order.pedidoExternoId})`.slice(0, 255),
              amount: round2(order.total),
              paidAmount: marcarComoPago ? round2(order.total) : 0,
              dueDate,
              status: marcarComoPago ? "SETTLED" : "OPEN",
              source: "NFE",
              paymentMethod: `MARKETPLACE_${order.canal}`.slice(0, 60),
              settledAt: marcarComoPago ? now : null,
              settlementMethod: marcarComoPago ? order.canal : null,
            },
          });

          await tx.shoeMarketplaceOrder.update({
            where: { id: order.id },
            data: {
              status: "FATURADO",
              nfId: nfe.id,
              receivableId: receivable.id,
            },
          });

          // Deduct stock per pair in shoe_stock_moves & sync shoe_model_skus
          for (const [skuId, qtdPares] of qtyBySku.entries()) {
            const idempKey = `mkt-nf:${order.id}:${skuId}`.slice(0, 160);
            const existingMove = await tx.shoeStockMove.findUnique({
              where: { idempotencyKey: idempKey },
            });
            if (!existingMove) {
              await tx.shoeStockMove.create({
                data: {
                  companyId,
                  skuId,
                  tipo: "SAIDA",
                  qtdPares,
                  pedidoId: order.id,
                  motivo: `Baixa NF-e #${nfeNumero} Marketplace ${order.canal} (${order.pedidoExternoId})`,
                  operadorId: request.user?.id || "system",
                  idempotencyKey: idempKey,
                },
              });
            }
            await syncSkuStockFromMoves(tx, companyId, skuId);
          }

          return {
            kind: "sucesso",
            entry: {
              pedidoId: order.id,
              pedidoExternoId: order.pedidoExternoId,
              canal: order.canal,
              nfId: nfe.id,
              nfNumero: nfeNumero,
              chaveAcesso,
              receivableId: receivable.id,
              totalPares: order.totalPares,
              total: round2(order.total),
            },
          };
        });

        if (outcome.kind === "sucesso") sucessos.push(outcome.entry);
        else if (outcome.kind === "pulado") pulados.push(outcome.entry);
        else falhas.push(outcome.entry);
      } catch (error) {
        falhas.push({
          pedidoId,
          codigo: error?.code || "BATCH_NFE_ERROR",
          motivo: error?.message || "Erro ao emitir NF-e para o pedido.",
        });
      }
    }

    await writeAudit({
      request,
      action: "marketplaces.fabrica.nota_lote",
      companyId,
      entityType: "NfeDocument",
      metadata: {
        totalSolicitados: uniqueIds.length,
        emitidas: sucessos.length,
        puladas: pulados.length,
        falhas: falhas.length,
      },
    });

    const resumo = {
      total: uniqueIds.length,
      emitidas: sucessos.length,
      puladas: pulados.length,
      falhas: falhas.length,
    };

    return sendSuccess(response, {
      data: { sucessos, pulados, falhas, resumo },
      sucessos,
      pulados,
      falhas,
      resumo,
    });
  }),
);

// ============================================================================
// DEVOLUÇÕES DE MARKETPLACE
// ============================================================================

marketplacesFabricaRouter.get(
  "/devolucoes",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const where = { companyId };
    if (request.query.orderId) where.orderId = assertUuid(request.query.orderId, "orderId");
    if (request.query.status && request.query.status !== "ALL") {
      where.status = String(request.query.status).trim().toUpperCase();
    }

    const returns = await prisma.shoeMarketplaceReturn.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    if (returns.length === 0) {
      return sendSuccess(response, { data: [], devolucoes: [] });
    }

    const orderIds = [...new Set(returns.map((r) => r.orderId))];
    const skuIds = [...new Set(returns.map((r) => r.skuId))];

    const [orders, skus] = await Promise.all([
      prisma.shoeMarketplaceOrder.findMany({
        where: { companyId, id: { in: orderIds } },
        select: { id: true, canal: true, pedidoExternoId: true, clienteNome: true, status: true },
      }),
      prisma.shoeModelSku.findMany({
        where: { companyId, id: { in: skuIds } },
        select: { id: true, sku: true, tamanho: true },
      }),
    ]);

    const ordersById = new Map(orders.map((o) => [o.id, o]));
    const skusById = new Map(skus.map((s) => [s.id, s]));

    const enriched = returns.map((r) =>
      serializeReturn(r, {
        pedido: ordersById.get(r.orderId) || null,
        skuInfo: skusById.get(r.skuId) || null,
      }),
    );

    return sendSuccess(response, { data: enriched, devolucoes: enriched });
  }),
);

marketplacesFabricaRouter.post(
  "/devolucoes",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const orderId = assertUuid(body.orderId, "orderId");
    const order = await prisma.shoeMarketplaceOrder.findFirst({ where: { id: orderId, companyId } });
    if (!order) {
      throw new AppError("Pedido de marketplace não encontrado.", "MARKETPLACE_ORDER_NOT_FOUND", 404);
    }

    const [orderItems, existingReturns] = await Promise.all([
      prisma.shoeMarketplaceItem.findMany({ where: { orderId: order.id } }),
      prisma.shoeMarketplaceReturn.findMany({ where: { companyId, orderId: order.id } }),
    ]);

    const validated = validateMarketplaceReturnPayload({
      body,
      order,
      orderItems,
      existingReturns,
    });

    const returnId = crypto.randomUUID();
    const codigoEtiqueta = `ETQ-DEV-${order.canal}-${returnId.slice(0, 8).toUpperCase()}`;
    const etiquetaUrl =
      body.etiquetaUrl && String(body.etiquetaUrl).trim()
        ? String(body.etiquetaUrl).trim()
        : `/api/companies/${companyId}/marketplaces/devolucoes/${returnId}/etiqueta?codigo=${codigoEtiqueta}`;

    if (!etiquetaUrl) {
      throw new AppError(
        "Etiqueta de devolução (etiquetaUrl) é obrigatória.",
        "RETURN_LABEL_REQUIRED",
        422,
      );
    }

    const created = await prisma.shoeMarketplaceReturn.create({
      data: {
        id: returnId,
        companyId,
        orderId: validated.orderId,
        skuId: validated.skuId,
        qtdPares: validated.qtdPares,
        motivo: validated.motivo,
        etiquetaUrl,
        status: "SOLICITADA",
        estornoValor: validated.estornoValor,
      },
    });

    await writeAudit({
      request,
      action: "marketplaces.fabrica.devolucao.create",
      companyId,
      entityType: "ShoeMarketplaceReturn",
      entityId: created.id,
      metadata: {
        orderId: order.id,
        skuId: created.skuId,
        qtdPares: created.qtdPares,
        estornoValor: round2(created.estornoValor),
        etiquetaUrl,
      },
    });

    const serialized = serializeReturn(created, { codigoEtiqueta });
    return sendSuccess(response, { data: serialized, devolucao: serialized }, 201);
  }),
);

marketplacesFabricaRouter.post(
  "/devolucoes/:id/aprovar",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const id = assertUuid(request.params.id, "id");

    const dev = await prisma.shoeMarketplaceReturn.findFirst({ where: { id, companyId } });
    if (!dev) {
      throw new AppError("Devolução não encontrada.", "RETURN_NOT_FOUND", 404);
    }

    if (dev.status === "APROVADA" || dev.status === "ESTORNADA") {
      throw new AppError(
        "Esta devolução já foi aprovada anteriormente.",
        "RETURN_ALREADY_APPROVED",
        409,
      );
    }

    const order = await prisma.shoeMarketplaceOrder.findFirst({
      where: { id: dev.orderId, companyId },
    });
    if (!order) {
      throw new AppError("Pedido vinculado à devolução não encontrado.", "MARKETPLACE_ORDER_NOT_FOUND", 404);
    }

    const result = await prisma.$transaction(async (tx) => {
      const freshDev = await tx.shoeMarketplaceReturn.findFirst({ where: { id, companyId } });
      if (freshDev?.status === "APROVADA" || freshDev?.status === "ESTORNADA") {
        throw new AppError(
          "Esta devolução já foi aprovada anteriormente.",
          "RETURN_ALREADY_APPROVED",
          409,
        );
      }

      // 1. Volta estoque por par
      const moveIdempKey = `mkt-dev:${dev.id}`.slice(0, 160);
      const existingMove = await tx.shoeStockMove.findUnique({
        where: { idempotencyKey: moveIdempKey },
      });
      if (!existingMove) {
        await tx.shoeStockMove.create({
          data: {
            companyId,
            skuId: dev.skuId,
            tipo: "ENTRADA",
            qtdPares: dev.qtdPares,
            pedidoId: order.id,
            motivo: `Retorno de devolução marketplace (${order.canal} #${order.pedidoExternoId}): ${dev.motivo}`,
            operadorId: request.user?.id || "system",
            idempotencyKey: moveIdempKey,
          },
        });
      }
      const estoqueAtualizado = await syncSkuStockFromMoves(tx, companyId, dev.skuId);

      // 2. Estorno financeiro
      const estornoValor = round2(dev.estornoValor);
      let houveEstornoFinanceiro = false;
      let estornoPayableId = null;

      if (order.receivableId && estornoValor > 0) {
        const rec = await tx.receivable.findFirst({
          where: { id: order.receivableId, companyId },
        });
        if (rec) {
          if (rec.status === "SETTLED") {
            const payable = await tx.payable.create({
              data: {
                companyId,
                description: `Estorno devolução ${order.canal} #${order.pedidoExternoId}`.slice(0, 255),
                category: "ESTORNO_MARKETPLACE",
                dueDate: new Date(),
                amount: estornoValor,
                status: "OPEN",
                source: "MARKETPLACE_RETURN",
                notes: `devolucao_id:${dev.id}`,
              },
            });
            estornoPayableId = payable.id;
            houveEstornoFinanceiro = true;
          } else if (rec.status === "OPEN" || rec.status === "OVERDUE") {
            const novoValor = round2(Math.max(0, Number(rec.amount || 0) - estornoValor));
            if (novoValor <= 0.01) {
              await tx.receivable.update({
                where: { id: rec.id },
                data: {
                  amount: 0,
                  status: "CANCELED",
                  canceledAt: new Date(),
                  cancelReason: `Estorno integral por devolução aprovada (${dev.id})`,
                },
              });
            } else {
              await tx.receivable.update({
                where: { id: rec.id },
                data: {
                  amount: novoValor,
                },
              });
            }
            houveEstornoFinanceiro = true;
          }
        }
      }

      const finalStatus = houveEstornoFinanceiro ? "ESTORNADA" : "APROVADA";
      const updatedDev = await tx.shoeMarketplaceReturn.update({
        where: { id: dev.id },
        data: {
          status: finalStatus,
          aprovadoEm: new Date(),
        },
      });

      // 3. Atualiza status do pedido (DEVOLVIDO vs DEVOLVIDO_PARCIAL)
      const allApprovedReturns = await tx.shoeMarketplaceReturn.findMany({
        where: {
          companyId,
          orderId: order.id,
          status: { in: ["APROVADA", "ESTORNADA"] },
        },
        select: { qtdPares: true },
      });
      const totalDevolvido = allApprovedReturns.reduce((acc, r) => acc + Number(r.qtdPares || 0), 0);
      const orderStatus = totalDevolvido >= Number(order.totalPares || 0) ? "DEVOLVIDO" : "DEVOLVIDO_PARCIAL";

      await tx.shoeMarketplaceOrder.update({
        where: { id: order.id },
        data: { status: orderStatus },
      });

      return { updatedDev, estoqueAtualizado, orderStatus, estornoPayableId };
    });

    await writeAudit({
      request,
      action: "marketplaces.fabrica.devolucao.approve",
      companyId,
      entityType: "ShoeMarketplaceReturn",
      entityId: result.updatedDev.id,
      metadata: {
        orderId: order.id,
        skuId: dev.skuId,
        qtdPares: dev.qtdPares,
        status: result.updatedDev.status,
        orderStatus: result.orderStatus,
        estornoPayableId: result.estornoPayableId,
      },
    });

    const serialized = serializeReturn(result.updatedDev, {
      estoqueAtualizado: result.estoqueAtualizado,
      orderStatus: result.orderStatus,
      estornoPayableId: result.estornoPayableId,
    });

    return sendSuccess(response, {
      data: serialized,
      devolucao: serialized,
      estoqueAtualizado: result.estoqueAtualizado,
      orderStatus: result.orderStatus,
    });
  }),
);
