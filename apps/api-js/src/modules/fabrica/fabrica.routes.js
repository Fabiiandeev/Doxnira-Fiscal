import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import {
  COMPLEXIDADES_BANCA,
  assertUuid,
  buildDefaultTechSpec,
  buildDispatchReceiptHtml,
  buildQrKits,
  buildWorkshopQualityRanking,
  calculateBomRequirements,
  detectBottleneckStage,
  digitsOnly,
  evaluateCutReleaseByStock,
  generateEan13,
  isValidPantone,
  nextSequentialNumber,
  normalizeConstrucao,
  round2,
  round4,
  slugifyCode,
  validateBomItems,
  validateDispatchCreation,
  validateDispatchReturn,
  validateModelPayload,
  validateProductionOrderRules,
  validateStageLogRules,
  validateTechSpecPayload,
  validateWorkshopPrices,
} from "./fabrica.service.js";
import { fabricaFase2Router } from "./fabrica-fase2.routes.js";
import { recalculateOrderCostingSafe } from "./fabrica-fase2.service.js";
import { fabricaFase4Router } from "./fabrica-fase4.routes.js";
import { blockAccountantWriteMiddleware } from "./fabrica-fase4.service.js";

export const fabricaRouter = Router({ mergeParams: true });
fabricaRouter.use(blockAccountantWriteMiddleware);

function serializeModel(model) {
  if (!model) return null;
  return {
    ...model,
    toleranciaDeltaE: round2(model.toleranciaDeltaE),
    precoVendaSugerido:
      model.precoVendaSugerido !== null && model.precoVendaSugerido !== undefined
        ? round2(model.precoVendaSugerido)
        : null,
  };
}

function serializeSku(sku) {
  if (!sku) return null;
  return {
    ...sku,
    precoVenda:
      sku.precoVenda !== null && sku.precoVenda !== undefined ? round2(sku.precoVenda) : null,
  };
}

function serializeBomItem(item) {
  if (!item) return null;
  return {
    ...item,
    consumoPorParBase: round4(item.consumoPorParBase),
    perdaPct: round2(item.perdaPct),
    custoUnitario: round4(item.custoUnitario),
  };
}

function serializeOrder(order) {
  if (!order) return null;
  return {
    ...order,
    custoTeoricoTotal: round2(order.custoTeoricoTotal),
    podeImprimir: Boolean(order.fotoModeloSnapshot),
  };
}

function serializeDispatch(dispatch) {
  if (!dispatch) return null;
  return {
    ...dispatch,
    precoPorPar: round2(dispatch.precoPorPar),
    valorAPagar: round2(dispatch.valorAPagar),
  };
}

function serializeStock(stock) {
  if (!stock) return null;
  return {
    ...stock,
    saldo: round4(stock.saldo),
  };
}

// ============================================================================
// 1.1 MODELO + GRADE + FICHA TECNICA (/fabrica/modelos)
// ============================================================================

fabricaRouter.get(
  "/modelos",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { status, search } = request.query;

    const where = { companyId };
    if (status) where.status = String(status);
    if (search) {
      where.OR = [
        { nomeModelo: { contains: String(search), mode: "insensitive" } },
        { code: { contains: String(search), mode: "insensitive" } },
        { corNome: { contains: String(search), mode: "insensitive" } },
      ];
    }

    const models = await prisma.shoeModel.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    const modelIds = models.map((m) => m.id);
    const [skus, boms, specs] = modelIds.length
      ? await Promise.all([
          prisma.shoeModelSku.findMany({
            where: { companyId, modelId: { in: modelIds } },
            select: { modelId: true, linha: true },
          }),
          prisma.shoeBom.findMany({
            where: { companyId, modelId: { in: modelIds } },
            orderBy: { fichaVersao: "desc" },
          }),
          prisma.shoeTechSpec.findMany({
            where: { companyId, modelId: { in: modelIds } },
            select: { modelId: true, version: true, frozen: true },
          }),
        ])
      : [[], [], []];

    const skuCountMap = new Map();
    for (const s of skus) {
      const entry = skuCountMap.get(s.modelId) || { total: 0, primeira: 0, segunda: 0 };
      entry.total += 1;
      if (s.linha === "SEGUNDA") entry.segunda += 1;
      else entry.primeira += 1;
      skuCountMap.set(s.modelId, entry);
    }

    const bomMap = new Map();
    for (const b of boms) {
      if (!bomMap.has(b.modelId)) bomMap.set(b.modelId, b);
    }

    const specMap = new Map();
    for (const sp of specs) {
      const key = `${sp.modelId}:${sp.version}`;
      specMap.set(key, sp);
    }

    const items = models.map((m) => {
      const counts = skuCountMap.get(m.id) || { total: 0, primeira: 0, segunda: 0 };
      const bom = bomMap.get(m.id) || null;
      const currentSpec = specMap.get(`${m.id}:${m.currentTechVersion}`) || null;
      return {
        ...serializeModel(m),
        skuCount: counts.total,
        skuPrimeiraCount: counts.primeira,
        skuSegundaCount: counts.segunda,
        currentTechVersion: m.currentTechVersion,
        techSpecFrozen: Boolean(currentSpec?.frozen),
        bomStatus: bom?.status || "SEM_BOM",
        bomId: bom?.id || null,
      };
    });

    return sendSuccess(response, { items, total: items.length });
  }),
);

fabricaRouter.post(
  "/modelos",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const validated = validateModelPayload(request.body);
    const corSlug = slugifyCode(validated.corNome, 12) || "COR";

    const candidateSkus = [];
    for (let tamanho = validated.gradeInicio; tamanho <= validated.gradeFim; tamanho += 1) {
      const sku = `${validated.code}-${corSlug}-${tamanho}`;
      candidateSkus.push({
        sku,
        tamanho,
        linha: "PRIMEIRA",
        barcode: generateEan13(`${companyId}:${sku}:1L`),
        etiqueta: `${validated.nomeModelo} ${validated.corNome} T${tamanho} - 1ª Linha`,
        precoVenda: validated.precoVendaSugerido,
      });
    }

    const existingSkus = await prisma.shoeModelSku.findMany({
      where: {
        companyId,
        sku: { in: candidateSkus.map((s) => s.sku) },
      },
      select: { sku: true },
    });
    if (existingSkus.length > 0) {
      throw new AppError(
        `Já existem SKUs cadastrados com este código/cor: ${existingSkus.map((s) => s.sku).join(", ")}.`,
        "SKU_ALREADY_EXISTS",
        409,
        [],
        { field: "code" },
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const model = await tx.shoeModel.create({
        data: {
          companyId,
          ...validated,
          currentTechVersion: 1,
        },
      });

      const createdSkus = [];
      for (const item of candidateSkus) {
        const created = await tx.shoeModelSku.create({
          data: {
            companyId,
            modelId: model.id,
            ...item,
          },
        });
        createdSkus.push(created);
      }

      const techSpec = await tx.shoeTechSpec.create({
        data: {
          companyId,
          modelId: model.id,
          version: 1,
          frozen: false,
          ...buildDefaultTechSpec(model),
          changedBy: request.user?.email || request.user?.name || null,
          changeNote: "Versão inicial criada automaticamente com o modelo.",
        },
      });

      return { model, skus: createdSkus, techSpec };
    });

    await writeAudit({
      request,
      action: "fabrica.modelo.create",
      companyId,
      entityType: "ShoeModel",
      entityId: result.model.id,
      metadata: {
        code: result.model.code,
        grade: `${result.model.gradeInicio}-${result.model.gradeFim}`,
        skusGerados: result.skus.length,
      },
    });

    return sendSuccess(
      response,
      {
        model: serializeModel(result.model),
        skus: result.skus.map(serializeSku),
        techSpec: result.techSpec,
      },
      201,
    );
  }),
);

fabricaRouter.get(
  "/modelos/:id",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "modelId");

    const model = await prisma.shoeModel.findFirst({ where: { id, companyId } });
    if (!model) {
      throw new AppError("Modelo de calçado não encontrado.", "MODEL_NOT_FOUND", 404);
    }

    const [skus, techSpecs, boms] = await Promise.all([
      prisma.shoeModelSku.findMany({
        where: { companyId, modelId: id },
        orderBy: [{ linha: "asc" }, { tamanho: "asc" }],
      }),
      prisma.shoeTechSpec.findMany({
        where: { companyId, modelId: id },
        orderBy: { version: "desc" },
      }),
      prisma.shoeBom.findMany({
        where: { companyId, modelId: id },
        orderBy: { fichaVersao: "desc" },
      }),
    ]);

    const bomIds = boms.map((b) => b.id);
    const bomItems = bomIds.length
      ? await prisma.shoeBomItem.findMany({
          where: { companyId, bomId: { in: bomIds } },
          orderBy: { createdAt: "asc" },
        })
      : [];

    const itemsByBom = new Map();
    for (const item of bomItems) {
      const list = itemsByBom.get(item.bomId) || [];
      list.push(serializeBomItem(item));
      itemsByBom.set(item.bomId, list);
    }

    const serializedSkus = skus.map(serializeSku);
    const skusPrimeiraLinha = serializedSkus.filter((s) => s.linha === "PRIMEIRA");
    const skusSegundaLinha = serializedSkus.filter((s) => s.linha === "SEGUNDA");

    return sendSuccess(response, {
      model: serializeModel(model),
      skus: serializedSkus,
      skusPrimeiraLinha,
      skusSegundaLinha,
      techSpecs,
      currentTechSpec: techSpecs.find((s) => s.version === model.currentTechVersion) || techSpecs[0] || null,
      boms: boms.map((b) => ({
        ...b,
        items: itemsByBom.get(b.id) || [],
      })),
    });
  }),
);

