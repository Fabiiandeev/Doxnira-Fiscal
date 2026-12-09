import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import { signToken } from "../auth/auth.service.js";
import {
  hasPortalPermission,
  isFinanceWriteMethod,
  mapPortalPermissionsToGranular,
  normalizeAccountantPermissions,
} from "./accountant-permissions.service.js";
import { buildZipBuffer } from "./accountant-zip.service.js";

export const BOLETO_STATUSES = Object.freeze([
  "AGUARDANDO_EMISSAO",
  "EMITIDO",
  "ENVIADO",
  "VENCIDO",
  "PAGO",
  "LIQUIDADO",
  "CANCELADO",
  "REJEITADO",
  "FALHA_INTEGRACAO",
]);

const acceptInvitationSchema = z.object({
  officeName: z.string().trim().min(2).max(255).optional(),
  officeCnpj: z.string().transform((v) => v.replace(/\D/g, "")).refine((v) => v.length === 14, {
    message: "CNPJ do escritório deve conter 14 dígitos.",
  }).optional(),
  crc: z.string().trim().max(40).optional(),
  responsibleName: z.string().trim().min(2).max(180),
  email: z.string().trim().email().max(180),
  password: z.string().min(6).max(128).optional(),
  phone: z.string().trim().max(40).optional(),
});

const checklistUpdateSchema = z.object({
  periodYear: z.coerce.number().int().min(2020).max(2100).optional(),
  periodMonth: z.coerce.number().int().min(1).max(12).optional(),
  spedGenerated: z.boolean().optional(),
  dasChecked: z.boolean().optional(),
  payrollSent: z.boolean().optional(),
  docsReceived: z.boolean().optional(),
  monthClosed: z.boolean().optional(),
});

const sendMessageSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

function toNumber(val) {
  if (val == null) return 0;
  return typeof val === "number" ? val : Number(val);
}

function resolvePeriod(query) {
  const now = new Date();
  const year = Number(query.periodYear) || now.getFullYear();
  const month = Number(query.periodMonth) || (now.getMonth() + 1);
  const safeYear = Math.min(2100, Math.max(2020, Math.trunc(year)));
  const safeMonth = Math.min(12, Math.max(1, Math.trunc(month)));
  const start = new Date(Date.UTC(safeYear, safeMonth - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(safeYear, safeMonth, 0, 23, 59, 59, 999));
  return { periodYear: safeYear, periodMonth: safeMonth, start, end };
}

function extractClientIp(request) {
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim().slice(0, 64);
  }
  return (request.ip || request.socket?.remoteAddress || "").slice(0, 64) || null;
}

// ============================================================================
// 1. PUBLIC / AUTH INVITATION ACCEPTANCE ROUTER
// ============================================================================
export const accountantPublicRouter = Router({ mergeParams: true });

accountantPublicRouter.get(
  "/invitations/:token",
  asyncHandler(async (request, response) => {
    const invitation = await prisma.accountantInvitation.findUnique({
      where: { token: request.params.token },
      include: {
        company: { select: { id: true, legalName: true, tradeName: true, cnpj: true, uf: true, taxRegime: true } },
      },
    });
    if (!invitation) {
      throw new AppError("Convite não encontrado.", "ACCOUNTANT_INVITATION_NOT_FOUND", 404);
    }
    sendSuccess(response, {
      id: invitation.id,
      officeName: invitation.officeName,
      officeCnpj: invitation.officeCnpj,
      email: invitation.email,
      status: invitation.status,
      permissions: normalizeAccountantPermissions(invitation.permissions),
      company: invitation.company,
      createdAt: invitation.createdAt,
      acceptedAt: invitation.acceptedAt,
    });
  }),
);

