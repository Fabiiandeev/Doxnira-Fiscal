import { prisma } from "../config/prisma.js";
import { isValidCnpj, isValidCpfOrCnpj } from "./cte-validation.service.js";

const VALID_BR_UFS = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
  "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO",
]);

const CLOSED_OR_CANCELLED_STATUSES = new Set([
  "ENCERRADO",
  "CLOSED",
  "CANCELADO",
  "CANCELLED",
]);

function onlyDigits(value) {
  return String(value ?? "").replace(/\D/g, "");
}

export function normalizePlate(plate) {
  return String(plate ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function parseMdfeVersion(version) {
  const match = String(version ?? "").trim().match(/^(\d+)\.(\d+)/);
  if (!match) return null;
  return Number(`${match[1]}.${match[2]}`);
}

export function validateMdfeRouteStates(routeStates = [], loadingState = null, unloadingState = null) {
  const errors = [];
  const ufIni = loadingState ? String(loadingState).trim().toUpperCase() : null;
  const ufFim = unloadingState ? String(unloadingState).trim().toUpperCase() : null;
  const seen = new Set();

  const list = Array.isArray(routeStates) ? routeStates : [];
  for (let index = 0; index < list.length; index += 1) {
    const raw = typeof list[index] === "string" ? list[index] : list[index]?.stateCode ?? list[index]?.UFPer;
    const uf = String(raw ?? "").trim().toUpperCase();

    if (!VALID_BR_UFS.has(uf)) {
      errors.push({
        code: "MDFE_PERCURSO_UF_INVALID",
        field: `infPercurso[${index}]`,
        message: `UF de percurso inválida: ${uf || "vazia"}.`,
      });
      continue;
    }

    if (seen.has(uf)) {
      errors.push({
        code: "MDFE_PERCURSO_UF_DUPLICATE",
        field: `infPercurso[${index}]`,
        message: `UF de percurso duplicada: ${uf}.`,
      });
    }
    seen.add(uf);

    if (ufIni && uf === ufIni) {
      errors.push({
        code: "MDFE_PERCURSO_REPEATS_ORIGIN",
        field: `infPercurso[${index}]`,
        message: `UF de percurso (${uf}) não pode repetir a UF de início/carregamento (${ufIni}).`,
      });
    }

    if (ufFim && uf === ufFim) {
      errors.push({
        code: "MDFE_PERCURSO_REPEATS_DESTINATION",
        field: `infPercurso[${index}]`,
        message: `UF de percurso (${uf}) não pode repetir a UF de fim/descarregamento (${ufFim}).`,
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateMdfeCiot(ciotList) {
  const errors = [];
  if (ciotList == null) return { valid: true, errors };

  const items = Array.isArray(ciotList) ? ciotList : [ciotList];
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const code = onlyDigits(typeof item === "string" || typeof item === "number" ? item : item?.CIOT ?? item?.ciot);
    if (!code) continue;
    if (!/^\d{12}$/.test(code)) {
      errors.push({
        code: "MDFE_CIOT_INVALID",
        field: `CIOT[${index}]`,
        message: `CIOT deve conter exatamente 12 dígitos numéricos (recebido: ${code}).`,
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateMdfeValePed(valePedList) {
  const errors = [];
  if (valePedList == null) return { valid: true, errors };

  const items = Array.isArray(valePedList) ? valePedList : [valePedList];
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index] || {};
    const cnpjForn = onlyDigits(item.CNPJForn ?? item.supplierCnpj ?? "");
    const docPg = onlyDigits(item.CNPJPg ?? item.CPFPg ?? item.payerDocument ?? "");
    const valor = Number(item.vValePed ?? item.value ?? 0);

    if (!isValidCnpj(cnpjForn)) {
      errors.push({
        code: "MDFE_VALEPED_SUPPLIER_CNPJ_INVALID",
        field: `valePed[${index}].CNPJForn`,
        message: "CNPJ da fornecedora do vale-pedágio é obrigatório e deve ser válido.",
      });
    }

    if (docPg && !isValidCpfOrCnpj(docPg)) {
      errors.push({
        code: "MDFE_VALEPED_PAYER_DOC_INVALID",
        field: `valePed[${index}].CNPJPg`,
        message: "CNPJ/CPF do pagador do vale-pedágio é inválido.",
      });
    }

    if (!Number.isFinite(valor) || valor <= 0) {
      errors.push({
        code: "MDFE_VALEPED_VALUE_INVALID",
        field: `valePed[${index}].vValePed`,
        message: "Valor do vale-pedágio deve ser maior que zero.",
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateMdfeInsurance(segList) {
  const errors = [];
  if (segList == null) return { valid: true, errors };

  const items = Array.isArray(segList) ? segList : [segList];
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index] || {};
    const respSeg = String(item.respSeg ?? item.responsibleType ?? "").trim();
    const insurerCnpj = onlyDigits(item.CNPJ ?? item.insurerCnpj ?? item.infSeg?.CNPJ ?? "");
    const policyNumber = String(item.nApol ?? item.policyNumber ?? "").trim();
    const endorsements = item.nAver ?? item.endorsements ?? item.averbacao;

    if (!["1", "2"].includes(respSeg)) {
      errors.push({
        code: "MDFE_INSURANCE_RESP_INVALID",
        field: `seg[${index}].respSeg`,
        message: "Responsável pelo seguro (respSeg) deve ser 1 (Emitente) ou 2 (Contratante).",
      });
    }

    if (!isValidCnpj(insurerCnpj)) {
      errors.push({
        code: "MDFE_INSURANCE_CNPJ_INVALID",
        field: `seg[${index}].CNPJ`,
        message: "CNPJ da seguradora é obrigatório e deve ser válido.",
      });
    }

    if (!policyNumber) {
      errors.push({
        code: "MDFE_INSURANCE_POLICY_REQUIRED",
        field: `seg[${index}].nApol`,
        message: "Número da apólice de seguro é obrigatório.",
      });
    }

    const hasEndorsement = Array.isArray(endorsements)
      ? endorsements.length > 0 && endorsements.every((entry) => Boolean(typeof entry === "string" ? entry.trim() : entry?.number || entry?.nAver))
      : Boolean(String(endorsements ?? "").trim());

    if (!hasEndorsement) {
      errors.push({
        code: "MDFE_INSURANCE_ENDORSEMENT_REQUIRED",
        field: `seg[${index}].nAver`,
        message: "Número da averbação do seguro é obrigatório.",
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateMdfePayload(payload = {}) {
  const errors = [];

  if (payload.versao !== undefined || payload.version !== undefined) {
    const rawVersion = payload.versao ?? payload.version;
    const parsedVersion = parseMdfeVersion(rawVersion);
    if (parsedVersion === null || parsedVersion < 3.0) {
      errors.push({
        code: "MDFE_VERSION_INVALID",
        field: "versao",
        message: `Leiaute do MDF-e deve ser v3.00a ou superior (recebido: ${rawVersion ?? "ausente"}).`,
      });
    }
  }

  if (payload.modelo !== undefined || payload.mod !== undefined) {
    const model = String(payload.modelo ?? payload.mod ?? "").trim();
    if (model !== "58") {
      errors.push({
        code: "MDFE_MODEL_INVALID",
        field: "modelo",
        message: `Modelo do MDF-e deve ser 58 (recebido: ${model || "ausente"}).`,
      });
    }
  }

  const routeStates = payload.infPercurso ?? payload.routeStates;
  if (routeStates !== undefined) {
    const ufIni = payload.ufIni ?? payload.loadingState ?? null;
    const ufFim = payload.ufFim ?? payload.unloadingState ?? null;
    const routeCheck = validateMdfeRouteStates(routeStates, ufIni, ufFim);
    errors.push(...routeCheck.errors);
  }

  const ciotCheck = validateMdfeCiot(payload.CIOT ?? payload.ciot);
  errors.push(...ciotCheck.errors);

  const valePedCheck = validateMdfeValePed(payload.valePed);
  errors.push(...valePedCheck.errors);

  const segCheck = validateMdfeInsurance(payload.seg ?? payload.insurances);
  errors.push(...segCheck.errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}

export async function checkAndAutoCloseOpenMdfe({
  companyId,
  plate,
  unloadingState,
  currentDraftId = null,
  existingDrafts = null,
  closeDraftFn = null,
}) {
  const normalizedPlate = normalizePlate(plate);
  const normalizedUf = String(unloadingState ?? "").trim().toUpperCase();

  if (!normalizedPlate || !normalizedUf) {
    return {
      conflictDetected: false,
      autoClosedCount: 0,
      closedDraftIds: [],
      cStatPrevented: null,
    };
  }

  let openDrafts = [];
  if (Array.isArray(existingDrafts)) {
    openDrafts = existingDrafts.filter((draft) => {
      if (currentDraftId && draft.id === currentDraftId) return false;
      if (companyId && draft.companyId && draft.companyId !== companyId) return false;
      const status = String(draft.status ?? "").trim().toUpperCase();
      if (CLOSED_OR_CANCELLED_STATUSES.has(status)) return false;
      const draftUf = String(draft.unloadingState ?? draft.ufFim ?? "").trim().toUpperCase();
      if (draftUf !== normalizedUf) return false;
      const vehicles = Array.isArray(draft.vehicles) ? draft.vehicles : [];
      const draftPlate = draft.plate ? normalizePlate(draft.plate) : null;
      return (
        draftPlate === normalizedPlate ||
        vehicles.some((v) => normalizePlate(v.plate ?? v.placa) === normalizedPlate)
      );
    });
  } else if (companyId) {
    const candidates = await prisma.mdfeDraft.findMany({
      where: {
        companyId,
        unloadingState: normalizedUf,
        ...(currentDraftId ? { id: { not: currentDraftId } } : {}),
        status: { notIn: ["CLOSED", "CANCELLED"] },
      },
      include: { vehicles: true },
    });
    openDrafts = candidates.filter((draft) =>
      (draft.vehicles || []).some((v) => normalizePlate(v.plate) === normalizedPlate),
    );
  }

  if (openDrafts.length === 0) {
    return {
      conflictDetected: false,
      autoClosedCount: 0,
      closedDraftIds: [],
      cStatPrevented: null,
    };
  }

  const closedDraftIds = openDrafts.map((draft) => draft.id);

  if (typeof closeDraftFn === "function") {
    for (const draft of openDrafts) {
      await closeDraftFn(draft);
    }
  } else if (!Array.isArray(existingDrafts) && companyId) {
    await prisma.mdfeDraft.updateMany({
      where: { id: { in: closedDraftIds }, companyId },
      data: { status: "CLOSED", updatedAt: new Date() },
    });
  } else {
    for (const draft of openDrafts) {
      draft.status = "CLOSED";
    }
  }

  return {
    conflictDetected: true,
    autoClosedCount: closedDraftIds.length,
    closedDraftIds,
    cStatPrevented: "663",
  };
}
