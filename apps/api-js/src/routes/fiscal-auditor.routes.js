import { Router } from "express";

import {
  auditSpedWithAuditor,
  healSefazRejectionWithAuditor,
  prevalidateXmlWithAuditor,
} from "../services/fiscal-auditor-bridge.service.js";
import {
  askFiscalAiForCompany,
  createFiscalRule,
  deleteFiscalRule,
  executeRadarAlertAction,
  getFiscalAiOverview,
  listFiscalRules,
} from "../services/fiscal-ai-intelligence.service.js";
import { AppError } from "../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../utils/response.js";

export const fiscalAuditorRouter = Router();
export const fiscalAiCompanyRouter = Router({ mergeParams: true });

fiscalAuditorRouter.post(
  "/pre-validate-xml",
  asyncHandler(async (request, response) => {
    const { xml, context } = request.body || {};
    if (typeof xml !== "string" || !xml.trim()) {
      throw new AppError("Campo 'xml' é obrigatório.", "FISCAL_AUDITOR_XML_REQUIRED", 400);
    }
    const bridge = await prevalidateXmlWithAuditor(xml, context || {});
    sendSuccess(response, { data: bridge.ok ? bridge.result : bridge });
  }),
);

fiscalAuditorRouter.post(
  "/heal-rejection",
  asyncHandler(async (request, response) => {
    const { payload, cStat, xMotivo, attempt } = request.body || {};
    if (!cStat) {
      throw new AppError("Campo 'cStat' é obrigatório.", "FISCAL_AUDITOR_CSTAT_REQUIRED", 400);
    }
    const bridge = await healSefazRejectionWithAuditor(payload || {}, String(cStat), xMotivo || "", attempt || 1);
    sendSuccess(response, { data: bridge.ok ? bridge.result : bridge });
  }),
);

fiscalAuditorRouter.post(
  "/audit-sped",
  asyncHandler(async (request, response) => {
    const { content, spedType, autoFix } = request.body || {};
    if (typeof content !== "string" || !content.trim()) {
      throw new AppError("Campo 'content' é obrigatório.", "FISCAL_AUDITOR_SPED_REQUIRED", 400);
    }
    const bridge = await auditSpedWithAuditor(content, {
      spedType: spedType || "SPED_FISCAL",
      autoFix: autoFix !== false,
    });
    sendSuccess(response, { data: bridge.ok ? bridge.result : bridge });
  }),
);

fiscalAiCompanyRouter.get(
  "/overview",
  asyncHandler(async (request, response) => {
    const companyId = request.company?.id || request.params.companyId;
    const overview = await getFiscalAiOverview(companyId);
    sendSuccess(response, { data: overview });
  }),
);

async function handleFiscalAiAsk(request, response) {
  const companyId = request.company?.id || request.params.companyId;
  const body = request.body || {};
  const rawQuestion = body.question ?? body.message ?? body.prompt;
  if (typeof rawQuestion !== "string" || !rawQuestion.trim()) {
    throw new AppError("Campo 'question' é obrigatório.", "FISCAL_AI_QUESTION_REQUIRED", 400);
  }
  const result = await askFiscalAiForCompany(companyId, rawQuestion.trim());
  sendSuccess(response, { data: result });
}

fiscalAiCompanyRouter.post("/ask", asyncHandler(handleFiscalAiAsk));
fiscalAiCompanyRouter.post("/chat", asyncHandler(handleFiscalAiAsk));

fiscalAiCompanyRouter.post(
  "/radar/:alertId/action",
  asyncHandler(async (request, response) => {
    const { companyId, alertId } = request.params;
    const { action } = request.body || {};
    const result = await executeRadarAlertAction(companyId, alertId, action || "RESOLVE");
    sendSuccess(response, { data: result });
  }),
);

fiscalAiCompanyRouter.get(
  "/rules",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const rules = await listFiscalRules(companyId);
    sendSuccess(response, { data: rules });
  }),
);

fiscalAiCompanyRouter.post(
  "/rules",
  asyncHandler(async (request, response) => {
    const { companyId } = request.params;
    const created = await createFiscalRule(companyId, request.body || {});
    sendSuccess(response, { data: created }, 201);
  }),
);

fiscalAiCompanyRouter.delete(
  "/rules/:ruleId",
  asyncHandler(async (request, response) => {
    const { companyId, ruleId } = request.params;
    const deleted = await deleteFiscalRule(companyId, ruleId);
    sendSuccess(response, { data: deleted });
  }),
);
