import { Router } from "express";

import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import {
  cancelBoleto,
  generateCnabRemessaBatch,
  getBankConfig,
  getBoletoDetail,
  issueBoletos,
  listBoletos,
  listCnabBatches,
  listWebhookLogs,
  manualSettleBoleto,
  processBoletoWebhook,
  processCnabRetornoBatch,
  renderBoletoHtml,
  resendBoleto,
  saveBankConfig,
  simulateBoletoWebhook,
} from "./boleto.service.js";
import {
  cancelReceivable,
  createManualReceivable,
  generateBoletoForReceivable,
  listReceivablesRich,
  settleReceivable,
  updateReceivable,
} from "../finance/finance.service.js";

export const boletosRouter = Router({ mergeParams: true });
export const receivablesRouter = Router({ mergeParams: true });
export const boletoWebhookRouter = Router();

boletosRouter.get(
  "/",
  asyncHandler(async (request, response) => {
    const result = await listBoletos(request.company.id, request.query);
    sendSuccess(response, result);
  }),
);

boletosRouter.post(
  "/",
  asyncHandler(async (request, response) => {
    const result = await issueBoletos(request.company.id, request.body || {}, request.user);
    await writeAudit({
      request,
      action: "boleto.issued",
      companyId: request.company.id,
      entityType: "Boleto",
      entityId: result.boleto?.id,
      metadata: {
        count: result.count,
        nfeDocumentId: request.body?.nfeDocumentId || null,
      },
    });
    sendSuccess(response, result, 201);
  }),
);

boletosRouter.get(
  "/webhook-logs",
  asyncHandler(async (request, response) => {
    const result = await listWebhookLogs(request.company.id, request.query);
    sendSuccess(response, result);
  }),
);

boletosRouter.get(
  "/bank-config",
  asyncHandler(async (request, response) => {
    const result = await getBankConfig(request.company.id);
    sendSuccess(response, result);
  }),
);

boletosRouter.put(
  "/bank-config",
  asyncHandler(async (request, response) => {
    const result = await saveBankConfig(request.company.id, request.body || {});
    await writeAudit({
      request,
      action: "boleto.bank_config.updated",
      companyId: request.company.id,
      entityType: "BoletoBankConfig",
      entityId: result.data.id,
      metadata: {
        bankCode: result.data.bankCode,
        cnabLayout: result.data.cnabLayout,
        wallet: result.data.wallet,
      },
    });
    sendSuccess(response, { ...result, message: "Configuração bancária CNAB salva com sucesso." });
  }),
);

boletosRouter.get(
  "/cnab/batches",
  asyncHandler(async (request, response) => {
    const result = await listCnabBatches(request.company.id, request.query);
    sendSuccess(response, result);
  }),
);

boletosRouter.post(
  "/cnab/remessa",
  asyncHandler(async (request, response) => {
    const result = await generateCnabRemessaBatch(request.company.id, request.body || {}, request.user);
    await writeAudit({
      request,
      action: "boleto.cnab_remessa.generated",
      companyId: request.company.id,
      entityType: "CnabBatch",
      entityId: result.batch.id,
      metadata: {
        layout: result.layout,
        bankCode: result.bankCode,
        sequenceNumber: result.sequenceNumber,
        boletosCount: result.boletosCount,
        fileName: result.fileName,
      },
    });
    sendSuccess(response, { ...result, message: `Remessa CNAB ${result.layout} nº ${result.sequenceNumber} gerada com sucesso.` }, 201);
  }),
);

boletosRouter.post(
  "/cnab/retorno",
  asyncHandler(async (request, response) => {
    const result = await processCnabRetornoBatch(request.company.id, request.body || {}, request.user);
    await writeAudit({
      request,
      action: "boleto.cnab_retorno.processed",
      companyId: request.company.id,
      entityType: "CnabBatch",
      entityId: result.batch.id,
      metadata: {
        layout: result.summary.layout,
        bankCode: result.summary.bankCode,
        authorizedCount: result.summary.authorizedCount,
        rejectedCount: result.summary.rejectedCount,
        settledCount: result.summary.settledCount,
        canceledCount: result.summary.canceledCount,
      },
    });
    sendSuccess(response, { ...result, message: "Arquivo de retorno CNAB processado com sucesso." }, 201);
  }),
);

boletosRouter.get(
  "/:boletoId",
  asyncHandler(async (request, response) => {
    const detail = await getBoletoDetail(request.company.id, request.params.boletoId);
    sendSuccess(response, { data: detail });
  }),
);

boletosRouter.get(
  "/:boletoId/pdf",
  asyncHandler(async (request, response) => {
    const boleto = await getBoletoDetail(request.company.id, request.params.boletoId);
    const html = renderBoletoHtml(boleto, request.company);
    const fileName = `boleto-${boleto.nfeNumber || boleto.id.slice(0, 8)}-p${boleto.installmentNumber}.html`;
    if (String(request.query.format || "").toLowerCase() === "json") {
      sendSuccess(response, {
        data: {
          html,
          fileName,
          mimeType: "text/html;charset=utf-8",
          boletoId: boleto.id,
        },
      });
      return;
    }
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.setHeader("Content-Disposition", `inline; filename="${fileName}"`);
    response.status(200).send(html);
  }),
);