fabricaRouter.patch(
  "/modelos/:id",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "modelId");

    const existing = await prisma.shoeModel.findFirst({ where: { id, companyId } });
    if (!existing) {
      throw new AppError("Modelo de calçado não encontrado.", "MODEL_NOT_FOUND", 404);
    }

    const body = request.body || {};
    const data = {};

    if (body.nomeModelo !== undefined) data.nomeModelo = String(body.nomeModelo).trim();
    if (body.corNome !== undefined) data.corNome = String(body.corNome).trim();
    if (body.corPantone !== undefined) {
      if (!isValidPantone(body.corPantone)) {
        throw new AppError("Código Pantone inválido.", "PANTONE_INVALID", 422, [], {
          field: "corPantone",
        });
      }
      data.corPantone = String(body.corPantone).trim();
    }
    if (body.toleranciaDeltaE !== undefined) {
      const delta = Number(body.toleranciaDeltaE);
      if (!Number.isFinite(delta) || delta <= 0 || delta > 1.5) {
        throw new AppError("Tolerância Delta E deve ser > 0 e <= 1.5.", "DELTA_E_EXCEEDED", 422, [], {
          field: "toleranciaDeltaE",
        });
      }
      data.toleranciaDeltaE = round2(delta);
    }
    if (body.formaId !== undefined) data.formaId = String(body.formaId).trim();
    if (body.baseTamanho !== undefined) {
      const base = Number(body.baseTamanho);
      if (!Number.isInteger(base) || base <= 0) {
        throw new AppError("baseTamanho inválido.", "BASE_SIZE_INVALID", 422, [], {
          field: "baseTamanho",
        });
      }
      data.baseTamanho = base;
    }
    if (body.construcao !== undefined) {
      const normalized = normalizeConstrucao(body.construcao);
      if (!normalized) {
        throw new AppError("Construção inválida.", "INVALID_CONSTRUCTION", 422, [], {
          field: "construcao",
        });
      }
      data.construcao = normalized;
    }
    if (body.goldenSampleFoto !== undefined) {
      data.goldenSampleFoto = body.goldenSampleFoto ? String(body.goldenSampleFoto) : null;
    }
    if (body.complexidadeBanca !== undefined) {
      const comp = String(body.complexidadeBanca).trim().toLowerCase();
      if (!COMPLEXIDADES_BANCA.includes(comp)) {
        throw new AppError("Complexidade de banca inválida.", "INVALID_COMPLEXITY", 422, [], {
          field: "complexidadeBanca",
        });
      }
      data.complexidadeBanca = comp;
    }
    if (body.leadTimeCorteDias !== undefined) data.leadTimeCorteDias = Math.max(0, Number.parseInt(body.leadTimeCorteDias, 10) || 0);
    if (body.leadTimePespontoDias !== undefined) data.leadTimePespontoDias = Math.max(0, Number.parseInt(body.leadTimePespontoDias, 10) || 0);
    if (body.leadTimeMontagemDias !== undefined) data.leadTimeMontagemDias = Math.max(0, Number.parseInt(body.leadTimeMontagemDias, 10) || 0);
    if (body.leadTimeAcabamentoDias !== undefined) data.leadTimeAcabamentoDias = Math.max(0, Number.parseInt(body.leadTimeAcabamentoDias, 10) || 0);
    if (body.detectorMetalObrig !== undefined) data.detectorMetalObrig = Boolean(body.detectorMetalObrig);
    if (body.precoVendaSugerido !== undefined) {
      data.precoVendaSugerido =
        body.precoVendaSugerido === null || body.precoVendaSugerido === ""
          ? null
          : round2(body.precoVendaSugerido);
    }
    if (body.status !== undefined) data.status = String(body.status).trim();

    const updated = await prisma.shoeModel.update({
      where: { id },
      data,
    });

    await writeAudit({
      request,
      action: "fabrica.modelo.update",
      companyId,
      entityType: "ShoeModel",
      entityId: id,
      metadata: { updatedFields: Object.keys(data) },
    });

    return sendSuccess(response, { model: serializeModel(updated) });
  }),
);

fabricaRouter.post(
  "/modelos/:id/segunda-linha",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "modelId");

    const model = await prisma.shoeModel.findFirst({ where: { id, companyId } });
    if (!model) {
      throw new AppError("Modelo de calçado não encontrado.", "MODEL_NOT_FOUND", 404);
    }

    const body = request.body || {};
    const tamanhos =
      Array.isArray(body.tamanhos) && body.tamanhos.length > 0
        ? body.tamanhos.map(Number).filter((t) => Number.isInteger(t) && t > 0)
        : Array.from(
            { length: model.gradeFim - model.gradeInicio + 1 },
            (_, idx) => model.gradeInicio + idx,
          );

    if (tamanhos.length === 0) {
      throw new AppError("Informe tamanhos válidos para segunda linha.", "GRADE_REQUIRED", 422);
    }

    const precoVenda =
      body.precoVenda !== undefined && body.precoVenda !== null && body.precoVenda !== ""
        ? round2(body.precoVenda)
        : model.precoVendaSugerido
          ? round2(Number(model.precoVendaSugerido) * (1 - Number(body.descontoPct ?? 30) / 100))
          : null;

    const sufixo = slugifyCode(body.sufixo || "2L", 8) || "2L";
    const corSlug = slugifyCode(model.corNome, 12) || "COR";
    const etiquetaPrefix = String(body.etiqueta || "2ª LINHA").trim();

    const existing = await prisma.shoeModelSku.findMany({
      where: { companyId, modelId: id },
      select: { sku: true, tamanho: true, linha: true },
    });
    const existingSkuSet = new Set(existing.map((e) => e.sku));
    const existingSegundaSizes = new Set(
      existing.filter((e) => e.linha === "SEGUNDA").map((e) => e.tamanho),
    );

    const toCreate = [];
    for (const tamanho of tamanhos) {
      if (existingSegundaSizes.has(tamanho)) continue;
      const sku = `${model.code}-${corSlug}-${tamanho}-${sufixo}`;
      if (existingSkuSet.has(sku)) {
        throw new AppError(
          `SKU "${sku}" já existe na primeira ou segunda linha. Segunda linha deve ter SKU distinto.`,
          "SKU_ALREADY_EXISTS",
          409,
        );
      }
      toCreate.push({
        companyId,
        modelId: id,
        sku,
        tamanho,
        linha: "SEGUNDA",
        barcode: generateEan13(`${companyId}:${sku}:2L`),
        etiqueta: `${model.nomeModelo} ${model.corNome} T${tamanho} - ${etiquetaPrefix}`,
        precoVenda,
      });
    }

    if (toCreate.length === 0) {
      throw new AppError(
        "Todos os tamanhos informados já possuem SKU de segunda linha.",
        "SECOND_LINE_ALREADY_EXISTS",
        409,
      );
    }

    const created = await prisma.$transaction(
      toCreate.map((item) => prisma.shoeModelSku.create({ data: item })),
    );

    await writeAudit({
      request,
      action: "fabrica.modelo.segunda_linha.create",
      companyId,
      entityType: "ShoeModel",
      entityId: id,
      metadata: { totalCriados: created.length, precoVenda },
    });

    return sendSuccess(
      response,
      {
        modelId: id,
        skus: created.map(serializeSku),
        totalCriados: created.length,
      },
      201,
    );
  }),
);

fabricaRouter.get(
  "/modelos/:id/ficha",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "modelId");

    const model = await prisma.shoeModel.findFirst({ where: { id, companyId } });
    if (!model) {
      throw new AppError("Modelo de calçado não encontrado.", "MODEL_NOT_FOUND", 404);
    }

    const history = await prisma.shoeTechSpec.findMany({
      where: { companyId, modelId: id },
      orderBy: { version: "desc" },
    });

    const current =
      history.find((s) => s.version === model.currentTechVersion) || history[0] || null;

    return sendSuccess(response, {
      modelId: id,
      currentVersion: model.currentTechVersion,
      current,
      history,
    });
  }),
);

