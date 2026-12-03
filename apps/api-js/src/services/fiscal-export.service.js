import crypto from "node:crypto";

import { prisma } from "../config/prisma.js";
import { AppError } from "../utils/app-error.js";
import { auditSpedWithAuditor } from "./fiscal-auditor-bridge.service.js";
import { autoFixSpedContent, buildSped9900AndBlock9, sanitizeSpedTextField, validateSpedContent } from "./sped-validation.service.js";

const layouts = { SPED_FISCAL: "CONFERENCIA-1.0", SINTEGRA: "CONFERENCIA-1.0" };
const requiredDocumentFields = ["accessKey", "model", "series", "number", "emissionDate", "participantDocument", "participantName", "totalAmount"];
const stable = (value) => value == null ? "" : sanitizeSpedTextField(value);
const amount = (value) => Number(value || 0).toFixed(2);
const date = (value) => value ? new Date(value).toISOString().slice(0, 10).replaceAll("-", "") : "";
const hash = (content) => crypto.createHash("sha256").update(content, "utf8").digest("hex");

function domainError(message, code, details = {}) {
  return new AppError(message, code, 422, { details });
}

function validatePreparation(preparation) {
  if (preparation.status === "STALE") throw domainError("Pré-escrituração desatualizada; gere novamente a partir de um fechamento aprovado.", "FISCAL_EXPORT_PREPARATION_STALE");
  if (preparation.status !== "READY") throw domainError("A exportação exige pré-escrituração READY.", "FISCAL_EXPORT_PREPARATION_NOT_READY", { status: preparation.status });
  if (preparation.closing.status !== "APPROVED") throw domainError("A exportação exige fechamento mensal APPROVED.", "FISCAL_EXPORT_CLOSING_NOT_APPROVED", { status: preparation.closing.status });
  const blocking = preparation.issues.filter((item) => item.severity === "BLOCKING" && item.status === "OPEN");
  if (blocking.length) throw domainError("Há inconsistências bloqueantes abertas na pré-escrituração.", "FISCAL_EXPORT_BLOCKING_ISSUES", { issueIds: blocking.map((item) => item.id) });
  for (const document of preparation.documents) {
    const missing = requiredDocumentFields.filter((field) => document[field] == null || document[field] === "");
    if (missing.length) throw domainError("O snapshot não possui dados suficientes para o layout de conferência.", "FISCAL_EXPORT_LAYOUT_DATA_REQUIRED", { documentId: document.id, fields: missing });
  }
}

function orderedDocuments(preparation) {
  return [...preparation.documents].sort((left, right) => [stable(left.emissionDate), stable(left.accessKey), left.id].join("|").localeCompare([stable(right.emissionDate), stable(right.accessKey), right.id].join("|")));
}

function resolveCodSit(document) {
  const status = String(document.status || "").toUpperCase();
  if (document.isCancelled || status === "CANCELADA" || status === "CANCELLED") return "02";
  if (status === "DENEGADA" || status === "DENIED") return "04";
  if (status === "INUTILIZADA" || status === "INUTILIZADO") return "05";
  return "00";
}

async function loadSpedExtras(companyId, periodYear, periodMonth) {
  let adjustments = [];
  let retOperations = [];
  try {
    if (prisma.spedAdjustment?.findMany) {
      adjustments = await prisma.spedAdjustment.findMany({
        where: { companyId, periodYear, periodMonth },
        orderBy: { createdAt: "asc" },
      });
    }
  } catch {
    adjustments = [];
  }
  try {
    if (prisma.spedRetOperation?.findMany) {
      retOperations = await prisma.spedRetOperation.findMany({
        where: { companyId, periodYear, periodMonth },
        orderBy: { createdAt: "asc" },
      });
    }
  } catch {
    retOperations = [];
  }
  return { adjustments, retOperations };
}