boletosRouter.post(
  "/:boletoId/resend",
  asyncHandler(async (request, response) => {
    const updated = await resendBoleto(request.company.id, request.params.boletoId, request.body || {}, request.user);
    await writeAudit({
      request,
      action: "boleto.resent",
      companyId: request.company.id,
      entityType: "Boleto",
      entityId: updated.id,
      metadata: { channel: updated.sentChannel, email: updated.clientEmail },
    });
    sendSuccess(response, { data: updated, message: "Boleto reenviado com sucesso." });
  }),
);

boletosRouter.post(
  "/:boletoId/cancel",
  asyncHandler(async (request, response) => {
    const updated = await cancelBoleto(request.company.id, request.params.boletoId, request.body || {}, request.user);
    await writeAudit({
      request,
      action: "boleto.canceled",
      companyId: request.company.id,
      entityType: "Boleto",
      entityId: updated.id,
      metadata: { reason: updated.cancelReason, canceledBy: updated.canceledBy },
    });
    sendSuccess(response, { data: updated, message: "Boleto cancelado com sucesso." });
  }),
);

boletosRouter.post(
  "/:boletoId/manual-settle",
  asyncHandler(async (request, response) => {
    const updated = await manualSettleBoleto(request.company.id, request.params.boletoId, request.body || {}, request.user);
    await writeAudit({
      request,
      action: "boleto.manual_settled",
      companyId: request.company.id,
      entityType: "Boleto",
      entityId: updated.id,
      metadata: {
        paidAmount: updated.paidAmount,
        settlementMethod: updated.settlementMethod,
        reason: request.body?.reason || null,
      },
    });
    sendSuccess(response, { data: updated, message: "Baixa manual registrada e conta a receber liquidada." });
  }),
);

boletosRouter.post(
  "/:boletoId/simulate-webhook",
  asyncHandler(async (request, response) => {
    const result = await simulateBoletoWebhook(
      request.company.id,
      request.params.boletoId,
      request.body || {},
      request.user,
    );
    await writeAudit({
      request,
      action: "boleto.webhook_simulated",
      companyId: request.company.id,
      entityType: "Boleto",
      entityId: request.params.boletoId,
      metadata: { eventId: result.eventId, eventType: result.eventType },
    });
    sendSuccess(response, result);
  }),
);

receivablesRouter.get(
  "/",
  asyncHandler(async (request, response) => {
    const result = await listReceivablesRich(request.company.id, request.query);
    sendSuccess(response, result);
  }),
);

receivablesRouter.post(
  "/",
  asyncHandler(async (request, response) => {
    const created = await createManualReceivable(request.company.id, request.body || {});
    await writeAudit({
      request,
      action: "receivable.created",
      companyId: request.company.id,
      entityType: "Receivable",
      entityId: created.id,
      metadata: { amount: created.amount, clientName: created.clientName },
    });
    sendSuccess(response, { data: created, message: "Conta a receber criada com sucesso." }, 201);
  }),
);

receivablesRouter.patch(
  "/:id",
  asyncHandler(async (request, response) => {
    const updated = await updateReceivable(request.company.id, request.params.id, request.body || {});
    await writeAudit({
      request,
      action: "receivable.updated",
      companyId: request.company.id,
      entityType: "Receivable",
      entityId: updated.id,
      metadata: { amount: updated.amount, dueDate: updated.dueDate },
    });
    sendSuccess(response, { data: updated, message: "Conta a receber atualizada com sucesso." });
  }),
);

receivablesRouter.post(
  "/:id/settle",
  asyncHandler(async (request, response) => {
    const updated = await settleReceivable(request.company.id, request.params.id, request.body || {}, request.user);
    await writeAudit({
      request,
      action: "receivable.settled",
      companyId: request.company.id,
      entityType: "Receivable",
      entityId: updated.id,
      metadata: {
        status: updated.status,
        paidAmount: updated.paidAmount,
        settlementMethod: updated.settlementMethod,
      },
    });
    sendSuccess(response, {
      data: updated,
      message: updated.status === "PARTIAL"
        ? "Baixa parcial registrada. Saldo restante disponível para nova cobrança."
        : "Baixa registrada com sucesso.",
    });
  }),
);

receivablesRouter.post(
  "/:id/cancel",
  asyncHandler(async (request, response) => {
    const updated = await cancelReceivable(request.company.id, request.params.id, request.body || {}, request.user);
    await writeAudit({
      request,
      action: "receivable.canceled",
      companyId: request.company.id,
      entityType: "Receivable",
      entityId: updated.id,
      metadata: { reason: updated.cancelReason },
    });
    sendSuccess(response, { data: updated, message: "Conta a receber cancelada com sucesso." });
  }),
);

receivablesRouter.post(
  "/:id/generate-boleto",
  asyncHandler(async (request, response) => {
    const result = await generateBoletoForReceivable(
      request.company.id,
      request.params.id,
      request.body || {},
      request.user,
    );
    await writeAudit({
      request,
      action: "receivable.boleto_generated",
      companyId: request.company.id,
      entityType: "Boleto",
      entityId: result.boleto?.id,
      metadata: { receivableId: request.params.id, amount: result.boleto?.amount },
    });
    sendSuccess(response, { ...result, message: "Boleto gerado e vinculado à conta a receber." }, 201);
  }),
);

boletoWebhookRouter.post(
  "/",
  asyncHandler(async (request, response) => {
    const result = await processBoletoWebhook({
      payload: request.body || {},
      headers: request.headers,
      rawBody: typeof request.rawBody === "string" ? request.rawBody : JSON.stringify(request.body || {}),
    });
    response.status(200).json(result);
  }),
);