fabricaRouter.put(
  "/modelos/:id/ficha",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "modelId");

    const model = await prisma.shoeModel.findFirst({ where: { id, companyId } });
    if (!model) {
      throw new AppError("Modelo de calçado não encontrado.", "MODEL_NOT_FOUND", 404);
    }

    const validatedSpec = validateTechSpecPayload(request.body);

    const currentSpec = await prisma.shoeTechSpec.findFirst({
      where: { companyId, modelId: id, version: model.currentTechVersion },
    });

    const ordersUsingCurrent = await prisma.shoeProductionOrder.count({
      where: {
        companyId,
        modelId: id,
        fichaVersaoCongelada: model.currentTechVersion,
      },
    });

    const mustCreateNewVersion =
      !currentSpec || currentSpec.frozen || ordersUsingCurrent > 0;

    let resultSpec;
    let versioned = false;
    const previousVersion = model.currentTechVersion;

    if (mustCreateNewVersion) {
      const nextVersion = currentSpec ? model.currentTechVersion + 1 : 1;
      versioned = Boolean(currentSpec);

      resultSpec = await prisma.$transaction(async (tx) => {
        if (currentSpec && !currentSpec.frozen) {
          await tx.shoeTechSpec.update({
            where: { id: currentSpec.id },
            data: { frozen: true },
          });
        }
        const created = await tx.shoeTechSpec.create({
          data: {
            companyId,
            modelId: id,
            version: nextVersion,
            frozen: false,
            ...validatedSpec,
            changedBy:
              validatedSpec.changedBy || request.user?.email || request.user?.name || null,
          },
        });
        await tx.shoeModel.update({
          where: { id },
          data: { currentTechVersion: nextVersion },
        });
        return created;
      });
    } else {
      resultSpec = await prisma.shoeTechSpec.update({
        where: { id: currentSpec.id },
        data: {
          ...validatedSpec,
          changedBy:
            validatedSpec.changedBy || request.user?.email || request.user?.name || null,
        },
      });
    }

    await writeAudit({
      request,
      action: versioned ? "fabrica.ficha.new_version" : "fabrica.ficha.update",
      companyId,
      entityType: "ShoeTechSpec",
      entityId: resultSpec.id,
      metadata: {
        modelId: id,
        version: resultSpec.version,
        previousVersion,
        versioned,
      },
    });

    return sendSuccess(
      response,
      {
        techSpec: resultSpec,
        versioned,
        previousVersion,
        currentVersion: resultSpec.version,
      },
      versioned ? 201 : 200,
    );
  }),
);

// ============================================================================
// 1.2 BOM POR GRADE (/fabrica/bom & /fabrica/insumos/estoque)
// ============================================================================

fabricaRouter.get(
  "/bom",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { modelId, status } = request.query;

    const where = { companyId };
    if (modelId) {
      assertUuid(modelId, "modelId");
      where.modelId = String(modelId);
    }
    if (status) where.status = String(status);

    const boms = await prisma.shoeBom.findMany({
      where,
      orderBy: { updatedAt: "desc" },
    });

    const bomIds = boms.map((b) => b.id);
    const modelIds = [...new Set(boms.map((b) => b.modelId))];

    const [items, models] = await Promise.all([
      bomIds.length
        ? prisma.shoeBomItem.findMany({
            where: { companyId, bomId: { in: bomIds } },
            orderBy: { createdAt: "asc" },
          })
        : [],
      modelIds.length
        ? prisma.shoeModel.findMany({
            where: { companyId, id: { in: modelIds } },
          })
        : [],
    ]);

    const modelMap = new Map(models.map((m) => [m.id, serializeModel(m)]));
    const itemsByBom = new Map();
    for (const item of items) {
      const list = itemsByBom.get(item.bomId) || [];
      list.push(serializeBomItem(item));
      itemsByBom.set(item.bomId, list);
    }

    const data = boms.map((b) => ({
      ...b,
      model: modelMap.get(b.modelId) || null,
      items: itemsByBom.get(b.id) || [],
    }));

    return sendSuccess(response, { items: data, total: data.length });
  }),
);

fabricaRouter.post(
  "/bom",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const modelId = assertUuid(body.modelId, "modelId");

    const model = await prisma.shoeModel.findFirst({ where: { id: modelId, companyId } });
    if (!model) {
      throw new AppError("Modelo de calçado não encontrado.", "MODEL_NOT_FOUND", 404);
    }

    const fichaVersao = Number.parseInt(body.fichaVersao ?? model.currentTechVersion, 10) || model.currentTechVersion;
    const existing = await prisma.shoeBom.findFirst({
      where: { companyId, modelId, fichaVersao },
    });
    if (existing) {
      throw new AppError(
        `Já existe BOM cadastrada para este modelo na ficha v${fichaVersao}. Use PUT /bom/${existing.id} para atualizar.`,
        "BOM_ALREADY_EXISTS",
        409,
      );
    }

    const { normalizedItems, status, missingCoverage } = validateBomItems(body.items, model);

    const created = await prisma.$transaction(async (tx) => {
      const bom = await tx.shoeBom.create({
        data: {
          companyId,
          modelId,
          fichaVersao,
          status,
          observacoes: body.observacoes ? String(body.observacoes) : null,
        },
      });

      const createdItems = [];
      for (const item of normalizedItems) {
        const saved = await tx.shoeBomItem.create({
          data: {
            companyId,
            bomId: bom.id,
            ...item,
          },
        });
        createdItems.push(saved);
      }
      return { bom, items: createdItems };
    });

    await writeAudit({
      request,
      action: "fabrica.bom.create",
      companyId,
      entityType: "ShoeBom",
      entityId: created.bom.id,
      metadata: { modelId, fichaVersao, status, itemsCount: created.items.length },
    });

    return sendSuccess(
      response,
      {
        bom: created.bom,
        items: created.items.map(serializeBomItem),
        status,
        missingCoverage,
        warning:
          status === "INCOMPLETA"
            ? "BOM marcada como INCOMPLETA: existem numerações sem consumo definido. A abertura de OP será bloqueada até completar a grade."
            : null,
      },
      201,
    );
  }),
);

fabricaRouter.get(
  "/bom/:id",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "bomId");

    const bom = await prisma.shoeBom.findFirst({ where: { id, companyId } });
    if (!bom) {
      throw new AppError("BOM não encontrada.", "BOM_NOT_FOUND", 404);
    }

    const [model, items] = await Promise.all([
      prisma.shoeModel.findFirst({ where: { id: bom.modelId, companyId } }),
      prisma.shoeBomItem.findMany({
        where: { companyId, bomId: bom.id },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    return sendSuccess(response, {
      bom,
      model: serializeModel(model),
      items: items.map(serializeBomItem),
    });
  }),
);

fabricaRouter.put(
  "/bom/:id",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "bomId");

    const existingBom = await prisma.shoeBom.findFirst({ where: { id, companyId } });
    if (!existingBom) {
      throw new AppError("BOM não encontrada.", "BOM_NOT_FOUND", 404);
    }

    const model = await prisma.shoeModel.findFirst({
      where: { id: existingBom.modelId, companyId },
    });
    if (!model) {
      throw new AppError("Modelo vinculado à BOM não encontrado.", "MODEL_NOT_FOUND", 404);
    }

    const body = request.body || {};
    const { normalizedItems, status, missingCoverage } = validateBomItems(body.items, model);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.shoeBomItem.deleteMany({ where: { companyId, bomId: id } });

      const bom = await tx.shoeBom.update({
        where: { id },
        data: {
          status,
          observacoes:
            body.observacoes !== undefined
              ? body.observacoes
                ? String(body.observacoes)
                : null
              : existingBom.observacoes,
        },
      });

      const createdItems = [];
      for (const item of normalizedItems) {
        const saved = await tx.shoeBomItem.create({
          data: {
            companyId,
            bomId: bom.id,
            ...item,
          },
        });
        createdItems.push(saved);
      }
      return { bom, items: createdItems };
    });

    await writeAudit({
      request,
      action: "fabrica.bom.update",
      companyId,
      entityType: "ShoeBom",
      entityId: id,
      metadata: { modelId: model.id, status, itemsCount: updated.items.length },
    });

    return sendSuccess(response, {
      bom: updated.bom,
      items: updated.items.map(serializeBomItem),
      status,
      missingCoverage,
      warning:
        status === "INCOMPLETA"
          ? "BOM marcada como INCOMPLETA: existem numerações sem consumo definido. A abertura de OP será bloqueada até completar a grade."
          : null,
    });
  }),
);

fabricaRouter.post(
  "/bom/:id/calcular",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "bomId");

    const bom = await prisma.shoeBom.findFirst({ where: { id, companyId } });
    if (!bom) {
      throw new AppError("BOM não encontrada.", "BOM_NOT_FOUND", 404);
    }

    const items = await prisma.shoeBomItem.findMany({
      where: { companyId, bomId: bom.id },
      orderBy: { createdAt: "asc" },
    });

    const qtdPorNumeracao = request.body?.qtdPorNumeracao;
    const calc = calculateBomRequirements(items, qtdPorNumeracao);

    return sendSuccess(response, {
      bomId: bom.id,
      modelId: bom.modelId,
      fichaVersao: bom.fichaVersao,
      bomStatus: bom.status,
      qtdPorNumeracao,
      ...calc,
    });
  }),
);