accountantPublicRouter.post(
  "/invitations/:token/accept",
  asyncHandler(async (request, response) => {
    const payload = acceptInvitationSchema.parse(request.body);
    const invitation = await prisma.accountantInvitation.findUnique({
      where: { token: request.params.token },
      include: {
        company: { select: { id: true, legalName: true, tradeName: true, cnpj: true } },
      },
    });

    if (!invitation) {
      throw new AppError("Convite não encontrado.", "ACCOUNTANT_INVITATION_NOT_FOUND", 404);
    }
    if (invitation.status === "REVOKED") {
      throw new AppError("Este convite foi revogado pela empresa.", "ACCOUNTANT_INVITATION_REVOKED", 410);
    }
    if (invitation.status === "ACCEPTED") {
      throw new AppError("Este convite já foi aceito.", "ACCOUNTANT_INVITATION_ALREADY_ACCEPTED", 409);
    }

    const email = payload.email.toLowerCase();
    const officeCnpj = payload.officeCnpj || invitation.officeCnpj;
    const officeName = payload.officeName || invitation.officeName;
    const permissions = normalizeAccountantPermissions(invitation.permissions);
    const granularPermissions = mapPortalPermissionsToGranular(permissions);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      let user = await tx.user.findUnique({ where: { email } });
      if (!user) {
        if (!payload.password) {
          throw new AppError("Senha é obrigatória para criar a conta do contador.", "PASSWORD_REQUIRED", 422);
        }
        const passwordHash = await bcrypt.hash(payload.password, 12);
        user = await tx.user.create({
          data: {
            name: payload.responsibleName,
            email,
            passwordHash,
            role: "OPERATOR",
          },
        });
      }

      const office = await tx.accountantOffice.upsert({
        where: { cnpj: officeCnpj },
        create: {
          name: officeName,
          cnpj: officeCnpj,
          crc: payload.crc ?? null,
          responsibleName: payload.responsibleName,
          email,
          phone: payload.phone ?? null,
        },
        update: {
          name: officeName,
          crc: payload.crc ?? undefined,
          responsibleName: payload.responsibleName,
          email,
          phone: payload.phone ?? undefined,
        },
      });

      const membership = await tx.accountantMembership.upsert({
        where: { officeId_userId: { officeId: office.id, userId: user.id } },
        create: {
          officeId: office.id,
          userId: user.id,
          role: "OWNER",
          status: "ACTIVE",
        },
        update: {
          status: "ACTIVE",
        },
      });

      const link = await tx.accountantCompanyLink.upsert({
        where: { officeId_companyId: { officeId: office.id, companyId: invitation.companyId } },
        create: {
          officeId: office.id,
          companyId: invitation.companyId,
          status: "ACTIVE",
          permissions,
          linkedAt: now,
          revokedAt: null,
        },
        update: {
          status: "ACTIVE",
          permissions,
          revokedAt: null,
          linkedAt: now,
        },
      });

      await tx.accountantUserCompanyAccess.upsert({
        where: { membershipId_companyId: { membershipId: membership.id, companyId: invitation.companyId } },
        create: {
          membershipId: membership.id,
          companyId: invitation.companyId,
          accessLevel: "READ_ONLY",
          permissions: granularPermissions,
          revokedAt: null,
        },
        update: {
          accessLevel: "READ_ONLY",
          permissions: granularPermissions,
          revokedAt: null,
        },
      });

      const updatedInvitation = await tx.accountantInvitation.update({
        where: { id: invitation.id },
        data: {
          status: "ACCEPTED",
          officeId: office.id,
          acceptedAt: now,
        },
      });

      return { user, office, link, invitation: updatedInvitation };
    });

    const token = signToken(result.user);
    sendSuccess(
      response,
      {
        invitation: {
          id: result.invitation.id,
          status: result.invitation.status,
          acceptedAt: result.invitation.acceptedAt,
        },
        office: result.office,
        link: {
          id: result.link.id,
          status: result.link.status,
          permissions,
          companyId: result.link.companyId,
        },
        user: {
          id: result.user.id,
          name: result.user.name,
          email: result.user.email,
          role: result.user.role,
        },
        token,
      },
      200,
    );
  }),
);

// ============================================================================
// 2. ACCOUNTANT OFFICE DASHBOARD ROUTER (/api/accountant/dashboard)
// ============================================================================
export const accountantPortalRouter = Router({ mergeParams: true });

