import crypto from "node:crypto";

import bcrypt from "bcryptjs";
import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { asyncHandler, sendSuccess } from "../../utils/response.js";
import { writeAudit } from "../audit/audit.service.js";

export const usersRouter = Router({ mergeParams: true });

export const VALID_ROLES = ["OWNER", "ADMIN", "CONTADOR", "OPERADOR", "VENDEDOR"];

export const ROLE_PERMISSIONS = {
  OWNER: {
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: true,
    canDownloadZip: true,
    canPayFinance: true,
    canEmitFiscal: true,
    canManageUsers: true,
  },
  ADMIN: {
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: true,
    canDownloadZip: true,
    canPayFinance: true,
    canEmitFiscal: true,
    canManageUsers: true,
  },
  CONTADOR: {
    canView: true,
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canDownloadZip: true,
    canPayFinance: false,
    canEmitFiscal: false,
    canManageUsers: false,
  },
  OPERADOR: {
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: false,
    canDownloadZip: true,
    canPayFinance: false,
    canEmitFiscal: true,
    canManageUsers: false,
  },
  VENDEDOR: {
    canView: true,
    canCreate: true,
    canEdit: true,
    canDelete: false,
    canDownloadZip: false,
    canPayFinance: false,
    canEmitFiscal: false,
    canManageUsers: false,
  },
};

function mapToUserRoleEnum(role) {
  switch (role) {
    case "OWNER":
      return "OWNER";
    case "ADMIN":
      return "ADMIN";
    case "CONTADOR":
      return "ACCOUNTANT";
    case "VENDEDOR":
      return "OPERATOR";
    case "OPERADOR":
    default:
      return "OPERATOR";
  }
}

export function getPermissionsForRole(role) {
  const normalized = String(role || "OPERADOR").toUpperCase();
  return ROLE_PERMISSIONS[normalized] || ROLE_PERMISSIONS.OPERADOR;
}

usersRouter.get(
  "/permissions/me",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const userId = request.user.id;

    let effectiveRole = "OPERADOR";
    if (request.company.ownerId === userId) {
      effectiveRole = "OWNER";
    } else {
      const membership = await prisma.companyUserRole.findUnique({
        where: { companyId_userId: { companyId, userId } },
      });
      if (!membership || !membership.active) {
        throw new AppError("Acesso não autorizado a esta empresa.", "FORBIDDEN", 403);
      }
      effectiveRole = membership.role;
    }

    const permissions = getPermissionsForRole(effectiveRole);
    const payload = {
      companyId,
      userId,
      role: effectiveRole,
      permissions,
    };

    sendSuccess(response, { data: payload, ...payload });
  }),
);

usersRouter.get(
  "/",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;

    const [owner, memberships] = await Promise.all([
      prisma.user.findUnique({
        where: { id: request.company.ownerId },
        select: { id: true, name: true, email: true, createdAt: true },
      }),
      prisma.companyUserRole.findMany({
        where: { companyId },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    const userIds = memberships.map((m) => m.userId);
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, email: true, createdAt: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const members = [];
    if (owner) {
      members.push({
        id: `owner-${owner.id}`,
        userId: owner.id,
        name: owner.name,
        email: owner.email,
        role: "OWNER",
        active: true,
        isOwner: true,
        permissions: getPermissionsForRole("OWNER"),
        createdAt: owner.createdAt,
      });
    }

    for (const m of memberships) {
      if (m.userId === request.company.ownerId) continue;
      const u = userMap.get(m.userId);
      members.push({
        id: m.id,
        userId: m.userId,
        name: u?.name || "Usuário",
        email: u?.email || "",
        role: m.role,
        active: m.active,
        isOwner: false,
        permissions: getPermissionsForRole(m.role),
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      });
    }

    sendSuccess(response, {
      data: members,
      members,
      roles: VALID_ROLES,
    });
  }),
);

usersRouter.post(
  "/",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const email = String(body.email || "").trim().toLowerCase();
    const name = String(body.name || "").trim();
    const role = String(body.role || "OPERADOR").trim().toUpperCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError("Informe um e-mail válido.", "INVALID_EMAIL", 422);
    }
    if (!VALID_ROLES.includes(role)) {
      throw new AppError(
        `Papel inválido. Use: ${VALID_ROLES.join(", ")}.`,
        "INVALID_ROLE",
        422,
      );
    }

    let user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, createdAt: true },
    });

    if (!user) {
      if (name.length < 2) {
        throw new AppError("Informe o nome completo do usuário.", "NAME_REQUIRED", 422);
      }
      const rawPassword =
        typeof body.password === "string" && body.password.trim().length > 0
          ? body.password.trim()
          : crypto.randomBytes(12).toString("base64url");

      if (rawPassword.length < 6) {
        throw new AppError("A senha deve ter ao menos 6 caracteres.", "INVALID_PASSWORD", 422);
      }

      const passwordHash = await bcrypt.hash(rawPassword, 12);
      user = await prisma.user.create({
        data: {
          name: name.slice(0, 160),
          email: email.slice(0, 180),
          passwordHash,
          role: mapToUserRoleEnum(role),
        },
        select: { id: true, name: true, email: true, createdAt: true },
      });
    }

    if (user.id === request.company.ownerId) {
      throw new AppError(
        "O proprietário da empresa já possui acesso OWNER.",
        "OWNER_ALREADY_MEMBER",
        409,
      );
    }

    const membership = await prisma.companyUserRole.upsert({
      where: { companyId_userId: { companyId, userId: user.id } },
      create: {
        companyId,
        userId: user.id,
        role,
        active: true,
      },
      update: {
        role,
        active: true,
      },
    });

    await writeAudit({
      request,
      action: "company_user.added",
      companyId,
      entityType: "CompanyUserRole",
      entityId: membership.id,
      metadata: { userId: user.id, email: user.email, role },
    });

    const member = {
      id: membership.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      role: membership.role,
      active: membership.active,
      isOwner: false,
      permissions: getPermissionsForRole(membership.role),
      createdAt: membership.createdAt,
      updatedAt: membership.updatedAt,
    };

    sendSuccess(
      response,
      {
        data: member,
        member,
        message: "Usuário vinculado à empresa com sucesso.",
      },
      201,
    );
  }),
);