fabricaRouter.get(
  "/insumos/estoque",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { categoria, tamanho, search } = request.query;

    const where = { companyId };
    if (categoria) where.categoria = String(categoria).toLowerCase();
    if (tamanho !== undefined && tamanho !== "") {
      where.tamanho = Number.parseInt(String(tamanho), 10);
    }
    if (search) {
      where.materialName = { contains: String(search), mode: "insensitive" };
    }

    const records = await prisma.shoeMaterialStock.findMany({
      where,
      orderBy: [{ categoria: "asc" }, { materialName: "asc" }, { tamanho: "asc" }],
    });

    return sendSuccess(response, {
      items: records.map(serializeStock),
      total: records.length,
    });
  }),
);

fabricaRouter.post(
  "/insumos/estoque",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};

    const materialName = String(body.materialName || "").trim();
    const categoria = String(body.categoria || "sola").trim().toLowerCase();
    const unidade = String(body.unidade || "par").trim();
    const tamanho =
      body.tamanho !== undefined && body.tamanho !== null && body.tamanho !== ""
        ? Number.parseInt(String(body.tamanho), 10)
        : null;
    const saldo = Number(body.saldo);
    const modo = String(body.modo || "set").toLowerCase();

    if (!materialName) {
      throw new AppError("materialName é obrigatório.", "MATERIAL_NAME_REQUIRED", 422, [], {
        field: "materialName",
      });
    }
    if (!Number.isFinite(saldo) || saldo < 0) {
      throw new AppError("saldo deve ser um número >= 0.", "INVALID_STOCK_BALANCE", 422, [], {
        field: "saldo",
      });
    }

    const existing = await prisma.shoeMaterialStock.findFirst({
      where: {
        companyId,
        materialName,
        categoria,
        tamanho,
      },
    });

    let record;
    if (existing) {
      const novoSaldo = modo === "add" ? round4(Number(existing.saldo) + saldo) : round4(saldo);
      record = await prisma.shoeMaterialStock.update({
        where: { id: existing.id },
        data: { saldo: novoSaldo, unidade },
      });
    } else {
      record = await prisma.shoeMaterialStock.create({
        data: {
          companyId,
          materialName,
          categoria,
          tamanho,
          unidade,
          saldo: round4(saldo),
        },
      });
    }

    await writeAudit({
      request,
      action: "fabrica.insumo.estoque.upsert",
      companyId,
      entityType: "ShoeMaterialStock",
      entityId: record.id,
      metadata: { materialName, categoria, tamanho, saldo: Number(record.saldo), modo },
    });

    return sendSuccess(response, { item: serializeStock(record) }, existing ? 200 : 201);
  }),
);

// ============================================================================
// 1.3 PCP + LOTE / TALAO (/fabrica/pcp & /fabrica/ordens)
// ============================================================================

fabricaRouter.get(
  "/pcp",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const now = new Date();

    const orders = await prisma.shoeProductionOrder.findMany({
      where: { companyId },
      orderBy: { createdAt: "desc" },
    });

    const modelIds = [...new Set(orders.map((o) => o.modelId))];
    const models = modelIds.length
      ? await prisma.shoeModel.findMany({ where: { companyId, id: { in: modelIds } } })
      : [];
    const modelMap = new Map(models.map((m) => [m.id, m]));

    let programado = 0;
    let produzido = 0;
    const porCicloModeloMap = new Map();
    const bottleneckCount = new Map();

    const ordensView = orders.map((o) => {
      const model = modelMap.get(o.modelId);
      const qtdProd = Math.max(Number(o.acabados || 0), Number(o.expedidos || 0));
      programado += Number(o.qtdTotalPares || 0);
      produzido += qtdProd;

      const atrasado =
        o.statusPcp !== "Concluido" &&
        o.dataPrevistaEntrega &&
        new Date(o.dataPrevistaEntrega) < now;
      const statusEfetivo = atrasado ? "Atrasado" : o.statusPcp;
      const gargalo = o.gargaloSugerido || (model ? detectBottleneckStage(model) : "Pesponto");
      bottleneckCount.set(gargalo, (bottleneckCount.get(gargalo) || 0) + 1);

      const groupKey = `${o.cicloPbc || "SEM_CICLO"}::${o.modelId}`;
      const existingGroup = porCicloModeloMap.get(groupKey) || {
        cicloPbc: o.cicloPbc || "SEM_CICLO",
        modelId: o.modelId,
        modeloNome: o.modeloNomeSnapshot,
        cor: o.corSnapshot,
        programado: 0,
        produzido: 0,
        aProduzir: 0,
        ordensCount: 0,
      };
      existingGroup.programado += Number(o.qtdTotalPares || 0);
      existingGroup.produzido += qtdProd;
      existingGroup.aProduzir = Math.max(0, existingGroup.programado - existingGroup.produzido);
      existingGroup.ordensCount += 1;
      porCicloModeloMap.set(groupKey, existingGroup);

      return {
        ...serializeOrder(o),
        statusPcp: statusEfetivo,
        gargaloSugerido: gargalo,
      };
    });

    let gargaloGeral = "Pesponto";
    let maxCount = 0;
    for (const [etapa, count] of bottleneckCount.entries()) {
      if (count > maxCount) {
        maxCount = count;
        gargaloGeral = etapa;
      }
    }

    return sendSuccess(response, {
      programado,
      produzido,
      aProduzir: Math.max(0, programado - produzido),
      gargaloSugerido: gargaloGeral,
      sequenciaConfirmada: orders.length > 0 && orders.every((o) => o.sequenciaConfirmada),
      porCicloModelo: Array.from(porCicloModeloMap.values()),
      ordens: ordensView,
    });
  }),
);

fabricaRouter.get(
  "/ordens",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { statusPcp, modelId, search } = request.query;

    const where = { companyId };
    if (statusPcp) where.statusPcp = String(statusPcp);
    if (modelId) {
      assertUuid(modelId, "modelId");
      where.modelId = String(modelId);
    }
    if (search) {
      where.OR = [
        { talaoNumero: { contains: String(search), mode: "insensitive" } },
        { modeloNomeSnapshot: { contains: String(search), mode: "insensitive" } },
        { pedidoId: { contains: String(search), mode: "insensitive" } },
        { cicloPbc: { contains: String(search), mode: "insensitive" } },
      ];
    }

    const orders = await prisma.shoeProductionOrder.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    return sendSuccess(response, {
      items: orders.map(serializeOrder),
      total: orders.length,
    });
  }),
);

fabricaRouter.post(
  "/ordens",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const modelId = assertUuid(body.modelId, "modelId");

    const model = await prisma.shoeModel.findFirst({ where: { id: modelId, companyId } });
    if (!model) {
      throw new AppError("Modelo de calçado não encontrado.", "MODEL_NOT_FOUND", 404);
    }

    const bom =
      (await prisma.shoeBom.findFirst({
        where: { companyId, modelId, fichaVersao: model.currentTechVersion },
      })) ||
      (await prisma.shoeBom.findFirst({
        where: { companyId, modelId },
        orderBy: { fichaVersao: "desc" },
      }));

    const qtdPorNumeracao = body.qtdPorNumeracao ?? body.qtdPorNumeracaoJson;
    validateProductionOrderRules({
      qtdTotalPares: body.qtdTotalPares,
      qtdPorNumeracao,
      excecaoGradeMinima: body.excecaoGradeMinima,
      excecaoAprovador: body.excecaoAprovador,
      excecaoMotivo: body.excecaoMotivo,
      bom,
    });

    const bomItems = await prisma.shoeBomItem.findMany({
      where: { companyId, bomId: bom.id },
    });
    const bomCalculo = calculateBomRequirements(bomItems, qtdPorNumeracao);

    const talaoNumero = await nextSequentialNumber(
      companyId,
      "TAL",
      "shoeProductionOrder",
      "talaoNumero",
    );
    const qrKitsJson = buildQrKits(talaoNumero, model, qtdPorNumeracao);
    const gargaloSugerido = detectBottleneckStage(model);

    const created = await prisma.$transaction(async (tx) => {
      // Congela versão atual da ficha técnica
      await tx.shoeTechSpec.updateMany({
        where: {
          companyId,
          modelId: model.id,
          version: model.currentTechVersion,
        },
        data: { frozen: true },
      });

      return tx.shoeProductionOrder.create({
        data: {
          companyId,
          talaoNumero,
          cicloPbc: body.cicloPbc ? String(body.cicloPbc).trim() : null,
          pedidoId: body.pedidoId ? String(body.pedidoId).trim() : null,
          modelId: model.id,
          modeloNomeSnapshot: model.nomeModelo,
          corSnapshot: model.corNome,
          fichaVersaoCongelada: model.currentTechVersion,
          fotoModeloSnapshot: model.goldenSampleFoto || null,
          qtdTotalPares: Number(body.qtdTotalPares),
          qtdPorNumeracaoJson: qtdPorNumeracao,
          talaoAuxiliarAviamento: body.talaoAuxiliarAviamento
            ? String(body.talaoAuxiliarAviamento)
            : null,
          quantidadeFormas: Math.max(0, Number.parseInt(body.quantidadeFormas ?? 0, 10) || 0),
          qrKitsJson,
          statusPcp: "Programado",
          gargaloSugerido,
          sequenciaConfirmada: false,
          excecaoGradeMinima: Boolean(body.excecaoGradeMinima),
          excecaoAprovador: body.excecaoAprovador ? String(body.excecaoAprovador).trim() : null,
          excecaoMotivo: body.excecaoMotivo ? String(body.excecaoMotivo).trim() : null,
          dataPrevistaEntrega: body.dataPrevistaEntrega ? new Date(body.dataPrevistaEntrega) : null,
          custoTeoricoTotal: bomCalculo.custoTotalEstimado,
        },
      });
    });

    await writeAudit({
      request,
      action: "fabrica.ordem.create",
      companyId,
      entityType: "ShoeProductionOrder",
      entityId: created.id,
      metadata: {
        talaoNumero: created.talaoNumero,
        modelId: model.id,
        qtdTotalPares: created.qtdTotalPares,
        fichaVersaoCongelada: created.fichaVersaoCongelada,
        excecaoGradeMinima: created.excecaoGradeMinima,
      },
    });

    return sendSuccess(
      response,
      {
        ordem: serializeOrder(created),
        bomCalculo,
      },
      201,
    );
  }),
);

