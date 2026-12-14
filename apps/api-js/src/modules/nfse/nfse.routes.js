import crypto from "node:crypto";

import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";

export const nfseRouter = Router({ mergeParams: true });

function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function hasEnvCredentials() {
  return Boolean(process.env.NFSE_PROVIDER_TOKEN || process.env.NFSE_PROVIDER_USER);
}

function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatMoney(value) {
  return Number(value || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatDateBr(date) {
  if (!date) return "-";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleDateString("pt-BR");
}

function serializeConfig(config, company) {
  const envCreds = hasEnvCredentials();
  if (!config) {
    return {
      companyId: company.id,
      municipalityCode: "",
      municipalityName: company.city || "",
      uf: company.uf || "",
      provider: "PADRAO_NACIONAL_ADN",
      mode: envCreds ? "PRODUCTION" : "MOCK",
      defaultIssRate: 5,
      defaultItemList: "1.07",
      rpsSeries: "RPS",
      nextRpsNumber: 1,
      hasEnvCredentials: envCreds,
    };
  }
  return {
    id: config.id,
    companyId: config.companyId,
    municipalityCode: config.municipalityCode || "",
    municipalityName: config.municipalityName || company.city || "",
    uf: config.uf || company.uf || "",
    provider: config.provider || "PADRAO_NACIONAL_ADN",
    mode: config.mode || "MOCK",
    defaultIssRate: Number(config.defaultIssRate ?? 5),
    defaultItemList: config.defaultItemList || "",
    rpsSeries: config.rpsSeries || "RPS",
    nextRpsNumber: Number(config.nextRpsNumber ?? 1),
    hasEnvCredentials: envCreds,
    createdAt: config.createdAt,
    updatedAt: config.updatedAt,
  };
}

function serializeNfse(doc) {
  if (!doc) return null;
  return {
    ...doc,
    serviceAmount: Number(doc.serviceAmount || 0),
    issRate: Number(doc.issRate || 0),
    issAmount: Number(doc.issAmount || 0),
    netAmount: Number(doc.netAmount || 0),
  };
}

function serializeReceivable(rec) {
  if (!rec) return null;
  return {
    ...rec,
    amount: Number(rec.amount || 0),
    paidAmount: Number(rec.paidAmount || 0),
  };
}

function buildNfseXml({ doc, company }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<NFSe versao="1.00" xmlns="http://www.sped.fazenda.gov.br/nfse">
  <infNFSe>
    <nNFSe>${escapeXml(doc.number)}</nNFSe>
    <nRPS>${escapeXml(doc.rpsNumber)}</nRPS>
    <cVerif>${escapeXml(doc.verificationCode)}</cVerif>
    <nProt>${escapeXml(doc.protocol)}</nProt>
    <dhProc>${escapeXml(new Date(doc.issuedAt).toISOString())}</dhProc>
    <provedor>${escapeXml(doc.provider)}</provedor>
    <modo>${escapeXml(doc.mode)}</modo>
    <emit>
      <CNPJ>${escapeXml(company.cnpj)}</CNPJ>
      <xNome>${escapeXml(company.legalName)}</xNome>
      <xMun>${escapeXml(doc.municipalityName || company.city || "")}</xMun>
      <UF>${escapeXml(doc.uf || company.uf || "")}</UF>
    </emit>
    <toma>
      <doc>${escapeXml(doc.takerDocument || "")}</doc>
      <xNome>${escapeXml(doc.takerName)}</xNome>
      <email>${escapeXml(doc.takerEmail || "")}</email>
    </toma>
    <serv>
      <cTribNac>${escapeXml(doc.serviceCode || "")}</cTribNac>
      <xDescServ>${escapeXml(doc.serviceDescription)}</xDescServ>
      <vServ>${Number(doc.serviceAmount).toFixed(2)}</vServ>
      <pAliqISS>${Number(doc.issRate).toFixed(2)}</pAliqISS>
      <vISS>${Number(doc.issAmount).toFixed(2)}</vISS>
      <vLiq>${Number(doc.netAmount).toFixed(2)}</vLiq>
    </serv>
  </infNFSe>
</NFSe>`;
}

function renderDanfseHtml(doc, company) {
  const isCanceled = doc.status === "CANCELED";
  const badgeColor = isCanceled ? "#dc2626" : "#15803d";
  const badgeBg = isCanceled ? "#fee2e2" : "#dcfce7";
  const statusLabel = isCanceled ? "CANCELADA" : "AUTORIZADA";

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>DANFSe nº ${escapeHtml(doc.number)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 24px; background: #ffffff; }
    .container { max-width: 820px; margin: 0 auto; border: 1px solid #d1d5db; border-radius: 8px; padding: 24px; position: relative; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 14px; margin-bottom: 18px; }
    .title { font-size: 20px; font-weight: 700; margin: 0; }
    .subtitle { font-size: 12px; color: #4b5563; margin-top: 4px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; color: ${badgeColor}; background: ${badgeBg}; }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 18px; }
    .box { border: 1px solid #e5e7eb; border-radius: 6px; padding: 12px; }
    .box h3 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: #6b7280; margin: 0 0 8px; }
    .row { font-size: 13px; margin: 4px 0; }
    .label { font-weight: 600; color: #374151; }
    .desc { border: 1px solid #e5e7eb; border-radius: 6px; padding: 14px; margin-bottom: 18px; white-space: pre-wrap; font-size: 13px; line-height: 1.5; }
    .totals { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 18px; }
    .total-card { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 10px; }
    .total-card .k { font-size: 11px; color: #6b7280; text-transform: uppercase; }
    .total-card .v { font-size: 16px; font-weight: 700; margin-top: 4px; }
    .footer { font-size: 11px; color: #6b7280; border-top: 1px solid #e5e7eb; padding-top: 10px; display: flex; justify-content: space-between; }
    .watermark { position: absolute; top: 42%; left: 50%; transform: translate(-50%, -50%) rotate(-24deg); font-size: 56px; font-weight: 800; color: rgba(220, 38, 38, 0.14); pointer-events: none; }
  </style>
</head>
<body>
  <div class="container">
    ${isCanceled ? '<div class="watermark">CANCELADA</div>' : ""}
    <div class="header">
      <div>
        <h1 class="title">DANFSe — Nota Fiscal de Serviços Eletrônica</h1>
        <div class="subtitle">Município: ${escapeHtml(doc.municipalityName || company.city || "-")} / ${escapeHtml(doc.uf || company.uf || "-")} • Provedor: ${escapeHtml(doc.provider)} (${escapeHtml(doc.mode)})</div>
      </div>
      <div style="text-align: right;">
        <span class="badge">${statusLabel}</span>
        <div class="row" style="margin-top: 6px;"><span class="label">Nº NFS-e:</span> ${escapeHtml(doc.number)}</div>
        <div class="row"><span class="label">RPS:</span> ${escapeHtml(doc.rpsNumber || "-")}</div>
        <div class="row"><span class="label">Cód. Verificação:</span> ${escapeHtml(doc.verificationCode || "-")}</div>
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <h3>Prestador de Serviços</h3>
        <div class="row"><span class="label">Razão Social:</span> ${escapeHtml(company.legalName)}</div>
        <div class="row"><span class="label">CNPJ:</span> ${escapeHtml(company.cnpj)}</div>
        <div class="row"><span class="label">Município/UF:</span> ${escapeHtml(company.city || "-")} / ${escapeHtml(company.uf || "-")}</div>
      </div>
      <div class="box">
        <h3>Tomador de Serviços</h3>
        <div class="row"><span class="label">Nome / Razão Social:</span> ${escapeHtml(doc.takerName)}</div>
        <div class="row"><span class="label">CPF / CNPJ:</span> ${escapeHtml(doc.takerDocument || "-")}</div>
        <div class="row"><span class="label">E-mail:</span> ${escapeHtml(doc.takerEmail || "-")}</div>
      </div>
    </div>

    <div class="desc">
      <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #6b7280; margin-bottom: 6px;">
        Discriminação dos Serviços ${doc.serviceCode ? `(Item LC 116: ${escapeHtml(doc.serviceCode)})` : ""}
      </div>
      ${escapeHtml(doc.serviceDescription)}
    </div>

    <div class="totals">
      <div class="total-card">
        <div class="k">Valor dos Serviços</div>
        <div class="v">${escapeHtml(formatMoney(doc.serviceAmount))}</div>
      </div>
      <div class="total-card">
        <div class="k">Alíquota ISS</div>
        <div class="v">${Number(doc.issRate || 0).toFixed(2)}%</div>
      </div>
      <div class="total-card">
        <div class="k">Valor ISS</div>
        <div class="v">${escapeHtml(formatMoney(doc.issAmount))}</div>
      </div>
      <div class="total-card">
        <div class="k">Valor Líquido</div>
        <div class="v">${escapeHtml(formatMoney(doc.netAmount))}</div>
      </div>
    </div>

    ${
      isCanceled
        ? `<div class="box" style="border-color: #fecaca; background: #fef2f2; margin-bottom: 18px;">
            <h3 style="color: #b91c1c;">Cancelamento</h3>
            <div class="row"><span class="label">Data:</span> ${escapeHtml(formatDateBr(doc.canceledAt))}</div>
            <div class="row"><span class="label">Justificativa:</span> ${escapeHtml(doc.cancelReason || "-")}</div>
          </div>`
        : ""
    }

    <div class="footer">
      <span>Protocolo: ${escapeHtml(doc.protocol || "-")}</span>
      <span>Emissão: ${escapeHtml(formatDateBr(doc.issuedAt))} • Vencimento: ${escapeHtml(formatDateBr(doc.dueDate))}</span>
    </div>
  </div>
</body>
</html>`;
}

nfseRouter.get(
  "/config",
  asyncHandler(async (request, response) => {
    const config = await prisma.nfseConfig.findUnique({
      where: { companyId: request.company.id },
    });
    const serialized = serializeConfig(config, request.company);
    sendSuccess(response, {
      data: serialized,
      config: serialized,
      hasEnvCredentials: serialized.hasEnvCredentials,
    });
  }),
);

nfseRouter.put(
  "/config",
  asyncHandler(async (request, response) => {
    const body = request.body || {};
    const defaultIssRate =
      body.defaultIssRate !== undefined && body.defaultIssRate !== null && body.defaultIssRate !== ""
        ? round2(body.defaultIssRate)
        : 5;

    if (Number.isNaN(defaultIssRate) || defaultIssRate < 0 || defaultIssRate > 100) {
      throw new AppError("Alíquota padrão de ISS inválida (0 a 100).", "INVALID_ISS_RATE", 422);
    }

    const mode = hasEnvCredentials()
      ? String(body.mode || "PRODUCTION").toUpperCase().slice(0, 20)
      : "MOCK";

    const data = {
      municipalityCode: body.municipalityCode ? String(body.municipalityCode).trim().slice(0, 10) : null,
      municipalityName: body.municipalityName
        ? String(body.municipalityName).trim().slice(0, 120)
        : request.company.city || null,
      uf: body.uf ? String(body.uf).trim().toUpperCase().slice(0, 2) : request.company.uf || null,
      provider: body.provider ? String(body.provider).trim().slice(0, 60) : "PADRAO_NACIONAL_ADN",
      mode,
      defaultIssRate,
      defaultItemList: body.defaultItemList ? String(body.defaultItemList).trim().slice(0, 20) : null,
      rpsSeries: body.rpsSeries ? String(body.rpsSeries).trim().slice(0, 10) : "RPS",
    };

    const saved = await prisma.nfseConfig.upsert({
      where: { companyId: request.company.id },
      create: {
        companyId: request.company.id,
        ...data,
      },
      update: data,
    });

    await writeAudit({
      request,
      action: "nfse.config.updated",
      companyId: request.company.id,
      entityType: "NfseConfig",
      entityId: saved.id,
      metadata: {
        provider: saved.provider,
        mode: saved.mode,
        municipalityCode: saved.municipalityCode,
      },
    });

    const serialized = serializeConfig(saved, request.company);
    sendSuccess(response, {
      data: serialized,
      config: serialized,
      hasEnvCredentials: serialized.hasEnvCredentials,
      message: "Configuração de NFS-e salva com sucesso.",
    });
  }),
);

nfseRouter.get(
  "/",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const status = String(request.query.status || "").trim().toUpperCase();
    const search = String(request.query.search || "").trim();

    const where = { companyId };
    if (status && status !== "ALL" && status !== "TODOS") {
      where.status = status;
    }
    if (search) {
      where.OR = [
        { number: { contains: search, mode: "insensitive" } },
        { rpsNumber: { contains: search, mode: "insensitive" } },
        { takerName: { contains: search, mode: "insensitive" } },
        { takerDocument: { contains: search, mode: "insensitive" } },
        { serviceDescription: { contains: search, mode: "insensitive" } },
        { verificationCode: { contains: search, mode: "insensitive" } },
      ];
    }

    const [docs, allDocs] = await Promise.all([
      prisma.nfseDocument.findMany({
        where,
        orderBy: { issuedAt: "desc" },
        take: 200,
      }),
      prisma.nfseDocument.findMany({
        where: { companyId },
        select: { status: true, serviceAmount: true },
      }),
    ]);

    const summary = {
      total: allDocs.length,
      authorizedCount: allDocs.filter((d) => d.status === "AUTHORIZED").length,
      canceledCount: allDocs.filter((d) => d.status === "CANCELED").length,
      totalAmount: round2(
        allDocs
          .filter((d) => d.status !== "CANCELED")
          .reduce((acc, d) => acc + Number(d.serviceAmount || 0), 0),
      ),
    };

    const items = docs.map(serializeNfse);
    sendSuccess(response, { data: items, items, summary });
  }),
);

