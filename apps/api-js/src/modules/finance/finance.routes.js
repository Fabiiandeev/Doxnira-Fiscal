import { Router } from "express";

import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import {
  cancelPayable,
  createPayable,
  getCashFlow,
  getDre,
  getFinanceSummary,
  listPayables,
  payPayable,
} from "./finance.service.js";

export const financeRouter = Router({ mergeParams: true });
export const payablesRouter = Router({ mergeParams: true });

// ============================================================================
// FINANCE ANALYTICS (/api/companies/:companyId/finance/...)
// ============================================================================

financeRouter.get(
  "/cash-flow",
  asyncHandler(async (request, response) => {
    const result = await getCashFlow(request.company.id, request.query);
    sendSuccess(response, { data: result, ...result });
  }),
);

financeRouter.get(
  "/dre",
  asyncHandler(async (request, response) => {
    const result = await getDre(request.company.id, request.query);
    sendSuccess(response, { data: result, ...result });
  }),
);

financeRouter.get(
  "/summary",
  asyncHandler(async (request, response) => {
    const result = await getFinanceSummary(request.company.id);
    sendSuccess(response, { data: result, ...result });
  }),
);

// ============================================================================
// PAYABLES (/api/companies/:companyId/payables/...)
// ============================================================================

payablesRouter.get(
  "/",
  asyncHandler(async (request, response) => {
    const result = await listPayables(request.company.id, request.query);
    sendSuccess(response, result);
  }),
);

payablesRouter.post(
  "/",
  asyncHandler(async (request, response) => {
    const created = await createPayable(request.company.id, request.body || {});
    await writeAudit({
      request,
      action: "payable.created",
      companyId: request.company.id,
      entityType: "Payable",
      entityId: created.id,
      metadata: {
        amount: created.amount,
        category: created.category,
        supplierId: created.supplierId,
      },
    });
    sendSuccess(response, { data: created, message: "Conta a pagar criada com sucesso." }, 201);
  }),
);

payablesRouter.post(
  "/:id/pay",
  asyncHandler(async (request, response) => {
    const updated = await payPayable(request.company.id, request.params.id, request.body || {});
    await writeAudit({
      request,
      action: "payable.paid",
      companyId: request.company.id,
      entityType: "Payable",
      entityId: updated.id,
      metadata: {
        amount: updated.amount,
        paidAt: updated.paidAt,
        paymentMethod: updated.paymentMethod,
        bankAccount: updated.bankAccount,
      },
    });
    sendSuccess(response, { data: updated, message: "Pagamento registrado com sucesso." });
  }),
);

payablesRouter.post(
  "/:id/cancel",
  asyncHandler(async (request, response) => {
    const updated = await cancelPayable(request.company.id, request.params.id, request.body || {});
    await writeAudit({
      request,
      action: "payable.canceled",
      companyId: request.company.id,
      entityType: "Payable",
      entityId: updated.id,
      metadata: { reason: updated.cancelReason },
    });
    sendSuccess(response, { data: updated, message: "Conta a pagar cancelada com sucesso." });
  }),
);