fabricaRouter.get(
  "/ordens/:id",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "ordemId");

    const ordem = await prisma.shoeProductionOrder.findFirst({
      where: { id, companyId },
    });
    if (!ordem) {
      throw new AppError("Ordem de produção / Talão não encontrada.", "ORDER_NOT_FOUND", 404);
    }

    const [model, remessas, apontamentos, bom] = await Promise.all([
      prisma.shoeModel.findFirst({ where: { id: ordem.modelId, companyId } }),
      prisma.shoeWorkshopDispatch.findMany({
        where: { companyId, talaoId: id },
        orderBy: { createdAt: "desc" },
      }),
      prisma.shoeStageLog.findMany({
        where: { companyId, talaoId: id },
        orderBy: { dataHora: "desc" },
      }),
      prisma.shoeBom.findFirst({
        where: { companyId, modelId: ordem.modelId, fichaVersao: ordem.fichaVersaoCongelada },
      }),
    ]);

    let bomCalculo = null;
    if (bom) {
      const bomItems = await prisma.shoeBomItem.findMany({
        where: { companyId, bomId: bom.id },
      });
      bomCalculo = calculateBomRequirements(bomItems, ordem.qtdPorNumeracaoJson);
    }

    return sendSuccess(response, {
      ordem: serializeOrder(ordem),
      podeImprimir: Boolean(ordem.fotoModeloSnapshot),
      model: serializeModel(model),
      remessas: remessas.map(serializeDispatch),
      apontamentos,
      bomCalculo,
    });
  }),
);

fabricaRouter.post(
  "/ordens/:id/confirmar-sequencia",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "ordemId");

    const ordem = await prisma.shoeProductionOrder.findFirst({ where: { id, companyId } });
    if (!ordem) {
      throw new AppError("Ordem de produção não encontrada.", "ORDER_NOT_FOUND", 404);
    }

    const updated = await prisma.shoeProductionOrder.update({
      where: { id },
      data: { sequenciaConfirmada: true },
    });

    await writeAudit({
      request,
      action: "fabrica.ordem.confirmar_sequencia",
      companyId,
      entityType: "ShoeProductionOrder",
      entityId: id,
      metadata: { talaoNumero: ordem.talaoNumero },
    });

    return sendSuccess(response, { ordem: serializeOrder(updated) });
  }),
);

fabricaRouter.post(
  "/ordens/:id/liberar-corte",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "ordemId");

    const ordem = await prisma.shoeProductionOrder.findFirst({ where: { id, companyId } });
    if (!ordem) {
      throw new AppError("Ordem de produção não encontrada.", "ORDER_NOT_FOUND", 404);
    }

    const stockRecords = await prisma.shoeMaterialStock.findMany({
      where: {
        companyId,
        categoria: { in: ["sola", "couro"] },
      },
    });

    const releaseResult = evaluateCutReleaseByStock(ordem.qtdPorNumeracaoJson, stockRecords);

    const updated = await prisma.shoeProductionOrder.update({
      where: { id },
      data: {
        corteLiberadoTamanhos: releaseResult.liberados,
        corteBloqueadoTamanhos: releaseResult.bloqueados,
      },
    });

    await writeAudit({
      request,
      action: "fabrica.ordem.liberar_corte",
      companyId,
      entityType: "ShoeProductionOrder",
      entityId: id,
      metadata: {
        talaoNumero: ordem.talaoNumero,
        liberados: releaseResult.liberados.length,
        bloqueados: releaseResult.bloqueados.length,
      },
    });

    return sendSuccess(response, {
      ordem: serializeOrder(updated),
      ...releaseResult,
    });
  }),
);

// ============================================================================
// 1.4 BANCA DE PESPONTO (/fabrica/bancas & /fabrica/banca/*)
// ============================================================================

fabricaRouter.get(
  "/bancas",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { active } = request.query;

    const where = { companyId };
    if (active !== undefined) where.active = String(active) === "true";

    const workshops = await prisma.shoeWorkshop.findMany({
      where,
      orderBy: { nome: "asc" },
    });

    const workshopIds = workshops.map((w) => w.id);
    const dispatches = workshopIds.length
      ? await prisma.shoeWorkshopDispatch.findMany({
          where: { companyId, bancaId: { in: workshopIds } },
        })
      : [];

    const dispatchesByBanca = new Map();
    for (const d of dispatches) {
      const list = dispatchesByBanca.get(d.bancaId) || [];
      list.push(d);
      dispatchesByBanca.set(d.bancaId, list);
    }

    const items = workshops.map((w) => ({
      ...w,
      rankingQualidade: buildWorkshopQualityRanking(dispatchesByBanca.get(w.id) || []),
    }));

    return sendSuccess(response, { items, total: items.length });
  }),
);

fabricaRouter.post(
  "/bancas",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};

    const nome = String(body.nome || "").trim();
    const telefone = String(body.telefone || "").trim();
    const endereco = String(body.endereco || "").trim();
    const cnpj = body.cnpj ? digitsOnly(body.cnpj) : null;
    const telefoneDigits = digitsOnly(telefone);

    if (!nome || !telefone || !endereco) {
      throw new AppError(
        "nome, telefone e endereco são obrigatórios para cadastrar a banca.",
        "WORKSHOP_REQUIRED_FIELDS",
        422,
      );
    }

    const precos = validateWorkshopPrices(body.precosComplexidadeJson);

    // TRAVA: unicidade de CNPJ e telefone na empresa
    const existingList = await prisma.shoeWorkshop.findMany({
      where: { companyId },
      select: { id: true, cnpj: true, telefone: true, nome: true },
    });
    for (const ex of existingList) {
      if (cnpj && ex.cnpj && digitsOnly(ex.cnpj) === cnpj) {
        throw new AppError(
          `Já existe uma banca cadastrada com o CNPJ informado (${ex.nome}).`,
          "WORKSHOP_DUPLICATE",
          409,
          [],
          { field: "cnpj" },
        );
      }
      if (telefoneDigits && digitsOnly(ex.telefone) === telefoneDigits) {
        throw new AppError(
          `Já existe uma banca cadastrada com o telefone informado (${ex.nome}).`,
          "WORKSHOP_DUPLICATE",
          409,
          [],
          { field: "telefone" },
        );
      }
    }

    const created = await prisma.shoeWorkshop.create({
      data: {
        companyId,
        nome,
        cnpj: cnpj || null,
        telefone,
        contato: body.contato ? String(body.contato).trim() : null,
        endereco,
        modelosAtendidosJson: Array.isArray(body.modelosAtendidosJson)
          ? body.modelosAtendidosJson
          : [],
        precosComplexidadeJson: precos,
        prazoDias: Math.max(1, Number.parseInt(body.prazoDias ?? 5, 10) || 5),
        formaPagamento: String(body.formaPagamento || "Pix").trim() || "Pix",
        active: body.active !== undefined ? Boolean(body.active) : true,
      },
    });

    await writeAudit({
      request,
      action: "fabrica.banca.create",
      companyId,
      entityType: "ShoeWorkshop",
      entityId: created.id,
      metadata: { nome: created.nome, telefone: created.telefone },
    });

    return sendSuccess(
      response,
      {
        banca: {
          ...created,
          rankingQualidade: buildWorkshopQualityRanking([]),
        },
      },
      201,
    );
  }),
);

