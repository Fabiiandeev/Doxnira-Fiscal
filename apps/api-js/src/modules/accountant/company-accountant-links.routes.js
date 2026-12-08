import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";
import {
  accountantPortalPermissionsSchema,
  mapPortalPermissionsToGranular,
  normalizeAccountantPermissions,
} from "./accountant-permissions.service.js";

const inviteSchema = z.object({
  officeCnpj: z.string().transform((v) => v.replace(/\D/g, "")).refine((v) => v.length === 14, {
    message: "CNPJ do escritório deve conter 14 dígitos.",
  }),
  officeName: z.string().trim().min(2).max(255),
  email: z.string().trim().email().max(180),
  permissions: accountantPortalPermissionsSchema.optional(),
});

const updatePermissionsSchema = z.object({
  permissions: accountantPortalPermissionsSchema,
});

const sendMessageSchema = z.object({
  officeId: z.string().uuid().optional(),
  body: z.string().trim().min(1).max(4000),
});

export const companyAccountantLinksRouter = Router({ mergeParams: true });

companyAccountantLinksRouter.get(
  "/links",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;

    const [links, invitations] = await Promise.all([
      prisma.accountantCompanyLink.findMany({
        where: { companyId },
        include: {
          office: {
            select: {
              id: true,
              name: true,
              cnpj: true,
              crc: true,
              responsibleName: true,
              email: true,
              phone: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.accountantInvitation.findMany({
        where: { companyId },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const formattedLinks = links.map((link) => ({
      id: link.id,
      kind: "LINK",
      companyId: link.companyId,
      officeId: link.officeId,
      status: link.status,
      permissions: normalizeAccountantPermissions(link.permissions),
      linkedAt: link.linkedAt,
      expiresAt: link.expiresAt,
      revokedAt: link.revokedAt,
      office: link.office,
    }));

    const formattedInvitations = invitations.map((inv) => ({
      id: inv.id,
      kind: "INVITATION",
      companyId: inv.companyId,
      officeId: inv.officeId,
      officeName: inv.officeName,
      officeCnpj: inv.officeCnpj,
      email: inv.email,
      token: inv.token,
      status: inv.status,
      permissions: normalizeAccountantPermissions(inv.permissions),
      acceptedAt: inv.acceptedAt,
      revokedAt: inv.revokedAt,
      createdAt: inv.createdAt,
    }));

    sendSuccess(response, {
      links: formattedLinks,
      invitations: formattedInvitations,
    });
  }),
);

companyAccountantLinksRouter.post(
  "/invite",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const payload = inviteSchema.parse(request.body);
    const permissions = normalizeAccountantPermissions(payload.permissions);

    const existingOffice = await prisma.accountantOffice.findUnique({
      where: { cnpj: payload.officeCnpj },
      select: { id: true },
    });

    const token = crypto.randomBytes(24).toString("hex");
    const invitation = await prisma.accountantInvitation.create({
      data: {
        companyId,
        officeId: existingOffice?.id ?? null,
        officeName: payload.officeName,
        officeCnpj: payload.officeCnpj,
        email: payload.email.toLowerCase(),
        token,
        permissions,
        status: "PENDING",
        createdById: request.user.id,
      },
    });

    await writeAudit({
      request,
      action: "accountant.invitation.created",
      companyId,
      entityType: "AccountantInvitation",
      entityId: invitation.id,
      metadata: {
        officeCnpj: payload.officeCnpj,
        officeName: payload.officeName,
        email: payload.email.toLowerCase(),
        permissions,
      },
    });

    sendSuccess(
      response,
      {
        ...invitation,
        permissions,
        acceptEndpoint: `/api/accountant/invitations/${token}/accept`,
      },
      201,
    );
  }),
);

companyAccountantLinksRouter.patch(
  "/links/:linkId/permissions",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const { linkId } = request.params;
    const { permissions: rawPermissions } = updatePermissionsSchema.parse(request.body);
    const permissions = normalizeAccountantPermissions(rawPermissions);
    const granularPermissions = mapPortalPermissionsToGranular(permissions);

    const link = await prisma.accountantCompanyLink.findFirst({
      where: { id: linkId, companyId },
      include: { office: { select: { id: true, name: true, cnpj: true } } },
    });

    if (link) {
      if (link.status === "REVOKED") {
        throw new AppError("Vínculo revogado não pode ter permissões alteradas.", "ACCOUNTANT_LINK_REVOKED", 422);
      }

      const updated = await prisma.$transaction(async (tx) => {
        const updatedLink = await tx.accountantCompanyLink.update({
          where: { id: link.id },
          data: { permissions },
          include: { office: { select: { id: true, name: true, cnpj: true, email: true, crc: true } } },
        });

        const memberships = await tx.accountantMembership.findMany({
          where: { officeId: link.officeId },
          select: { id: true },
        });

        for (const member of memberships) {
          await tx.accountantUserCompanyAccess.updateMany({
            where: { membershipId: member.id, companyId, revokedAt: null },
            data: {
              accessLevel: "READ_ONLY",
              permissions: granularPermissions,
            },
          });
        }

        return updatedLink;
      });

      await writeAudit({
        request,
        action: "accountant.link.permissions_updated",
        companyId,
        entityType: "AccountantCompanyLink",
        entityId: link.id,
        metadata: { officeId: link.officeId, permissions },
      });

      sendSuccess(response, {
        ...updated,
        permissions: normalizeAccountantPermissions(updated.permissions),
      });
      return;
    }

    const invitation = await prisma.accountantInvitation.findFirst({
      where: { id: linkId, companyId },
    });

    if (!invitation) {
      throw new AppError("Vínculo ou convite não encontrado.", "ACCOUNTANT_LINK_NOT_FOUND", 404);
    }
    if (invitation.status !== "PENDING") {
      throw new AppError("Apenas convites pendentes podem ter permissões editadas.", "ACCOUNTANT_INVITATION_NOT_PENDING", 422);
    }

    const updatedInvitation = await prisma.accountantInvitation.update({
      where: { id: invitation.id },
      data: { permissions },
    });

    await writeAudit({
      request,
      action: "accountant.invitation.permissions_updated",
      companyId,
      entityType: "AccountantInvitation",
      entityId: invitation.id,
      metadata: { permissions },
    });

    sendSuccess(response, {
      ...updatedInvitation,
      permissions: normalizeAccountantPermissions(updatedInvitation.permissions),
    });
  }),
);

companyAccountantLinksRouter.post(
  "/links/:linkId/revoke",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const { linkId } = request.params;
    const now = new Date();

    const link = await prisma.accountantCompanyLink.findFirst({
      where: { id: linkId, companyId },
    });

    if (link) {
      const updated = await prisma.$transaction(async (tx) => {
        const revokedLink = await tx.accountantCompanyLink.update({
          where: { id: link.id },
          data: { status: "REVOKED", revokedAt: now },
        });

        const memberships = await tx.accountantMembership.findMany({
          where: { officeId: link.officeId },
          select: { id: true },
        });
        const membershipIds = memberships.map((m) => m.id);
        if (membershipIds.length > 0) {
          await tx.accountantUserCompanyAccess.updateMany({
            where: { companyId, membershipId: { in: membershipIds }, revokedAt: null },
            data: { revokedAt: now },
          });
        }

        return revokedLink;
      });

      await writeAudit({
        request,
        action: "accountant.link.revoked",
        companyId,
        entityType: "AccountantCompanyLink",
        entityId: link.id,
        metadata: { officeId: link.officeId, revokedAt: now.toISOString() },
      });

      sendSuccess(response, { ...updated, revoked: true });
      return;
    }

    const invitation = await prisma.accountantInvitation.findFirst({
      where: { id: linkId, companyId },
    });

    if (!invitation) {
      throw new AppError("Vínculo ou convite não encontrado.", "ACCOUNTANT_LINK_NOT_FOUND", 404);
    }

    const revokedInvitation = await prisma.accountantInvitation.update({
      where: { id: invitation.id },
      data: { status: "REVOKED", revokedAt: now },
    });

    await writeAudit({
      request,
      action: "accountant.invitation.revoked",
      companyId,
      entityType: "AccountantInvitation",
      entityId: invitation.id,
      metadata: { officeCnpj: invitation.officeCnpj, revokedAt: now.toISOString() },
    });

    sendSuccess(response, { ...revokedInvitation, revoked: true });
  }),
);

companyAccountantLinksRouter.get(
  "/messages",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const officeId = typeof request.query.officeId === "string" && request.query.officeId.trim()
      ? request.query.officeId.trim()
      : undefined;

    const messages = await prisma.accountantMessage.findMany({
      where: { companyId, ...(officeId ? { officeId } : {}) },
      include: {
        sender: { select: { id: true, name: true, email: true } },
        office: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 200,
    });

    sendSuccess(response, { data: messages });
  }),
);

companyAccountantLinksRouter.post(
  "/messages",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const payload = sendMessageSchema.parse(request.body);

    let targetOfficeId = payload.officeId;
    if (!targetOfficeId) {
      const activeLink = await prisma.accountantCompanyLink.findFirst({
        where: { companyId, status: "ACTIVE", revokedAt: null },
        orderBy: { linkedAt: "desc" },
        select: { officeId: true },
      });
      if (!activeLink) {
        throw new AppError("Nenhum escritório contábil ativo vinculado para receber a mensagem.", "ACCOUNTANT_OFFICE_NOT_LINKED", 422);
      }
      targetOfficeId = activeLink.officeId;
    }

    const message = await prisma.accountantMessage.create({
      data: {
        companyId,
        officeId: targetOfficeId,
        senderUserId: request.user.id,
        senderRole: "CLIENT",
        body: payload.body,
      },
      include: {
        sender: { select: { id: true, name: true, email: true } },
        office: { select: { id: true, name: true } },
      },
    });

    sendSuccess(response, message, 201);
  }),
);