accountantPortalRouter.get(
  "/dashboard",
  asyncHandler(async (request, response) => {
    const { periodYear, periodMonth, start, end } = resolvePeriod(request.query);
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 86400000);

    const memberships = await prisma.accountantMembership.findMany({
      where: { userId: request.user.id, status: "ACTIVE" },
      include: {
        office: {
          select: { id: true, name: true, cnpj: true, crc: true, responsibleName: true, email: true, phone: true },
        },
        companyAccesses: {
          where: { revokedAt: null, company: { status: { not: "deleted" } } },
          select: {
            companyId: true,
            accessLevel: true,
            permissions: true,
          },
        },
      },
    });

    const officeIds = memberships.map((m) => m.officeId);
    const activeLinks = officeIds.length > 0
      ? await prisma.accountantCompanyLink.findMany({
          where: {
            officeId: { in: officeIds },
            status: "ACTIVE",
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            company: { status: { not: "deleted" } },
          },
          include: {
            office: { select: { id: true, name: true, cnpj: true } },
            company: {
              select: {
                id: true,
                legalName: true,
                tradeName: true,
                cnpj: true,
                uf: true,
                city: true,
                taxRegime: true,
                status: true,
                lastSyncAt: true,
                taxSettings: { select: { taxRegime: true } },
                certificates: {
                  orderBy: { validUntil: "desc" },
                  take: 1,
                  select: { id: true, validUntil: true, status: true, issuer: true },
                },
              },
            },
          },
        })
      : [];

    const accessMap = new Map();
    for (const m of memberships) {
      for (const acc of m.companyAccesses) {
        accessMap.set(`${m.officeId}:${acc.companyId}`, acc);
      }
    }

    const authorizedLinks = activeLinks.filter((link) => accessMap.has(`${link.officeId}:${link.companyId}`));
    const companyIds = Array.from(new Set(authorizedLinks.map((l) => l.companyId)));

    const [docsCounts, rejectedCounts, openAlerts, checklists, recentDownloads] = companyIds.length > 0
      ? await Promise.all([
          prisma.fiscalDocument.groupBy({
            by: ["companyId"],
            where: {
              companyId: { in: companyIds },
              emissionDate: { gte: start, lte: end },
            },
            _count: { _all: true },
          }),
          prisma.fiscalDocument.groupBy({
            by: ["companyId"],
            where: {
              companyId: { in: companyIds },
              emissionDate: { gte: start, lte: end },
              OR: [
                { status: { in: ["REJECTED", "DENIED", "REJEITADA"] } },
                { isCancelled: true },
              ],
            },
            _count: { _all: true },
          }),
          prisma.alert.findMany({
            where: { companyId: { in: companyIds }, status: "open" },
            select: { id: true, companyId: true, type: true, severity: true, title: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 100,
          }),
          prisma.accountantMonthlyChecklist.findMany({
            where: { companyId: { in: companyIds }, periodYear, periodMonth },
          }),
          prisma.accountantDownloadLog.findMany({
            where: { officeId: { in: officeIds } },
            orderBy: { createdAt: "desc" },
            take: 20,
            include: {
              company: { select: { id: true, legalName: true, tradeName: true } },
            },
          }),
        ])
      : [[], [], [], [], []];

    const docsByCompany = new Map(docsCounts.map((row) => [row.companyId, row._count._all]));
    const rejectedByCompany = new Map(rejectedCounts.map((row) => [row.companyId, row._count._all]));
    const checklistByCompany = new Map(checklists.map((c) => [c.companyId, c]));
    const alertsByCompany = new Map();
    for (const alert of openAlerts) {
      const list = alertsByCompany.get(alert.companyId) || [];
      list.push(alert);
      alertsByCompany.set(alert.companyId, list);
    }

    const alerts = [];
    let totalMonthlyDocuments = 0;
    let activeCompanies = 0;
    let noMovementCompanies = 0;

    const companies = authorizedLinks.map((link) => {
      const c = link.company;
      const access = accessMap.get(`${link.officeId}:${link.companyId}`);
      const permissions = normalizeAccountantPermissions(
        Object.keys(link.permissions || {}).length > 0 ? link.permissions : access?.permissions,
      );
      const monthlyDocsCount = docsByCompany.get(c.id) || 0;
      const rejectedDocsCount = rejectedByCompany.get(c.id) || 0;
      const companyAlerts = alertsByCompany.get(c.id) || [];
      const checklist = checklistByCompany.get(c.id) || null;
      const cert = c.certificates[0] || null;

      totalMonthlyDocuments += monthlyDocsCount;
      if (monthlyDocsCount > 0) activeCompanies += 1;
      else noMovementCompanies += 1;

      const companyDisplayName = c.tradeName || c.legalName;

      if (monthlyDocsCount === 0) {
        alerts.push({
          type: "NO_MOVEMENT",
          severity: "medium",
          companyId: c.id,
          companyName: companyDisplayName,
          message: `Sem movimento fiscal em ${String(periodMonth).padStart(2, "0")}/${periodYear}.`,
        });
      }
      if (rejectedDocsCount > 0) {
        alerts.push({
          type: "REJECTED_DOCUMENTS",
          severity: "high",
          companyId: c.id,
          companyName: companyDisplayName,
          message: `${rejectedDocsCount} nota(s) rejeitada(s)/cancelada(s) no período.`,
        });
      }
      let certificateStatus = "MISSING";
      if (cert?.validUntil) {
        if (cert.validUntil < now) {
          certificateStatus = "EXPIRED";
          alerts.push({
            type: "CERTIFICATE_EXPIRED",
            severity: "critical",
            companyId: c.id,
            companyName: companyDisplayName,
            message: "Certificado digital A1 vencido.",
          });
        } else if (cert.validUntil <= in30Days) {
          certificateStatus = "EXPIRING_SOON";
          const days = Math.max(0, Math.ceil((cert.validUntil.getTime() - now.getTime()) / 86400000));
          alerts.push({
            type: "CERTIFICATE_EXPIRING",
            severity: "high",
            companyId: c.id,
            companyName: companyDisplayName,
            message: `Certificado digital vence em ${days} dia(s).`,
          });
        } else {
          certificateStatus = "VALID";
        }
      }

      if (companyAlerts.length > 0) {
        alerts.push({
          type: "OPEN_ALERTS",
          severity: companyAlerts.some((a) => a.severity === "critical") ? "critical" : "medium",
          companyId: c.id,
          companyName: companyDisplayName,
          message: `${companyAlerts.length} pendência(s) aberta(s): ${companyAlerts[0].title}`,
        });
      }

      return {
        linkId: link.id,
        office: link.office,
        company: {
          id: c.id,
          legalName: c.legalName,
          tradeName: c.tradeName,
          cnpj: c.cnpj,
          uf: c.uf,
          city: c.city,
          taxRegime: c.taxRegime || c.taxSettings?.taxRegime || "NAO_INFORMADO",
          status: c.status,
          lastSyncAt: c.lastSyncAt,
        },
        movementStatus: monthlyDocsCount > 0 ? "ACTIVE" : "NO_MOVEMENT",
        monthlyDocsCount,
        rejectedDocsCount,
        openAlertsCount: companyAlerts.length,
        certificateStatus,
        certificateValidUntil: cert?.validUntil ?? null,
        permissions,
        checklist: checklist
          ? {
              spedGenerated: checklist.spedGenerated,
              dasChecked: checklist.dasChecked,
              payrollSent: checklist.payrollSent,
              docsReceived: checklist.docsReceived,
              monthClosed: checklist.monthClosed,
              updatedAt: checklist.updatedAt,
            }
          : {
              spedGenerated: false,
              dasChecked: false,
              payrollSent: false,
              docsReceived: false,
              monthClosed: false,
              updatedAt: null,
            },
      };
    });

    sendSuccess(response, {
      period: { periodYear, periodMonth },
      offices: memberships.map((m) => m.office),
      kpis: {
        totalCompanies: companies.length,
        activeCompanies,
        noMovementCompanies,
        monthlyDocuments: totalMonthlyDocuments,
        alertsCount: alerts.length,
        closedMonthsCount: companies.filter((c) => c.checklist.monthClosed).length,
      },
      alerts,
      recentDownloads: recentDownloads.map((log) => ({
        id: log.id,
        companyId: log.companyId,
        companyName: log.company?.tradeName || log.company?.legalName || "",
        userName: log.userName,
        resourceType: log.resourceType,
        fileName: log.fileName,
        ipAddress: log.ipAddress,
        createdAt: log.createdAt,
      })),
      companies,
    });
  }),
);