nfseRouter.post(
  "/",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const takerName = String(body.takerName || "").trim();
    const serviceDescription = String(body.serviceDescription || "").trim();
    const serviceAmount = round2(body.serviceAmount);

    if (!takerName) {
      throw new AppError("Informe o nome/razão social do tomador.", "TAKER_NAME_REQUIRED", 422);
    }
    if (!serviceDescription) {
      throw new AppError("Informe a descrição do serviço.", "SERVICE_DESCRIPTION_REQUIRED", 422);
    }
    if (!Number.isFinite(serviceAmount) || serviceAmount <= 0) {
      throw new AppError("Informe um valor de serviço maior que zero.", "INVALID_SERVICE_AMOUNT", 422);
    }

    let dueDate;
    if (body.dueDate) {
      dueDate = new Date(body.dueDate);
      if (Number.isNaN(dueDate.getTime())) {
        throw new AppError("Data de vencimento inválida.", "INVALID_DUE_DATE", 422);
      }
    } else {
      dueDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    }

    const envCreds = hasEnvCredentials();

    const result = await prisma.$transaction(async (tx) => {
      let config = await tx.nfseConfig.findUnique({ where: { companyId } });
      if (!config) {
        config = await tx.nfseConfig.create({
          data: {
            companyId,
            municipalityName: request.company.city || null,
            uf: request.company.uf || null,
            provider: "PADRAO_NACIONAL_ADN",
            mode: envCreds ? "PRODUCTION" : "MOCK",
            defaultIssRate: 5,
            rpsSeries: "RPS",
            nextRpsNumber: 1,
          },
        });
      }

      const seq = Number(config.nextRpsNumber || 1);
      await tx.nfseConfig.update({
        where: { id: config.id },
        data: { nextRpsNumber: seq + 1 },
      });

      const issRate =
        body.issRate !== undefined && body.issRate !== null && body.issRate !== ""
          ? round2(body.issRate)
          : Number(config.defaultIssRate ?? 5);

      if (!Number.isFinite(issRate) || issRate < 0 || issRate > 100) {
        throw new AppError("Alíquota de ISS inválida (0 a 100).", "INVALID_ISS_RATE", 422);
      }

      const issAmount = round2(serviceAmount * (issRate / 100));
      const netAmount = round2(Math.max(0, serviceAmount - issAmount));

      const year = new Date().getFullYear();
      const number = `${year}${String(seq).padStart(8, "0")}`;
      const rpsNumber = `${config.rpsSeries || "RPS"}-${String(seq).padStart(6, "0")}`;
      const verificationCode = crypto.randomBytes(4).toString("hex").toUpperCase();
      const protocol = `NFSE-${Date.now()}-${seq}`;
      const mode = envCreds && config.mode !== "MOCK" ? config.mode : "MOCK";
      const issuedAt = new Date();

      const receivable = await tx.receivable.create({
        data: {
          companyId,
          clientId: body.clientId || null,
          clientName: takerName.slice(0, 255),
          description: `NFS-e nº ${number} - ${takerName}`.slice(0, 255),
          amount: serviceAmount,
          dueDate,
          status: "OPEN",
          source: "NFSE_AUTO",
        },
      });

      const docData = {
        companyId,
        number,
        rpsNumber,
        verificationCode,
        protocol,
        provider: config.provider || "PADRAO_NACIONAL_ADN",
        mode,
        municipalityCode: body.municipalityCode || config.municipalityCode || null,
        municipalityName: body.municipalityName || config.municipalityName || request.company.city || null,
        uf: body.uf || config.uf || request.company.uf || null,
        clientId: body.clientId || null,
        takerName: takerName.slice(0, 255),
        takerDocument: body.takerDocument ? String(body.takerDocument).replace(/\D/g, "").slice(0, 20) : null,
        takerEmail: body.takerEmail ? String(body.takerEmail).trim().slice(0, 180) : null,
        serviceCode: body.serviceCode
          ? String(body.serviceCode).trim().slice(0, 20)
          : config.defaultItemList || null,
        serviceDescription,
        serviceAmount,
        issRate,
        issAmount,
        netAmount,
        dueDate,
        status: "AUTHORIZED",
        receivableId: receivable.id,
        issuedAt,
      };

      const xmlContent = buildNfseXml({ doc: docData, company: request.company });
      const nfseDoc = await tx.nfseDocument.create({
        data: {
          ...docData,
          xmlContent,
        },
      });

      return { nfseDoc, receivable };
    });

    await writeAudit({
      request,
      action: "nfse.issued",
      companyId,
      entityType: "NfseDocument",
      entityId: result.nfseDoc.id,
      metadata: {
        number: result.nfseDoc.number,
        serviceAmount,
        receivableId: result.receivable.id,
        mode: result.nfseDoc.mode,
      },
    });

    const serializedDoc = serializeNfse(result.nfseDoc);
    const serializedReceivable = serializeReceivable(result.receivable);

    sendSuccess(
      response,
      {
        data: { ...serializedDoc, receivable: serializedReceivable },
        nfse: serializedDoc,
        receivable: serializedReceivable,
        message: `NFS-e nº ${result.nfseDoc.number} emitida com sucesso.`,
      },
      201,
    );
  }),
);

