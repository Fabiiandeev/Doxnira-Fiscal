import crypto from "node:crypto";
import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import { assertUuid, round2, round4 } from "./fabrica.service.js";
import {
  BLOCKING_QUALITY_DECISIONS,
  INDUSTRY_COST_BENCHMARKS,
  ISO_2859_1_LEVEL_II_TABLE,
  QUALITY_DECISIONS,
  buildQualityLaudo,
  computeGatesStatus,
  detectBrokenSizeRun,
  ensureSecondLineSkus,
  evaluateLabTest,
  getIso2859SampleSize,
  recalculateOrderCosting,
  recalculateOrderCostingSafe,
  serializeCosting,
  serializeCostingItem,
  syncSkuStockFromMoves,
  validateQualityInspectionPayload,
} from "./fabrica-fase2.service.js";

export const fabricaFase2Router = Router({ mergeParams: true });

function extractIdempotencyKey(request) {
  const fromBody = request.body?.idempotencyKey;
  const fromHeader = request.headers?.["idempotency-key"];
  const raw = fromBody !== undefined && fromBody !== null && String(fromBody).trim()
    ? String(fromBody).trim()
    : fromHeader && String(fromHeader).trim()
      ? String(fromHeader).trim()
      : null;
  return raw ? raw.slice(0, 160) : null;
}

function getOperatorId(request, fallbackField = null) {
  const explicit = fallbackField ? String(fallbackField).trim() : "";
  if (explicit) return explicit.slice(0, 120);
  const fromUser = request.user?.id || request.user?.email || request.user?.name || "system";
  return String(fromUser).slice(0, 120);
}

function serializeInspection(insp) {
  if (!insp) return null;
  return {
    ...insp,
    aqlNivel: round2(insp.aqlNivel),
  };
}

function serializeLabTest(test) {
  if (!test) return null;
  return {
    ...test,
    resultadoValor: round4(test.resultadoValor),
    limiteMin: test.limiteMin !== null && test.limiteMin !== undefined ? round4(test.limiteMin) : null,
    limiteMax: test.limiteMax !== null && test.limiteMax !== undefined ? round4(test.limiteMax) : null,
  };
}

function serializeSkuStock(sku) {
  if (!sku) return null;
  const saldoPares = Number(sku.saldoPares || 0);
  const reservado = Number(sku.reservado || 0);
  return {
    ...sku,
    precoVenda:
      sku.precoVenda !== null && sku.precoVenda !== undefined ? round2(sku.precoVenda) : null,
    saldoPares,
    reservado,
    disponivel: Math.max(0, saldoPares - reservado),
  };
}

// ============================================================================
// 2.1 QUALIDADE (/api/companies/:companyId/fabrica/qualidade)
// ============================================================================

fabricaFase2Router.get(
  "/qualidade/sugestao/:talaoId",
  asyncHandler(async (request, response) => {
    const { companyId, talaoId } = request.params;
    assertUuid(talaoId, "talaoId");

    const talao = await prisma.shoeProductionOrder.findFirst({
      where: { id: talaoId, companyId },
    });
    if (!talao) {
      throw new AppError("Talão / Ordem de produção não encontrado.", "ORDER_NOT_FOUND", 404);
    }

    const inspections = await prisma.shoeQualityInspection.findMany({
      where: { companyId, productionOrderId: talaoId },
      orderBy: { createdAt: "asc" },
    });

    const loteTamanho = Number(talao.qtdTotalPares);
    const amostraSugerida = getIso2859SampleSize(loteTamanho);
    const { proximoGate, gatesStatus } = computeGatesStatus(inspections);

    return sendSuccess(response, {
      talaoId: talao.id,
      talaoNumero: talao.talaoNumero,
      statusPcp: talao.statusPcp,
      loteTamanho,
      proximoGate,
      amostraSugerida,
      tabelaIso: ISO_2859_1_LEVEL_II_TABLE,
      gatesStatus,
      totalInspecoes: inspections.length,
    });
  }),
);