function sped(preparation, { adjustments = [], retOperations = [] } = {}) {
  const docs = orderedDocuments(preparation);
  const periodYm = `${preparation.periodYear}${String(preparation.periodMonth).padStart(2, "0")}`;
  const periodStart = `01${String(preparation.periodMonth).padStart(2, "0")}${preparation.periodYear}`;
  const periodEnd = `30${String(preparation.periodMonth).padStart(2, "0")}${preparation.periodYear}`;

  // Bloco 0: 0000, 0001, 0150, 0190, 0200, 0990
  const block0 = [
    `|0000|018|0|01${String(preparation.periodMonth).padStart(2, "0")}${preparation.periodYear}|30${String(preparation.periodMonth).padStart(2, "0")}${preparation.periodYear}|CONFERENCIA|${periodYm}|`,
    "|0001|0|",
  ];

  const participants = new Map();
  const units = new Set();
  const itemsMap = new Map();

  for (const document of docs) {
    const partCode = stable(document.participantDocument);
    if (partCode && !participants.has(partCode)) {
      participants.set(partCode, stable(document.participantName));
    }
    const isOutboundOwn =
      String(document.operationGroup || "").toUpperCase().includes("OUT") ||
      String(document.operationDirection || "").toUpperCase() === "OUTBOUND";
    const codSit = resolveCodSit(document);
    if (document.sourceType !== "CTE" && !isOutboundOwn && !["02", "04", "05"].includes(codSit)) {
      for (const item of document.items || []) {
        const unit = stable(item.unit) || "UN";
        units.add(unit);
        const itemCode = stable(item.productCode) || `ITEM-${item.itemNumber}`;
        if (!itemsMap.has(itemCode)) {
          itemsMap.set(itemCode, { description: stable(item.description), unit, ncm: stable(item.ncm) });
        }
      }
    }
  }

  for (const [docCode, name] of participants.entries()) {
    block0.push(`|0150|${docCode}|${name}|1058|${docCode}|||||`);
  }
  for (const unit of units) {
    block0.push(`|0190|${unit}|UNIDADE ${unit}|`);
  }
  for (const [code, info] of itemsMap.entries()) {
    block0.push(`|0200|${code}|${info.description}|||${info.unit}|00|${info.ncm}|`);
  }
  block0.push(`|0990|${block0.length + 1}|`);

  // Bloco C e Bloco D
  const nfeDocs = docs.filter((d) => d.sourceType !== "CTE");
  const cteDocs = docs.filter((d) => d.sourceType === "CTE");

  const c197Adjustments = adjustments.filter((a) => String(a.register).toUpperCase() === "C197");
  const d197Adjustments = adjustments.filter((a) => String(a.register).toUpperCase() === "D197");
  const e111Adjustments = adjustments.filter((a) => String(a.register).toUpperCase() === "E111");
  const mAdjustments = adjustments.filter((a) => ["M110", "M220", "M510", "M620"].includes(String(a.register).toUpperCase()));

  const blockC = [`|C001|${nfeDocs.length > 0 ? "0" : "1"}|`];
  let c197Emitted = false;
  for (const document of nfeDocs) {
    const isOutboundOwn =
      String(document.operationGroup || "").toUpperCase().includes("OUT") ||
      String(document.operationDirection || "").toUpperCase() === "OUTBOUND";
    const indOper = isOutboundOwn ? "1" : "0";
    const indEmit = isOutboundOwn ? "0" : "1";
    const codSit = resolveCodSit(document);
    const isInactive = ["02", "04", "05"].includes(codSit);

    blockC.push(
      `|C100|${indOper}|${indEmit}|${isInactive ? "" : stable(document.participantDocument)}|${stable(document.model) || "55"}|${codSit}|${stable(document.series)}|${stable(document.number)}|${stable(document.accessKey)}|${isInactive ? "" : date(document.emissionDate)}||${isInactive ? "" : amount(document.totalAmount)}|`,
    );

    if (!isInactive) {
      if (indEmit !== "0") {
        for (const item of [...(document.items || [])].sort((left, right) => left.itemNumber - right.itemNumber)) {
          const itemCode = stable(item.productCode) || `ITEM-${item.itemNumber}`;
          const unit = stable(item.unit) || "UN";
          blockC.push(
            `|C170|${item.itemNumber}|${itemCode}|${stable(item.description)}|${amount(item.quantity)}|${unit}|${amount(item.totalValue)}|0,00|0|${stable(item.cst || item.csosn || "000")}|${stable(item.cfop)}|`,
          );
        }
      }
      blockC.push(
        `|C190|${stable(document.cst || "000")}|${stable(document.cfop)}|0,00|${amount(document.totalAmount)}|0,00|${amount(document.icmsAmount)}|`,
      );
      if (!c197Emitted && c197Adjustments.length > 0) {
        c197Emitted = true;
        blockC.push(`|C195|OBS01|AJUSTES DE DOCUMENTO FISCAL|`);
        for (const adj of c197Adjustments) {
          blockC.push(`|C197|${stable(adj.code)}|${stable(adj.description)}||0,00|0,00|${amount(adj.amount)}|0,00|`);
        }
      }
    }
  }
  blockC.push(`|C990|${blockC.length + 1}|`);

  const blockD = [`|D001|${cteDocs.length > 0 ? "0" : "1"}|`];
  let d197Emitted = false;
  for (const document of cteDocs) {
    const codSit = resolveCodSit(document);
    const isInactive = ["02", "04", "05"].includes(codSit);
    blockD.push(
      `|D100|0|1|${isInactive ? "" : stable(document.participantDocument)}|${stable(document.model) || "57"}|${codSit}|${stable(document.series)}||${stable(document.number)}|${stable(document.accessKey)}|${isInactive ? "" : date(document.emissionDate)}||${isInactive ? "" : amount(document.totalAmount)}|`,
    );
    if (!isInactive) {
      blockD.push(
        `|D190|000|${stable(document.cfop)}|0,00|${amount(document.totalAmount)}|0,00|${amount(document.icmsAmount)}|`,
      );
      if (!d197Emitted && d197Adjustments.length > 0) {
        d197Emitted = true;
        blockD.push(`|D195|OBS01|AJUSTES DE CONHECIMENTO DE TRANSPORTE|`);
        for (const adj of d197Adjustments) {
          blockD.push(`|D197|${stable(adj.code)}|${stable(adj.description)}||0,00|0,00|${amount(adj.amount)}|0,00|`);
        }
      }
    }
  }
  blockD.push(`|D990|${blockD.length + 1}|`);

  // Bloco E: E100/E110/E111/E112/E113/E115/E116
  const blockE = e111Adjustments.length > 0 ? ["|E001|0|"] : ["|E001|1|"];
  if (e111Adjustments.length > 0) {
    const totalDebitosAj = e111Adjustments
      .filter((a) => ["0", "1"].includes(String(a.code || "")[3]))
      .reduce((acc, a) => acc + Number(a.amount || 0), 0);
    const totalCreditosAj = e111Adjustments
      .filter((a) => ["2", "3"].includes(String(a.code || "")[3]))
      .reduce((acc, a) => acc + Number(a.amount || 0), 0);
    const totalDeducoes = e111Adjustments
      .filter((a) => String(a.code || "")[3] === "4")
      .reduce((acc, a) => acc + Number(a.amount || 0), 0);
    const totalDebEsp = e111Adjustments
      .filter((a) => String(a.code || "")[3] === "5")
      .reduce((acc, a) => acc + Number(a.amount || 0), 0);

    blockE.push(`|E100|${periodStart}|${periodEnd}|`);
    blockE.push(
      `|E110|0,00|${amount(totalDebitosAj)}|0,00|0,00|0,00|${amount(totalCreditosAj)}|0,00|0,00|0,00|0,00|${amount(totalDeducoes)}|0,00|0,00|${amount(totalDebEsp)}|`,
    );
    for (const adj of e111Adjustments) {
      const code = stable(adj.code).toUpperCase();
      blockE.push(`|E111|${code}|${stable(adj.description)}|${amount(adj.amount)}|`);
      const child = adj.childPayload && typeof adj.childPayload === "object" ? adj.childPayload : {};
      if (child.e112) {
        blockE.push(`|E112|${stable(child.e112.numDa)}|${stable(child.e112.numProc)}|${stable(child.e112.indProc || "0")}|${stable(child.e112.proc)}|${stable(child.e112.txtCompl)}|`);
      }
      if (child.e113) {
        blockE.push(`|E113|${stable(child.e113.codPart)}|${stable(child.e113.codMod || "55")}|${stable(child.e113.ser || "1")}|${stable(child.e113.sub)}|${stable(child.e113.numDoc)}|${stable(child.e113.dtDoc)}|${stable(child.e113.codItem)}|${amount(child.e113.vlAjItem ?? adj.amount)}|${stable(child.e113.chvDoce)}|`);
      }
      if (code[3] === "4") {
        const codInf = stable(child.e115?.codInf || `${stable(adj.uf).toUpperCase()}000001`);
        blockE.push(`|E115|${codInf}|${amount(adj.amount)}|${stable(adj.description)}|`);
      }
      if (code[3] === "5") {
        const codOr = stable(child.e116?.codOr || "000");
        blockE.push(`|E116|${codOr}|${amount(adj.amount)}|${periodEnd}|${stable(child.e116?.codRec || "1001")}||||${stable(adj.description)}|${periodYm}|`);
      }
    }
  }
  blockE.push(`|E990|${blockE.length + 1}|`);

  // Bloco F (RET: F200/F205/F210), Bloco M (M110/M220/M510/M620) e Bloco 1 (Sub-apuração 1900/1910/1920)
  const extraBlocks = [];
  if (retOperations.length > 0) {
    const blockF = ["|F001|0|"];
    for (const op of retOperations) {
      blockF.push(
        `|F200|${stable(op.indOper)}|${stable(op.unidImob)}|${stable(op.identEmp)}|${stable(op.identEmp)}|||${amount(op.vlTotRec)}|${amount(op.vlTotRec)}|${amount(op.vlBcPis)}|${amount(op.vlBcCofins)}||${Number(op.retRate || 4).toFixed(2)}|`,
      );
      blockF.push(`|F205|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|`);
      blockF.push(`|F210|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|`);
    }
    blockF.push(`|F990|${blockF.length + 1}|`);
    extraBlocks.push(...blockF);
  }

  if (mAdjustments.length > 0) {
    const blockM = ["|M001|0|"];
    for (const adj of mAdjustments) {
      const reg = stable(adj.register).toUpperCase();
      const indAj = stable(adj.indAj || "0");
      const codAj = stable(adj.code).padStart(2, "0").slice(-2);
      blockM.push(`|${reg}|${indAj}|${amount(adj.amount)}|${codAj}||${stable(adj.description)}|${periodEnd}|`);
    }
    blockM.push(`|M990|${blockM.length + 1}|`);
    extraBlocks.push(...blockM);
  }

  const retSubApuracao = retOperations.filter((op) => op.subApuracaoUf);
  if (retSubApuracao.length > 0) {
    const block1 = ["|1001|0|"];
    for (const op of retSubApuracao) {
      block1.push(`|1900|3|SUB-APURACAO RET ${stable(op.subApuracaoUf)} - ${stable(op.identEmp)}|`);
      block1.push(`|1910|${periodStart}|${periodEnd}|`);
      block1.push(`|1920|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|0,00|`);
    }
    block1.push(`|1990|${block1.length + 1}|`);
    extraBlocks.push(...block1);
  }

  const allLines = buildSped9900AndBlock9([...block0, ...blockC, ...blockD, ...blockE, ...extraBlocks]);
  return `${allLines.join("\r\n")}\r\n`;
}

