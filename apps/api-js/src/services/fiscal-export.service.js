import crypto from "node:crypto";

import { prisma } from "../config/prisma.js";
import { AppError } from "../utils/app-error.js";
import { auditSpedWithAuditor } from "./fiscal-auditor-bridge.service.js";
import { buildSped9900AndBlock9, validateSpedContent } from "./sped-validation.service.js";

const layouts = { SPED_FISCAL: "CONFERENCIA-1.0", SINTEGRA: "CONFERENCIA-1.0" };
const requiredDocumentFields = ["accessKey", "model", "series", "number", "emissionDate", "participantDocument", "participantName", "totalAmount"];
const stable = (value) => value == null ? "" : String(value);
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

function sped(preparation) {
  const docs = orderedDocuments(preparation);
  const periodYm = `${preparation.periodYear}${String(preparation.periodMonth).padStart(2, "0")}`;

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

  const blockC = [`|C001|${nfeDocs.length > 0 ? "0" : "1"}|`];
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
    }
  }
  blockC.push(`|C990|${blockC.length + 1}|`);

  const blockD = [`|D001|${cteDocs.length > 0 ? "0" : "1"}|`];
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
    }
  }
  blockD.push(`|D990|${blockD.length + 1}|`);

  const blockE = ["|E001|1|", "|E990|2|"];

  const allLines = buildSped9900AndBlock9([...block0, ...blockC, ...blockD, ...blockE]);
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
  const previewContent = sped(preparation);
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
  const content = type === "SPED_FISCAL" ? sped(preparation) : sintegra(preparation);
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
