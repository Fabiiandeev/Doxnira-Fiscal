import { Router } from "express";

import {
  auditSpedWithAuditor,
  healSefazRejectionWithAuditor,
  prevalidateXmlWithAuditor,
} from "../services/fiscal-auditor-bridge.service.js";
import { AppError } from "../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../utils/response.js";

export const fiscalAuditorRouter = Router();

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