function sintegra(preparation) {
  const rows = [`10|CONFERENCIA|${preparation.periodYear}${String(preparation.periodMonth).padStart(2, "0")}`];
  for (const document of orderedDocuments(preparation)) rows.push(`50|${date(document.emissionDate)}|${stable(document.participantDocument)}|${stable(document.model)}|${stable(document.series)}|${stable(document.number)}|${amount(document.totalAmount)}|${stable(document.cfop)}|${stable(document.accessKey)}`);
  rows.push("90|FIM");
  return `${rows.join("\r\n")}\r\n`;
}

async function scopedPreparation(companyId, officeId, preparationId) {
  const preparation = await prisma.fiscalBookPreparation.findFirst({
    where: { id: preparationId, companyId, officeId },
    include: { closing: true, documents: { include: { items: true } }, issues: true },
  });
  if (!preparation) throw new AppError("Pré-escrituração não encontrada neste contexto.", "FISCAL_EXPORT_PREPARATION_NOT_FOUND", 404);
  return preparation;
}

export async function validateFiscalExport(companyId, officeId, preparationId) {
  const preparation = await scopedPreparation(companyId, officeId, preparationId);
  validatePreparation(preparation);
  const extras = await loadSpedExtras(companyId, preparation.periodYear, preparation.periodMonth);
  const previewContent = sped(preparation, extras);
  const rawValidation = validateSpedContent(previewContent, { spedType: "EFD_ICMS_IPI" });
  const spedValidation = {
    valid: Boolean(rawValidation.valid),
    lineCount: Number(rawValidation.lineCount || 0),
    errors: Array.isArray(rawValidation.errors) ? rawValidation.errors : [],
    warnings: Array.isArray(rawValidation.warnings) ? rawValidation.warnings : [],
  };
  return {
    valid: spedValidation.valid,
    preparationId: preparation.id,
    closingId: preparation.monthlyTaxClosingId,
    status: preparation.status,
    layoutVersions: layouts,
    spedValidation,
  };
}

