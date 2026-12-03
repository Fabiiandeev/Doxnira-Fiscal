import { prisma } from "../config/prisma.js";
import { isValidCnpj, isValidCpfOrCnpj } from "./cte-validation.service.js";

export const VALID_BR_UFS = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
  "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO",
]);

export const UF_IBGE_PREFIX = {
  RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17",
  MA: "21", PI: "22", CE: "23", RN: "24", PB: "25", PE: "26", AL: "27",
  SE: "28", BA: "29", MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41",
  SC: "42", RS: "43", MS: "50", MT: "51", GO: "52", DF: "53",
};

/**
 * Grafo de fronteiras terrestres diretas das 27 UFs do Brasil (para regra cStat 662).
 */
export const BR_UF_NEIGHBORS = {
  AC: new Set(["AM", "RO"]),
  AL: new Set(["BA", "PE", "SE"]),
  AP: new Set(["PA"]),
  AM: new Set(["AC", "MT", "PA", "RO", "RR"]),
  BA: new Set(["AL", "ES", "GO", "MG", "PE", "PI", "SE", "TO"]),
  CE: new Set(["PB", "PE", "PI", "RN"]),
  DF: new Set(["GO", "MG"]),
  ES: new Set(["BA", "MG", "RJ"]),
  GO: new Set(["BA", "DF", "MG", "MS", "MT", "TO"]),
  MA: new Set(["PA", "PI", "TO"]),
  MT: new Set(["AM", "GO", "MS", "PA", "RO", "TO"]),
  MS: new Set(["GO", "MG", "MT", "PR", "SP"]),
  MG: new Set(["BA", "DF", "ES", "GO", "MS", "RJ", "SP"]),
  PA: new Set(["AM", "AP", "MA", "MT", "RR", "TO"]),
  PB: new Set(["CE", "PE", "RN"]),
  PR: new Set(["MS", "SC", "SP"]),
  PE: new Set(["AL", "BA", "CE", "PB", "PI"]),
  PI: new Set(["BA", "CE", "MA", "PE", "TO"]),
  RJ: new Set(["ES", "MG", "SP"]),
  RN: new Set(["CE", "PB"]),
  RS: new Set(["SC"]),
  RO: new Set(["AC", "AM", "MT"]),
  RR: new Set(["AM", "PA"]),
  SC: new Set(["PR", "RS"]),
  SP: new Set(["MG", "MS", "PR", "RJ"]),
  SE: new Set(["AL", "BA"]),
  TO: new Set(["BA", "GO", "MA", "MT", "PA", "PI"]),
};

export const INF_MDFE_XSD_ORDER = [
  "ide", "emit", "infModal", "infDoc", "seg", "prodPred",
  "tot", "lacres", "autXML", "infAdic", "infRespTec",
];

export const PROD_PRED_XSD_ORDER = [
  "tpCarga", "xProd", "cEAN", "NCM", "infLotacao",
];

const CLOSED_OR_CANCELLED_STATUSES = new Set([
  "ENCERRADO",
  "CLOSED",
  "CANCELADO",
  "CANCELLED",
]);

const PLATE_OLD_REGEX = /^[A-Z]{3}\d{4}$/;
const PLATE_MERCOSUL_REGEX = /^[A-Z]{3}\d[A-Z]\d{2}$/;
const RNTRC_REGEX = /^\d{8}$/;
const VALID_CARGO_UNITS = new Set(["01", "02"]); // 01-KG, 02-TON

function onlyDigits(value) {
  return String(value ?? "").replace(/\D/g, "");
}