nfseRouter.get(
  "/:id",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const doc = await prisma.nfseDocument.findFirst({
      where: { id: request.params.id, companyId },
    });
    if (!doc) {
      throw new AppError("NFS-e não encontrada.", "NFSE_NOT_FOUND", 404);
    }

    const receivable = doc.receivableId
      ? await prisma.receivable.findFirst({
          where: { id: doc.receivableId, companyId },
        })
      : null;

    const serializedDoc = serializeNfse(doc);
    const serializedReceivable = serializeReceivable(receivable);

    sendSuccess(response, {
      data: { ...serializedDoc, receivable: serializedReceivable },
      nfse: serializedDoc,
      receivable: serializedReceivable,
    });
  }),
);

nfseRouter.get(
  "/:id/danfse",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const doc = await prisma.nfseDocument.findFirst({
      where: { id: request.params.id, companyId },
    });
    if (!doc) {
      throw new AppError("NFS-e não encontrada.", "NFSE_NOT_FOUND", 404);
    }

    const html = renderDanfseHtml(doc, request.company);
    const fileName = `danfse-${doc.number}.html`;

    if (String(request.query.format || "").toLowerCase() === "json") {
      sendSuccess(response, {
        data: {
          html,
          fileName,
          mimeType: "text/html;charset=utf-8",
          nfseId: doc.id,
          number: doc.number,
        },
        html,
      });
      return;
    }

    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.setHeader("Content-Disposition", `inline; filename="${fileName}"`);
    response.status(200).send(html);
  }),
);