fabricaFase2Router.get(
  "/qualidade",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { talaoId, gate, decisao } = request.query;
    const page = Math.max(1, Number.parseInt(String(request.query.page || 1), 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(request.query.pageSize || 20), 10) || 20));

    const where = { companyId };
    if (talaoId) {
      assertUuid(talaoId, "talaoId");
      where.productionOrderId = String(talaoId);
    }
    if (gate) where.gate = String(gate).trim().toUpperCase();
    if (decisao) where.decisao = String(decisao).trim().toUpperCase();

    const [total, inspections] = await Promise.all([
      prisma.shoeQualityInspection.count({ where }),
      prisma.shoeQualityInspection.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const inspIds = inspections.map((i) => i.id);
    const orderIds = [...new Set(inspections.map((i) => i.productionOrderId))];

    const [orders, defects, labTests] = await Promise.all([
      orderIds.length
        ? prisma.shoeProductionOrder.findMany({
            where: { companyId, id: { in: orderIds } },
          })
        : [],
      inspIds.length
        ? prisma.shoeQualityDefect.findMany({
            where: { inspectionId: { in: inspIds } },
            select: { inspectionId: true },
          })
        : [],
      inspIds.length
        ? prisma.shoeLabTest.findMany({
            where: { inspectionId: { in: inspIds } },
            select: { inspectionId: true, aprovado: true },
          })
        : [],
    ]);

    const modelIds = [...new Set(orders.map((o) => o.modelId))];
    const models = modelIds.length
      ? await prisma.shoeModel.findMany({ where: { companyId, id: { in: modelIds } } })
      : [];

    const orderMap = new Map(orders.map((o) => [o.id, o]));
    const modelMap = new Map(models.map((m) => [m.id, m]));

    const defectCountMap = new Map();
    for (const d of defects) {
      defectCountMap.set(d.inspectionId, (defectCountMap.get(d.inspectionId) || 0) + 1);
    }
    const labStatsMap = new Map();
    for (const l of labTests) {
      const entry = labStatsMap.get(l.inspectionId) || { total: 0, reprovados: 0 };
      entry.total += 1;
      if (!l.aprovado) entry.reprovados += 1;
      labStatsMap.set(l.inspectionId, entry);
    }

    const items = inspections.map((insp) => {
      const talao = orderMap.get(insp.productionOrderId) || null;
      const model = talao ? modelMap.get(talao.modelId) || null : null;
      const labStats = labStatsMap.get(insp.id) || { total: 0, reprovados: 0 };
      return {
        ...serializeInspection(insp),
        talao: talao
          ? {
              id: talao.id,
              talaoNumero: talao.talaoNumero,
              qtdTotalPares: talao.qtdTotalPares,
              statusPcp: talao.statusPcp,
              modeloNomeSnapshot: talao.modeloNomeSnapshot,
              corSnapshot: talao.corSnapshot,
            }
          : null,
        model: model
          ? {
              id: model.id,
              code: model.code,
              nomeModelo: model.nomeModelo,
              corNome: model.corNome,
              gradeInicio: model.gradeInicio,
              gradeFim: model.gradeFim,
            }
          : null,
        defeitosCount: defectCountMap.get(insp.id) || 0,
        labTestsCount: labStats.total,
        labReprovadosCount: labStats.reprovados,
      };
    });

    return sendSuccess(response, {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  }),
);

fabricaFase2Router.post(
  "/qualidade",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const talaoId = assertUuid(body.productionOrderId || body.talaoId, "productionOrderId");

    const explicitIdempotencyKey = extractIdempotencyKey(request);
    if (explicitIdempotencyKey) {
      const duplicate = await prisma.shoeQualityInspection.findUnique({
        where: { idempotencyKey: explicitIdempotencyKey },
      });
      if (duplicate) {
        throw new AppError(
          "Inspeção de qualidade duplicada para esta idempotencyKey.",
          "QUALITY_INSPECTION_DUPLICATE",
          409,
        );
      }
    }
    const idempotencyKey = explicitIdempotencyKey || crypto.randomUUID();

    const talao = await prisma.shoeProductionOrder.findFirst({
      where: { id: talaoId, companyId },
    });
    if (!talao) {
      throw new AppError("Talão / Ordem de produção não encontrado.", "ORDER_NOT_FOUND", 404);
    }

    const [model, existingInspections] = await Promise.all([
      prisma.shoeModel.findFirst({ where: { id: talao.modelId, companyId } }),
      prisma.shoeQualityInspection.findMany({
        where: { companyId, productionOrderId: talaoId },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const validated = validateQualityInspectionPayload({
      body,
      talao,
      existingInspections,
    });

    const inspectorId = getOperatorId(request, body.inspectorId);
    const inspectorNome = body.inspectorNome
      ? String(body.inspectorNome).trim().slice(0, 160)
      : request.user?.name || request.user?.email || null;

    const result = await prisma.$transaction(async (tx) => {
      const inspection = await tx.shoeQualityInspection.create({
        data: {
          companyId,
          productionOrderId: talaoId,
          gate: validated.gate,
          loteTamanho: validated.loteTamanho,
          amostraTamanho: validated.amostraTamanho,
          aqlNivel: validated.aqlNivel,
          defeitosCriticos: validated.defeitosCriticos,
          defeitosMaiores: validated.defeitosMaiores,
          defeitosMenores: validated.defeitosMenores,
          decisao: validated.decisao,
          motivo: validated.motivo,
          inspectorId,
          inspectorNome,
          idempotencyKey,
        },
      });

      const createdDefects = [];
      for (const d of validated.defeitos) {
        const savedDefect = await tx.shoeQualityDefect.create({
          data: {
            inspectionId: inspection.id,
            parSkuId: d.parSkuId,
            tipoDefeito: d.tipoDefeito,
            gravidade: d.gravidade,
            fotoUrl: d.fotoUrl,
            descricao: d.descricao,
            etapaOndeEncontrado: d.etapaOndeEncontrado,
          },
        });
        createdDefects.push(savedDefect);
      }

      const createdLabTests = [];
      for (const lt of validated.labTests) {
        const savedLab = await tx.shoeLabTest.create({
          data: {
            inspectionId: inspection.id,
            teste: lt.teste,
            subtipo: lt.subtipo,
            resultadoValor: lt.resultadoValor,
            unidade: lt.unidade,
            limiteMin: lt.limiteMin,
            limiteMax: lt.limiteMax,
            aprovado: lt.aprovado,
            observacao: lt.observacao,
          },
        });
        createdLabTests.push(savedLab);
      }

      let segundaLinhaSkus = [];
      if (validated.decisao === "SEGUNDA_LINHA") {
        segundaLinhaSkus = await ensureSecondLineSkus(tx, {
          companyId,
          model,
          talao,
          tamanhosInformados: body.tamanhosSegundaLinha || [],
          precoSegundaLinha: body.precoSegundaLinha ?? null,
        });
      }

      let updatedTalao = talao;
      let finalInspection = inspection;

      if (BLOCKING_QUALITY_DECISIONS.includes(validated.decisao)) {
        updatedTalao = await tx.shoeProductionOrder.update({
          where: { id: talaoId },
          data: { statusPcp: "BLOQUEADO_QUALIDADE" },
        });
      } else if (validated.decisao === "APROVADO" && Boolean(body.gerarLaudo)) {
        const laudo = buildQualityLaudo({
          inspection,
          talao,
          model,
          defeitos: createdDefects,
          labTests: createdLabTests,
        });
        finalInspection = await tx.shoeQualityInspection.update({
          where: { id: inspection.id },
          data: {
            laudoTexto: laudo.texto,
            laudoUrl: `/api/companies/${companyId}/fabrica/qualidade/${inspection.id}/laudo?format=html`,
            laudoGeradoEm: new Date(),
          },
        });
        if (talao.statusPcp === "BLOQUEADO_QUALIDADE" && !createdLabTests.some((t) => !t.aprovado)) {
          updatedTalao = await tx.shoeProductionOrder.update({
            where: { id: talaoId },
            data: { statusPcp: "Em Produção" },
          });
        }
      }

      return {
        inspection: finalInspection,
        defeitos: createdDefects,
        labTests: createdLabTests,
        segundaLinhaSkus,
        talao: updatedTalao,
      };
    });

    await writeAudit({
      request,
      action: "fabrica.qualidade.create",
      companyId,
      entityType: "ShoeQualityInspection",
      entityId: result.inspection.id,
      metadata: {
        talaoId,
        gate: result.inspection.gate,
        decisao: result.inspection.decisao,
        amostraTamanho: result.inspection.amostraTamanho,
        defeitosCount: result.defeitos.length,
        labTestsCount: result.labTests.length,
        statusPcp: result.talao.statusPcp,
      },
    });

    await recalculateOrderCostingSafe(companyId, talaoId);

    return sendSuccess(
      response,
      {
        inspection: serializeInspection(result.inspection),
        defeitos: result.defeitos,
        labTests: result.labTests.map(serializeLabTest),
        segundaLinhaSkus: result.segundaLinhaSkus.map(serializeSkuStock),
        talao: {
          id: result.talao.id,
          talaoNumero: result.talao.talaoNumero,
          statusPcp: result.talao.statusPcp,
        },
      },
      201,
    );
  }),
);

fabricaFase2Router.get(
  "/qualidade/:id",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "inspectionId");

    const inspection = await prisma.shoeQualityInspection.findFirst({
      where: { id, companyId },
    });
    if (!inspection) {
      throw new AppError("Inspeção de qualidade não encontrada.", "INSPECTION_NOT_FOUND", 404);
    }

    const [defeitos, labTests, talao, historicoTalao] = await Promise.all([
      prisma.shoeQualityDefect.findMany({
        where: { inspectionId: id },
        orderBy: { createdAt: "asc" },
      }),
      prisma.shoeLabTest.findMany({
        where: { inspectionId: id },
        orderBy: { createdAt: "asc" },
      }),
      prisma.shoeProductionOrder.findFirst({
        where: { id: inspection.productionOrderId, companyId },
      }),
      prisma.shoeQualityInspection.findMany({
        where: { companyId, productionOrderId: inspection.productionOrderId },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const model = talao
      ? await prisma.shoeModel.findFirst({ where: { id: talao.modelId, companyId } })
      : null;

    return sendSuccess(response, {
      inspection: serializeInspection(inspection),
      defeitos,
      labTests: labTests.map(serializeLabTest),
      talao,
      model,
      historicoTalao: historicoTalao.map(serializeInspection),
    });
  }),
);

fabricaFase2Router.patch(
  "/qualidade/:id",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "inspectionId");

    const inspection = await prisma.shoeQualityInspection.findFirst({
      where: { id, companyId },
    });
    if (!inspection) {
      throw new AppError("Inspeção de qualidade não encontrada.", "INSPECTION_NOT_FOUND", 404);
    }

    const body = request.body || {};
    const data = {};

    if (body.decisao !== undefined) {
      const decisao = String(body.decisao).trim().toUpperCase();
      if (!QUALITY_DECISIONS.includes(decisao)) {
        throw new AppError(
          `Decisão inválida. Use: ${QUALITY_DECISIONS.join(", ")}.`,
          "INVALID_QUALITY_DECISION",
          422,
          [],
          { field: "decisao" },
        );
      }

      if (decisao === "APROVADO") {
        const failedLab = await prisma.shoeLabTest.findFirst({
          where: { inspectionId: id, aprovado: false },
        });
        if (failedLab) {
          throw new AppError(
            `Teste lab reprovado (${failedLab.teste}): não é possível aprovar esta inspeção.`,
            "LAB_TEST_FAILED",
            422,
          );
        }
      }
      data.decisao = decisao;
    }

    if (body.motivo !== undefined) {
      data.motivo = body.motivo ? String(body.motivo).trim() : null;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.shoeQualityInspection.update({
        where: { id },
        data,
      });

      if (data.decisao && BLOCKING_QUALITY_DECISIONS.includes(data.decisao)) {
        await tx.shoeProductionOrder.update({
          where: { id: inspection.productionOrderId },
          data: { statusPcp: "BLOQUEADO_QUALIDADE" },
        });
      }

      return saved;
    });

    await writeAudit({
      request,
      action: "fabrica.qualidade.update",
      companyId,
      entityType: "ShoeQualityInspection",
      entityId: id,
      metadata: { updatedFields: Object.keys(data), decisao: updated.decisao },
    });

    return sendSuccess(response, { inspection: serializeInspection(updated) });
  }),
);

