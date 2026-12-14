import { Router } from "express";
import { createHash } from "crypto";
import { XMLParser } from "fast-xml-parser";
import { z } from "zod";

import { prisma } from "../../config/prisma.js";
import { rateLimit } from "../../middlewares/rate-limit.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { AppError } from "../../utils/app-error.js";
import { getPagination, paginationMeta } from "../../utils/pagination.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { sanitizeXml } from "../../utils/sanitize-xml.js";
import { importCteXml } from "../../services/document-link.service.js";
import { parseCteXml } from "../../services/cte-parser.service.js";
import { autoHealCteRejection, validateCtePayload } from "../../services/cte-validation.service.js";
import { writeAudit } from "../audit/audit.service.js";
import {
  autoCorrectSpedSession,
  correctSpedDivergence,
  importMissingCteFromSped,
  importSpedSession,
  listSpedImportSessions,
} from "./cte-sped-import.service.js";
import {
  createAutoFinanceFromCte,
  handleCteCanceledFinance,
  serializePayableRich,
  serializeReceivableRich,
} from "../finance/finance.service.js";

const nfeXmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
});

function computeMod11(key43) {
  let weight = 2;
  let sum = 0;
  for (let i = key43.length - 1; i >= 0; i -= 1) {
    sum += Number(key43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rem = sum % 11;
  return String(rem === 0 || rem === 1 ? 0 : 11 - rem);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const fromNfeSchema = z.object({
  nfeId: z.string().min(1).optional(),
  nfeXml: z.string().min(50).max(5_000_000).optional(),
  freightAmount: z.number().nonnegative().optional(),
  rntrc: z.string().regex(/^\d{8}$/, "RNTRC deve ter 8 dígitos").optional(),
  series: z.string().max(3).optional(),
  number: z.string().max(9).optional(),
}).refine((data) => Boolean(data.nfeId || data.nfeXml), {
  message: "Informe nfeId ou nfeXml para gerar o CT-e.",
});

const cteEventSchema = z.object({
  eventType: z.enum(["110111", "110110", "610110"]),
  justification: z.string().trim().optional(),
  xObs: z.string().trim().optional(),
  corrections: z
    .array(
      z.object({
        grupoAlterado: z.string().min(1),
        campoAlterado: z.string().min(1),
        valorAlterado: z.string().min(1),
      }),
    )
    .optional(),
});

const importSchema = z.object({ xml: z.string().min(50).max(5_000_000) });
const cteSelect = {
  id: true,
  accessKey: true,
  number: true,
  series: true,
  emissionDate: true,
  issuerCnpj: true,
  issuerName: true,
  recipientCnpj: true,
  recipientName: true,
  totalAmount: true,
  status: true,
  createdAt: true,
  _count: { select: { nfeLinks: true } },
};

async function findCte(companyId, cteId, includeXml = false) {
  const cte = await prisma.transportDocument.findFirst({
    where: { id: cteId, companyId },
    select: { ...cteSelect, ...(includeXml ? { rawXml: true, rawXmlHash: true } : {}) },
  });
  if (!cte) throw new AppError("CT-e não encontrado.", "CTE_NOT_FOUND", 404);
  return { ...cte, totalAmount: Number(cte.totalAmount || 0) };
}

export const cteRouter = Router({ mergeParams: true });

cteRouter.post(
  "/",
  rateLimit({ key: "cte-create", max: 30 }),
  asyncHandler(async (request, response) => {
    const body = request.body || {};
    const companyCnpj = String(request.company.cnpj || "00000000000191").replace(/\D/g, "").padStart(14, "0").slice(0, 14);
    const now = new Date();
    const aamm = `${String(now.getUTCFullYear()).slice(-2)}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    const series = String(body.series || "1").padStart(3, "0").slice(-3);
    const number = String(body.number || Math.floor(100000 + Math.random() * 899999)).padStart(9, "0").slice(-9);
    const cCT = String(Math.floor(10000000 + Math.random() * 89999999));
    const key43 = `35${aamm}${companyCnpj}57${series}${number}1${cCT}`;
    const accessKey = body.accessKey && String(body.accessKey).replace(/\D/g, "").length === 44
      ? String(body.accessKey).replace(/\D/g, "")
      : `${key43}${computeMod11(key43)}`;
    const freightValue = round2FromNfe(body.freightAmount ?? body.totalAmount ?? body.valorFrete ?? 0);
    if (!Number.isFinite(freightValue) || freightValue <= 0) {
      throw new AppError("Valor do frete deve ser maior que zero.", "CTE_FREIGHT_AMOUNT_INVALID", 400);
    }
    const tomadorName = String(body.tomadorName || body.recipientName || "Tomador CT-e").trim();
    const tomadorCnpj = String(body.tomadorCnpj || body.recipientCnpj || "").replace(/\D/g, "").slice(0, 14) || null;
    const origem = String(body.origem || body.originUf || "SP").trim();
    const destino = String(body.destino || body.destUf || "SP").trim();
    const generatedXml = `<CTe><infCte Id="CTe${accessKey}"><ide><nCT>${Number(number)}</nCT><serie>${Number(series)}</serie></ide><emit><CNPJ>${companyCnpj}</CNPJ><xNome>${escapeHtml(request.company.legalName || "Transportadora")}</xNome></emit><dest><xNome>${escapeHtml(tomadorName)}</xNome></dest><vPrest><vTPrest>${freightValue.toFixed(2)}</vTPrest></vPrest></infCte></CTe>`;
    const rawXmlHash = createHash("sha256").update(generatedXml).digest("hex");

    const created = await prisma.transportDocument.create({
      data: {
        companyId: request.company.id,
        accessKey,
        number: String(Number(number)),
        series: String(Number(series)),
        emissionDate: body.emissionDate ? new Date(body.emissionDate) : now,
        issuerCnpj: companyCnpj,
        issuerName: request.company.legalName || request.company.tradeName || "Transportadora",
        recipientCnpj: tomadorCnpj,
        recipientName: tomadorName,
        totalAmount: freightValue,
        status: body.status || "AUTHORIZED",
        xmlStorageKey: `cte/${request.company.id}/${accessKey}.xml`,
        rawXml: generatedXml,
        rawXmlHash,
      },
      select: cteSelect,
    });

    const receivable = await createAutoFinanceFromCte(
      request.company.id,
      {
        ...created,
        freightAmount: freightValue,
        tomadorName,
        origem,
        destino,
        dueDate: body.dueDate || null,
      },
      "RECEIVABLE",
    );

    await writeAudit({
      request,
      action: "cte.created",
      companyId: request.company.id,
      entityType: "TransportDocument",
      entityId: created.id,
      metadata: { accessKey, freightValue, receivableId: receivable?.id || null },
    });

    sendSuccess(
      response,
      {
        cte: { ...created, totalAmount: Number(created.totalAmount || 0) },
        receivable,
      },
      201,
    );
  }),
);

cteRouter.get("/search", asyncHandler(async (request, response) => {
  const { page, pageSize, skip, take } = getPagination(request.query, 10);
  const term = request.query.query?.trim();
  const where = {
    companyId: request.company.id,
    ...(term
      ? {
          OR: [
            { accessKey: { contains: term } },
            { number: { contains: term, mode: "insensitive" } },
            { issuerName: { contains: term, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [data, total] = await Promise.all([
    prisma.transportDocument.findMany({
      where,
      select: cteSelect,
      orderBy: { emissionDate: "desc" },
      skip,
      take,
    }),
    prisma.transportDocument.count({ where }),
  ]);
  sendSuccess(response, {
    data: data.map((item) => ({ ...item, totalAmount: Number(item.totalAmount || 0) })),
    pagination: paginationMeta(page, pageSize, total),
  });
}));

cteRouter.post(
  "/import-xml",
  rateLimit({ key: "cte-import", max: 20 }),
  validate(importSchema),
  asyncHandler(async (request, response) => {
    const parsed = parseCteXml(request.body.xml);
    const result = await importCteXml(request.company.id, request.body.xml);
    const payable = await createAutoFinanceFromCte(
      request.company.id,
      {
        ...result.cte,
        carrierName: result.cte.issuerName,
        carrierCnpj: result.cte.issuerCnpj,
        freightAmount: Number(result.cte.totalAmount || 0),
      },
      "PAYABLE",
    ).catch(() => null);
    const autoHeal =
      !parsed.validation?.valid && request.body.cStat
        ? await autoHealCteRejection(parsed, {
            cStat: request.body.cStat,
            xMotivo: request.body.xMotivo || "",
          })
        : null;
    await writeAudit({
      request,
      action: "cte.imported",
      companyId: request.company.id,
      entityType: "TransportDocument",
      entityId: result.cte.id,
      metadata: {
        cteAccessKey: result.cte.accessKey,
        linkedNfeCount: result.linkedNfeCount,
        payableId: payable?.id || null,
        validationValid: parsed.validation?.valid ?? true,
        validationErrorCount: parsed.validation?.errors?.length ?? 0,
      },
    });
    sendSuccess(response, {
      cte: { ...result.cte, rawXml: undefined },
      linkedNfeCount: result.linkedNfeCount,
      payable,
      validation: parsed.validation,
      ...(autoHeal ? { autoHeal } : {}),
    }, 201);
  }),
);

cteRouter.post(
  "/from-nfe",
  rateLimit({ key: "cte-from-nfe", max: 20 }),
  validate(fromNfeSchema),
  asyncHandler(async (request, response) => {
    let nfeAccessKey = "";
    let remCnpj = "";
    let remName = "";
    let remUf = "SP";
    let destCnpj = "";
    let destName = "";
    let destUf = "SP";
    let nfeTotal = 0;
    let linkedNfeId = null;

    if (request.body.nfeId) {
      const nfeDoc = await prisma.fiscalDocument.findFirst({
        where: { id: request.body.nfeId, companyId: request.company.id },
        select: {
          id: true,
          accessKey: true,
          issuerCnpj: true,
          issuerName: true,
          recipientDocument: true,
          recipientName: true,
          totalAmount: true,
        },
      });
      if (!nfeDoc) throw new AppError("NF-e não encontrada.", "NFE_NOT_FOUND", 404);
      linkedNfeId = nfeDoc.id;
      nfeAccessKey = String(nfeDoc.accessKey || "");
      remCnpj = String(nfeDoc.issuerCnpj || "").replace(/\D/g, "");
      remName = nfeDoc.issuerName || "Remetente NF-e";
      destCnpj = String(nfeDoc.recipientDocument || "").replace(/\D/g, "");
      destName = nfeDoc.recipientName || "Destinatário NF-e";
      nfeTotal = Number(nfeDoc.totalAmount || 0);
    } else if (request.body.nfeXml) {
      let parsedNfe;
      try {
        parsedNfe = nfeXmlParser.parse(request.body.nfeXml);
      } catch {
        throw new AppError("XML de NF-e inválido.", "NFE_XML_INVALID", 422);
      }
      const infNFe =
        parsedNfe?.nfeProc?.NFe?.infNFe ||
        parsedNfe?.NFe?.infNFe ||
        parsedNfe?.infNFe;
      if (!infNFe) {
        throw new AppError("Tag <infNFe> não encontrada no XML de NF-e.", "NFE_XML_INVALID", 422);
      }
      nfeAccessKey = String(infNFe["@_Id"] || "").replace(/^NFe/, "");
      remCnpj = String(infNFe.emit?.CNPJ || infNFe.emit?.CPF || "").replace(/\D/g, "");
      remName = String(infNFe.emit?.xNome || "Remetente NF-e");
      remUf = String(infNFe.emit?.enderEmit?.UF || "SP");
      destCnpj = String(infNFe.dest?.CNPJ || infNFe.dest?.CPF || "").replace(/\D/g, "");
      destName = String(infNFe.dest?.xNome || "Destinatário NF-e");
      destUf = String(infNFe.dest?.enderDest?.UF || "SP");
      nfeTotal = Number(infNFe.total?.ICMSTot?.vNF || 0);
    }

    const companyCnpj = String(request.company.cnpj || remCnpj || "00000000000191").replace(/\D/g, "").padStart(14, "0").slice(0, 14);
    const now = new Date();
    const aamm = `${String(now.getUTCFullYear()).slice(-2)}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    const series = String(request.body.series || "1").padStart(3, "0").slice(-3);
    const number = String(request.body.number || Math.floor(100000 + Math.random() * 899999)).padStart(9, "0").slice(-9);
    const cCT = String(Math.floor(10000000 + Math.random() * 89999999));
    const key43 = `35${aamm}${companyCnpj}57${series}${number}1${cCT}`;
    const accessKey = `${key43}${computeMod11(key43)}`;
    const freightValue = Number(request.body.freightAmount ?? Math.max(round2FromNfe(nfeTotal * 0.05), 50));
    const rntrc = request.body.rntrc || "12345678";
    const dhEmi = now.toISOString();

    const generatedXml = `<?xml version="1.0" encoding="UTF-8"?>
<CTe xmlns="http://www.portalfiscal.inf.br/cte">
  <infCte versao="4.00" Id="CTe${accessKey}">
    <ide>
      <cUF>35</cUF>
      <mod>57</mod>
      <serie>${Number(series)}</serie>
      <nCT>${Number(number)}</nCT>
      <dhEmi>${dhEmi}</dhEmi>
      <tpEmis>1</tpEmis>
      <tpAmb>2</tpAmb>
      <toma3><toma>0</toma></toma3>
    </ide>
    <emit><CNPJ>${companyCnpj}</CNPJ><xNome>${escapeHtml(request.company.legalName || request.company.name || "Transportadora")}</xNome></emit>
    <rem><CNPJ>${remCnpj || companyCnpj}</CNPJ><xNome>${escapeHtml(remName)}</xNome><enderReme><UF>${remUf}</UF></enderReme></rem>
    <dest><CNPJ>${destCnpj || companyCnpj}</CNPJ><xNome>${escapeHtml(destName)}</xNome><enderDest><UF>${destUf}</UF></enderDest></dest>
    <vPrest><vTPrest>${freightValue.toFixed(2)}</vTPrest><vRec>${freightValue.toFixed(2)}</vRec><Comp><xNome>FRETE VALOR</xNome><vComp>${freightValue.toFixed(2)}</vComp></Comp></vPrest>
    <imp><ICMS><ICMS00><CST>00</CST><vBC>${freightValue.toFixed(2)}</vBC><pICMS>12.00</pICMS><vICMS>${(freightValue * 0.12).toFixed(2)}</vICMS></ICMS00></ICMS></imp>
    <infCTeNorm>
      <infDoc>${nfeAccessKey ? `<infNFe><chave>${nfeAccessKey}</chave></infNFe>` : ""}</infDoc>
      <infModal versaoModal="4.00"><rodo><RNTRC>${rntrc}</RNTRC></rodo></infModal>
    </infCTeNorm>
  </infCte>
</CTe>`;

    const validation = validateCtePayload({
      accessKey,
      versao: "4.00",
      modelo: "57",
      tpEmis: "1",
      rntrc,
      toma3: { toma: "0" },
      rem: { CNPJ: remCnpj || companyCnpj, xNome: remName, enderReme: { UF: remUf } },
      vTPrest: freightValue,
      vRec: freightValue,
      componentes: [{ xNome: "FRETE VALOR", vComp: freightValue }],
      referencedNfeKeys: nfeAccessKey ? [nfeAccessKey] : [],
    });

    const rawXmlHash = createHash("sha256").update(generatedXml).digest("hex");
    const created = await prisma.transportDocument.create({
      data: {
        companyId: request.company.id,
        accessKey,
        number: String(Number(number)),
        series: String(Number(series)),
        emissionDate: now,
        issuerCnpj: companyCnpj,
        issuerName: request.company.legalName || request.company.name || "Transportadora",
        recipientCnpj: destCnpj || remCnpj || null,
        recipientName: destName || remName || null,
        totalAmount: freightValue,
        status: "DRAFT",
        rawXml: generatedXml,
        rawXmlHash,
      },
      select: cteSelect,
    });

    if (nfeAccessKey) {
      await prisma.fiscalDocumentLink.create({
        data: {
          companyId: request.company.id,
          cteDocumentId: created.id,
          nfeDocumentId: linkedNfeId,
          nfeAccessKey,
          linkType: "CTE_FROM_NFE",
          source: "MANUAL_GENERATION",
        },
      }).catch(() => {});
    }

    const receivable = await createAutoFinanceFromCte(
      request.company.id,
      {
        ...created,
        freightAmount: freightValue,
        tomadorName: destName || remName || "Tomador CT-e",
        origem: remUf,
        destino: destUf,
      },
      "RECEIVABLE",
    ).catch(() => null);

    await writeAudit({
      request,
      action: "cte.generated_from_nfe",
      companyId: request.company.id,
      entityType: "TransportDocument",
      entityId: created.id,
      metadata: { accessKey, nfeAccessKey, freightValue, receivableId: receivable?.id || null },
    });

    sendSuccess(
      response,
      {
        cte: { ...created, totalAmount: Number(created.totalAmount || 0) },
        nfeAccessKey: nfeAccessKey || null,
        receivable,
        validation,
      },
      201,
    );
  }),
);

function round2FromNfe(v) {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

cteRouter.post(
  "/:cteId/events",
  rateLimit({ key: "cte-events", max: 30 }),
  validate(cteEventSchema),
  asyncHandler(async (request, response) => {
    const cte = await findCte(request.company.id, request.params.cteId);
    const { eventType, justification, xObs, corrections } = request.body;

    if (eventType === "110111") {
      if (!justification || justification.length < 15) {
        throw new AppError(
          "Cancelamento (110111) exige justificativa com pelo menos 15 caracteres.",
          "CTE_EVENT_JUSTIFICATION_INVALID",
          422,
        );
      }
      await prisma.transportDocument.update({
        where: { id: cte.id },
        data: { status: "CANCELLED" },
      });
      await handleCteCanceledFinance(request.company.id, cte, justification).catch(() => null);
    } else if (eventType === "110110") {
      if (!Array.isArray(corrections) || corrections.length === 0) {
        throw new AppError(
          "Carta de Correção (110110) exige ao menos um item em corrections (grupoAlterado, campoAlterado, valorAlterado).",
          "CTE_CCE_CORRECTIONS_REQUIRED",
          422,
        );
      }
    } else if (eventType === "610110") {
      if (!xObs || xObs.length < 15) {
        throw new AppError(
          "Prestação de Serviço em Desacordo (610110) exige xObs com pelo menos 15 caracteres.",
          "CTE_DESACORDO_XOBS_INVALID",
          422,
        );
      }
    }

    const eventNames = {
      "110111": "Cancelamento",
      "110110": "Carta de Correção Eletrônica (CC-e)",
      "610110": "Prestação de Serviço em Desacordo",
    };

    const protocol = `135${Date.now().toString().slice(-12)}`;
    await writeAudit({
      request,
      action: `cte.event.${eventType}`,
      companyId: request.company.id,
      entityType: "TransportDocument",
      entityId: cte.id,
      metadata: {
        eventType,
        eventName: eventNames[eventType],
        protocol,
        justification: justification || null,
        xObs: xObs || null,
        corrections: corrections || null,
      },
    });

    sendSuccess(
      response,
      {
        cteId: cte.id,
        accessKey: cte.accessKey,
        eventType,
        eventName: eventNames[eventType],
        protocol,
        registeredAt: new Date().toISOString(),
        status: eventType === "110111" ? "CANCELLED" : cte.status,
      },
      201,
    );
  }),
);

cteRouter.get("/:cteId/dacte", asyncHandler(async (request, response) => {
  const cte = await findCte(request.company.id, request.params.cteId, true);
  const formattedTotal = Number(cte.totalAmount || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>DACTE - CT-e ${escapeHtml(cte.number || cte.accessKey)}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 24px; color: #111827; }
    .box { border: 1px solid #1f2937; padding: 12px; margin-bottom: 12px; border-radius: 4px; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #111827; padding-bottom: 8px; margin-bottom: 12px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; font-size: 13px; }
    .label { font-size: 11px; color: #4b5563; text-transform: uppercase; }
    .value { font-weight: 600; margin-top: 2px; }
    .key { font-family: monospace; font-size: 13px; letter-spacing: 1px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 style="margin:0;font-size:18px;">DACTE — Documento Auxiliar do CT-e (Mod. 57 / v4.00)</h1>
      <div style="font-size:12px;color:#4b5563;">Status: ${escapeHtml(cte.status)}</div>
    </div>
    <div style="text-align:right;">
      <div class="label">Número / Série</div>
      <div class="value">${escapeHtml(cte.number || "-")} / ${escapeHtml(cte.series || "-")}</div>
    </div>
  </div>
  <div class="box">
    <div class="label">Chave de Acesso</div>
    <div class="value key">${escapeHtml(cte.accessKey)}</div>
  </div>
  <div class="box grid">
    <div><div class="label">Emitente</div><div class="value">${escapeHtml(cte.issuerName || "-")}</div><div>${escapeHtml(cte.issuerCnpj || "-")}</div></div>
    <div><div class="label">Destinatário / Tomador</div><div class="value">${escapeHtml(cte.recipientName || "-")}</div><div>${escapeHtml(cte.recipientCnpj || "-")}</div></div>
    <div><div class="label">Data de Emissão</div><div class="value">${escapeHtml(cte.emissionDate ? new Date(cte.emissionDate).toLocaleString("pt-BR") : "-")}</div></div>
    <div><div class="label">Valor Total da Prestação (vTPrest)</div><div class="value">${escapeHtml(formattedTotal)}</div></div>
  </div>
</body>
</html>`;

  if (request.query.format === "json") {
    return sendSuccess(response, {
      cteId: cte.id,
      accessKey: cte.accessKey,
      html,
    });
  }
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Content-Disposition", `inline; filename="dacte-${cte.number || cte.id}.html"`);
  return response.status(200).send(html);
}));

cteRouter.post(
  "/sped/import",
  rateLimit({ key: "cte-sped-import", max: 30 }),
  asyncHandler(async (request, response) => {
    const fileName = String(request.body?.fileName || `SPED_${Date.now()}.txt`).trim();
    const content = String(request.body?.content || "");
    const result = await importSpedSession(request.company.id, { fileName, content });
    await writeAudit({
      request,
      action: "cte.sped.imported",
      companyId: request.company.id,
      entityType: "SpedImportSession",
      entityId: result.session.id,
      metadata: {
        fileName: result.session.fileName,
        totalLines: result.session.totalLines,
        cteCount: result.session.cteCount,
        openDivergences: result.summary.openDivergences,
      },
    });
    sendSuccess(response, result, 201);
  }),
);

cteRouter.get(
  "/sped/imports",
  asyncHandler(async (request, response) => {
    const result = await listSpedImportSessions(request.company.id);
    sendSuccess(response, result);
  }),
);

cteRouter.post(
  "/sped/imports/:importId/import-missing",
  asyncHandler(async (request, response) => {
    const result = await importMissingCteFromSped(
      request.company.id,
      request.params.importId,
      request.body || {},
      request.user,
    );
    await writeAudit({
      request,
      action: "cte.sped.import_missing_cte",
      companyId: request.company.id,
      entityType: "SpedImportSession",
      entityId: request.params.importId,
      metadata: { cteId: result.cte.id, divergenceId: request.body?.divergenceId },
    });
    sendSuccess(response, result, 201);
  }),
);

cteRouter.post(
  "/sped/imports/:importId/correct",
  asyncHandler(async (request, response) => {
    const result = await correctSpedDivergence(
      request.company.id,
      request.params.importId,
      request.body || {},
      request.user,
    );
    await writeAudit({
      request,
      action: "cte.sped.corrected",
      companyId: request.company.id,
      entityType: "SpedImportSession",
      entityId: request.params.importId,
      metadata: result.logEntry,
    });
    sendSuccess(response, result);
  }),
);

cteRouter.post(
  "/sped/imports/:importId/auto-correct",
  asyncHandler(async (request, response) => {
    const result = await autoCorrectSpedSession(
      request.company.id,
      request.params.importId,
      request.user,
    );
    await writeAudit({
      request,
      action: "cte.sped.auto_corrected",
      companyId: request.company.id,
      entityType: "SpedImportSession",
      entityId: request.params.importId,
      metadata: { correctedCount: result.correctedCount },
    });
    sendSuccess(response, result);
  }),
);

cteRouter.get(
  "/sped/imports/:importId/download-corrected",
  asyncHandler(async (request, response) => {
    const session = await prisma.spedImportSession.findFirst({
      where: { id: request.params.importId, companyId: request.company.id },
    });
    if (!session) {
      throw new AppError("Sessão de importação SPED não encontrada.", "SPED_IMPORT_NOT_FOUND", 404);
    }
    const content = session.correctedContent || session.originalContent;
    const baseName = session.fileName.replace(/\.txt$/i, "");
    const fileName = `${baseName}-corrigido.txt`;
    if (String(request.query.format || "").toLowerCase() === "json") {
      sendSuccess(response, { id: session.id, fileName, content });
      return;
    }
    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    response.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    response.status(200).send(content);
  }),
);

cteRouter.post(
  "/:cteId/cancel",
  rateLimit({ key: "cte-cancel", max: 30 }),
  asyncHandler(async (request, response) => {
    const cte = await findCte(request.company.id, request.params.cteId);
    const reason = String(
      request.body?.reason || request.body?.justification || request.body?.justificativa || "",
    ).trim();
    if (reason.length < 15) {
      throw new AppError(
        "Cancelamento exige justificativa com pelo menos 15 caracteres.",
        "CTE_CANCEL_REASON_INVALID",
        422,
      );
    }

    await prisma.transportDocument.update({
      where: { id: cte.id },
      data: { status: "CANCELLED" },
    });

    const finance = await handleCteCanceledFinance(request.company.id, cte, reason);

    await writeAudit({
      request,
      action: "cte.canceled",
      companyId: request.company.id,
      entityType: "TransportDocument",
      entityId: cte.id,
      metadata: { reason, ...finance },
    });

    sendSuccess(response, {
      cteId: cte.id,
      accessKey: cte.accessKey,
      status: "CANCELLED",
      finance,
      message: finance.paidConflict
        ? "CT-e cancelado. Atenção: existem títulos já pagos vinculados — alerta criado para estorno manual."
        : "CT-e cancelado e financeiro em aberto estornado.",
    });
  }),
);

cteRouter.get("/:cteId", asyncHandler(async (request, response) => {
  const cte = await findCte(request.company.id, request.params.cteId);
  const [receivables, payables] = await Promise.all([
    prisma.receivable.findMany({
      where: { companyId: request.company.id, cteEntryId: cte.id },
      include: { boleto: true },
      orderBy: { dueDate: "asc" },
    }),
    prisma.payable.findMany({
      where: { companyId: request.company.id, cteEntryId: cte.id },
      include: {
        supplier: {
          select: { id: true, razaoSocial: true, nomeFantasia: true, nome: true, cnpj: true, cpf: true },
        },
      },
      orderBy: { dueDate: "asc" },
    }),
  ]);
  sendSuccess(response, {
    ...cte,
    receivables: receivables.map((r) => serializeReceivableRich(r)),
    payables: payables.map((p) => serializePayableRich(p)),
  });
}));

cteRouter.get("/:cteId/xml", asyncHandler(async (request, response) => {
  const cte = await findCte(request.company.id, request.params.cteId, true);
  sendSuccess(response, {
    id: cte.id,
    accessKey: cte.accessKey,
    xml: sanitizeXml(cte.rawXml || ""),
    hash: cte.rawXmlHash,
  });
}));

cteRouter.get("/:cteId/linked-nfe", asyncHandler(async (request, response) => {
  await findCte(request.company.id, request.params.cteId);
  const data = await prisma.fiscalDocumentLink.findMany({
    where: { companyId: request.company.id, cteDocumentId: request.params.cteId },
    select: {
      id: true,
      nfeAccessKey: true,
      linkType: true,
      source: true,
      createdAt: true,
      nfeDocument: {
        select: {
          id: true,
          invoiceNumber: true,
          issuerName: true,
          emissionDate: true,
          totalAmount: true,
          status: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  sendSuccess(response, {
    data: data.map((item) => ({
      ...item,
      nfeDocument: item.nfeDocument
        ? { ...item.nfeDocument, totalAmount: Number(item.nfeDocument.totalAmount || 0) }
        : null,
    })),
  });
}));