nfseRouter.post(
  "/:id/cancel",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};
    const reason = String(body.reason || body.justification || body.cancelReason || "").trim();

    if (reason.length < 10) {
      throw new AppError(
        "Informe uma justificativa de cancelamento com pelo menos 10 caracteres.",
        "INVALID_CANCEL_REASON",
        422,
      );
    }

    const doc = await prisma.nfseDocument.findFirst({
      where: { id: request.params.id, companyId },
    });
    if (!doc) {
      throw new AppError("NFS-e não encontrada.", "NFSE_NOT_FOUND", 404);
    }
    if (doc.status === "CANCELED") {
      throw new AppError("NFS-e já está cancelada.", "NFSE_ALREADY_CANCELED", 409);
    }

    const result = await prisma.$transaction(async (tx) => {
      const canceledDoc = await tx.nfseDocument.update({
        where: { id: doc.id },
        data: {
          status: "CANCELED",
          canceledAt: new Date(),
          cancelReason: reason,
        },
      });

      let receivable = null;
      let alert = null;

      if (doc.receivableId) {
        receivable = await tx.receivable.findFirst({
          where: { id: doc.receivableId, companyId },
        });

        if (receivable) {
          const recStatus = String(receivable.status || "").toUpperCase();
          if (recStatus === "OPEN" || recStatus === "PARTIAL") {
            receivable = await tx.receivable.update({
              where: { id: receivable.id },
              data: {
                status: "CANCELED",
                canceledAt: new Date(),
                cancelReason: `Cancelamento NFS-e nº ${doc.number}: ${reason}`,
              },
            });
          } else if (recStatus === "SETTLED" || recStatus === "PAID") {
            alert = await tx.alert.create({
              data: {
                companyId,
                type: "nfse_cancelada_recebivel_pago",
                severity: "high",
                title: `NFS-e nº ${doc.number} cancelada com recebível já pago`,
                message: `A NFS-e nº ${doc.number} (${doc.takerName}) foi cancelada, porém a conta a receber vinculada já está liquidada (${recStatus}). Verifique necessidade de estorno ou crédito ao cliente.`,
                status: "open",
              },
            });
          }
        }
      }

      return { canceledDoc, receivable, alert };
    });

    await writeAudit({
      request,
      action: "nfse.canceled",
      companyId,
      entityType: "NfseDocument",
      entityId: doc.id,
      metadata: {
        number: doc.number,
        reason,
        alertId: result.alert?.id || null,
      },
    });

    const serializedDoc = serializeNfse(result.canceledDoc);
    const serializedReceivable = serializeReceivable(result.receivable);

    sendSuccess(response, {
      data: { ...serializedDoc, receivable: serializedReceivable },
      nfse: serializedDoc,
      receivable: serializedReceivable,
      alert: result.alert,
      message: "NFS-e cancelada com sucesso.",
    });
  }),
);