fabricaFase2Router.post(
  "/qualidade/:id/lab",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "inspectionId");

    const inspection = await prisma.shoeQualityInspection.findFirst({
      where: { id, companyId },
    });
    if (!inspection) {
      throw new AppError("Inspeção de qualidade não encontrada.", "INSPECTION_NOT_FOUND", 404);
    }

    const evaluated = evaluateLabTest(request.body);

    const labTest = await prisma.shoeLabTest.create({
      data: {
        inspectionId: id,
        teste: evaluated.teste,
        subtipo: evaluated.subtipo,
        resultadoValor: evaluated.resultadoValor,
        unidade: evaluated.unidade,
        limiteMin: evaluated.limiteMin,
        limiteMax: evaluated.limiteMax,
        aprovado: evaluated.aprovado,
        observacao: evaluated.observacao,
      },
    });

    await writeAudit({
      request,
      action: "fabrica.qualidade.lab.create",
      companyId,
      entityType: "ShoeLabTest",
      entityId: labTest.id,
      metadata: {
        inspectionId: id,
        teste: labTest.teste,
        subtipo: labTest.subtipo,
        resultadoValor: Number(labTest.resultadoValor),
        aprovado: labTest.aprovado,
      },
    });

    return sendSuccess(
      response,
      {
        labTest: serializeLabTest(labTest),
        inspection: serializeInspection(inspection),
      },
      201,
    );
  }),
);

fabricaFase2Router.post(
  "/qualidade/:id/aprovar",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "inspectionId");

    const inspection = await prisma.shoeQualityInspection.findFirst({
      where: { id, companyId },
    });
    if (!inspection) {
      throw new AppError("Inspeção de qualidade não encontrada.", "INSPECTION_NOT_FOUND", 404);
    }

    const labTests = await prisma.shoeLabTest.findMany({
      where: { inspectionId: id },
    });

    const failedLab = labTests.find((t) => !t.aprovado);
    if (failedLab) {
      throw new AppError(
        `Teste lab reprovado (${failedLab.teste}): não é possível aprovar a inspeção.`,
        "LAB_TEST_FAILED",
        422,
      );
    }

    const updated = await prisma.shoeQualityInspection.update({
      where: { id },
      data: { decisao: "APROVADO" },
    });

    await writeAudit({
      request,
      action: "fabrica.qualidade.aprovar",
      companyId,
      entityType: "ShoeQualityInspection",
      entityId: id,
      metadata: {
        productionOrderId: inspection.productionOrderId,
        gate: inspection.gate,
        labTestsCount: labTests.length,
      },
    });

    return sendSuccess(response, {
      inspection: serializeInspection(updated),
      labTests: labTests.map(serializeLabTest),
    });
  }),
);