export function normalizePlate(plate) {
  return String(plate ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidPlate(plate) {
  const normalized = normalizePlate(plate);
  return PLATE_OLD_REGEX.test(normalized) || PLATE_MERCOSUL_REGEX.test(normalized);
}

export function isValidCpf(cpf) {
  const digits = onlyDigits(cpf);
  if (!/^\d{11}$/.test(digits)) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;
  const arr = digits.split("").map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += arr[i] * (10 - i);
  let rem = sum % 11;
  const dv1 = rem < 2 ? 0 : 11 - rem;
  if (dv1 !== arr[9]) return false;
  sum = 0;
  for (let i = 0; i < 10; i += 1) sum += arr[i] * (11 - i);
  rem = sum % 11;
  const dv2 = rem < 2 ? 0 : 11 - rem;
  return dv2 === arr[10];
}

export function parseMdfeVersion(version) {
  const match = String(version ?? "").trim().match(/^(\d+)\.(\d+)/);
  if (!match) return null;
  return Number(`${match[1]}.${match[2]}`);
}

export function computeMod11Dv(key43) {
  const digits = onlyDigits(key43);
  if (digits.length !== 43) return null;
  let weight = 2;
  let sum = 0;
  for (let i = 42; i >= 0; i -= 1) {
    sum += Number(digits[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rem = sum % 11;
  return rem === 0 || rem === 1 ? "0" : String(11 - rem);
}

export function validateDfeAccessKey(accessKey, allowedModels = ["55", "57", "58", "65", "67"]) {
  const key = onlyDigits(accessKey);
  if (key.length !== 44) {
    return { valid: false, reason: "Chave de acesso deve conter exatamente 44 dígitos numéricos." };
  }
  const model = key.slice(20, 22);
  if (Array.isArray(allowedModels) && allowedModels.length > 0 && !allowedModels.includes(model)) {
    return { valid: false, reason: `Modelo da chave (${model}) não permitido (esperado: ${allowedModels.join(", ")}).` };
  }
  const expectedDv = computeMod11Dv(key.slice(0, 43));
  if (key[43] !== expectedDv) {
    return { valid: false, reason: `Dígito verificador Módulo 11 inválido (recebido ${key[43]}, esperado ${expectedDv}).` };
  }
  return { valid: true, key, model, dv: expectedDv };
}

export function validateMdfeAccessKey(accessKey) {
  const base = validateDfeAccessKey(accessKey, ["58"]);
  if (!base.valid) return base;
  const tpEmis = base.key.slice(34, 35);
  if (!["1", "2"].includes(tpEmis)) {
    return { valid: false, reason: `tpEmis na chave MDF-e deve ser 1 (Normal) ou 2 (Contingência), recebido: ${tpEmis}.` };
  }
  return { ...base, tpEmis };
}

export function areStatesAdjacent(ufA, ufB) {
  const a = String(ufA ?? "").trim().toUpperCase();
  const b = String(ufB ?? "").trim().toUpperCase();
  if (!a || !b) return true;
  if (a === b) return true;
  return Boolean(BR_UF_NEIGHBORS[a]?.has(b));
}

export function validateIbgeCityForUf(cityCode, uf, field = "cMun") {
  const errors = [];
  const cleanCode = onlyDigits(cityCode);
  const normUf = String(uf ?? "").trim().toUpperCase();
  if (!cleanCode) return { valid: true, errors };

  if (!/^\d{7}$/.test(cleanCode)) {
    errors.push({
      code: "MDFE_IBGE_INVALID_CSTAT_612",
      cStat: "612",
      field,
      message: `Código de município IBGE deve ter 7 dígitos (recebido: ${cityCode}).`,
    });
    return { valid: false, errors };
  }

  const expectedPrefix = UF_IBGE_PREFIX[normUf];
  if (expectedPrefix && !cleanCode.startsWith(expectedPrefix)) {
    errors.push({
      code: "MDFE_IBGE_UF_MISMATCH_CSTAT_612",
      cStat: "612",
      field,
      message: `Município IBGE ${cleanCode} não pertence à UF ${normUf} (prefixo esperado: ${expectedPrefix}).`,
    });
  }
  return { valid: errors.length === 0, errors };
}

export function validateMdfeXsdOrder(tags = [], order = INF_MDFE_XSD_ORDER, scope = "infMDFe") {
  const errors = [];
  if (!Array.isArray(tags) || tags.length === 0) return { valid: true, errors };
  const present = tags.filter((t) => order.includes(t));
  const expected = order.filter((t) => present.includes(t));
  if (present.join(",") !== expected.join(",")) {
    errors.push({
      code: "MDFE_XSD_ORDER_INVALID_CSTAT_225",
      cStat: "225",
      field: scope,
      message: `Ordem XSD inválida em <${scope}>: recebido [${present.join(", ")}], esperado [${expected.join(", ")}].`,
    });
  }
  return { valid: errors.length === 0, errors };
}

export function validateMdfeRouteStates(
  routeStates = [],
  loadingState = null,
  unloadingState = null,
  options = {},
) {
  const errors = [];
  const ufIni = loadingState ? String(loadingState).trim().toUpperCase() : null;
  const ufFim = unloadingState ? String(unloadingState).trim().toUpperCase() : null;
  const seen = new Set();

  if (ufIni && !VALID_BR_UFS.has(ufIni)) {
    errors.push({
      code: "MDFE_UF_INI_INVALID",
      field: "UFIni",
      message: `UF de carregamento inválida: ${ufIni}.`,
    });
  }
  if (ufFim && !VALID_BR_UFS.has(ufFim)) {
    errors.push({
      code: "MDFE_UF_FIM_INVALID",
      field: "UFFim",
      message: `UF de descarregamento inválida: ${ufFim}.`,
    });
  }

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

  // Regra SEFAZ cStat 662: se UFIni e UFFim não fazem fronteira direta, infPercurso é obrigatório
  if (
    ufIni &&
    ufFim &&
    VALID_BR_UFS.has(ufIni) &&
    VALID_BR_UFS.has(ufFim) &&
    !areStatesAdjacent(ufIni, ufFim) &&
    list.length === 0
  ) {
    errors.push({
      code: "MDFE_PERCURSO_REQUIRED_CSTAT_662",
      cStat: "662",
      field: "infPercurso",
      message: `UFIni (${ufIni}) e UFFim (${ufFim}) não fazem fronteira direta. Informe as UFs intermediárias em infPercurso (evita rejeição cStat 662).`,
    });
  }

  if (options.loadingCityCode && ufIni) {
    errors.push(...validateIbgeCityForUf(options.loadingCityCode, ufIni, "loadingCityCode").errors);
  }
  if (options.unloadingCityCode && ufFim) {
    errors.push(...validateIbgeCityForUf(options.unloadingCityCode, ufFim, "unloadingCityCode").errors);
  }

  return { valid: errors.length === 0, errors };
}

export function validateMdfeInfDoc(documents = []) {
  const errors = [];
  if (!Array.isArray(documents)) return { valid: true, errors };
  const seenKeys = new Set();

  for (let i = 0; i < documents.length; i += 1) {
    const doc = documents[i] || {};
    const rawKey = typeof doc === "string" ? doc : doc.accessKey ?? doc.chNFe ?? doc.chCTe ?? "";
    const check = validateDfeAccessKey(rawKey, ["55", "57"]);
    if (!check.valid) {
      errors.push({
        code: "MDFE_INFDOC_KEY_INVALID",
        field: `infDoc[${i}].accessKey`,
        message: `Chave do documento #${i + 1} inválida: ${check.reason}`,
      });
      continue;
    }
    if (seenKeys.has(check.key)) {
      errors.push({
        code: "MDFE_INFDOC_DUPLICATE_CSTAT_665",
        cStat: "665",
        field: `infDoc[${i}].accessKey`,
        message: `Chave de acesso duplicada no MDF-e: ${check.key} (rejeição cStat 665).`,
      });
    }
    seenKeys.add(check.key);
  }

  return { valid: errors.length === 0, errors };
}

export function validateMdfeTotals(tot = {}, documents = []) {
  const errors = [];
  if (!tot || typeof tot !== "object") return { valid: true, errors };

  const docs = Array.isArray(documents) ? documents : [];
  const countedNFe = docs.filter((d) => {
    const key = onlyDigits(typeof d === "string" ? d : d?.accessKey ?? d?.chNFe ?? "");
    return key.length === 44 ? key.slice(20, 22) === "55" : String(d?.documentType ?? "").toUpperCase() === "NFE";
  }).length;
  const countedCTe = docs.filter((d) => {
    const key = onlyDigits(typeof d === "string" ? d : d?.accessKey ?? d?.chCTe ?? "");
    return key.length === 44 ? key.slice(20, 22) === "57" : String(d?.documentType ?? "").toUpperCase() === "CTE";
  }).length;

  if (tot.qNFe !== undefined && docs.length > 0 && Number(tot.qNFe) !== countedNFe) {
    errors.push({
      code: "MDFE_TOT_QNFE_MISMATCH_CSTAT_686",
      cStat: "686",
      field: "tot.qNFe",
      message: `Quantidade de NF-e informada (${tot.qNFe}) diverge dos documentos vinculados (${countedNFe}).`,
    });
  }
  if (tot.qCTe !== undefined && docs.length > 0 && Number(tot.qCTe) !== countedCTe) {
    errors.push({
      code: "MDFE_TOT_QCTE_MISMATCH_CSTAT_686",
      cStat: "686",
      field: "tot.qCTe",
      message: `Quantidade de CT-e informada (${tot.qCTe}) diverge dos documentos vinculados (${countedCTe}).`,
    });
  }
  if (tot.vCarga !== undefined && (!Number.isFinite(Number(tot.vCarga)) || Number(tot.vCarga) <= 0)) {
    errors.push({
      code: "MDFE_TOT_VCARGA_INVALID_CSTAT_686",
      cStat: "686",
      field: "tot.vCarga",
      message: "Valor total da carga (vCarga) deve ser maior que zero.",
    });
  }
  if (tot.qCarga !== undefined && (!Number.isFinite(Number(tot.qCarga)) || Number(tot.qCarga) <= 0)) {
    errors.push({
      code: "MDFE_TOT_QCARGA_INVALID_CSTAT_686",
      cStat: "686",
      field: "tot.qCarga",
      message: "Peso bruto total da carga (qCarga) deve ser maior que zero.",
    });
  }
  if (tot.cUnid !== undefined && !VALID_CARGO_UNITS.has(String(tot.cUnid))) {
    errors.push({
      code: "MDFE_TOT_CUNID_INVALID",
      field: "tot.cUnid",
      message: "Unidade de medida do peso bruto (cUnid) deve ser 01 (KG) ou 02 (TON).",
    });
  }

  return { valid: errors.length === 0, errors };
}

export function validateMdfeRodo(rodo = {}) {
  const errors = [];
  if (!rodo || typeof rodo !== "object") return { valid: true, errors };

  const rntrc = rodo.RNTRC ?? rodo.rntrc;
  if (rntrc !== undefined && rntrc !== null && String(rntrc).trim() !== "") {
    if (!RNTRC_REGEX.test(onlyDigits(rntrc))) {
      errors.push({
        code: "MDFE_RODO_RNTRC_INVALID",
        field: "rodo.RNTRC",
        message: "RNTRC deve conter exatamente 8 dígitos numéricos.",
      });
    }
  }

  const vehicles = Array.isArray(rodo.vehicles) ? rodo.vehicles : [];
  const trailers = vehicles.filter((v) => String(v.vehicleRole ?? "").toUpperCase() === "REBOQUE");
  if (trailers.length > 3) {
    errors.push({
      code: "MDFE_RODO_MAX_TRAILERS",
      field: "rodo.veicReboque",
      message: `Máximo de 3 reboques permitido no modal rodoviário (informado: ${trailers.length}).`,
    });
  }

  for (let i = 0; i < vehicles.length; i += 1) {
    const v = vehicles[i] || {};
    if (v.plate !== undefined && !isValidPlate(v.plate)) {
      errors.push({
        code: "MDFE_VEHICLE_PLATE_INVALID",
        field: `vehicles[${i}].plate`,
        message: `Placa inválida (${v.plate}). Utilize padrão antigo (AAA0000) ou Mercosul (AAA0A00).`,
      });
    }
    if (v.renavam !== undefined && v.renavam !== null && String(v.renavam).trim() !== "") {
      const ren = onlyDigits(v.renavam);
      if (ren.length < 9 || ren.length > 11) {
        errors.push({
          code: "MDFE_VEHICLE_RENAVAM_INVALID",
          field: `vehicles[${i}].renavam`,
          message: "RENAVAM deve conter entre 9 e 11 dígitos numéricos.",
        });
      }
    }
    if (v.tareWeight !== undefined && v.tareWeight !== null && (!Number.isFinite(Number(v.tareWeight)) || Number(v.tareWeight) <= 0)) {
      errors.push({
        code: "MDFE_VEHICLE_TARE_INVALID",
        field: `vehicles[${i}].tareWeight`,
        message: "Tara do veículo deve ser maior que zero.",
      });
    }
    if (v.capacityKg !== undefined && v.capacityKg !== null && (!Number.isFinite(Number(v.capacityKg)) || Number(v.capacityKg) < 0)) {
      errors.push({
        code: "MDFE_VEHICLE_CAPKG_INVALID",
        field: `vehicles[${i}].capacityKg`,
        message: "Capacidade em KG do veículo não pode ser negativa.",
      });
    }
    if (v.plateState !== undefined && v.plateState !== null && String(v.plateState).trim() !== "" && !VALID_BR_UFS.has(String(v.plateState).trim().toUpperCase())) {
      errors.push({
        code: "MDFE_VEHICLE_UF_INVALID",
        field: `vehicles[${i}].plateState`,
        message: `UF do veículo inválida: ${v.plateState}.`,
      });
    }
    if (v.rntrc !== undefined && v.rntrc !== null && String(v.rntrc).trim() !== "" && !RNTRC_REGEX.test(onlyDigits(v.rntrc))) {
      errors.push({
        code: "MDFE_VEHICLE_RNTRC_INVALID",
        field: `vehicles[${i}].rntrc`,
        message: "RNTRC do veículo deve conter exatamente 8 dígitos numéricos.",
      });
    }
  }

  const drivers = Array.isArray(rodo.drivers) ? rodo.drivers : [];
  for (let i = 0; i < drivers.length; i += 1) {
    const d = drivers[i] || {};
    if (!isValidCpf(d.cpf)) {
      errors.push({
        code: "MDFE_DRIVER_CPF_INVALID",
        field: `drivers[${i}].cpf`,
        message: `CPF do condutor #${i + 1} inválido.`,
      });
    }
    if (!String(d.name ?? "").trim() || String(d.name).trim().length < 2) {
      errors.push({
        code: "MDFE_DRIVER_NAME_REQUIRED",
        field: `drivers[${i}].name`,
        message: `Nome do condutor #${i + 1} é obrigatório.`,
      });
    }
  }

  errors.push(...validateMdfeCiot(rodo.CIOT ?? rodo.ciot).errors);
  errors.push(...validateMdfeValePed(rodo.valePed).errors);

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
    if (typeof item === "object" && item !== null) {
      const doc = onlyDigits(item.CNPJ ?? item.CPF ?? item.document ?? "");
      if (doc && !isValidCpfOrCnpj(doc)) {
        errors.push({
          code: "MDFE_CIOT_DOC_INVALID",
          field: `CIOT[${index}].document`,
          message: "CPF/CNPJ responsável pelo CIOT é inválido.",
        });
      }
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
      ? endorsements.length > 0 && endorsements.every((entry) => Boolean(typeof entry === "string" ? entry.trim() : entry?.number || entry?.nAver || entry?.endorsementNumber))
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

  if (payload.accessKey) {
    const keyCheck = validateMdfeAccessKey(payload.accessKey);
    if (!keyCheck.valid) {
      errors.push({
        code: "MDFE_ACCESS_KEY_INVALID",
        field: "accessKey",
        message: keyCheck.reason,
      });
    }
  }

  if (Array.isArray(payload.xsdTags)) {
    errors.push(...validateMdfeXsdOrder(payload.xsdTags, INF_MDFE_XSD_ORDER, "infMDFe").errors);
  }
  if (payload.prodPred && typeof payload.prodPred === "object") {
    errors.push(...validateMdfeXsdOrder(Object.keys(payload.prodPred), PROD_PRED_XSD_ORDER, "prodPred").errors);
  }

  const ufIni = payload.ufIni ?? payload.loadingState ?? null;
  const ufFim = payload.ufFim ?? payload.unloadingState ?? null;
  const routeStates = payload.infPercurso ?? payload.routeStates;
  if (routeStates !== undefined || payload.loadingCityCode !== undefined || payload.unloadingCityCode !== undefined) {
    const routeCheck = validateMdfeRouteStates(routeStates ?? [], ufIni, ufFim, {
      loadingCityCode: payload.loadingCityCode,
      unloadingCityCode: payload.unloadingCityCode,
    });
    errors.push(...routeCheck.errors);
  }

  const docs = payload.infDoc ?? payload.fiscalDocuments;
  if (Array.isArray(docs)) {
    errors.push(...validateMdfeInfDoc(docs).errors);
  }
  if (payload.tot) {
    errors.push(...validateMdfeTotals(payload.tot, docs ?? []).errors);
  }

  if (payload.rodo) {
    errors.push(...validateMdfeRodo(payload.rodo).errors);
  }

  const ciotCheck = validateMdfeCiot(payload.CIOT ?? payload.ciot ?? payload.ciotJson);
  errors.push(...ciotCheck.errors);

  const valePedCheck = validateMdfeValePed(payload.valePed ?? payload.valePedJson);
  errors.push(...valePedCheck.errors);

  const segList = payload.seg ?? payload.insurances;
  const segCheck = validateMdfeInsurance(segList);
  errors.push(...segCheck.errors);

  const tpEmit = String(payload.tpEmit ?? payload.issuerType ?? "").trim();
  const hasCte = Array.isArray(docs) && docs.some((d) => {
    const key = onlyDigits(typeof d === "string" ? d : d?.accessKey ?? d?.chCTe ?? "");
    return key.length === 44 ? key.slice(20, 22) === "57" : String(d?.documentType ?? "").toUpperCase() === "CTE";
  });
  if ((tpEmit === "1" || hasCte) && segList !== undefined && (!Array.isArray(segList) || segList.length === 0)) {
    errors.push({
      code: "MDFE_INSURANCE_REQUIRED",
      field: "seg",
      message: "Seguro de carga (<seg>) é obrigatório quando há CT-e vinculado ou tpEmit=1 (Prestador de serviço de transporte).",
    });
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Handlers determinísticos de autocorreção (Self-Healing) para rejeições SEFAZ MDF-e.
 */
export function healMdfeCstatRejection(payload = {}, cStat, xMotivo = "") {
  const code = String(cStat ?? "").trim();
  const healed = { ...payload };
  const actions = [];

  switch (code) {
    case "225":
      healed.xsdReordered = true;
      actions.push("Reordenar tags de <infMDFe> conforme XSD 3.00a+ e remover tags opcionais vazias.");
      break;
    case "539": {
      const oldCmdf = onlyDigits(payload.cMDF ?? "00000001") || "00000001";
      const nextCmdf = String((Number(oldCmdf) + 17) % 99999999).padStart(8, "0");
      healed.cMDF = nextCmdf;
      actions.push(`Regenerar cMDF (${oldCmdf} -> ${nextCmdf}) para eliminar duplicidade de chave (cStat 539).`);
      break;
    }
    case "612":
      healed.revalidateIbgePrefix = true;
      actions.push("Validar e corrigir código IBGE 7 dígitos para coincidir com a UF de carregamento/descarregamento (cStat 612).");
      break;
    case "662":
      healed.requireRouteStates = true;
      actions.push("Preencher UFs intermediárias em <infPercurso> pois UFIni e UFFim não fazem fronteira direta (cStat 662).");
      break;
    case "663":
      healed.autoCloseOpenMdfe = true;
      actions.push("Encerrar automaticamente MDF-e anterior aberto para a mesma placa e UF de descarregamento (cStat 663).");
      break;
    case "665":
      if (Array.isArray(payload.infDoc)) {
        const seen = new Set();
        healed.infDoc = payload.infDoc.filter((d) => {
          const k = onlyDigits(typeof d === "string" ? d : d?.accessKey ?? "");
          if (!k || seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      }
      actions.push("Remover chaves de acesso duplicadas de <infDoc> (cStat 665).");
      break;
    case "686":
      healed.recalculateTotals = true;
      actions.push("Recalcular totalizadores <tot> (qNFe, qCTe, vCarga, qCarga) a partir dos documentos vinculados (cStat 686).");
      break;
    default:
      return {
        healed: false,
        cStat: code,
        xMotivo,
        actions,
        payload: healed,
      };
  }

  return {
    healed: true,
    cStat: code,
    xMotivo,
    actions,
    payload: healed,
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