export async function generateFiscalExport(companyId, officeId, preparationId, type, actor = {}) {
  if (!layouts[type]) throw domainError("Tipo de exportação fiscal inválido.", "FISCAL_EXPORT_TYPE_INVALID");
  const preparation = await scopedPreparation(companyId, officeId, preparationId);
  validatePreparation(preparation);
  const extras = type === "SPED_FISCAL"
    ? await loadSpedExtras(companyId, preparation.periodYear, preparation.periodMonth)
    : {};
  const content = type === "SPED_FISCAL" ? sped(preparation, extras) : sintegra(preparation);
  const spedValidation = type === "SPED_FISCAL" ? validateSpedContent(content, { spedType: "EFD_ICMS_IPI" }) : null;
  const runAuditorInExport = process.env.NODE_ENV !== "test" || process.env.FISCAL_AUDITOR_FORCE_IN_TEST === "true";
  const spedAudit = type === "SPED_FISCAL" && runAuditorInExport
    ? await auditSpedWithAuditor(content, { spedType: "SPED_FISCAL", autoFix: false })
    : null;
  const layoutVersion = layouts[type];
  const snapshotHash = preparation.snapshotHash || hash(JSON.stringify(orderedDocuments(preparation).map((item) => item.id)));
  const contentHash = hash(content);
  const extension = type === "SPED_FISCAL" ? "sped" : "sintegra";
  const fileName = `${type.toLowerCase()}-${preparation.periodYear}-${String(preparation.periodMonth).padStart(2, "0")}-${contentHash.slice(0, 12)}.${extension}.txt`;
  const snapshot = {
    preparationId: preparation.id,
    closingId: preparation.monthlyTaxClosingId,
    snapshotHash,
    layoutVersion,
    documents: orderedDocuments(preparation).map((item) => ({ id: item.id, accessKey: item.accessKey, group: item.operationGroup, totalAmount: stable(item.totalAmount) })),
    ...(spedValidation ? { spedValidation: { valid: spedValidation.valid, lineCount: spedValidation.lineCount, errorsCount: spedValidation.errors.length } } : {}),
    ...(spedAudit?.ok ? { fiscalAuditor: { status: spedAudit.result?.autocorrecao_executada?.status, issues: spedAudit.result?.auditoria_tecnica?.falhas_ou_mudancas_detectadas?.length || 0 } } : {}),
  };
  return prisma.fiscalExport.upsert({
    where: { preparationId_type_layoutVersion_snapshotHash: { preparationId: preparation.id, type, layoutVersion, snapshotHash } },
    create: { companyId, officeId, preparationId: preparation.id, closingId: preparation.monthlyTaxClosingId, type, periodYear: preparation.periodYear, periodMonth: preparation.periodMonth, layoutVersion, snapshotHash, contentHash, fileName, content, sizeBytes: Buffer.byteLength(content, "utf8"), snapshot, generatedByUserId: actor.userId || null },
    update: {},
  });
}