fabricaFase2Router.post(
  "/qualidade/:id/laudo",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "inspectionId");

    const inspection = await prisma.shoeQualityInspection.findFirst({
      where: { id, companyId },
    });
    if (!inspection) {
      throw new AppError("Inspeção de qualidade não encontrada.", "INSPECTION_NOT_FOUND", 404);
    }

    const [talao, defeitos, labTests] = await Promise.all([
      prisma.shoeProductionOrder.findFirst({
        where: { id: inspection.productionOrderId, companyId },
      }),
      prisma.shoeQualityDefect.findMany({
        where: { inspectionId: id },
        orderBy: { createdAt: "asc" },
      }),
      prisma.shoeLabTest.findMany({
        where: { inspectionId: id },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const model = talao
      ? await prisma.shoeModel.findFirst({ where: { id: talao.modelId, companyId } })
      : null;

    const laudo = buildQualityLaudo({ inspection, talao, model, defeitos, labTests });
    const laudoUrl = `/api/companies/${companyId}/fabrica/qualidade/${id}/laudo?format=html`;
    const hasFailedLab = labTests.some((t) => !t.aprovado);
    const shouldUnblock =
      inspection.decisao === "APROVADO" &&
      !hasFailedLab &&
      talao?.statusPcp === "BLOQUEADO_QUALIDADE";

    const result = await prisma.$transaction(async (tx) => {
      const updatedInspection = await tx.shoeQualityInspection.update({
        where: { id },
        data: {
          laudoTexto: laudo.texto,
          laudoUrl,
          laudoGeradoEm: new Date(),
        },
      });

      let updatedTalao = talao;
      if (shouldUnblock && talao) {
        updatedTalao = await tx.shoeProductionOrder.update({
          where: { id: talao.id },
          data: { statusPcp: "Em Produção" },
        });
      }

      return { updatedInspection, updatedTalao };
    });

    await writeAudit({
      request,
      action: "fabrica.qualidade.laudo",
      companyId,
      entityType: "ShoeQualityInspection",
      entityId: id,
      metadata: {
        talaoId: inspection.productionOrderId,
        gate: inspection.gate,
        decisao: inspection.decisao,
        desbloqueouTalao: shouldUnblock,
      },
    });

    return sendSuccess(response, {
      inspection: serializeInspection(result.updatedInspection),
      talao: result.updatedTalao
        ? {
            id: result.updatedTalao.id,
            talaoNumero: result.updatedTalao.talaoNumero,
            statusPcp: result.updatedTalao.statusPcp,
          }
        : null,
      laudoUrl,
      laudoTexto: laudo.texto,
      laudoHtml: laudo.html,
      desbloqueouTalao: shouldUnblock,
    });
  }),
);

fabricaFase2Router.get(
  "/qualidade/:id/laudo",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "inspectionId");

    const inspection = await prisma.shoeQualityInspection.findFirst({
      where: { id, companyId },
    });
    if (!inspection) {
      throw new AppError("Inspeção de qualidade não encontrada.", "INSPECTION_NOT_FOUND", 404);
    }

    const [talao, defeitos, labTests] = await Promise.all([
      prisma.shoeProductionOrder.findFirst({
        where: { id: inspection.productionOrderId, companyId },
      }),
      prisma.shoeQualityDefect.findMany({
        where: { inspectionId: id },
        orderBy: { createdAt: "asc" },
      }),
      prisma.shoeLabTest.findMany({
        where: { inspectionId: id },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const model = talao
      ? await prisma.shoeModel.findFirst({ where: { id: talao.modelId, companyId } })
      : null;

    const laudo = buildQualityLaudo({ inspection, talao, model, defeitos, labTests });

    if (String(request.query.format || "").toLowerCase() === "html") {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      return response.status(200).send(laudo.html);
    }

    return sendSuccess(response, {
      inspectionId: inspection.id,
      laudoUrl: inspection.laudoUrl || `/api/companies/${companyId}/fabrica/qualidade/${id}/laudo?format=html`,
      laudoGeradoEm: inspection.laudoGeradoEm,
      laudoTexto: inspection.laudoTexto || laudo.texto,
      laudoHtml: laudo.html,
    });
  }),
);

// ============================================================================
// 2.2 CUSTEIO REAL POR PAR (/api/companies/:companyId/fabrica/custeio)
// ============================================================================

fabricaFase2Router.get(
  "/custeio",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { talaoId, modeloId } = request.query;

    let filterOrderIds = null;
    if (talaoId) {
      assertUuid(talaoId, "talaoId");
      filterOrderIds = [String(talaoId)];
    } else if (modeloId) {
      assertUuid(modeloId, "modeloId");
      const modelOrders = await prisma.shoeProductionOrder.findMany({
        where: { companyId, modelId: String(modeloId) },
        select: { id: true },
      });
      filterOrderIds = modelOrders.map((o) => o.id);
    }

    const where = { companyId };
    if (filterOrderIds !== null) {
      where.productionOrderId = { in: filterOrderIds };
    }

    const costings = await prisma.shoeCosting.findMany({
      where,
      orderBy: { updatedAt: "desc" },
    });

    const orderIds = costings.map((c) => c.productionOrderId);
    const orders = orderIds.length
      ? await prisma.shoeProductionOrder.findMany({
          where: { companyId, id: { in: orderIds } },
        })
      : [];
    const modelIds = [...new Set(orders.map((o) => o.modelId))];
    const models = modelIds.length
      ? await prisma.shoeModel.findMany({ where: { companyId, id: { in: modelIds } } })
      : [];

    const orderMap = new Map(orders.map((o) => [o.id, o]));
    const modelMap = new Map(models.map((m) => [m.id, m]));

    const items = costings.map((c) => {
      const talao = orderMap.get(c.productionOrderId) || null;
      const model = talao ? modelMap.get(talao.modelId) || null : null;
      return {
        ...serializeCosting(c),
        talao: talao
          ? {
              id: talao.id,
              talaoNumero: talao.talaoNumero,
              qtdTotalPares: talao.qtdTotalPares,
              statusPcp: talao.statusPcp,
              modeloNomeSnapshot: talao.modeloNomeSnapshot,
              corSnapshot: talao.corSnapshot,
            }
          : null,
        model: model
          ? {
              id: model.id,
              code: model.code,
              nomeModelo: model.nomeModelo,
              corNome: model.corNome,
            }
          : null,
      };
    });

    return sendSuccess(response, {
      items,
      total: items.length,
      referenciasIndustria: INDUSTRY_COST_BENCHMARKS,
      linkDre: "/financeiro/dre",
    });
  }),
);