fabricaRouter.patch(
  "/bancas/:id",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "bancaId");

    const existing = await prisma.shoeWorkshop.findFirst({ where: { id, companyId } });
    if (!existing) {
      throw new AppError("Banca não encontrada.", "WORKSHOP_NOT_FOUND", 404);
    }

    const body = request.body || {};
    const data = {};

    if (body.nome !== undefined) data.nome = String(body.nome).trim();
    if (body.contato !== undefined) data.contato = body.contato ? String(body.contato).trim() : null;
    if (body.endereco !== undefined) data.endereco = String(body.endereco).trim();
    if (body.modelosAtendidosJson !== undefined) {
      data.modelosAtendidosJson = Array.isArray(body.modelosAtendidosJson)
        ? body.modelosAtendidosJson
        : [];
    }
    if (body.precosComplexidadeJson !== undefined) {
      data.precosComplexidadeJson = validateWorkshopPrices(body.precosComplexidadeJson);
    }
    if (body.prazoDias !== undefined) {
      data.prazoDias = Math.max(1, Number.parseInt(body.prazoDias, 10) || 5);
    }
    if (body.formaPagamento !== undefined) data.formaPagamento = String(body.formaPagamento).trim();
    if (body.active !== undefined) data.active = Boolean(body.active);

    if (body.cnpj !== undefined || body.telefone !== undefined) {
      const nextCnpj = body.cnpj !== undefined ? (body.cnpj ? digitsOnly(body.cnpj) : null) : existing.cnpj;
      const nextTel = body.telefone !== undefined ? String(body.telefone).trim() : existing.telefone;
      const nextTelDigits = digitsOnly(nextTel);

      const others = await prisma.shoeWorkshop.findMany({
        where: { companyId, id: { not: id } },
        select: { id: true, cnpj: true, telefone: true, nome: true },
      });
      for (const other of others) {
        if (nextCnpj && other.cnpj && digitsOnly(other.cnpj) === nextCnpj) {
          throw new AppError(
            `CNPJ já utilizado por outra banca (${other.nome}).`,
            "WORKSHOP_DUPLICATE",
            409,
            [],
            { field: "cnpj" },
          );
        }
        if (nextTelDigits && digitsOnly(other.telefone) === nextTelDigits) {
          throw new AppError(
            `Telefone já utilizado por outra banca (${other.nome}).`,
            "WORKSHOP_DUPLICATE",
            409,
            [],
            { field: "telefone" },
          );
        }
      }
      if (body.cnpj !== undefined) data.cnpj = nextCnpj;
      if (body.telefone !== undefined) data.telefone = nextTel;
    }

    const updated = await prisma.shoeWorkshop.update({ where: { id }, data });

    await writeAudit({
      request,
      action: "fabrica.banca.update",
      companyId,
      entityType: "ShoeWorkshop",
      entityId: id,
      metadata: { updatedFields: Object.keys(data) },
    });

    return sendSuccess(response, { banca: updated });
  }),
);

fabricaRouter.get(
  "/banca/saldo",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const now = new Date();

    const [workshops, dispatches] = await Promise.all([
      prisma.shoeWorkshop.findMany({ where: { companyId }, orderBy: { nome: "asc" } }),
      prisma.shoeWorkshopDispatch.findMany({ where: { companyId } }),
    ]);

    const byBanca = new Map();
    for (const w of workshops) {
      byBanca.set(w.id, {
        bancaId: w.id,
        nome: w.nome,
        telefone: w.telefone,
        enviado: 0,
        retornado: 0,
        aprovados: 0,
        retrabalho: 0,
        saldoAberto: 0,
        emAtraso: 0,
        totalAPagar: 0,
        totalPago: 0,
      });
    }

    for (const d of dispatches) {
      const entry = byBanca.get(d.bancaId) || {
        bancaId: d.bancaId,
        nome: "Banca",
        telefone: null,
        enviado: 0,
        retornado: 0,
        aprovados: 0,
        retrabalho: 0,
        saldoAberto: 0,
        emAtraso: 0,
        totalAPagar: 0,
        totalPago: 0,
      };
      entry.enviado += Number(d.totalEnviado || 0);
      entry.retornado += Number(d.totalRetornado || 0);
      entry.aprovados += Number(d.aprovados || 0);
      entry.retrabalho += Number(d.retrabalho || 0);
      entry.saldoAberto += Number(d.saldoBanca || 0);
      if (Number(d.saldoBanca || 0) > 0 && d.dataRetornoPrevista && new Date(d.dataRetornoPrevista) < now) {
        entry.emAtraso += Number(d.saldoBanca || 0);
      }
      const valor = round2(d.valorAPagar);
      if (d.payableId) {
        entry.totalPago = round2(entry.totalPago + valor);
      } else {
        entry.totalAPagar = round2(entry.totalAPagar + valor);
      }
      byBanca.set(d.bancaId, entry);
    }

    const items = Array.from(byBanca.values());
    const resumo = items.reduce(
      (acc, item) => ({
        enviado: acc.enviado + item.enviado,
        retornado: acc.retornado + item.retornado,
        retrabalho: acc.retrabalho + item.retrabalho,
        saldoAberto: acc.saldoAberto + item.saldoAberto,
        emAtraso: acc.emAtraso + item.emAtraso,
        totalAPagar: round2(acc.totalAPagar + item.totalAPagar),
      }),
      { enviado: 0, retornado: 0, retrabalho: 0, saldoAberto: 0, emAtraso: 0, totalAPagar: 0 },
    );

    return sendSuccess(response, { items, resumo });
  }),
);

fabricaRouter.get(
  "/banca/remessas",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { bancaId, talaoId, status } = request.query;

    const where = { companyId };
    if (bancaId) {
      assertUuid(bancaId, "bancaId");
      where.bancaId = String(bancaId);
    }
    if (talaoId) {
      assertUuid(talaoId, "talaoId");
      where.talaoId = String(talaoId);
    }
    if (status) where.status = String(status);

    const dispatches = await prisma.shoeWorkshopDispatch.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    const bancaIds = [...new Set(dispatches.map((d) => d.bancaId))];
    const talaoIds = [...new Set(dispatches.map((d) => d.talaoId))];
    const [bancas, taloes] = await Promise.all([
      bancaIds.length
        ? prisma.shoeWorkshop.findMany({ where: { companyId, id: { in: bancaIds } } })
        : [],
      talaoIds.length
        ? prisma.shoeProductionOrder.findMany({ where: { companyId, id: { in: talaoIds } } })
        : [],
    ]);

    const bancaMap = new Map(bancas.map((b) => [b.id, b]));
    const talaoMap = new Map(taloes.map((t) => [t.id, serializeOrder(t)]));

    const items = dispatches.map((d) => ({
      ...serializeDispatch(d),
      banca: bancaMap.get(d.bancaId) || null,
      talao: talaoMap.get(d.talaoId) || null,
    }));

    return sendSuccess(response, { items, total: items.length });
  }),
);

fabricaRouter.post(
  "/banca/remessas",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const talaoId = assertUuid(body.talaoId, "talaoId");
    const bancaId = assertUuid(body.bancaId, "bancaId");

    const [talao, banca] = await Promise.all([
      prisma.shoeProductionOrder.findFirst({ where: { id: talaoId, companyId } }),
      prisma.shoeWorkshop.findFirst({ where: { id: bancaId, companyId } }),
    ]);

    if (!talao) {
      throw new AppError("Talão / Ordem de produção não encontrado.", "ORDER_NOT_FOUND", 404);
    }
    if (!banca) {
      throw new AppError("Banca de pesponto não encontrada.", "WORKSHOP_NOT_FOUND", 404);
    }

    const model = await prisma.shoeModel.findFirst({
      where: { id: talao.modelId, companyId },
    });

    const previousDispatches = await prisma.shoeWorkshopDispatch.findMany({
      where: { companyId, talaoId, status: { not: "CANCELADA" } },
      select: { totalEnviado: true },
    });
    const jaEnviado = previousDispatches.reduce((acc, d) => acc + Number(d.totalEnviado || 0), 0);

    const { totalEnviado, cfopRemessa, cfopRetorno } = validateDispatchCreation({
      banca,
      talao,
      kitsEnviadosJson: body.kitsEnviadosJson,
      jaEnviado,
      cfopRemessa: body.cfopRemessa,
      cfopRetorno: body.cfopRetorno,
    });

    const complexidade = String(model?.complexidadeBanca || "medio").toLowerCase();
    const precoPorPar = round2(Number(banca.precosComplexidadeJson?.[complexidade] || 0));
    if (precoPorPar <= 0) {
      throw new AppError(
        `Preço por par não definido na banca para complexidade "${complexidade}".`,
        "WORKSHOP_PRICE_REQUIRED",
        422,
      );
    }

    const remessaNumero = await nextSequentialNumber(
      companyId,
      "REM",
      "shoeWorkshopDispatch",
      "remessaNumero",
    );

    const etiquetasJson = [];
    if (body.kitsEnviadosJson && typeof body.kitsEnviadosJson === "object" && !Array.isArray(body.kitsEnviadosJson)) {
      for (const [tam, qtd] of Object.entries(body.kitsEnviadosJson)) {
        const count = Number(qtd || 0);
        for (let i = 1; i <= count; i += 1) {
          etiquetasJson.push({
            etiquetaCode: `${remessaNumero}|${talao.talaoNumero}|T${tam}|${String(i).padStart(2, "0")}`,
            remessaNumero,
            talaoNumero: talao.talaoNumero,
            bancaNome: banca.nome,
            tamanho: Number(tam),
            parIndex: i,
          });
        }
      }
    }

    const dataEnvio = body.dataEnvio ? new Date(body.dataEnvio) : new Date();
    const dataRetornoPrevista = new Date(
      dataEnvio.getTime() + Number(banca.prazoDias || 5) * 24 * 60 * 60 * 1000,
    );

    const created = await prisma.$transaction(async (tx) => {
      const remessa = await tx.shoeWorkshopDispatch.create({
        data: {
          companyId,
          remessaNumero,
          talaoId,
          bancaId,
          complexidade,
          precoPorPar,
          kitsEnviadosJson: body.kitsEnviadosJson,
          totalEnviado,
          materialEnviadoJson: body.materialEnviadoJson ?? null,
          etiquetasJson,
          cfopRemessa,
          cfopRetorno,
          comprovanteGerado: false,
          dataEnvio,
          dataRetornoPrevista,
          saldoBanca: totalEnviado,
          valorAPagar: 0,
          status: "ENVIADA",
        },
      });

      await tx.shoeProductionOrder.update({
        where: { id: talaoId },
        data: {
          naBanca: Number(talao.naBanca || 0) + totalEnviado,
          statusPcp: talao.statusPcp === "Programado" ? "Em producao" : talao.statusPcp,
        },
      });

      return remessa;
    });

    await writeAudit({
      request,
      action: "fabrica.banca.remessa.create",
      companyId,
      entityType: "ShoeWorkshopDispatch",
      entityId: created.id,
      metadata: {
        remessaNumero: created.remessaNumero,
        talaoId,
        bancaId,
        totalEnviado,
        cfopRemessa,
        cfopRetorno,
      },
    });

    return sendSuccess(response, { remessa: serializeDispatch(created) }, 201);
  }),
);