export async function listFiscalExports(companyId, officeId, { preparationId, type, page = 1, pageSize = 25 } = {}) {
  const where = { companyId, officeId, ...(preparationId ? { preparationId } : {}), ...(type ? { type } : {}) };
  const [data, total] = await prisma.$transaction([prisma.fiscalExport.findMany({ where, orderBy: { generatedAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, preparationId: true, closingId: true, type: true, periodYear: true, periodMonth: true, status: true, layoutVersion: true, contentHash: true, fileName: true, sizeBytes: true, snapshot: true, generatedByUserId: true, generatedAt: true, error: true } }), prisma.fiscalExport.count({ where })]);
  return { data, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
}

export async function getFiscalExport(companyId, officeId, exportId, includeContent = false) {
  const value = await prisma.fiscalExport.findFirst({ where: { id: exportId, companyId, officeId }, ...(includeContent ? {} : { select: { id: true, preparationId: true, closingId: true, type: true, periodYear: true, periodMonth: true, status: true, layoutVersion: true, snapshotHash: true, contentHash: true, fileName: true, sizeBytes: true, snapshot: true, generatedByUserId: true, generatedAt: true, error: true } }) });
  if (!value) throw new AppError("Exportação fiscal não encontrada neste contexto.", "FISCAL_EXPORT_NOT_FOUND", 404);
  return value;
}

export async function listSpedAdjustments(companyId, { periodYear, periodMonth } = {}) {
  const where = {
    companyId,
    ...(periodYear ? { periodYear: Number(periodYear) } : {}),
    ...(periodMonth ? { periodMonth: Number(periodMonth) } : {}),
  };
  const data = await prisma.spedAdjustment.findMany({ where, orderBy: { createdAt: "desc" } });
  return { data: data.map((item) => ({ ...item, amount: Number(item.amount || 0) })) };
}

export async function createSpedAdjustment(companyId, payload) {
  const created = await prisma.spedAdjustment.create({
    data: {
      companyId,
      periodYear: Number(payload.periodYear),
      periodMonth: Number(payload.periodMonth),
      register: String(payload.register).toUpperCase(),
      code: String(payload.code).toUpperCase(),
      uf: String(payload.uf).toUpperCase(),
      description: sanitizeSpedTextField(payload.description),
      amount: Number(payload.amount || 0),
      indAj: payload.indAj ? String(payload.indAj) : null,
      childPayload: payload.childPayload ?? null,
    },
  });
  return { ...created, amount: Number(created.amount || 0) };
}

export async function deleteSpedAdjustment(companyId, adjustmentId) {
  const existing = await prisma.spedAdjustment.findFirst({ where: { id: adjustmentId, companyId } });
  if (!existing) throw new AppError("Ajuste SPED não encontrado.", "SPED_ADJUSTMENT_NOT_FOUND", 404);
  await prisma.spedAdjustment.delete({ where: { id: adjustmentId } });
  return { deleted: true, id: adjustmentId };
}

export async function listSpedRetOperations(companyId, { periodYear, periodMonth } = {}) {
  const where = {
    companyId,
    ...(periodYear ? { periodYear: Number(periodYear) } : {}),
    ...(periodMonth ? { periodMonth: Number(periodMonth) } : {}),
  };
  const data = await prisma.spedRetOperation.findMany({ where, orderBy: { createdAt: "desc" } });
  return {
    data: data.map((item) => ({
      ...item,
      retRate: Number(item.retRate || 4),
      vlTotRec: Number(item.vlTotRec || 0),
      vlBcPis: Number(item.vlBcPis || 0),
      vlBcCofins: Number(item.vlBcCofins || 0),
    })),
  };
}

export async function createSpedRetOperation(companyId, payload) {
  const created = await prisma.spedRetOperation.create({
    data: {
      companyId,
      periodYear: Number(payload.periodYear),
      periodMonth: Number(payload.periodMonth),
      indOper: String(payload.indOper),
      unidImob: String(payload.unidImob),
      identEmp: sanitizeSpedTextField(payload.identEmp),
      retRate: Number(payload.retRate ?? 4),
      vlTotRec: Number(payload.vlTotRec || 0),
      vlBcPis: Number(payload.vlBcPis || 0),
      vlBcCofins: Number(payload.vlBcCofins || 0),
      subApuracaoUf: payload.subApuracaoUf ? String(payload.subApuracaoUf).toUpperCase() : null,
    },
  });
  return {
    ...created,
    retRate: Number(created.retRate || 4),
    vlTotRec: Number(created.vlTotRec || 0),
    vlBcPis: Number(created.vlBcPis || 0),
    vlBcCofins: Number(created.vlBcCofins || 0),
  };
}

export async function deleteSpedRetOperation(companyId, operationId) {
  const existing = await prisma.spedRetOperation.findFirst({ where: { id: operationId, companyId } });
  if (!existing) throw new AppError("Operação RET não encontrada.", "SPED_RET_OPERATION_NOT_FOUND", 404);
  await prisma.spedRetOperation.delete({ where: { id: operationId } });
  return { deleted: true, id: operationId };
}

export async function autoFixAndRegenerateSped(companyId, officeId, preparationId, actor = {}) {
  const preparation = await scopedPreparation(companyId, officeId, preparationId);
  validatePreparation(preparation);
  const extras = await loadSpedExtras(companyId, preparation.periodYear, preparation.periodMonth);
  const rawContent = sped(preparation, extras);
  const { fixedContent, fixesApplied, validation } = autoFixSpedContent(rawContent, { spedType: "EFD_ICMS_IPI" });
  const layoutVersion = layouts.SPED_FISCAL;
  const snapshotHash = hash(`${preparation.snapshotHash || preparation.id}:autofix:${Date.now()}`);
  const contentHash = hash(fixedContent);
  const fileName = `sped_fiscal-${preparation.periodYear}-${String(preparation.periodMonth).padStart(2, "0")}-${contentHash.slice(0, 12)}.sped.txt`;
  const snapshot = {
    preparationId: preparation.id,
    closingId: preparation.monthlyTaxClosingId,
    snapshotHash,
    layoutVersion,
    autoFixed: true,
    fixesAppliedCount: fixesApplied.length,
    spedValidation: { valid: validation.valid, lineCount: validation.lineCount, errorsCount: validation.errors.length },
  };
  const exported = await prisma.fiscalExport.create({
    data: {
      companyId,
      officeId,
      preparationId: preparation.id,
      closingId: preparation.monthlyTaxClosingId,
      type: "SPED_FISCAL",
      periodYear: preparation.periodYear,
      periodMonth: preparation.periodMonth,
      layoutVersion,
      snapshotHash,
      contentHash,
      fileName,
      content: fixedContent,
      sizeBytes: Buffer.byteLength(fixedContent, "utf8"),
      snapshot,
      generatedByUserId: actor.userId || null,
    },
  });
  return {
    export: { ...exported, content: undefined },
    fixesApplied,
    validation,
  };
}