fabricaFase2Router.get(
  "/custeio/modelo/:modeloId",
  asyncHandler(async (request, response) => {
    const { companyId, modeloId } = request.params;
    assertUuid(modeloId, "modeloId");

    const model = await prisma.shoeModel.findFirst({ where: { id: modeloId, companyId } });
    if (!model) {
      throw new AppError("Modelo de calçado não encontrado.", "MODEL_NOT_FOUND", 404);
    }

    const orders = await prisma.shoeProductionOrder.findMany({
      where: { companyId, modelId: modeloId },
      orderBy: { createdAt: "asc" },
    });

    const orderIds = orders.map((o) => o.id);
    const costings = orderIds.length
      ? await prisma.shoeCosting.findMany({
          where: { companyId, productionOrderId: { in: orderIds } },
        })
      : [];
    const costingMap = new Map(costings.map((c) => [c.productionOrderId, serializeCosting(c)]));

    const lotes = orders.map((o) => {
      const c = costingMap.get(o.id) || null;
      return {
        talaoId: o.id,
        talaoNumero: o.talaoNumero,
        qtdTotalPares: o.qtdTotalPares,
        statusPcp: o.statusPcp,
        createdAt: o.createdAt,
        custoTeoricoPar: c ? c.custoTeoricoPar : round4(Number(o.custoTeoricoTotal || 0) / Math.max(1, o.qtdTotalPares)),
        custoRealPar: c ? c.custoRealPar : null,
        desvioPar: c ? c.desvioPar : null,
        desvioPct: c ? c.desvioPct : null,
        alertaEstouro: c ? c.alertaEstouro : false,
        estimado: c ? c.estimado : true,
      };
    });

    const comReal = lotes.filter((l) => l.custoRealPar !== null);
    const mediaRealPar = comReal.length
      ? round4(comReal.reduce((acc, l) => acc + l.custoRealPar, 0) / comReal.length)
      : 0;
    const mediaTeoricoPar = lotes.length
      ? round4(lotes.reduce((acc, l) => acc + l.custoTeoricoPar, 0) / lotes.length)
      : 0;
    const minRealPar = comReal.length ? Math.min(...comReal.map((l) => l.custoRealPar)) : 0;
    const maxRealPar = comReal.length ? Math.max(...comReal.map((l) => l.custoRealPar)) : 0;
    const variacaoPct = minRealPar > 0 ? round2(((maxRealPar - minRealPar) / minRealPar) * 100) : 0;

    return sendSuccess(response, {
      model: {
        id: model.id,
        code: model.code,
        nomeModelo: model.nomeModelo,
        corNome: model.corNome,
      },
      lotes,
      resumo: {
        totalLotes: lotes.length,
        lotesComCusteio: comReal.length,
        mediaTeoricoPar,
        mediaRealPar,
        minRealPar,
        maxRealPar,
        variacaoPct,
      },
      referenciasIndustria: INDUSTRY_COST_BENCHMARKS,
      linkDre: "/financeiro/dre",
    });
  }),
);

fabricaFase2Router.post(
  "/custeio/recalcular/:talaoId",
  asyncHandler(async (request, response) => {
    const { companyId, talaoId } = request.params;
    assertUuid(talaoId, "talaoId");

    const result = await recalculateOrderCosting(companyId, talaoId, request.body || {});

    await writeAudit({
      request,
      action: "fabrica.custeio.recalcular",
      companyId,
      entityType: "ShoeCosting",
      entityId: result.costing.id,
      metadata: {
        talaoId,
        custoTeoricoPar: result.costing.custoTeoricoPar,
        custoRealPar: result.costing.custoRealPar,
        desvioPct: result.costing.desvioPct,
        alertaEstouro: result.costing.alertaEstouro,
      },
    });

    return sendSuccess(response, result);
  }),
);

fabricaFase2Router.patch(
  "/custeio/:talaoId/motivo",
  asyncHandler(async (request, response) => {
    const { companyId, talaoId } = request.params;
    assertUuid(talaoId, "talaoId");

    const motivoEstouro = String(request.body?.motivoEstouro || "").trim();
    if (!motivoEstouro) {
      throw new AppError("motivoEstouro é obrigatório.", "COST_OVERRUN_REASON_REQUIRED", 422, [], {
        field: "motivoEstouro",
      });
    }

    let costing = await prisma.shoeCosting.findFirst({
      where: { companyId, productionOrderId: talaoId },
    });
    if (!costing) {
      const calc = await recalculateOrderCosting(companyId, talaoId, { motivoEstouro });
      costing = calc.costing;
    } else {
      costing = serializeCosting(
        await prisma.shoeCosting.update({
          where: { id: costing.id },
          data: { motivoEstouro },
        }),
      );
    }

    await writeAudit({
      request,
      action: "fabrica.custeio.motivo_estouro",
      companyId,
      entityType: "ShoeCosting",
      entityId: costing.id,
      metadata: { talaoId, motivoEstouro },
    });

    return sendSuccess(response, { costing });
  }),
);

fabricaFase2Router.get(
  "/custeio/:talaoId",
  asyncHandler(async (request, response) => {
    const { companyId, talaoId } = request.params;
    assertUuid(talaoId, "talaoId");

    const talao = await prisma.shoeProductionOrder.findFirst({
      where: { id: talaoId, companyId },
    });
    if (!talao) {
      throw new AppError("Talão / Ordem de produção não encontrado.", "ORDER_NOT_FOUND", 404);
    }

    let costingRecord = await prisma.shoeCosting.findFirst({
      where: { companyId, productionOrderId: talaoId },
    });

    let serializedCosting;
    let serializedItems;

    if (!costingRecord) {
      const calculated = await recalculateOrderCosting(companyId, talaoId);
      serializedCosting = calculated.costing;
      serializedItems = calculated.items;
    } else {
      const items = await prisma.shoeCostingItem.findMany({
        where: { costingId: costingRecord.id },
        orderBy: { createdAt: "asc" },
      });
      serializedCosting = serializeCosting(costingRecord);
      serializedItems = items.map(serializeCostingItem);
    }

    const model = await prisma.shoeModel.findFirst({
      where: { id: talao.modelId, companyId },
    });

    return sendSuccess(response, {
      costing: serializedCosting,
      items: serializedItems,
      talao: {
        id: talao.id,
        talaoNumero: talao.talaoNumero,
        qtdTotalPares: talao.qtdTotalPares,
        statusPcp: talao.statusPcp,
        modeloNomeSnapshot: talao.modeloNomeSnapshot,
        corSnapshot: talao.corSnapshot,
      },
      model: model
        ? {
            id: model.id,
            code: model.code,
            nomeModelo: model.nomeModelo,
            corNome: model.corNome,
          }
        : null,
      referenciasIndustria: INDUSTRY_COST_BENCHMARKS,
      alertas: serializedCosting.alertasJson || [],
      linkDre: "/financeiro/dre",
    });
  }),
);