fabricaRouter.get(
  "/banca/remessas/:id",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "remessaId");

    const remessa = await prisma.shoeWorkshopDispatch.findFirst({
      where: { id, companyId },
    });
    if (!remessa) {
      throw new AppError("Remessa para banca não encontrada.", "DISPATCH_NOT_FOUND", 404);
    }

    const [banca, talao] = await Promise.all([
      prisma.shoeWorkshop.findFirst({ where: { id: remessa.bancaId, companyId } }),
      prisma.shoeProductionOrder.findFirst({ where: { id: remessa.talaoId, companyId } }),
    ]);

    return sendSuccess(response, {
      remessa: serializeDispatch(remessa),
      banca,
      talao: serializeOrder(talao),
    });
  }),
);

fabricaRouter.get(
  "/banca/remessas/:id/comprovante",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "remessaId");

    const remessa = await prisma.shoeWorkshopDispatch.findFirst({
      where: { id, companyId },
    });
    if (!remessa) {
      throw new AppError("Remessa para banca não encontrada.", "DISPATCH_NOT_FOUND", 404);
    }

    const [banca, talao] = await Promise.all([
      prisma.shoeWorkshop.findFirst({ where: { id: remessa.bancaId, companyId } }),
      prisma.shoeProductionOrder.findFirst({ where: { id: remessa.talaoId, companyId } }),
    ]);
    const model = talao
      ? await prisma.shoeModel.findFirst({ where: { id: talao.modelId, companyId } })
      : null;

    const updated = await prisma.shoeWorkshopDispatch.update({
      where: { id },
      data: { comprovanteGerado: true },
    });

    const html = buildDispatchReceiptHtml({ remessa: updated, banca, talao, model });

    await writeAudit({
      request,
      action: "fabrica.banca.remessa.comprovante",
      companyId,
      entityType: "ShoeWorkshopDispatch",
      entityId: id,
      metadata: { remessaNumero: updated.remessaNumero },
    });

    if (String(request.query.format || "").toLowerCase() === "html") {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      return response.status(200).send(html);
    }

    return sendSuccess(response, {
      remessaId: updated.id,
      remessaNumero: updated.remessaNumero,
      comprovanteGerado: true,
      html,
    });
  }),
);

fabricaRouter.post(
  "/banca/remessas/:id/confirmar-recebimento",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "remessaId");

    const remessa = await prisma.shoeWorkshopDispatch.findFirst({
      where: { id, companyId },
    });
    if (!remessa) {
      throw new AppError("Remessa para banca não encontrada.", "DISPATCH_NOT_FOUND", 404);
    }

    const ocorrencia = request.body?.ocorrenciaRecebimento
      ? String(request.body.ocorrenciaRecebimento).trim()
      : null;

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.shoeWorkshopDispatch.update({
        where: { id },
        data: {
          recebimentoConfirmadoEm: new Date(),
          ocorrenciaRecebimento: ocorrencia,
          status: ocorrencia ? "RECEBIDA_COM_DIVERGENCIA" : "EM_PESPONTO",
        },
      });

      let alert = null;
      if (ocorrencia) {
        alert = await tx.alert.create({
          data: {
            companyId,
            type: "BANCA_RECEBIMENTO_DIVERGENCIA",
            severity: "warning",
            title: `Divergência no recebimento da remessa ${remessa.remessaNumero}`,
            message: ocorrencia,
            status: "open",
          },
        });
      }

      return { updated, alert };
    });

    await writeAudit({
      request,
      action: "fabrica.banca.remessa.confirmar_recebimento",
      companyId,
      entityType: "ShoeWorkshopDispatch",
      entityId: id,
      metadata: {
        remessaNumero: remessa.remessaNumero,
        hasDivergence: Boolean(ocorrencia),
        alertId: result.alert?.id || null,
      },
    });

    return sendSuccess(response, {
      remessa: serializeDispatch(result.updated),
      alert: result.alert,
    });
  }),
);

fabricaRouter.post(
  "/banca/remessas/:id/retorno",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "remessaId");

    const remessa = await prisma.shoeWorkshopDispatch.findFirst({
      where: { id, companyId },
    });
    if (!remessa) {
      throw new AppError("Remessa para banca não encontrada.", "DISPATCH_NOT_FOUND", 404);
    }

    const nextState = validateDispatchReturn(remessa, request.body);

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.shoeWorkshopDispatch.update({
        where: { id },
        data: nextState,
      });

      const allDispatches = await tx.shoeWorkshopDispatch.findMany({
        where: { companyId, talaoId: remessa.talaoId, status: { not: "CANCELADA" } },
      });
      const totalAprovadosTalao = allDispatches.reduce((acc, d) => acc + Number(d.aprovados || 0), 0);
      const totalNaBancaTalao = allDispatches.reduce((acc, d) => acc + Number(d.saldoBanca || 0), 0);

      await tx.shoeProductionOrder.update({
        where: { id: remessa.talaoId },
        data: {
          retornados: totalAprovadosTalao,
          naBanca: totalNaBancaTalao,
        },
      });

      return saved;
    });

    await writeAudit({
      request,
      action: "fabrica.banca.remessa.retorno",
      companyId,
      entityType: "ShoeWorkshopDispatch",
      entityId: id,
      metadata: {
        remessaNumero: remessa.remessaNumero,
        aprovados: updated.aprovados,
        retrabalho: updated.retrabalho,
        reprovados: updated.reprovados,
        perda: updated.perda,
        saldoBanca: updated.saldoBanca,
        valorAPagar: Number(updated.valorAPagar),
      },
    });

    await recalculateOrderCostingSafe(companyId, remessa.talaoId);

    return sendSuccess(response, { remessa: serializeDispatch(updated) });
  }),
);

