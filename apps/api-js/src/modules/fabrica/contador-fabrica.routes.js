import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { buildZipBuffer } from "../accountant/accountant-zip.service.js";
import { writeAudit } from "../audit/audit.service.js";
import { round2, round4 } from "./fabrica.service.js";
import { computeStockBalanceFromMoves } from "./fabrica-fase2.service.js";
import {
  buildContadorZipEntries,
  buildContadorZipFileName,
  contadorReadOnlyGuard,
  getCurrentMesAno,
  validateMesAno,
  validateZipTipo,
} from "./fabrica-fase4.service.js";

export const contadorFabricaRouter = Router({ mergeParams: true });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ZIP_OUTPUT_DIR = "/tmp/doxnira-contador-zips";
const ZIP_CACHE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const ZIP_TTL_MS = 60 * 60 * 1000; // 1 hour

// ============================================================================
// MIDDLEWARES: TRAVA READ-ONLY ABSOLUTA + CONTROLE DE ACESSO SEM VAZAMENTO
// ============================================================================

contadorFabricaRouter.use(contadorReadOnlyGuard);

const requireContadorFabricaAccess = asyncHandler(async (request, _response, next) => {
  const { companyId } = request.params;
  if (!companyId || !UUID_RE.test(String(companyId))) {
    throw new AppError("Sem acesso a esta empresa", "CONTADOR_COMPANY_FORBIDDEN", 403);
  }

  const company = await prisma.company.findFirst({
    where: { id: companyId, status: { not: "deleted" } },
    select: {
      id: true,
      ownerId: true,
      legalName: true,
      tradeName: true,
      cnpj: true,
    },
  });

  if (!company) {
    throw new AppError("Sem acesso a esta empresa", "CONTADOR_COMPANY_FORBIDDEN", 403);
  }

  const userId = request.user.id;
  let authorized = false;
  let accountantOfficeId = null;

  // 1. OWNER of the company
  if (company.ownerId === userId) {
    authorized = true;
  }

  // 2. Active CompanyUserRole (OWNER or ADMIN)
  if (!authorized) {
    const companyRole = await prisma.companyUserRole.findUnique({
      where: { companyId_userId: { companyId, userId } },
      select: { role: true, active: true },
    });
    const roleUpper = String(companyRole?.role || "").toUpperCase();
    if (companyRole?.active && (roleUpper === "OWNER" || roleUpper === "ADMIN")) {
      authorized = true;
    }
  }

  // 3. Active ACCOUNTANT membership + active AccountantCompanyLink + active AccountantUserCompanyAccess
  if (!authorized) {
    const memberships = await prisma.accountantMembership.findMany({
      where: { userId, status: "ACTIVE" },
      select: { id: true, officeId: true },
    });

    if (memberships.length > 0) {
      const officeIds = memberships.map((m) => m.officeId);
      const membershipIds = memberships.map((m) => m.id);
      const now = new Date();

      const [activeLink, activeAccess] = await Promise.all([
        prisma.accountantCompanyLink.findFirst({
          where: {
            companyId,
            officeId: { in: officeIds },
            status: "ACTIVE",
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          select: { id: true, officeId: true },
        }),
        prisma.accountantUserCompanyAccess.findFirst({
          where: {
            companyId,
            membershipId: { in: membershipIds },
            revokedAt: null,
          },
          select: { id: true, membershipId: true },
        }),
      ]);

      if (activeLink && activeAccess) {
        const matchedMembership = memberships.find(
          (m) => m.id === activeAccess.membershipId && m.officeId === activeLink.officeId,
        );
        if (matchedMembership) {
          authorized = true;
          accountantOfficeId = matchedMembership.officeId;
        }
      }
    }
  }

  if (!authorized) {
    // Never leak company name or CNPJ!
    throw new AppError("Sem acesso a esta empresa", "CONTADOR_COMPANY_FORBIDDEN", 403);
  }

  request.company = company;
  request.contadorOfficeId = accountantOfficeId;
  next();
});

contadorFabricaRouter.use(requireContadorFabricaAccess);

// ============================================================================
// SHARED DATA LOADERS (READ-ONLY)
// ============================================================================

async function loadNotasDoMes(companyId, startDate, endDate) {
  const [nfeDocs, cteEntries, fiscalDocs] = await Promise.all([
    prisma.nfeDocument.findMany({
      where: {
        companyId,
        deletedAt: null,
        OR: [
          { dataEmissao: { gte: startDate, lte: endDate } },
          { dataEmissao: null, createdAt: { gte: startDate, lte: endDate } },
        ],
      },
      select: {
        id: true,
        numero: true,
        modelo: true,
        serie: true,
        dataEmissao: true,
        createdAt: true,
        status: true,
        chaveAcesso: true,
        xmlAssinado: true,
        xmlTransmitido: true,
        xmlProtocolo: true,
        totals: { select: { valorTotal: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.cteEntry.findMany({
      where: {
        companyId,
        OR: [
          { issueDate: { gte: startDate, lte: endDate } },
          { issueDate: null, createdAt: { gte: startDate, lte: endDate } },
        ],
      },
      select: {
        id: true,
        number: true,
        series: true,
        issueDate: true,
        createdAt: true,
        freightAmount: true,
        status: true,
        accessKey: true,
        xmlContent: true,
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.fiscalDocument.findMany({
      where: {
        companyId,
        OR: [
          { emissionDate: { gte: startDate, lte: endDate } },
          { emissionDate: null, createdAt: { gte: startDate, lte: endDate } },
        ],
      },
      select: {
        id: true,
        invoiceNumber: true,
        model: true,
        documentType: true,
        series: true,
        emissionDate: true,
        createdAt: true,
        totalAmount: true,
        status: true,
        accessKey: true,
        rawXml: true,
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const seenKeys = new Set();
  const notas = [];

  for (const doc of nfeDocs) {
    const key = doc.chaveAcesso || "";
    if (key) seenKeys.add(key);
    const xmlContent = doc.xmlProtocolo || doc.xmlAssinado || doc.xmlTransmitido || null;
    notas.push({
      id: doc.id,
      numero: doc.numero != null ? String(doc.numero) : "",
      modelo: doc.modelo || "55",
      serie: doc.serie != null ? String(doc.serie) : "1",
      dataEmissao: doc.dataEmissao || doc.createdAt,
      valor: round2(doc.totals?.valorTotal || 0),
      status: doc.status || "",
      chaveAcesso: key,
      xmlDisponivel: Boolean(xmlContent && xmlContent.trim().length > 0),
      xmlContent,
      origem: "NFE_DOCUMENT",
    });
  }

  for (const cte of cteEntries) {
    const key = cte.accessKey || "";
    if (key && seenKeys.has(key)) continue;
    if (key) seenKeys.add(key);
    const xmlContent = cte.xmlContent || null;
    notas.push({
      id: cte.id,
      numero: cte.number || "",
      modelo: "57",
      serie: cte.series || "1",
      dataEmissao: cte.issueDate || cte.createdAt,
      valor: round2(cte.freightAmount || 0),
      status: cte.status || "",
      chaveAcesso: key,
      xmlDisponivel: Boolean(xmlContent && xmlContent.trim().length > 0),
      xmlContent,
      origem: "CTE_ENTRY",
    });
  }

  for (const fdoc of fiscalDocs) {
    const key = fdoc.accessKey || "";
    if (key && seenKeys.has(key)) continue;
    if (key) seenKeys.add(key);
    const docType = String(fdoc.documentType || "").toUpperCase();
    const modelo = fdoc.model || (docType.includes("CTE") ? "57" : "55");
    const xmlContent = fdoc.rawXml || null;
    notas.push({
      id: fdoc.id,
      numero: fdoc.invoiceNumber || "",
      modelo,
      serie: fdoc.series || "1",
      dataEmissao: fdoc.emissionDate || fdoc.createdAt,
      valor: round2(fdoc.totalAmount || 0),
      status: fdoc.status || "",
      chaveAcesso: key,
      xmlDisponivel: Boolean(xmlContent && xmlContent.trim().length > 0),
      xmlContent,
      origem: "FISCAL_DOCUMENT",
    });
  }

  return notas;
}

async function loadEstoqueSnapshot(companyId, endDate, isCurrentMonth) {
  const [models, skus, moves] = await Promise.all([
    prisma.shoeModel.findMany({
      where: { companyId },
      select: { id: true, code: true, nomeModelo: true, corNome: true },
    }),
    prisma.shoeModelSku.findMany({
      where: { companyId, active: true },
      orderBy: [{ modelId: "asc" }, { tamanho: "asc" }],
      select: {
        id: true,
        modelId: true,
        sku: true,
        tamanho: true,
        linha: true,
        saldoPares: true,
        reservado: true,
      },
    }),
    isCurrentMonth
      ? []
      : prisma.shoeStockMove.findMany({
          where: { companyId, createdAt: { lte: endDate } },
          select: { skuId: true, tipo: true, qtdPares: true },
        }),
  ]);

  const modelMap = new Map(models.map((m) => [m.id, m]));
  const movesBySku = new Map();
  if (!isCurrentMonth) {
    for (const mv of moves) {
      const list = movesBySku.get(mv.skuId) || [];
      list.push(mv);
      movesBySku.set(mv.skuId, list);
    }
  }

  return skus.map((sku) => {
    const model = modelMap.get(sku.modelId);
    let saldoPares;
    let reservado;
    let disponivel;
    if (isCurrentMonth) {
      saldoPares = Number(sku.saldoPares || 0);
      reservado = Math.max(0, Number(sku.reservado || 0));
      disponivel = Math.max(0, saldoPares - reservado);
    } else {
      const bal = computeStockBalanceFromMoves(movesBySku.get(sku.id) || []);
      saldoPares = bal.saldoPares;
      reservado = bal.reservado;
      disponivel = bal.disponivel;
    }

    return {
      skuId: sku.id,
      sku: sku.sku,
      modelId: sku.modelId,
      code: model?.code || "",
      nomeModelo: model?.nomeModelo || "",
      corNome: model?.corNome || "",
      tamanho: sku.tamanho,
      linha: sku.linha,
      saldoPares,
      reservado,
      disponivel,
    };
  });
}

async function loadOpsComCusteio(companyId, startDate, endDate) {
  const ops = await prisma.shoeProductionOrder.findMany({
    where: { companyId, createdAt: { gte: startDate, lte: endDate } },
    orderBy: { createdAt: "desc" },
  });

  const opIds = ops.map((o) => o.id);
  const costings = opIds.length
    ? await prisma.shoeCosting.findMany({
        where: { companyId, productionOrderId: { in: opIds } },
      })
    : [];
  const costingByOp = new Map(costings.map((c) => [c.productionOrderId, c]));

  return ops.map((op) => {
    const c = costingByOp.get(op.id);
    return {
      id: op.id,
      talaoNumero: op.talaoNumero,
      modelId: op.modelId,
      modeloNomeSnapshot: op.modeloNomeSnapshot,
      corSnapshot: op.corSnapshot,
      grade: op.qtdPorNumeracaoJson,
      qtdTotalPares: op.qtdTotalPares,
      cortados: op.cortados,
      montados: op.montados,
      acabados: op.acabados,
      expedidos: op.expedidos,
      statusPcp: op.statusPcp,
      custoTeoricoTotal: round2(op.custoTeoricoTotal),
      custoTeoricoPar: c
        ? round4(c.custoTeoricoPar)
        : op.qtdTotalPares > 0
          ? round4(Number(op.custoTeoricoTotal || 0) / op.qtdTotalPares)
          : 0,
      custoRealPar: c ? round4(c.custoRealPar) : 0,
      desvioPct: c ? round2(c.desvioPct) : 0,
      dataPrevistaEntrega: op.dataPrevistaEntrega,
      createdAt: op.createdAt,
    };
  });
}

async function loadCusteiosDoMes(companyId, startDate, endDate) {
  const costings = await prisma.shoeCosting.findMany({
    where: { companyId, updatedAt: { gte: startDate, lte: endDate } },
    orderBy: { updatedAt: "desc" },
  });
  const opIds = [...new Set(costings.map((c) => c.productionOrderId))];
  const ops = opIds.length
    ? await prisma.shoeProductionOrder.findMany({
        where: { companyId, id: { in: opIds } },
        select: { id: true, talaoNumero: true, modeloNomeSnapshot: true, corSnapshot: true, qtdTotalPares: true },
      })
    : [];
  const opMap = new Map(ops.map((o) => [o.id, o]));

  return costings.map((c) => {
    const op = opMap.get(c.productionOrderId);
    return {
      id: c.id,
      productionOrderId: c.productionOrderId,
      talaoNumero: op?.talaoNumero || "",
      modelo: op?.modeloNomeSnapshot || "",
      cor: op?.corSnapshot || "",
      qtdTotalPares: op?.qtdTotalPares || 0,
      custoTeoricoPar: round4(c.custoTeoricoPar),
      custoRealPar: round4(c.custoRealPar),
      custoMaterialReal: round2(c.custoMaterialReal),
      custoMaoObra: round2(c.custoMaoObra),
      custoBanca: round2(c.custoBanca),
      custoPerdaCorte: round2(c.custoPerdaCorte),
      custoOverhead: round2(c.custoOverhead),
      custoTooling: round2(c.custoTooling),
      desvioPar: round4(c.desvioPar),
      desvioPct: round2(c.desvioPct),
      alertaEstouro: Boolean(c.alertaEstouro),
      motivoEstouro: c.motivoEstouro || "",
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  });
}

async function loadQualidadeDoMes(companyId, startDate, endDate) {
  const inspections = await prisma.shoeQualityInspection.findMany({
    where: { companyId, createdAt: { gte: startDate, lte: endDate } },
    orderBy: { createdAt: "desc" },
  });
  const opIds = [...new Set(inspections.map((i) => i.productionOrderId))];
  const inspIds = inspections.map((i) => i.id);
  const [ops, defects] = await Promise.all([
    opIds.length
      ? prisma.shoeProductionOrder.findMany({
          where: { companyId, id: { in: opIds } },
          select: { id: true, talaoNumero: true, modeloNomeSnapshot: true, corSnapshot: true },
        })
      : [],
    inspIds.length
      ? prisma.shoeQualityDefect.findMany({
          where: { inspectionId: { in: inspIds } },
          select: { inspectionId: true, tipoDefeito: true, gravidade: true },
        })
      : [],
  ]);

  const opMap = new Map(ops.map((o) => [o.id, o]));
  const defectsByInsp = new Map();
  for (const d of defects) {
    const list = defectsByInsp.get(d.inspectionId) || [];
    list.push(d);
    defectsByInsp.set(d.inspectionId, list);
  }

  return inspections.map((q) => {
    const op = opMap.get(q.productionOrderId);
    const defs = defectsByInsp.get(q.id) || [];
    return {
      id: q.id,
      productionOrderId: q.productionOrderId,
      talaoNumero: op?.talaoNumero || "",
      modelo: op?.modeloNomeSnapshot || "",
      cor: op?.corSnapshot || "",
      gate: q.gate,
      loteTamanho: q.loteTamanho,
      amostraTamanho: q.amostraTamanho,
      aqlNivel: round2(q.aqlNivel),
      defeitosCriticos: q.defeitosCriticos,
      defeitosMaiores: q.defeitosMaiores,
      defeitosMenores: q.defeitosMenores,
      decisao: q.decisao,
      motivo: q.motivo || "",
      laudoUrl: q.laudoUrl || "",
      laudoTexto: q.laudoTexto || "",
      inspectorId: q.inspectorId,
      inspectorNome: q.inspectorNome || "",
      defeitos: defs,
      createdAt: q.createdAt,
    };
  });
}

async function loadVendasDoMes(companyId, startDate, endDate) {
  const [repOrders, salesReps, mktOrders, mktReturns] = await Promise.all([
    prisma.shoeRepOrder.findMany({
      where: { companyId, createdAt: { gte: startDate, lte: endDate } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.shoeSalesRep.findMany({
      where: { companyId },
      select: { id: true, nome: true },
    }),
    prisma.shoeMarketplaceOrder.findMany({
      where: { companyId, createdAt: { gte: startDate, lte: endDate } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.shoeMarketplaceReturn.findMany({
      where: { companyId, createdAt: { gte: startDate, lte: endDate } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const repMap = new Map(salesReps.map((r) => [r.id, r.nome]));
  return {
    repOrders: repOrders.map((r) => ({
      id: r.id,
      repId: r.repId,
      repNome: repMap.get(r.repId) || "",
      clienteId: r.clienteId,
      status: r.status,
      totalPares: r.totalPares,
      totalValor: round2(r.totalValor),
      prontaEntrega: r.prontaEntrega,
      gradeFurada: r.gradeFurada,
      createdAt: r.createdAt,
    })),
    mktOrders: mktOrders.map((m) => ({
      id: m.id,
      canal: m.canal,
      pedidoExternoId: m.pedidoExternoId,
      clienteNome: m.clienteNome,
      status: m.status,
      totalPares: m.totalPares,
      frete: round2(m.frete),
      desconto: round2(m.desconto),
      total: round2(m.total),
      nfId: m.nfId || null,
      createdAt: m.createdAt,
    })),
    devolucoes: mktReturns.map((d) => ({
      id: d.id,
      orderId: d.orderId,
      skuId: d.skuId,
      qtdPares: d.qtdPares,
      motivo: d.motivo,
      status: d.status,
      estornoValor: round2(d.estornoValor),
      createdAt: d.createdAt,
    })),
  };
}

function resolveMesQuery(rawMes) {
  const mes = rawMes ? String(rawMes).trim() : getCurrentMesAno();
  return validateMesAno(mes);
}

// ============================================================================
// ENDPOINTS READ-ONLY DO PORTAL DO CONTADOR FABRICA
// ============================================================================

contadorFabricaRouter.get(
  "/resumo",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { mesAno, startDate, endDate } = resolveMesQuery(request.query.mes);

    const [ops, notas, costings, vendas] = await Promise.all([
      prisma.shoeProductionOrder.findMany({
        where: { companyId, createdAt: { gte: startDate, lte: endDate } },
        select: { id: true, qtdTotalPares: true, acabados: true, expedidos: true, custoTeoricoTotal: true },
      }),
      loadNotasDoMes(companyId, startDate, endDate),
      prisma.shoeCosting.findMany({
        where: { companyId, updatedAt: { gte: startDate, lte: endDate } },
        select: {
          custoMaterialReal: true,
          custoMaoObra: true,
          custoBanca: true,
          custoPerdaCorte: true,
          custoOverhead: true,
          custoTooling: true,
        },
      }),
      loadVendasDoMes(companyId, startDate, endDate),
    ]);

    const paresProduzidos = ops.reduce(
      (acc, op) => acc + Math.max(Number(op.acabados || 0), Number(op.expedidos || 0)),
      0,
    );

    const repSold = vendas.repOrders.filter(
      (r) => r.status === "APROVADO" || r.status === "GEROU_OP",
    );
    const mktSold = vendas.mktOrders.filter((m) =>
      ["FATURADO", "EXPEDIDO", "DEVOLVIDO_PARCIAL", "DEVOLVIDO"].includes(String(m.status).toUpperCase()),
    );
    const paresVendidos =
      repSold.reduce((acc, r) => acc + Number(r.totalPares || 0), 0) +
      mktSold.reduce((acc, m) => acc + Number(m.totalPares || 0), 0);

    const nfeNotas = notas.filter((n) => String(n.modelo) !== "57");
    const valorNfe = round2(nfeNotas.reduce((acc, n) => acc + Number(n.valor || 0), 0));

    let custoProducao = costings.reduce(
      (acc, c) =>
        acc +
        Number(c.custoMaterialReal || 0) +
        Number(c.custoMaoObra || 0) +
        Number(c.custoBanca || 0) +
        Number(c.custoPerdaCorte || 0) +
        Number(c.custoOverhead || 0) +
        Number(c.custoTooling || 0),
      0,
    );
    if (custoProducao === 0 && ops.length > 0) {
      custoProducao = ops.reduce((acc, op) => acc + Number(op.custoTeoricoTotal || 0), 0);
    }

    const devolucoesPares = vendas.devolucoes
      .filter((d) => !["RECUSADA", "CANCELADA"].includes(String(d.status).toUpperCase()))
      .reduce((acc, d) => acc + Number(d.qtdPares || 0), 0);

    return sendSuccess(response, {
      empresa: {
        id: request.company.id,
        nome: request.company.tradeName || request.company.legalName,
        cnpj: request.company.cnpj,
      },
      mesAno,
      readOnly: true,
      totalOps: ops.length,
      paresProduzidos,
      paresVendidos,
      nfeEmitidas: nfeNotas.length,
      valorNfe,
      custoProducao: round2(custoProducao),
      devolucoesPares,
    });
  }),
);

contadorFabricaRouter.get(
  "/ops",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { mesAno, startDate, endDate } = resolveMesQuery(request.query.mes);
    const items = await loadOpsComCusteio(companyId, startDate, endDate);
    return sendSuccess(response, { mesAno, readOnly: true, items, total: items.length });
  }),
);

contadorFabricaRouter.get(
  "/notas",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { mesAno, startDate, endDate } = resolveMesQuery(request.query.mes);
    const notas = await loadNotasDoMes(companyId, startDate, endDate);
    const items = notas.map(({ xmlContent: _xml, ...rest }) => rest);
    return sendSuccess(response, { mesAno, readOnly: true, items, total: items.length });
  }),
);

contadorFabricaRouter.get(
  "/estoque",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { mesAno, endDate, isCurrentMonth } = resolveMesQuery(request.query.mes);
    const items = await loadEstoqueSnapshot(companyId, endDate, isCurrentMonth);
    const totalPares = items.reduce((acc, i) => acc + i.saldoPares, 0);
    const totalReservado = items.reduce((acc, i) => acc + i.reservado, 0);
    const totalDisponivel = items.reduce((acc, i) => acc + i.disponivel, 0);
    return sendSuccess(response, {
      mesAno,
      readOnly: true,
      snapshotTipo: isCurrentMonth ? "ATUAL" : "FECHAMENTO_MES",
      totalPares,
      totalReservado,
      totalDisponivel,
      items,
      total: items.length,
    });
  }),
);

contadorFabricaRouter.get(
  "/custeio",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { mesAno, startDate, endDate } = resolveMesQuery(request.query.mes);
    const items = await loadCusteiosDoMes(companyId, startDate, endDate);
    return sendSuccess(response, { mesAno, readOnly: true, items, total: items.length });
  }),
);

contadorFabricaRouter.get(
  "/qualidade",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { mesAno, startDate, endDate } = resolveMesQuery(request.query.mes);
    const items = await loadQualidadeDoMes(companyId, startDate, endDate);
    return sendSuccess(response, { mesAno, readOnly: true, items, total: items.length });
  }),
);

contadorFabricaRouter.get(
  "/vendas",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { mesAno, startDate, endDate } = resolveMesQuery(request.query.mes);
    const vendas = await loadVendasDoMes(companyId, startDate, endDate);
    return sendSuccess(response, {
      mesAno,
      readOnly: true,
      pedidosRepresentante: vendas.repOrders,
      pedidosMarketplace: vendas.mktOrders,
      devolucoes: vendas.devolucoes,
    });
  }),
);

contadorFabricaRouter.get(
  "/downloads",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const logs = await prisma.shoeAccountantZipLog.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const items = logs.map((log) => ({
      id: log.id,
      mesAno: log.mesAno,
      tipo: log.tipo,
      fileName: log.fileName,
      arquivosQtd: log.arquivosQtd,
      tamanhoBytes: log.tamanhoBytes,
      expiresAt: log.expiresAt,
      expired: new Date(log.expiresAt).getTime() <= Date.now(),
      downloadUrl: `/api/companies/${companyId}/contador-fabrica/zip/${log.downloadToken}/download`,
      createdAt: log.createdAt,
    }));

    return sendSuccess(response, { readOnly: true, items, total: items.length });
  }),
);

// ============================================================================
// GERACAO E DOWNLOAD DE PACOTE ZIP POR MES (COM IDEMPOTENCIA < 5 MIN)
// ============================================================================

contadorFabricaRouter.post(
  "/zip",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const rawMes = body.mes_ano ?? body.mesAno;
    const { mesAno, startDate, endDate, isCurrentMonth } = validateMesAno(rawMes);
    const tipo = validateZipTipo(body.tipo);

    const now = new Date();
    const cacheCutoff = new Date(now.getTime() - ZIP_CACHE_WINDOW_MS);

    // Idempotency < 5 min: reuse existing valid ZIP log if file still exists on disk
    const recentLog = await prisma.shoeAccountantZipLog.findFirst({
      where: {
        accountantUserId: request.user.id,
        companyId,
        mesAno,
        tipo,
        createdAt: { gte: cacheCutoff },
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: "desc" },
    });

    if (recentLog && recentLog.filePath && fs.existsSync(recentLog.filePath)) {
      return sendSuccess(response, {
        id: recentLog.id,
        fileName: recentLog.fileName,
        tipo: recentLog.tipo,
        mesAno: recentLog.mesAno,
        arquivosQtd: recentLog.arquivosQtd,
        tamanhoBytes: recentLog.tamanhoBytes,
        expiresAt: recentLog.expiresAt,
        downloadToken: recentLog.downloadToken,
        downloadUrl: `/api/companies/${companyId}/contador-fabrica/zip/${recentLog.downloadToken}/download`,
        reused: true,
      });
    }

    const includeFiscal = tipo === "FISCAL" || tipo === "COMPLETO";
    const includeFabrica = tipo === "FABRICA" || tipo === "COMPLETO";

    const [notas, ops, estoque, custeios, inspecoes, vendas] = await Promise.all([
      includeFiscal ? loadNotasDoMes(companyId, startDate, endDate) : [],
      includeFabrica ? loadOpsComCusteio(companyId, startDate, endDate) : [],
      includeFabrica ? loadEstoqueSnapshot(companyId, endDate, isCurrentMonth) : [],
      includeFabrica ? loadCusteiosDoMes(companyId, startDate, endDate) : [],
      includeFabrica ? loadQualidadeDoMes(companyId, startDate, endDate) : [],
      includeFabrica
        ? loadVendasDoMes(companyId, startDate, endDate)
        : { repOrders: [], mktOrders: [], devolucoes: [] },
    ]);

    const { entries } = buildContadorZipEntries({
      tipo,
      mesAno,
      company: request.company,
      notas,
      ops,
      estoque,
      custeios,
      inspecoes,
      repOrders: vendas.repOrders,
      mktOrders: vendas.mktOrders,
    });

    const zipBuffer = buildZipBuffer(entries);
    const fileName = buildContadorZipFileName(request.company.cnpj, mesAno, tipo);
    const downloadToken = crypto.randomBytes(24).toString("hex");

    fs.mkdirSync(ZIP_OUTPUT_DIR, { recursive: true });
    const filePath = path.join(ZIP_OUTPUT_DIR, `${downloadToken}_${fileName}`);
    fs.writeFileSync(filePath, zipBuffer);

    const expiresAt = new Date(now.getTime() + ZIP_TTL_MS);
    const ipAddress = String(request.ip || request.socket?.remoteAddress || "").slice(0, 64) || null;

    const createdLog = await prisma.shoeAccountantZipLog.create({
      data: {
        accountantUserId: request.user.id,
        companyId,
        mesAno,
        tipo,
        fileName,
        filePath,
        downloadToken,
        arquivosQtd: entries.length,
        tamanhoBytes: zipBuffer.length,
        expiresAt,
        ipAddress,
      },
    });

    // Also log into accountant_download_logs when user has an active AccountantMembership officeId
    let officeId = request.contadorOfficeId || null;
    if (!officeId) {
      const membership = await prisma.accountantMembership.findFirst({
        where: { userId: request.user.id, status: "ACTIVE" },
        select: { officeId: true },
      });
      officeId = membership?.officeId || null;
    }
    if (officeId) {
      try {
        await prisma.accountantDownloadLog.create({
          data: {
            companyId,
            officeId,
            userId: request.user.id,
            userName: request.user.name || request.user.email || "Contador",
            resourceType: `FABRICA_ZIP_${tipo}`,
            fileName,
            ipAddress,
          },
        });
      } catch {
        // Non-fatal: primary log is already saved in shoe_accountant_zip_logs
      }
    }

    await writeAudit({
      request,
      action: "contador_fabrica.zip.generate",
      companyId,
      entityType: "ShoeAccountantZipLog",
      entityId: createdLog.id,
      metadata: {
        mesAno,
        tipo,
        fileName,
        arquivosQtd: entries.length,
        tamanhoBytes: zipBuffer.length,
      },
    });

    return sendSuccess(
      response,
      {
        id: createdLog.id,
        fileName: createdLog.fileName,
        tipo: createdLog.tipo,
        mesAno: createdLog.mesAno,
        arquivosQtd: createdLog.arquivosQtd,
        tamanhoBytes: createdLog.tamanhoBytes,
        expiresAt: createdLog.expiresAt,
        downloadToken: createdLog.downloadToken,
        downloadUrl: `/api/companies/${companyId}/contador-fabrica/zip/${createdLog.downloadToken}/download`,
        reused: false,
      },
      201,
    );
  }),
);

contadorFabricaRouter.get(
  "/zip/:token/download",
  asyncHandler(async (request, response) => {
    const { companyId, token } = request.params;
    const log = await prisma.shoeAccountantZipLog.findFirst({
      where: { downloadToken: String(token || ""), companyId },
    });

    if (!log) {
      throw new AppError("Pacote ZIP não encontrado.", "ZIP_NOT_FOUND", 404);
    }
    if (new Date(log.expiresAt).getTime() <= Date.now()) {
      throw new AppError("Link de download do pacote ZIP expirado.", "ZIP_EXPIRED", 410);
    }
    if (!log.filePath || !fs.existsSync(log.filePath)) {
      throw new AppError("Arquivo ZIP não está mais disponível no servidor.", "ZIP_FILE_UNAVAILABLE", 410);
    }

    response.setHeader("Content-Type", "application/zip");
    response.setHeader("Content-Disposition", `attachment; filename="${log.fileName}"`);
    response.setHeader("Content-Length", String(fs.statSync(log.filePath).size));

    const stream = fs.createReadStream(log.filePath);
    stream.on("error", (err) => {
      if (!response.headersSent) {
        response.status(500).json({ error: { code: "ZIP_STREAM_ERROR", message: err.message } });
      }
    });
    stream.pipe(response);
  }),
);
