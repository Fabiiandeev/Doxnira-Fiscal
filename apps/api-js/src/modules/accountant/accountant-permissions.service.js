import { z } from "zod";

export const ACCOUNTANT_PORTAL_PERMISSION_KEYS = Object.freeze([
  "viewFiscal",
  "downloadXml",
  "viewFinance",
  "viewStock",
  "viewClients",
  "viewSped",
  "viewDocuments",
]);

export const DEFAULT_ACCOUNTANT_PORTAL_PERMISSIONS = Object.freeze({
  viewFiscal: true,
  downloadXml: true,
  viewFinance: false,
  viewStock: false,
  viewClients: false,
  viewSped: true,
  viewDocuments: true,
});

export const accountantPortalPermissionsSchema = z.object({
  viewFiscal: z.boolean().default(true),
  downloadXml: z.boolean().default(true),
  viewFinance: z.boolean().default(false),
  viewStock: z.boolean().default(false),
  viewClients: z.boolean().default(false),
  viewSped: z.boolean().default(true),
  viewDocuments: z.boolean().default(true),
});

export function normalizeAccountantPermissions(input) {
  if (!input || typeof input !== "object") {
    return { ...DEFAULT_ACCOUNTANT_PORTAL_PERMISSIONS };
  }

  if (Array.isArray(input)) {
    const set = new Set(input);
    return {
      viewFiscal: set.has("viewFiscal") || set.has("fiscal.documents.read"),
      downloadXml: set.has("downloadXml") || set.has("fiscal.documents.download_xml"),
      viewFinance: set.has("viewFinance") || set.has("finance.readonly"),
      viewStock: set.has("viewStock") || set.has("stock.read"),
      viewClients: set.has("viewClients") || set.has("clients.read"),
      viewSped: set.has("viewSped") || set.has("fiscal.exports.read"),
      viewDocuments: set.has("viewDocuments") || set.has("accountant.requests.read"),
    };
  }

  const normalized = {};
  for (const key of ACCOUNTANT_PORTAL_PERMISSION_KEYS) {
    if (typeof input[key] === "boolean") {
      normalized[key] = input[key];
    } else {
      normalized[key] = DEFAULT_ACCOUNTANT_PORTAL_PERMISSIONS[key];
    }
  }
  return normalized;
}

export function mapPortalPermissionsToGranular(permissions) {
  const p = normalizeAccountantPermissions(permissions);
  const granular = new Set();
  if (p.viewFiscal) {
    granular.add("fiscal.documents.read");
    granular.add("fiscal.documents.review");
    granular.add("fiscal.documents.manage_notes");
    granular.add("fiscal.documents.manage_tags");
  }
  if (p.downloadXml) {
    granular.add("fiscal.documents.download_xml");
  }
  if (p.viewFinance) {
    granular.add("finance.readonly");
  }
  if (p.viewStock) {
    granular.add("stock.read");
  }
  if (p.viewClients) {
    granular.add("clients.read");
  }
  if (p.viewSped) {
    granular.add("fiscal.exports.read");
    granular.add("fiscal.exports.create");
    granular.add("fiscal.closings.read");
  }
  if (p.viewDocuments) {
    granular.add("accountant.requests.read");
    granular.add("accountant.requests.create");
    granular.add("fiscal.documents.create_request");
    granular.add("documents.read");
  }
  return Array.from(granular);
}

export function hasPortalPermission(context, permissionKey) {
  if (!ACCOUNTANT_PORTAL_PERMISSION_KEYS.includes(permissionKey)) {
    return false;
  }

  const linkPermissions = context?.link?.permissions;
  if (linkPermissions && typeof linkPermissions === "object" && !Array.isArray(linkPermissions)) {
    if (typeof linkPermissions[permissionKey] === "boolean") {
      return linkPermissions[permissionKey];
    }
  }

  const access = context?.access;
  if (!access) return false;

  if (Array.isArray(access.permissions) && access.permissions.length > 0) {
    const normalized = normalizeAccountantPermissions(access.permissions);
    if (permissionKey === "viewFinance") {
      return normalized.viewFinance;
    }
    if (normalized[permissionKey]) return true;
  }

  // Financeiro somente leitura exige opt-in explícito se não houver flag no link
  if (permissionKey === "viewFinance") {
    return false;
  }

  return access.accessLevel === "FULL";
}

export function isLinkRevoked(link) {
  if (!link) return true;
  return link.status === "REVOKED" || link.status === "INACTIVE" || Boolean(link.revokedAt);
}

export function isFinanceWriteMethod(method) {
  return !["GET", "HEAD", "OPTIONS"].includes(String(method || "").toUpperCase());
}
