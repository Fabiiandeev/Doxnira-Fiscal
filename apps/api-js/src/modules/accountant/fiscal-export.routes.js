import { Router } from "express";
import { z } from "zod";

import { hasAccountantPermission } from "../../middlewares/accountant-company-access.middleware.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import {
  autoFixAndRegenerateSped,
  createSpedAdjustment,
  createSpedRetOperation,
  deleteSpedAdjustment,
  deleteSpedRetOperation,
  generateFiscalExport,
  getFiscalExport,
  listFiscalExports,
  listSpedAdjustments,
  listSpedRetOperations,
  validateFiscalExport,
} from "../../services/fiscal-export.service.js";

const router = Router({ mergeParams: true });
const generation = z.object({ preparationId: z.string().uuid(), type: z.enum(["SPED_FISCAL", "SINTEGRA"]) });
const list = z.object({ preparationId: z.string().uuid().optional(), type: z.enum(["SPED_FISCAL", "SINTEGRA"]).optional(), page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) });
const periodQuery = z.object({ periodYear: z.coerce.number().int().optional(), periodMonth: z.coerce.number().int().min(1).max(12).optional() });
const adjustmentCreateSchema = z.object({
  periodYear: z.coerce.number().int().min(2020).max(2100),
  periodMonth: z.coerce.number().int().min(1).max(12),
  register: z.enum(["E111", "C197", "D197", "M110", "M220", "M510", "M620"]),
  code: z.string().min(2).max(20),
  uf: z.string().length(2),
  description: z.string().min(2).max(500),
  amount: z.coerce.number().nonnegative(),
  indAj: z.enum(["0", "1"]).optional(),
  childPayload: z.record(z.string(), z.any()).optional(),
});
const retOperationCreateSchema = z.object({
  periodYear: z.coerce.number().int().min(2020).max(2100),
  periodMonth: z.coerce.number().int().min(1).max(12),
  indOper: z.string().min(1).max(4),
  unidImob: z.string().min(1).max(4),
  identEmp: z.string().min(2).max(120),
  retRate: z.coerce.number().refine((v) => v === 4 || v === 1, "Alíquota RET deve ser 4% ou 1%").default(4),
  vlTotRec: z.coerce.number().nonnegative(),
  vlBcPis: z.coerce.number().nonnegative().default(0),
  vlBcCofins: z.coerce.number().nonnegative().default(0),
  subApuracaoUf: z.string().length(2).optional(),
});
function allow(request, action) { if (!hasAccountantPermission(request, `fiscal.export.${action}`)) throw new AppError("Permissão de exportação fiscal insuficiente.", "ACCOUNTANT_PERMISSION_FORBIDDEN", 403); }
function audit(request, action, metadata) { return writeAudit({ request, action: `accountant.fiscal_export.${action}`, companyId: request.company.id, entityType: "FiscalExport", entityId: metadata.exportId || metadata.preparationId, metadata: { officeId: request.accountantContext.office.id, ...metadata } }); }

router.get("/fiscal-exports", asyncHandler(async (request, response) => { allow(request, "read"); sendSuccess(response, await listFiscalExports(request.company.id, request.accountantContext.office.id, list.parse(request.query))); }));
router.post("/fiscal-exports/validate", asyncHandler(async (request, response) => { allow(request, "generate"); const body = generation.pick({ preparationId: true }).parse(request.body); try { const value = await validateFiscalExport(request.company.id, request.accountantContext.office.id, body.preparationId); await audit(request, "validated", value); sendSuccess(response, value); } catch (error) { await audit(request, "blocked", { preparationId: body.preparationId, reason: error.code || "FISCAL_EXPORT_VALIDATION_FAILED" }); throw error; } }));
router.post("/fiscal-exports/auto-fix", asyncHandler(async (request, response) => { allow(request, "generate"); const body = generation.pick({ preparationId: true }).parse(request.body); const value = await autoFixAndRegenerateSped(request.company.id, request.accountantContext.office.id, body.preparationId, { userId: request.user.id }); await audit(request, "auto_fixed", { exportId: value.export.id, preparationId: body.preparationId, fixesCount: value.fixesApplied.length }); sendSuccess(response, value, 201); }));
router.get("/fiscal-exports/adjustments", asyncHandler(async (request, response) => { allow(request, "read"); sendSuccess(response, await listSpedAdjustments(request.company.id, periodQuery.parse(request.query))); }));
router.post("/fiscal-exports/adjustments", asyncHandler(async (request, response) => { allow(request, "generate"); const created = await createSpedAdjustment(request.company.id, adjustmentCreateSchema.parse(request.body)); sendSuccess(response, created, 201); }));
router.delete("/fiscal-exports/adjustments/:adjustmentId", asyncHandler(async (request, response) => { allow(request, "generate"); sendSuccess(response, await deleteSpedAdjustment(request.company.id, request.params.adjustmentId)); }));
router.get("/fiscal-exports/ret-operations", asyncHandler(async (request, response) => { allow(request, "read"); sendSuccess(response, await listSpedRetOperations(request.company.id, periodQuery.parse(request.query))); }));
router.post("/fiscal-exports/ret-operations", asyncHandler(async (request, response) => { allow(request, "generate"); const created = await createSpedRetOperation(request.company.id, retOperationCreateSchema.parse(request.body)); sendSuccess(response, created, 201); }));
router.delete("/fiscal-exports/ret-operations/:operationId", asyncHandler(async (request, response) => { allow(request, "generate"); sendSuccess(response, await deleteSpedRetOperation(request.company.id, request.params.operationId)); }));
router.post("/fiscal-exports", asyncHandler(async (request, response) => { allow(request, "generate"); const body = generation.parse(request.body); try { const value = await generateFiscalExport(request.company.id, request.accountantContext.office.id, body.preparationId, body.type, { userId: request.user.id }); await audit(request, "generated", { exportId: value.id, preparationId: value.preparationId, closingId: value.closingId, type: value.type, hash: value.contentHash, status: value.status }); sendSuccess(response, value, 201); } catch (error) { await audit(request, "blocked", { preparationId: body.preparationId, type: body.type, reason: error.code || "FISCAL_EXPORT_GENERATION_FAILED" }); throw error; } }));
router.get("/fiscal-exports/:exportId", asyncHandler(async (request, response) => { allow(request, "read"); sendSuccess(response, await getFiscalExport(request.company.id, request.accountantContext.office.id, request.params.exportId)); }));
router.get("/fiscal-exports/:exportId/download", asyncHandler(async (request, response) => { allow(request, "download"); const value = await getFiscalExport(request.company.id, request.accountantContext.office.id, request.params.exportId, true); await audit(request, "downloaded", { exportId: value.id, preparationId: value.preparationId, closingId: value.closingId, type: value.type, hash: value.contentHash, status: value.status }); response.set({ "content-type": "text/plain; charset=utf-8", "content-disposition": `attachment; filename="${value.fileName}"`, "x-content-type-options": "nosniff" }); response.send(value.content); }));

export { router as fiscalExportRouter };