// ============================================================================
// 2.3 ESTOQUE POR PAR (/api/companies/:companyId/fabrica/estoque)
// ============================================================================

fabricaFase2Router.get(
  "/estoque/alertas/grade-furada",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { modeloId } = request.query;

    const modelWhere = { companyId };
    if (modeloId) {
      assertUuid(modeloId, "modeloId");
      modelWhere.id = String(modeloId);
    }

    const models = await prisma.shoeModel.findMany({ where: modelWhere });
    const modelIds = models.map((m) => m.id);
    const skus = modelIds.length
      ? await prisma.shoeModelSku.findMany({
          where: { companyId, modelId: { in: modelIds }, active: true },
        })
      : [];

    const report = detectBrokenSizeRun(models, skus);
    return sendSuccess(response, report);
  }),
);

fabricaFase2Router.get(
  "/estoque",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { modeloId, cor, numeracao } = request.query;

    const modelWhere = { companyId };
    if (modeloId) {
      assertUuid(modeloId, "modeloId");
      modelWhere.id = String(modeloId);
    }
    if (cor) {
      modelWhere.corNome = { contains: String(cor).trim(), mode: "insensitive" };
    }

    const models = await prisma.shoeModel.findMany({ where: modelWhere });
    const modelIds = models.map((m) => m.id);

    if ((modeloId || cor) && modelIds.length === 0) {
      return sendSuccess(response, { items: [], total: 0, resumo: { totalSaldoPares: 0, totalReservado: 0, totalDisponivel: 0 } });
    }

    const skuWhere = { companyId, active: true };
    if (modelIds.length > 0) skuWhere.modelId = { in: modelIds };
    if (numeracao !== undefined && numeracao !== "") {
      const tam = Number.parseInt(String(numeracao), 10);
      if (Number.isInteger(tam) && tam > 0) skuWhere.tamanho = tam;
    }

    const [skus, allSkusForGrade] = await Promise.all([
      prisma.shoeModelSku.findMany({
        where: skuWhere,
        orderBy: [{ modelId: "asc" }, { linha: "asc" }, { tamanho: "asc" }],
      }),
      modelIds.length
        ? prisma.shoeModelSku.findMany({
            where: { companyId, modelId: { in: modelIds }, active: true },
          })
        : [],
    ]);

    const brokenReport = detectBrokenSizeRun(models, allSkusForGrade);
    const brokenModelIds = new Set(brokenReport.modelos.map((m) => m.modelId));
    const modelMap = new Map(models.map((m) => [m.id, m]));

    let totalSaldoPares = 0;
    let totalReservado = 0;
    let totalDisponivel = 0;

    const items = skus.map((s) => {
      const serialized = serializeSkuStock(s);
      totalSaldoPares += serialized.saldoPares;
      totalReservado += serialized.reservado;
      totalDisponivel += serialized.disponivel;
      const model = modelMap.get(s.modelId) || null;
      return {
        ...serialized,
        gradeFurada: brokenModelIds.has(s.modelId),
        model: model
          ? {
              id: model.id,
              code: model.code,
              nomeModelo: model.nomeModelo,
              corNome: model.corNome,
              gradeInicio: model.gradeInicio,
              gradeFim: model.gradeFim,
            }
          : null,
      };
    });

    return sendSuccess(response, {
      items,
      total: items.length,
      resumo: { totalSaldoPares, totalReservado, totalDisponivel },
      gradeFuradaAlerta: brokenReport.alerta,
    });
  }),
);