// ============================================================================
// 3. ACCOUNTANT COMPANY PORTAL ROUTER (/api/accountant/companies/:companyId/...)
// ============================================================================
export const accountantCompanyPortalRouter = Router({ mergeParams: true });

// 3.1 Batch XML ZIP Download
accountantCompanyPortalRouter.get(
  "/fiscal-documents/download-zip",
  asyncHandler(async (request, response) => {
    if (!hasPortalPermission(request.accountantContext, "downloadXml")) {
      throw new AppError("Permissão para download de XML não concedida pela empresa.", "ACCOUNTANT_DOWNLOAD_XML_FORBIDDEN", 403);
    }

    const { periodYear, periodMonth, start, end } = resolvePeriod(request.query);
    const startDate = request.query.startDate ? new Date(String(request.query.startDate)) : start;
    const endDate = request.query.endDate ? new Date(String(request.query.endDate)) : end;

    const docs = await prisma.fiscalDocument.findMany({
      where: {
        companyId: request.company.id,
        emissionDate: { gte: startDate, lte: endDate },
      },
      select: {
        id: true,
        documentType: true,
        invoiceNumber: true,
        series: true,
        accessKey: true,
        emissionDate: true,
        status: true,
        totalAmount: true,
        rawXml: true,
      },
      orderBy: { emissionDate: "asc" },
      take: 1000,
    });

    const entries = [];
    let xmlCount = 0;

    for (const doc of docs) {
      if (doc.rawXml && doc.rawXml.trim().length > 0) {
        const keyPart = doc.accessKey || `${doc.documentType || "DOC"}-${doc.invoiceNumber || doc.id}`;
        entries.push({
          name: `xml/${keyPart}.xml`,
          content: doc.rawXml,
          date: doc.emissionDate || new Date(),
        });
        xmlCount += 1;
      }
    }

    const manifest = {
      companyId: request.company.id,
      companyCnpj: request.company.cnpj,
      companyName: request.company.tradeName || request.company.legalName,
      periodYear,
      periodMonth,
      exportedAt: new Date().toISOString(),
      totalDocumentsInPeriod: docs.length,
      xmlFilesIncluded: xmlCount,
      documents: docs.map((d) => ({
        id: d.id,
        documentType: d.documentType,
        invoiceNumber: d.invoiceNumber,
        series: d.series,
        accessKey: d.accessKey,
        status: d.status,
        totalAmount: toNumber(d.totalAmount),
        hasXml: Boolean(d.rawXml && d.rawXml.trim().length > 0),
      })),
    };

    entries.push({
      name: "manifesto-periodo.json",
      content: JSON.stringify(manifest, null, 2),
      date: new Date(),
    });

    const zipBuffer = buildZipBuffer(entries);
    const fileName = `xmls-${request.company.cnpj}-${periodYear}-${String(periodMonth).padStart(2, "0")}.zip`;

    await prisma.accountantDownloadLog.create({
      data: {
        companyId: request.company.id,
        officeId: request.accountantContext.office.id,
        userId: request.user.id,
        userName: request.user.name || request.user.email || "Contador",
        resourceType: "FISCAL_XML_BATCH_ZIP",
        fileName,
        ipAddress: extractClientIp(request),
      },
    });

    await writeAudit({
      request,
      action: "accountant.fiscal_documents.download_zip",
      companyId: request.company.id,
      entityType: "Company",
      entityId: request.company.id,
      metadata: {
        officeId: request.accountantContext.office.id,
        periodYear,
        periodMonth,
        xmlCount,
        fileName,
        bytes: zipBuffer.length,
      },
    });

    response.setHeader("Content-Type", "application/zip");
    response.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    response.setHeader("Content-Length", String(zipBuffer.length));
    response.status(200).send(zipBuffer);
  }),
);