usersRouter.patch(
  "/:memberId",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;
    const body = request.body || {};

    const existing = await prisma.companyUserRole.findFirst({
      where: { id: request.params.memberId, companyId },
    });
    if (!existing) {
      throw new AppError("Membro da empresa não encontrado.", "MEMBER_NOT_FOUND", 404);
    }

    const updateData = {};
    if (body.role !== undefined) {
      const role = String(body.role).trim().toUpperCase();
      if (!VALID_ROLES.includes(role)) {
        throw new AppError(
          `Papel inválido. Use: ${VALID_ROLES.join(", ")}.`,
          "INVALID_ROLE",
          422,
        );
      }
      updateData.role = role;
    }
    if (body.active !== undefined) {
      updateData.active = Boolean(body.active);
    }

    const updated = await prisma.companyUserRole.update({
      where: { id: existing.id },
      data: updateData,
    });

    const user = await prisma.user.findUnique({
      where: { id: updated.userId },
      select: { id: true, name: true, email: true },
    });

    await writeAudit({
      request,
      action: "company_user.updated",
      companyId,
      entityType: "CompanyUserRole",
      entityId: updated.id,
      metadata: updateData,
    });

    const member = {
      id: updated.id,
      userId: updated.userId,
      name: user?.name || "Usuário",
      email: user?.email || "",
      role: updated.role,
      active: updated.active,
      isOwner: false,
      permissions: getPermissionsForRole(updated.role),
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };

    sendSuccess(response, {
      data: member,
      member,
      message: "Usuário atualizado com sucesso.",
    });
  }),
);

usersRouter.delete(
  "/:memberId",
  asyncHandler(async (request, response) => {
    const companyId = request.company.id;

    const existing = await prisma.companyUserRole.findFirst({
      where: { id: request.params.memberId, companyId },
    });
    if (!existing) {
      throw new AppError("Membro da empresa não encontrado.", "MEMBER_NOT_FOUND", 404);
    }

    const updated = await prisma.companyUserRole.update({
      where: { id: existing.id },
      data: { active: false },
    });

    const user = await prisma.user.findUnique({
      where: { id: updated.userId },
      select: { id: true, name: true, email: true },
    });

    await writeAudit({
      request,
      action: "company_user.deactivated",
      companyId,
      entityType: "CompanyUserRole",
      entityId: updated.id,
      metadata: { userId: updated.userId },
    });

    const member = {
      id: updated.id,
      userId: updated.userId,
      name: user?.name || "Usuário",
      email: user?.email || "",
      role: updated.role,
      active: updated.active,
      isOwner: false,
      permissions: getPermissionsForRole(updated.role),
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };

    sendSuccess(response, {
      data: member,
      member,
      message: "Usuário desativado com sucesso.",
    });
  }),
);