fabricaFase2Router.post(
  "/estoque/entrada",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const operadorId = getOperatorId(request, body.operadorId);
    const motivo = body.motivo ? String(body.motivo).trim() : "Entrada de produção acabada";
    const idempotencyKey = extractIdempotencyKey(request);

    if (idempotencyKey) {
      const existingMove = await prisma.shoeStockMove.findFirst({
        where: {
          OR: [
            { idempotencyKey },
            { idempotencyKey: { startsWith: `${idempotencyKey}:` } },
          ],
        },
      });
      if (existingMove) {
        throw new AppError(
          "Movimentação de estoque duplicada para esta idempotencyKey.",
          "STOCK_MOVE_DUPLICATE",
          409,
        );
      }
    }

    // Mode A: Entrada por talão (distribui pela qtdPorNumeracaoJson)
    if (body.talaoId && !body.skuId) {
      const talaoId = assertUuid(body.talaoId, "talaoId");
      const talao = await prisma.shoeProductionOrder.findFirst({
        where: { id: talaoId, companyId },
      });
      if (!talao) {
        throw new AppError("Talão / Ordem de produção não encontrado.", "ORDER_NOT_FOUND", 404);
      }

      const linha = String(body.linha || "PRIMEIRA").trim().toUpperCase();
      const gradeMap =
        talao.qtdPorNumeracaoJson && typeof talao.qtdPorNumeracaoJson === "object"
          ? talao.qtdPorNumeracaoJson
          : {};
      const entries = Object.entries(gradeMap)
        .map(([tam, qtd]) => [Number(tam), Number(qtd)])
        .filter(([tam, qtd]) => Number.isInteger(tam) && Number.isInteger(qtd) && qtd > 0);

      if (entries.length === 0) {
        throw new AppError("Talão sem quantidades por numeração válidas.", "INVALID_GRADE_QUANTITY", 422);
      }

      const skus = await prisma.shoeModelSku.findMany({
        where: { companyId, modelId: talao.modelId, linha },
      });
      const skuBySize = new Map(skus.map((s) => [s.tamanho, s]));

      const missingSizes = entries.filter(([tam]) => !skuBySize.has(tam)).map(([tam]) => tam);
      if (missingSizes.length > 0) {
        throw new AppError(
          `SKUs (${linha}) não encontrados para os tamanhos: ${missingSizes.join(", ")}.`,
          "SKU_NOT_FOUND",
          404,
        );
      }

      const results = await prisma.$transaction(async (tx) => {
        const moves = [];
        const updatedSkus = [];
        for (const [tam, qtd] of entries) {
          const sku = skuBySize.get(tam);
          const moveKey = idempotencyKey ? `${idempotencyKey}:${tam}` : null;
          const move = await tx.shoeStockMove.create({
            data: {
              companyId,
              skuId: sku.id,
              tipo: "ENTRADA",
              qtdPares: qtd,
              talaoId,
              motivo,
              operadorId,
              idempotencyKey: moveKey,
            },
          });
          const balance = await syncSkuStockFromMoves(tx, companyId, sku.id);
          moves.push(move);
          updatedSkus.push({ skuId: sku.id, sku: sku.sku, tamanho: tam, ...balance });
        }
        return { moves, updatedSkus };
      });

      await writeAudit({
        request,
        action: "fabrica.estoque.entrada_talao",
        companyId,
        entityType: "ShoeProductionOrder",
        entityId: talaoId,
        metadata: {
          talaoNumero: talao.talaoNumero,
          totalMovimentos: results.moves.length,
          totalPares: entries.reduce((acc, [, q]) => acc + q, 0),
        },
      });

      return sendSuccess(response, results, 201);
    }

    // Mode B: Entrada direta por skuId
    const skuId = assertUuid(body.skuId, "skuId");
    const qtdPares = Number(body.qtdPares);
    if (!Number.isInteger(qtdPares) || qtdPares <= 0) {
      throw new AppError("qtdPares deve ser um inteiro positivo.", "INVALID_QUANTITY", 422, [], {
        field: "qtdPares",
      });
    }

    const sku = await prisma.shoeModelSku.findFirst({ where: { id: skuId, companyId } });
    if (!sku) {
      throw new AppError("SKU de calçado não encontrado.", "SKU_NOT_FOUND", 404);
    }

    const talaoId = body.talaoId ? assertUuid(body.talaoId, "talaoId") : null;

    const result = await prisma.$transaction(async (tx) => {
      const move = await tx.shoeStockMove.create({
        data: {
          companyId,
          skuId,
          tipo: "ENTRADA",
          qtdPares,
          talaoId,
          motivo,
          operadorId,
          idempotencyKey,
        },
      });
      const balance = await syncSkuStockFromMoves(tx, companyId, skuId);
      return { move, balance };
    });

    await writeAudit({
      request,
      action: "fabrica.estoque.entrada",
      companyId,
      entityType: "ShoeStockMove",
      entityId: result.move.id,
      metadata: { skuId, sku: sku.sku, qtdPares, ...result.balance },
    });

    return sendSuccess(
      response,
      {
        move: result.move,
        sku: { ...serializeSkuStock(sku), ...result.balance },
      },
      201,
    );
  }),
);

fabricaFase2Router.post(
  "/estoque/reservar",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const skuId = assertUuid(body.skuId, "skuId");
    const qtdPares = Number(body.qtdPares);
    const operadorId = getOperatorId(request, body.operadorId);
    const idempotencyKey = extractIdempotencyKey(request);

    if (!Number.isInteger(qtdPares) || qtdPares <= 0) {
      throw new AppError("qtdPares deve ser um inteiro positivo.", "INVALID_QUANTITY", 422, [], {
        field: "qtdPares",
      });
    }

    if (idempotencyKey) {
      const duplicate = await prisma.shoeStockMove.findUnique({ where: { idempotencyKey } });
      if (duplicate) {
        throw new AppError(
          "Reserva duplicada para esta idempotencyKey.",
          "STOCK_MOVE_DUPLICATE",
          409,
        );
      }
    }

    const sku = await prisma.shoeModelSku.findFirst({ where: { id: skuId, companyId } });
    if (!sku) {
      throw new AppError("SKU de calçado não encontrado.", "SKU_NOT_FOUND", 404);
    }

    const result = await prisma.$transaction(async (tx) => {
      const current = await syncSkuStockFromMoves(tx, companyId, skuId);
      if (qtdPares > current.disponivel) {
        throw new AppError(
          `Saldo insuficiente para reserva. Disponível: ${current.disponivel}, solicitado: ${qtdPares}.`,
          "INSUFFICIENT_STOCK",
          422,
          [],
          { disponivel: current.disponivel, solicitado: qtdPares },
        );
      }

      const move = await tx.shoeStockMove.create({
        data: {
          companyId,
          skuId,
          tipo: "RESERVA",
          qtdPares,
          pedidoId: body.pedidoId ? String(body.pedidoId).trim().slice(0, 80) : null,
          motivo: body.motivo ? String(body.motivo).trim() : "Reserva de pedido",
          operadorId,
          idempotencyKey,
        },
      });
      const balance = await syncSkuStockFromMoves(tx, companyId, skuId);
      return { move, balance };
    });

    await writeAudit({
      request,
      action: "fabrica.estoque.reservar",
      companyId,
      entityType: "ShoeStockMove",
      entityId: result.move.id,
      metadata: { skuId, sku: sku.sku, qtdPares, ...result.balance },
    });

    return sendSuccess(
      response,
      {
        move: result.move,
        sku: { ...serializeSkuStock(sku), ...result.balance },
      },
      201,
    );
  }),
);