// 3.2 Finance Read-Only (strictly GET only + requires viewFinance permission)
accountantCompanyPortalRouter.all(
  "/finance-readonly",
  asyncHandler(async (request, response, next) => {
    if (isFinanceWriteMethod(request.method)) {
      throw new AppError(
        "O módulo financeiro do Portal do Contador é estritamente somente leitura.",
        "ACCOUNTANT_FINANCE_READONLY",
        403,
      );
    }
    return next();
  }),
);

accountantCompanyPortalRouter.get(
  "/finance-readonly",
  asyncHandler(async (request, response) => {
    if (!hasPortalPermission(request.accountantContext, "viewFinance")) {
      throw new AppError(
        "Acesso ao módulo financeiro (somente leitura) não está habilitado para este vínculo.",
        "ACCOUNTANT_FINANCE_FORBIDDEN",
        403,
      );
    }

    const { periodYear, periodMonth, start, end } = resolvePeriod(request.query);
    const companyId = request.company.id;

    const [receivables, boletos, payables, fiscalDocs] = await Promise.all([
      prisma.receivable.findMany({
        where: { companyId },
        include: { boleto: true },
        orderBy: { dueDate: "desc" },
        take: 200,
      }),
      prisma.boleto.findMany({
        where: { companyId },
        orderBy: { dueDate: "desc" },
        take: 200,
      }),
      prisma.payable.findMany({
        where: { companyId },
        include: {
          supplier: {
            select: { id: true, razaoSocial: true, nomeFantasia: true, nome: true, cnpj: true },
          },
        },
        orderBy: { dueDate: "desc" },
        take: 200,
      }),
      prisma.fiscalDocument.findMany({
        where: {
          companyId,
          isCancelled: false,
          emissionDate: { gte: start, lte: end },
        },
        select: {
          operationDirection: true,
          totalAmount: true,
          icmsAmount: true,
          ipiAmount: true,
          pisAmount: true,
          cofinsAmount: true,
          taxAmount: true,
        },
      }),
    ]);

    const boletoStatusCounts = {};
    for (const status of BOLETO_STATUSES) {
      boletoStatusCounts[status] = { count: 0, totalAmount: 0 };
    }
    for (const b of boletos) {
      const key = BOLETO_STATUSES.includes(b.status) ? b.status : "AGUARDANDO_EMISSAO";
      boletoStatusCounts[key].count += 1;
      boletoStatusCounts[key].totalAmount += toNumber(b.amount);
    }

    const now = new Date();
    let totalReceived = 0;
    let totalOpen = 0;
    let totalOverdue = 0;
    for (const rec of receivables) {
      const amt = toNumber(rec.amount);
      const paid = toNumber(rec.paidAmount);
      if (rec.status === "PAID" || rec.status === "SETTLED" || rec.status === "LIQUIDADO" || rec.status === "PAGO") {
        totalReceived += paid > 0 ? paid : amt;
      } else if (rec.status === "PARTIAL") {
        totalReceived += paid;
        const rem = Math.max(0, amt - paid);
        totalOpen += rem;
        if (rec.dueDate && rec.dueDate < now) {
          totalOverdue += rem;
        }
      } else if (rec.status !== "CANCELED" && rec.status !== "CANCELADO") {
        totalOpen += amt;
        if (rec.dueDate && rec.dueDate < now) {
          totalOverdue += amt;
        }
      }
    }

    let totalPayablesPaid = 0;
    let totalPayablesOpen = 0;
    const payablesByCategory = {};
    for (const pay of payables) {
      const amt = toNumber(pay.amount);
      const statusUpper = String(pay.status).toUpperCase();
      if (statusUpper === "PAID") {
        totalPayablesPaid += amt;
      } else if (statusUpper !== "CANCELED") {
        totalPayablesOpen += amt;
      }
      if (statusUpper !== "CANCELED") {
        const cat = pay.category || "Outros";
        payablesByCategory[cat] = (payablesByCategory[cat] || 0) + amt;
      }
    }

    let grossRevenue = 0;
    let taxDeductions = 0;
    for (const doc of fiscalDocs) {
      if (doc.operationDirection === "OUTBOUND" || doc.operationDirection === "SAIDA") {
        grossRevenue += toNumber(doc.totalAmount);
        const docTaxes =
          toNumber(doc.icmsAmount) +
          toNumber(doc.ipiAmount) +
          toNumber(doc.pisAmount) +
          toNumber(doc.cofinsAmount);
        taxDeductions += docTaxes > 0 ? docTaxes : toNumber(doc.taxAmount);
      }
    }
    if (grossRevenue === 0 && (totalReceived > 0 || totalOpen > 0)) {
      grossRevenue = totalReceived + totalOpen;
    }
    const netRevenue = Math.max(0, grossRevenue - taxDeductions);
    const operatingExpenses = totalPayablesPaid + totalPayablesOpen;
    const operatingResult = netRevenue - operatingExpenses;

    sendSuccess(response, {
      readOnly: true,
      period: { periodYear, periodMonth },
      receivables: receivables.map((r) => {
        const amount = toNumber(r.amount);
        const paidAmount = toNumber(r.paidAmount);
        return {
          id: r.id,
          clientName: r.clientName,
          description: r.description,
          amount,
          paidAmount,
          remainingAmount: r.status === "SETTLED" || r.status === "CANCELED" ? 0 : Math.max(0, amount - paidAmount),
          dueDate: r.dueDate,
          status: r.status,
          source: r.source,
          nfeDocumentId: r.nfeDocumentId,
          nfeNumber: r.nfeNumber,
          nfeKey: r.nfeKey,
          cteEntryId: r.cteEntryId,
          cteNumber: r.cteNumber,
          cteKey: r.cteKey,
          settledAt: r.settledAt,
          settlementMethod: r.settlementMethod,
          settledViaWebhook: Boolean(r.settledViaWebhook),
          boletoId: r.boletoId,
          boleto: r.boleto
            ? {
                id: r.boleto.id,
                status: r.boleto.status,
                amount: toNumber(r.boleto.amount),
                dueDate: r.boleto.dueDate,
                digitableLine: r.boleto.digitableLine,
                paidAt: r.boleto.paidAt,
                paidAmount: r.boleto.paidAmount != null ? toNumber(r.boleto.paidAmount) : null,
              }
            : null,
        };
      }),
      payables: payables.map((p) => ({
        id: p.id,
        cteEntryId: p.cteEntryId,
        cteNumber: p.cteNumber,
        cteKey: p.cteKey,
        nfeEntryId: p.nfeEntryId,
        supplierId: p.supplierId,
        supplierName: p.supplierName || p.supplier?.razaoSocial || p.supplier?.nomeFantasia || p.supplier?.nome || null,
        supplierCnpj: p.supplierCnpj || p.supplier?.cnpj || null,
        description: p.description,
        category: p.category,
        costCenter: p.costCenter,
        status: p.status,
        source: p.source,
        amount: toNumber(p.amount),
        dueDate: p.dueDate,
        paidAt: p.paidAt,
        paymentMethod: p.paymentMethod,
      })),
      boletos: boletos.map((b) => ({
        id: b.id,
        clientName: b.clientName,
        clientDocument: b.clientDocument,
        nfeNumber: b.nfeNumber,
        cteEntryId: b.cteEntryId,
        cteNumber: b.cteNumber,
        amount: toNumber(b.amount),
        dueDate: b.dueDate,
        status: b.status,
        paidAt: b.paidAt,
        paidAmount: b.paidAmount != null ? toNumber(b.paidAmount) : null,
        installmentNumber: b.installmentNumber,
        totalInstallments: b.totalInstallments,
      })),
      boletoStatusSummary: boletoStatusCounts,
      cashFlow: {
        totalReceived,
        totalOpen,
        totalOverdue,
        totalPayablesPaid,
        totalPayablesOpen,
        netCashBalance: totalReceived - totalPayablesPaid,
        projectedBalance: (totalReceived + totalOpen) - (totalPayablesPaid + totalPayablesOpen),
      },
      dre: {
        grossRevenue,
        taxDeductions,
        netRevenue,
        operatingExpenses,
        operatingResult,
        expensesByCategory: payablesByCategory,
        profitMarginPercent: netRevenue > 0 ? Math.round(((operatingResult / netRevenue) * 100) * 100) / 100 : 0,
      },
    });
  }),
);