fabricaRouter.post(
  "/banca/remessas/:id/aprovar-retrabalho",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "remessaId");

    const remessa = await prisma.shoeWorkshopDispatch.findFirst({
      where: { id, companyId },
    });
    if (!remessa) {
      throw new AppError("Remessa para banca não encontrada.", "DISPATCH_NOT_FOUND", 404);
    }

    const qtdAprovada = Number(request.body?.qtdAprovada);
    if (!Number.isInteger(qtdAprovada) || qtdAprovada <= 0 || qtdAprovada > Number(remessa.retrabalho)) {
      throw new AppError(
        `Quantidade de retrabalho aprovada (${qtdAprovada}) inválida. Retrabalho pendente: ${remessa.retrabalho}.`,
        "INVALID_REWORK_APPROVAL",
        422,
        [],
        { field: "qtdAprovada" },
      );
    }

    const aprovados = Number(remessa.aprovados) + qtdAprovada;
    const retrabalho = Number(remessa.retrabalho) - qtdAprovada;
    const saldoBanca = Math.max(
      0,
      Number(remessa.totalEnviado) - aprovados - Number(remessa.reprovados) - Number(remessa.perda),
    );
    const valorAPagar = round2(aprovados * Number(remessa.precoPorPar));
    const qcConcluido = saldoBanca === 0 ? true : remessa.qcConcluido;
    const status = saldoBanca === 0 ? "FECHADA" : retrabalho > 0 ? "EM_RETRABALHO" : remessa.status;

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.shoeWorkshopDispatch.update({
        where: { id },
        data: {
          aprovados,
          retrabalho,
          saldoBanca,
          valorAPagar,
          qcConcluido,
          status,
        },
      });

      const allDispatches = await tx.shoeWorkshopDispatch.findMany({
        where: { companyId, talaoId: remessa.talaoId, status: { not: "CANCELADA" } },
      });
      const totalAprovadosTalao = allDispatches.reduce((acc, d) => acc + Number(d.aprovados || 0), 0);
      const totalNaBancaTalao = allDispatches.reduce((acc, d) => acc + Number(d.saldoBanca || 0), 0);

      await tx.shoeProductionOrder.update({
        where: { id: remessa.talaoId },
        data: {
          retornados: totalAprovadosTalao,
          naBanca: totalNaBancaTalao,
        },
      });

      return saved;
    });

    await writeAudit({
      request,
      action: "fabrica.banca.remessa.aprovar_retrabalho",
      companyId,
      entityType: "ShoeWorkshopDispatch",
      entityId: id,
      metadata: {
        remessaNumero: remessa.remessaNumero,
        qtdAprovada,
        aprovados,
        retrabalho,
        saldoBanca,
        valorAPagar,
      },
    });

    await recalculateOrderCostingSafe(companyId, remessa.talaoId);

    return sendSuccess(response, { remessa: serializeDispatch(updated) });
  }),
);

fabricaRouter.post(
  "/banca/remessas/:id/gerar-pagamento",
  asyncHandler(async (request, response) => {
    const { companyId, id } = request.params;
    assertUuid(id, "remessaId");

    const remessa = await prisma.shoeWorkshopDispatch.findFirst({
      where: { id, companyId },
    });
    if (!remessa) {
      throw new AppError("Remessa para banca não encontrada.", "DISPATCH_NOT_FOUND", 404);
    }

    // TRAVA 1: Pagamento somente após QC concluído e com pares aprovados > 0
    if (!remessa.qcConcluido || Number(remessa.aprovados || 0) <= 0) {
      throw new AppError(
        "Pagamento bloqueado antes da aprovação do QC.",
        "QC_REQUIRED_BEFORE_PAYMENT",
        422,
      );
    }

    // TRAVA 2: Idempotência por remessa_id
    if (remessa.payableId) {
      throw new AppError(
        "Pagamento já gerado para esta remessa.",
        "WORKSHOP_PAYMENT_ALREADY_CREATED",
        409,
      );
    }

    const existingPayable = await prisma.payable.findFirst({
      where: {
        companyId,
        source: "BANCA_PESPONTO",
        notes: { contains: `remessa_id:${remessa.id}` },
      },
    });
    if (existingPayable) {
      throw new AppError(
        "Pagamento já gerado para esta remessa.",
        "WORKSHOP_PAYMENT_ALREADY_CREATED",
        409,
      );
    }

    const banca = await prisma.shoeWorkshop.findFirst({
      where: { id: remessa.bancaId, companyId },
    });

    // PAGAMENTO = SOMENTE aprovados * preco_por_par
    const amount = round2(Number(remessa.aprovados) * Number(remessa.precoPorPar));
    const dueDate = request.body?.dueDate
      ? new Date(request.body.dueDate)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const result = await prisma.$transaction(async (tx) => {
      const payable = await tx.payable.create({
        data: {
          companyId,
          supplierName: banca?.nome || "Banca de Pesponto",
          supplierCnpj: banca?.cnpj ? digitsOnly(banca.cnpj).slice(0, 14) : null,
          source: "BANCA_PESPONTO",
          category: "Banca de Pesponto",
          amount,
          dueDate,
          paymentMethod: banca?.formaPagamento || "Pix",
          description: `Banca ${banca?.nome || ""} - Remessa ${remessa.remessaNumero} (${remessa.aprovados} pares aprovados)`,
          notes: `remessa_id:${remessa.id}`,
          status: "OPEN",
        },
      });

      const updatedRemessa = await tx.shoeWorkshopDispatch.update({
        where: { id },
        data: {
          payableId: payable.id,
          valorAPagar: amount,
        },
      });

      return { payable, updatedRemessa };
    });

    await writeAudit({
      request,
      action: "fabrica.banca.remessa.gerar_pagamento",
      companyId,
      entityType: "ShoeWorkshopDispatch",
      entityId: id,
      metadata: {
        remessaNumero: remessa.remessaNumero,
        payableId: result.payable.id,
        aprovados: remessa.aprovados,
        precoPorPar: Number(remessa.precoPorPar),
        amount,
      },
    });

    await recalculateOrderCostingSafe(companyId, remessa.talaoId);

    return sendSuccess(
      response,
      {
        remessa: serializeDispatch(result.updatedRemessa),
        payable: {
          ...result.payable,
          amount: round2(result.payable.amount),
        },
      },
      201,
    );
  }),
);

// ============================================================================
// 1.5 APONTAMENTO POR ETAPA (/fabrica/apontamento)
// ============================================================================

fabricaRouter.get(
  "/apontamento",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const { talaoId, etapa, limit } = request.query;

    const where = { companyId };
    if (talaoId) {
      assertUuid(talaoId, "talaoId");
      where.talaoId = String(talaoId);
    }
    if (etapa) where.etapa = String(etapa).toLowerCase();

    const take = Math.min(200, Math.max(1, Number.parseInt(String(limit || 100), 10) || 100));

    const logs = await prisma.shoeStageLog.findMany({
      where,
      orderBy: { dataHora: "desc" },
      take,
    });

    return sendSuccess(response, { items: logs, total: logs.length });
  }),
);

fabricaRouter.post(
  "/apontamento",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const body = request.body || {};
    const talaoId = assertUuid(body.talaoId, "talaoId");

    const talao = await prisma.shoeProductionOrder.findFirst({
      where: { id: talaoId, companyId },
    });
    if (!talao) {
      throw new AppError("Talão / Ordem de produção não encontrado.", "ORDER_NOT_FOUND", 404);
    }

    if (talao.statusPcp === "BLOQUEADO_QUALIDADE") {
      throw new AppError(
        "Lote bloqueado pela qualidade. Resolva o retrabalho e gere o laudo de aprovação antes de apontar.",
        "LOT_BLOCKED_BY_QUALITY",
        422,
      );
    }

    const model = await prisma.shoeModel.findFirst({
      where: { id: talao.modelId, companyId },
    });

    const validated = validateStageLogRules({ talao, model, body });

    const countersUpdate = {};
    if (validated.etapa === "corte") {
      countersUpdate.cortados = Number(talao.cortados || 0) + validated.qtdApontada;
    } else if (validated.etapa === "pesponto") {
      countersUpdate.retornados = Number(talao.retornados || 0) + validated.qtdApontada;
      if (Number(talao.naBanca || 0) > 0) {
        countersUpdate.naBanca = Math.max(0, Number(talao.naBanca) - validated.qtdApontada);
      }
    } else if (validated.etapa === "montagem") {
      countersUpdate.montados = Number(talao.montados || 0) + validated.qtdApontada;
    } else if (validated.etapa === "acabamento") {
      countersUpdate.acabados = Number(talao.acabados || 0) + validated.qtdApontada;
    } else if (validated.etapa === "expedicao") {
      countersUpdate.expedidos = Number(talao.expedidos || 0) + validated.qtdApontada;
    }

    const nextExpedidos =
      countersUpdate.expedidos !== undefined ? countersUpdate.expedidos : Number(talao.expedidos || 0);
    countersUpdate.statusPcp =
      nextExpedidos >= Number(talao.qtdTotalPares) ? "Concluido" : "Em producao";

    const result = await prisma.$transaction(async (tx) => {
      const log = await tx.shoeStageLog.create({
        data: {
          companyId,
          talaoId,
          ...validated,
        },
      });

      const updatedTalao = await tx.shoeProductionOrder.update({
        where: { id: talaoId },
        data: countersUpdate,
      });

      return { log, updatedTalao };
    });

    await writeAudit({
      request,
      action: "fabrica.apontamento.create",
      companyId,
      entityType: "ShoeStageLog",
      entityId: result.log.id,
      metadata: {
        talaoId,
        talaoNumero: talao.talaoNumero,
        etapa: validated.etapa,
        operadorId: validated.operadorId,
        qtdApontada: validated.qtdApontada,
        defeito: validated.defeito,
      },
    });

    await recalculateOrderCostingSafe(companyId, talaoId);

    return sendSuccess(
      response,
      {
        log: result.log,
        talao: serializeOrder(result.updatedTalao),
      },
      201,
    );
  }),
);

fabricaRouter.use(fabricaFase2Router);
fabricaRouter.use(fabricaFase4Router);