fabricaFase2Router.post(
  "/estoque/liberar",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const skuId = assertUuid(body.skuId, "skuId");
    const qtdPares = Number(body.qtdPares);
    const operadorId = getOperatorId(request, body.operadorId);
    const idempotencyKey = extractIdempotencyKey(request);

    if (!Number.isInteger(qtdPares) || qtdPares <= 0) {
      throw new AppError("qtdPares deve ser um inteiro positivo.", "INVALID_QUANTITY", 422, [], {
        field: "qtdPares",
      });
    }

    if (idempotencyKey) {
      const duplicate = await prisma.shoeStockMove.findUnique({ where: { idempotencyKey } });
      if (duplicate) {
        throw new AppError(
          "Liberação duplicada para esta idempotencyKey.",
          "STOCK_MOVE_DUPLICATE",
          409,
        );
      }
    }

    const sku = await prisma.shoeModelSku.findFirst({ where: { id: skuId, companyId } });
    if (!sku) {
      throw new AppError("SKU de calçado não encontrado.", "SKU_NOT_FOUND", 404);
    }

    const result = await prisma.$transaction(async (tx) => {
      const current = await syncSkuStockFromMoves(tx, companyId, skuId);
      if (qtdPares > current.reservado) {
        throw new AppError(
          `Quantidade a liberar (${qtdPares}) excede o saldo reservado (${current.reservado}).`,
          "INSUFFICIENT_RESERVED_STOCK",
          422,
          [],
          { reservado: current.reservado, solicitado: qtdPares },
        );
      }

      const move = await tx.shoeStockMove.create({
        data: {
          companyId,
          skuId,
          tipo: "LIBERACAO",
          qtdPares,
          pedidoId: body.pedidoId ? String(body.pedidoId).trim().slice(0, 80) : null,
          motivo: body.motivo ? String(body.motivo).trim() : "Liberação de reserva",
          operadorId,
          idempotencyKey,
        },
      });
      const balance = await syncSkuStockFromMoves(tx, companyId, skuId);
      return { move, balance };
    });

    await writeAudit({
      request,
      action: "fabrica.estoque.liberar",
      companyId,
      entityType: "ShoeStockMove",
      entityId: result.move.id,
      metadata: { skuId, sku: sku.sku, qtdPares, ...result.balance },
    });

    return sendSuccess(
      response,
      {
        move: result.move,
        sku: { ...serializeSkuStock(sku), ...result.balance },
      },
      201,
    );
  }),
);

fabricaFase2Router.post(
  "/estoque/saida",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const skuId = assertUuid(body.skuId, "skuId");
    const qtdPares = Number(body.qtdPares);
    const operadorId = getOperatorId(request, body.operadorId);
    const idempotencyKey = extractIdempotencyKey(request);

    if (!Number.isInteger(qtdPares) || qtdPares <= 0) {
      throw new AppError("qtdPares deve ser um inteiro positivo.", "INVALID_QUANTITY", 422, [], {
        field: "qtdPares",
      });
    }

    if (idempotencyKey) {
      const duplicate = await prisma.shoeStockMove.findUnique({ where: { idempotencyKey } });
      if (duplicate) {
        throw new AppError(
          "Saída duplicada para esta idempotencyKey.",
          "STOCK_MOVE_DUPLICATE",
          409,
        );
      }
    }

    const sku = await prisma.shoeModelSku.findFirst({ where: { id: skuId, companyId } });
    if (!sku) {
      throw new AppError("SKU de calçado não encontrado.", "SKU_NOT_FOUND", 404);
    }

    if (Boolean(body.exigirBipagem)) {
      const bipado = String(body.codigoBarras ?? body.codigo_barras ?? "").trim();
      if (!bipado || (bipado !== sku.barcode && bipado !== sku.sku)) {
        throw new AppError(
          "Bipagem obrigatória: código de barras não informado ou não corresponde ao SKU.",
          "BARCODE_SCAN_MISMATCH",
          422,
          [],
          { field: "codigoBarras" },
        );
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const current = await syncSkuStockFromMoves(tx, companyId, skuId);
      if (qtdPares > current.disponivel) {
        throw new AppError(
          `Saldo insuficiente para saída. Disponível: ${current.disponivel}, reservado: ${current.reservado}, solicitado: ${qtdPares}.`,
          "INSUFFICIENT_STOCK",
          422,
          [],
          { disponivel: current.disponivel, reservado: current.reservado, solicitado: qtdPares },
        );
      }

      const move = await tx.shoeStockMove.create({
        data: {
          companyId,
          skuId,
          tipo: "SAIDA",
          qtdPares,
          pedidoId: body.pedidoId ? String(body.pedidoId).trim().slice(0, 80) : null,
          motivo: body.motivo ? String(body.motivo).trim() : "Saída por venda/expedição",
          operadorId,
          idempotencyKey,
        },
      });
      const balance = await syncSkuStockFromMoves(tx, companyId, skuId);
      return { move, balance };
    });

    await writeAudit({
      request,
      action: "fabrica.estoque.saida",
      companyId,
      entityType: "ShoeStockMove",
      entityId: result.move.id,
      metadata: { skuId, sku: sku.sku, qtdPares, ...result.balance },
    });

    return sendSuccess(
      response,
      {
        move: result.move,
        sku: { ...serializeSkuStock(sku), ...result.balance },
      },
      201,
    );
  }),
);

fabricaFase2Router.post(
  "/estoque/bipar",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const codigo = String(body.codigoBarras ?? body.codigo_barras ?? "").trim();

    if (!codigo) {
      throw new AppError("Informe codigoBarras para bipagem.", "BARCODE_REQUIRED", 422, [], {
        field: "codigoBarras",
      });
    }

    const sku = await prisma.shoeModelSku.findFirst({
      where: {
        companyId,
        OR: [{ barcode: codigo }, { sku: codigo }],
      },
    });

    if (!sku) {
      throw new AppError(`SKU não encontrado para o código "${codigo}".`, "SKU_NOT_FOUND", 404);
    }

    const model = await prisma.shoeModel.findFirst({
      where: { id: sku.modelId, companyId },
    });

    const serialized = serializeSkuStock(sku);

    return sendSuccess(response, {
      sku: serialized,
      model: model
        ? {
            id: model.id,
            code: model.code,
            nomeModelo: model.nomeModelo,
            corNome: model.corNome,
            gradeInicio: model.gradeInicio,
            gradeFim: model.gradeFim,
          }
        : null,
      saldoPares: serialized.saldoPares,
      reservado: serialized.reservado,
      disponivel: serialized.disponivel,
    });
  }),
);

fabricaFase2Router.get(
  "/estoque/:skuId",
  asyncHandler(async (request, response) => {
    const { companyId, skuId } = request.params;
    assertUuid(skuId, "skuId");

    const sku = await prisma.shoeModelSku.findFirst({ where: { id: skuId, companyId } });
    if (!sku) {
      throw new AppError("SKU de calçado não encontrado.", "SKU_NOT_FOUND", 404);
    }

    const [model, movimentacoes] = await Promise.all([
      prisma.shoeModel.findFirst({ where: { id: sku.modelId, companyId } }),
      prisma.shoeStockMove.findMany({
        where: { companyId, skuId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);

    const serialized = serializeSkuStock(sku);

    return sendSuccess(response, {
      sku: serialized,
      model,
      saldoPares: serialized.saldoPares,
      reservado: serialized.reservado,
      disponivel: serialized.disponivel,
      movimentacoes,
    });
  }),
);