// 3.3 Tax Summary & Guides (Aba 2 - Apuração e Guias)
accountantCompanyPortalRouter.get(
  "/tax-summary",
  asyncHandler(async (request, response) => {
    const { periodYear, periodMonth, start, end } = resolvePeriod(request.query);
    const companyId = request.company.id;

    const [docs, closings, companyInfo] = await Promise.all([
      prisma.fiscalDocument.findMany({
        where: {
          companyId,
          isCancelled: false,
          emissionDate: { gte: start, lte: end },
        },
        select: {
          operationDirection: true,
          totalAmount: true,
          icmsAmount: true,
          icmsStAmount: true,
          ipiAmount: true,
          pisAmount: true,
          cofinsAmount: true,
          fcpAmount: true,
          taxAmount: true,
        },
      }),
      prisma.monthlyTaxClosing.findMany({
        where: { companyId, periodYear, periodMonth },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.company.findUnique({
        where: { id: companyId },
        select: { taxRegime: true, taxSettings: { select: { taxRegime: true } } },
      }),
    ]);

    let outboundTotal = 0;
    let inboundTotal = 0;
    let icms = 0;
    let icmsSt = 0;
    let ipi = 0;
    let pis = 0;
    let cofins = 0;
    let fcp = 0;

    for (const d of docs) {
      const amt = toNumber(d.totalAmount);
      if (d.operationDirection === "INBOUND" || d.operationDirection === "ENTRADA") {
        inboundTotal += amt;
      } else {
        outboundTotal += amt;
      }
      icms += toNumber(d.icmsAmount);
      icmsSt += toNumber(d.icmsStAmount);
      ipi += toNumber(d.ipiAmount);
      pis += toNumber(d.pisAmount);
      cofins += toNumber(d.cofinsAmount);
      fcp += toNumber(d.fcpAmount);
    }

    const taxRegime = companyInfo?.taxRegime || companyInfo?.taxSettings?.taxRegime || "SIMPLES_NACIONAL";
    const totalTaxes = icms + icmsSt + ipi + pis + cofins + fcp;
    const nextMonthDueDate = new Date(Date.UTC(periodYear, periodMonth, 20)).toISOString().slice(0, 10);

    const guides = [
      {
        code: "DAS",
        name: "DAS — Simples Nacional",
        dueDate: nextMonthDueDate,
        estimatedAmount: taxRegime.toUpperCase().includes("SIMPLES") ? Number((outboundTotal * 0.06).toFixed(2)) : 0,
        status: outboundTotal > 0 ? "PENDENTE" : "SEM_MOVIMENTO",
      },
      {
        code: "ICMS",
        name: "Guia Estadual ICMS / DARE",
        dueDate: nextMonthDueDate,
        estimatedAmount: Number((icms + icmsSt + fcp).toFixed(2)),
        status: icms + icmsSt + fcp > 0 ? "PENDENTE" : "SEM_MOVIMENTO",
      },
      {
        code: "PIS_COFINS",
        name: "DARF PIS / COFINS",
        dueDate: new Date(Date.UTC(periodYear, periodMonth, 25)).toISOString().slice(0, 10),
        estimatedAmount: Number((pis + cofins).toFixed(2)),
        status: pis + cofins > 0 ? "PENDENTE" : "SEM_MOVIMENTO",
      },
      {
        code: "IPI",
        name: "DARF IPI",
        dueDate: new Date(Date.UTC(periodYear, periodMonth, 25)).toISOString().slice(0, 10),
        estimatedAmount: Number(ipi.toFixed(2)),
        status: ipi > 0 ? "PENDENTE" : "SEM_MOVIMENTO",
      },
    ];

    sendSuccess(response, {
      period: { periodYear, periodMonth },
      taxRegime,
      documentsCount: docs.length,
      totals: {
        outboundTotal,
        inboundTotal,
        icms,
        icmsSt,
        ipi,
        pis,
        cofins,
        fcp,
        totalTaxes,
      },
      guides,
      closings,
    });
  }),
);

// 3.4 Monthly Checklist (Aba 3 - SPED e Obrigações)
accountantCompanyPortalRouter.get(
  "/checklist",
  asyncHandler(async (request, response) => {
    const { periodYear, periodMonth } = resolvePeriod(request.query);
    const checklist = await prisma.accountantMonthlyChecklist.findUnique({
      where: {
        companyId_periodYear_periodMonth: {
          companyId: request.company.id,
          periodYear,
          periodMonth,
        },
      },
      include: {
        updatedBy: { select: { id: true, name: true, email: true } },
      },
    });

    sendSuccess(response, checklist || {
      id: null,
      companyId: request.company.id,
      periodYear,
      periodMonth,
      spedGenerated: false,
      dasChecked: false,
      payrollSent: false,
      docsReceived: false,
      monthClosed: false,
      updatedBy: null,
      updatedAt: null,
    });
  }),
);

accountantCompanyPortalRouter.put(
  "/checklist",
  asyncHandler(async (request, response) => {
    const payload = checklistUpdateSchema.parse(request.body || {});
    const { periodYear, periodMonth } = resolvePeriod({
      periodYear: payload.periodYear ?? request.query.periodYear,
      periodMonth: payload.periodMonth ?? request.query.periodMonth,
    });

    const updateData = {
      updatedById: request.user.id,
      ...(typeof payload.spedGenerated === "boolean" ? { spedGenerated: payload.spedGenerated } : {}),
      ...(typeof payload.dasChecked === "boolean" ? { dasChecked: payload.dasChecked } : {}),
      ...(typeof payload.payrollSent === "boolean" ? { payrollSent: payload.payrollSent } : {}),
      ...(typeof payload.docsReceived === "boolean" ? { docsReceived: payload.docsReceived } : {}),
      ...(typeof payload.monthClosed === "boolean" ? { monthClosed: payload.monthClosed } : {}),
    };

    const checklist = await prisma.accountantMonthlyChecklist.upsert({
      where: {
        companyId_periodYear_periodMonth: {
          companyId: request.company.id,
          periodYear,
          periodMonth,
        },
      },
      create: {
        companyId: request.company.id,
        periodYear,
        periodMonth,
        spedGenerated: payload.spedGenerated ?? false,
        dasChecked: payload.dasChecked ?? false,
        payrollSent: payload.payrollSent ?? false,
        docsReceived: payload.docsReceived ?? false,
        monthClosed: payload.monthClosed ?? false,
        updatedById: request.user.id,
      },
      update: updateData,
      include: {
        updatedBy: { select: { id: true, name: true, email: true } },
      },
    });

    await writeAudit({
      request,
      action: "accountant.checklist.updated",
      companyId: request.company.id,
      entityType: "AccountantMonthlyChecklist",
      entityId: checklist.id,
      metadata: {
        officeId: request.accountantContext.office.id,
        periodYear,
        periodMonth,
        ...updateData,
      },
    });

    sendSuccess(response, checklist);
  }),
);

// 3.5 Documents Overview (Aba 5 - Certificado sem senha + solicitações)
accountantCompanyPortalRouter.get(
  "/documents-overview",
  asyncHandler(async (request, response) => {
    if (!hasPortalPermission(request.accountantContext, "viewDocuments")) {
      throw new AppError("Permissão para documentos não concedida pela empresa.", "ACCOUNTANT_DOCUMENTS_FORBIDDEN", 403);
    }

    const companyId = request.company.id;
    const now = new Date();

    const [certificates, requests] = await Promise.all([
      prisma.digitalCertificate.findMany({
        where: { companyId },
        orderBy: { validUntil: "desc" },
        select: {
          id: true,
          serialNumber: true,
          subject: true,
          issuer: true,
          validFrom: true,
          validUntil: true,
          holderCnpj: true,
          validatedAt: true,
          status: true,
          createdAt: true,
          // NUNCA retornar encryptedPassword ou encryptedFile
        },
      }),
      prisma.accountantDocumentRequest.findMany({
        where: { companyId, officeId: request.accountantContext.office.id },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    const safeCertificates = certificates.map((cert) => {
      const daysRemaining = cert.validUntil
        ? Math.ceil((cert.validUntil.getTime() - now.getTime()) / 86400000)
        : null;
      return {
        ...cert,
        daysRemaining,
        isExpired: daysRemaining != null ? daysRemaining < 0 : false,
        isExpiringSoon: daysRemaining != null ? daysRemaining >= 0 && daysRemaining <= 30 : false,
      };
    });

    sendSuccess(response, {
      certificates: safeCertificates,
      requests,
    });
  }),
);

// 3.6 Internal Messages (Aba 6 - Comunicação)
accountantCompanyPortalRouter.get(
  "/messages",
  asyncHandler(async (request, response) => {
    const messages = await prisma.accountantMessage.findMany({
      where: {
        companyId: request.company.id,
        officeId: request.accountantContext.office.id,
      },
      include: {
        sender: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 200,
    });

    sendSuccess(response, { data: messages });
  }),
);

accountantCompanyPortalRouter.post(
  "/messages",
  asyncHandler(async (request, response) => {
    const payload = sendMessageSchema.parse(request.body);
    const message = await prisma.accountantMessage.create({
      data: {
        companyId: request.company.id,
        officeId: request.accountantContext.office.id,
        senderUserId: request.user.id,
        senderRole: "ACCOUNTANT",
        body: payload.body,
      },
      include: {
        sender: { select: { id: true, name: true, email: true } },
      },
    });

    sendSuccess(response, message, 201);
  }),
);

// 3.7 Download Logs (Aba 6 - Histórico de downloads)
accountantCompanyPortalRouter.get(
  "/download-logs",
  asyncHandler(async (request, response) => {
    const logs = await prisma.accountantDownloadLog.findMany({
      where: {
        companyId: request.company.id,
        officeId: request.accountantContext.office.id,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    sendSuccess(response, { data: logs });
  }),
);

// 3.8 SPED Imports & Corrected Files (Aba 3 - SPED e Obrigações)
accountantCompanyPortalRouter.get(
  "/sped-imports",
  asyncHandler(async (request, response) => {
    const sessions = await prisma.spedImportSession.findMany({
      where: { companyId: request.company.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        companyId: true,
        fileName: true,
        spedType: true,
        periodLabel: true,
        cnpj: true,
        totalLines: true,
        cteCount: true,
        divergencesJson: true,
        correctionLogsJson: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        correctedContent: true,
      },
    });

    sendSuccess(response, {
      data: sessions.map((s) => {
        const divs = Array.isArray(s.divergencesJson) ? s.divergencesJson : [];
        const logs = Array.isArray(s.correctionLogsJson) ? s.correctionLogsJson : [];
        return {
          id: s.id,
          companyId: s.companyId,
          fileName: s.fileName,
          spedType: s.spedType,
          periodLabel: s.periodLabel,
          cnpj: s.cnpj,
          totalLines: s.totalLines,
          cteCount: s.cteCount,
          status: s.status,
          hasCorrectedContent: Boolean(s.correctedContent),
          openDivergencesCount: divs.filter((d) => !d.resolved && d.type !== "MATCH").length,
          correctionsCount: logs.length,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        };
      }),
    });
  }),
);

accountantCompanyPortalRouter.get(
  "/sped-imports/:importId/download",
  asyncHandler(async (request, response) => {
    const session = await prisma.spedImportSession.findFirst({
      where: { id: request.params.importId, companyId: request.company.id },
    });
    if (!session) {
      throw new AppError("Arquivo SPED importado não encontrado.", "SPED_IMPORT_NOT_FOUND", 404);
    }

    const content = session.correctedContent || session.originalContent;
    const baseName = session.fileName.replace(/\.txt$/i, "");
    const fileName = session.correctedContent ? `${baseName}-corrigido.txt` : session.fileName;

    await prisma.accountantDownloadLog.create({
      data: {
        companyId: request.company.id,
        officeId: request.accountantContext.office.id,
        userId: request.user.id,
        userName: request.user.name || request.user.email || "Contador",
        resourceType: "SPED_CORRECTED_TXT",
        fileName,
        ipAddress: extractClientIp(request),
      },
    });

    if (String(request.query.format || "").toLowerCase() === "json") {
      sendSuccess(response, { id: session.id, fileName, content });
      return;
    }

    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    response.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    response.status(200).send(content);
  }),
);
