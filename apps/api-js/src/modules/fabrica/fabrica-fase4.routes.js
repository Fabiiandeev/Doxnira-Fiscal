import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import {
  aggregateDashboardCards,
  resolveDashboardPeriod,
} from "./fabrica-fase4.service.js";

export const fabricaFase4Router = Router({ mergeParams: true });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeColor(value) {
  return String(value || "").trim().toLowerCase();
}

// ============================================================================
// 4.1 DASHBOARD DE FABRICA — 7 CARDS CONSOLIDADOS
// GET /api/companies/:companyId/fabrica/dashboard
// ============================================================================

fabricaFase4Router.get(
  "/dashboard",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { periodo, inicio, fim, modeloId, cor } = request.query;

    const now = new Date();
    const resolvedPeriod = resolveDashboardPeriod({ periodo, inicio, fim, now });
    const { startDate, endDate, prevStartDate, prevEndDate } = resolvedPeriod;

    const rawModeloId = String(modeloId || "").trim();
    const rawCor = String(cor || "").trim();
    const hasModeloFilter = rawModeloId.length > 0;
    const hasCorFilter = rawCor.length > 0;
    const filterActive = hasModeloFilter || hasCorFilter;

    // Load all models for this company once (populates filter options + drives model/color filtering)
    const allModels = await prisma.shoeModel.findMany({
      where: { companyId },
      orderBy: { nomeModelo: "asc" },
      select: {
        id: true,
        code: true,
        nomeModelo: true,
        corNome: true,
        gradeInicio: true,
        gradeFim: true,
        status: true,
      },
    });

    const modelosDisponiveis = allModels.map((m) => ({
      id: m.id,
      code: m.code,
      nomeModelo: m.nomeModelo,
      corNome: m.corNome,
    }));

    const coresMap = new Map();
    for (const m of allModels) {
      const key = normalizeColor(m.corNome);
      if (key && !coresMap.has(key)) {
        coresMap.set(key, m.corNome);
      }
    }
    const coresDisponiveis = [...coresMap.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));

    // Filter models by modeloId (if valid UUID) and cor (case-insensitive)
    let filteredModels = allModels;
    if (hasModeloFilter) {
      if (!UUID_RE.test(rawModeloId)) {
        filteredModels = [];
      } else {
        filteredModels = filteredModels.filter((m) => m.id === rawModeloId);
      }
    }
    if (hasCorFilter) {
      const targetCor = normalizeColor(rawCor);
      filteredModels = filteredModels.filter((m) => normalizeColor(m.corNome) === targetCor);
    }

    const filtros = {
      periodo: resolvedPeriod.periodo,
      inicio: startDate.toISOString(),
      fim: endDate.toISOString(),
      modeloId: rawModeloId || "",
      cor: rawCor || "",
    };

    // If filter matched no models, return 7 zeroed cards cleanly (no 500, no nulls)
    if (filterActive && filteredModels.length === 0) {
      const emptyCards = aggregateDashboardCards({ now });
      return sendSuccess(response, {
        ...emptyCards,
        filtros,
        modelosDisponiveis,
        coresDisponiveis,
      });
    }

    const filteredModelIds = filteredModels.map((m) => m.id);
    const filteredModelIdSet = new Set(filteredModelIds);
    const modelWhere = filterActive ? { modelId: { in: filteredModelIds } } : {};

    // Stage 1: Parallel top-level queries (no N+1)
    const [
      skus,
      orders,
      prevOrders,
      stageLogs,
      prevStageLogs,
      inspections,
      costings,
      repOrders,
      salesReps,
      mktOrders,
      mktReturns,
      dispatches,
      companyPayablesBanca,
      companyReceivables,
    ] = await Promise.all([
      prisma.shoeModelSku.findMany({
        where: { companyId, ...modelWhere },
        select: {
          id: true,
          modelId: true,
          sku: true,
          tamanho: true,
          linha: true,
          saldoPares: true,
          reservado: true,
          active: true,
        },
      }),
      prisma.shoeProductionOrder.findMany({
        where: {
          companyId,
          createdAt: { gte: startDate, lte: endDate },
          ...modelWhere,
        },
        select: {
          id: true,
          talaoNumero: true,
          modelId: true,
          corSnapshot: true,
          qtdTotalPares: true,
          acabados: true,
          expedidos: true,
          statusPcp: true,
          dataPrevistaEntrega: true,
          custoTeoricoTotal: true,
          createdAt: true,
        },
      }),
      prisma.shoeProductionOrder.findMany({
        where: {
          companyId,
          createdAt: { gte: prevStartDate, lte: prevEndDate },
          ...modelWhere,
        },
        select: {
          id: true,
          acabados: true,
          expedidos: true,
        },
      }),
      prisma.shoeStageLog.findMany({
        where: {
          companyId,
          dataHora: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          talaoId: true,
          etapa: true,
          qtdApontada: true,
        },
      }),
      prisma.shoeStageLog.findMany({
        where: {
          companyId,
          dataHora: { gte: prevStartDate, lte: prevEndDate },
        },
        select: {
          id: true,
          talaoId: true,
          etapa: true,
          qtdApontada: true,
        },
      }),
      prisma.shoeQualityInspection.findMany({
        where: {
          companyId,
          createdAt: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          productionOrderId: true,
          decisao: true,
        },
      }),
      prisma.shoeCosting.findMany({
        where: {
          companyId,
          updatedAt: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          productionOrderId: true,
          custoTeoricoPar: true,
          custoRealPar: true,
          custoMaterialReal: true,
          custoMaoObra: true,
          custoBanca: true,
          custoPerdaCorte: true,
          custoOverhead: true,
          custoTooling: true,
          desvioPct: true,
          alertaEstouro: true,
        },
      }),
      prisma.shoeRepOrder.findMany({
        where: {
          companyId,
          createdAt: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          repId: true,
          clienteId: true,
          modelId: true,
          status: true,
          totalPares: true,
          totalValor: true,
        },
      }),
      prisma.shoeSalesRep.findMany({
        where: { companyId },
        select: {
          id: true,
          nome: true,
        },
      }),
      prisma.shoeMarketplaceOrder.findMany({
        where: {
          companyId,
          createdAt: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          canal: true,
          status: true,
          totalPares: true,
          total: true,
          receivableId: true,
        },
      }),
      prisma.shoeMarketplaceReturn.findMany({
        where: {
          companyId,
          createdAt: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          orderId: true,
          skuId: true,
          qtdPares: true,
          status: true,
        },
      }),
      prisma.shoeWorkshopDispatch.findMany({
        where: {
          companyId,
          payableId: { not: null },
        },
        select: {
          id: true,
          talaoId: true,
          payableId: true,
        },
      }),
      prisma.payable.findMany({
        where: {
          companyId,
          OR: [
            { source: "BANCA_PESPONTO" },
            { category: { contains: "Banca", mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          amount: true,
          status: true,
          dueDate: true,
          source: true,
        },
      }),
      prisma.receivable.findMany({
        where: {
          companyId,
          OR: [
            { paymentMethod: { startsWith: "MARKETPLACE_" } },
            { source: { in: ["FABRICA", "MARKETPLACE", "NFE"] } },
          ],
        },
        select: {
          id: true,
          clientId: true,
          amount: true,
          paidAmount: true,
          dueDate: true,
          status: true,
          source: true,
          paymentMethod: true,
        },
      }),
    ]);

    // Collect referenced IDs for Stage 2 batch queries
    const knownOrderIds = new Set(orders.map((o) => o.id));
    const referencedOrderIds = new Set();
    for (const i of inspections) {
      if (!knownOrderIds.has(i.productionOrderId)) referencedOrderIds.add(i.productionOrderId);
    }
    for (const c of costings) {
      if (!knownOrderIds.has(c.productionOrderId)) referencedOrderIds.add(c.productionOrderId);
    }
    for (const l of stageLogs) {
      if (!knownOrderIds.has(l.talaoId)) referencedOrderIds.add(l.talaoId);
    }
    for (const l of prevStageLogs) {
      if (!knownOrderIds.has(l.talaoId)) referencedOrderIds.add(l.talaoId);
    }

    const inspectionIds = inspections.map((i) => i.id);
    const repOrderIds = repOrders.map((o) => o.id);
    const mktOrderIds = mktOrders.map((o) => o.id);

    const existingPayableIds = new Set(companyPayablesBanca.map((p) => p.id));
    const extraPayableIds = dispatches
      .map((d) => d.payableId)
      .filter((id) => id && !existingPayableIds.has(id));

    const existingReceivableIds = new Set(companyReceivables.map((r) => r.id));
    const extraReceivableIds = mktOrders
      .map((o) => o.receivableId)
      .filter((id) => id && !existingReceivableIds.has(id));

    // Stage 2: Parallel child batch queries
    const [
      referencedOrders,
      allDefects,
      repOrderItems,
      mktItems,
      extraPayables,
      extraReceivables,
    ] = await Promise.all([
      referencedOrderIds.size > 0
        ? prisma.shoeProductionOrder.findMany({
            where: { companyId, id: { in: [...referencedOrderIds] } },
            select: {
              id: true,
              talaoNumero: true,
              modelId: true,
              qtdTotalPares: true,
            },
          })
        : [],
      inspectionIds.length > 0
        ? prisma.shoeQualityDefect.findMany({
            where: { inspectionId: { in: inspectionIds } },
            select: {
              id: true,
              inspectionId: true,
              tipoDefeito: true,
            },
          })
        : [],
      repOrderIds.length > 0
        ? prisma.shoeRepOrderItem.findMany({
            where: { orderId: { in: repOrderIds } },
            select: {
              id: true,
              orderId: true,
              skuId: true,
              qtdPares: true,
              totalItem: true,
            },
          })
        : [],
      mktOrderIds.length > 0
        ? prisma.shoeMarketplaceItem.findMany({
            where: { orderId: { in: mktOrderIds } },
            select: {
              id: true,
              orderId: true,
              skuId: true,
              qtdPares: true,
              totalItem: true,
            },
          })
        : [],
      extraPayableIds.length > 0
        ? prisma.payable.findMany({
            where: { companyId, id: { in: extraPayableIds } },
            select: {
              id: true,
              amount: true,
              status: true,
              dueDate: true,
              source: true,
            },
          })
        : [],
      extraReceivableIds.length > 0
        ? prisma.receivable.findMany({
            where: { companyId, id: { in: extraReceivableIds } },
            select: {
              id: true,
              clientId: true,
              amount: true,
              paidAmount: true,
              dueDate: true,
              status: true,
              source: true,
              paymentMethod: true,
            },
          })
        : [],
    ]);

    const orderMetaById = new Map();
    for (const o of orders) orderMetaById.set(o.id, o);
    for (const o of referencedOrders) orderMetaById.set(o.id, o);

    const allowedSkuIds = new Set(skus.map((s) => s.id));

    // Apply model/color filter to stageLogs, inspections, defects, costings
    const filteredStageLogs = filterActive
      ? stageLogs.filter((l) => {
          const op = orderMetaById.get(l.talaoId);
          return op && filteredModelIdSet.has(op.modelId);
        })
      : stageLogs;

    const filteredPrevStageLogs = filterActive
      ? prevStageLogs.filter((l) => {
          const op = orderMetaById.get(l.talaoId);
          return op && filteredModelIdSet.has(op.modelId);
        })
      : prevStageLogs;

    const filteredInspections = filterActive
      ? inspections.filter((i) => {
          const op = orderMetaById.get(i.productionOrderId);
          return op && filteredModelIdSet.has(op.modelId);
        })
      : inspections;

    const filteredInspectionIdSet = new Set(filteredInspections.map((i) => i.id));
    const filteredDefects = filterActive
      ? allDefects.filter((d) => filteredInspectionIdSet.has(d.inspectionId))
      : allDefects;

    const filteredCostings = (filterActive
      ? costings.filter((c) => {
          const op = orderMetaById.get(c.productionOrderId);
          return op && filteredModelIdSet.has(op.modelId);
        })
      : costings
    ).map((c) => ({
      ...c,
      talaoNumero: orderMetaById.get(c.productionOrderId)?.talaoNumero || "",
    }));

    // Merge payables & receivables
    const allPayables = [...companyPayablesBanca, ...extraPayables];
    const mktReceivableIdSet = new Set(mktOrders.map((o) => o.receivableId).filter(Boolean));
    const repClientIdSet = new Set(repOrders.map((o) => o.clienteId).filter(Boolean));
    const mergedReceivables = [...companyReceivables, ...extraReceivables].filter((r) => {
      if (mktReceivableIdSet.has(r.id)) return true;
      if (String(r.paymentMethod || "").startsWith("MARKETPLACE_")) return true;
      if (r.source === "FABRICA" || r.source === "MARKETPLACE") return true;
      if (r.clientId && repClientIdSet.has(r.clientId)) return true;
      return false;
    });

    const cards = aggregateDashboardCards({
      models: filteredModels,
      skus,
      orders,
      prevOrders,
      stageLogs: filteredStageLogs,
      prevStageLogs: filteredPrevStageLogs,
      inspections: filteredInspections,
      defects: filteredDefects,
      costings: filteredCostings,
      repOrders,
      repOrderItems,
      salesReps,
      mktOrders,
      mktItems,
      mktReturns,
      receivables: mergedReceivables,
      payables: allPayables,
      filterByModelOrColor: filterActive,
      allowedSkuIds,
      now,
    });

    return sendSuccess(response, {
      ...cards,
      filtros,
      modelosDisponiveis,
      coresDisponiveis,
    });
  }),
);
