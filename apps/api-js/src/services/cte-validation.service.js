import { isValidNfeAccessKey } from "../utils/nfe-access-key.js";
import { healSefazRejectionWithAuditor } from "./fiscal-auditor-bridge.service.js";

const VALID_UFS = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
  "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO", "EX",
]);

const VALID_CTE_MODELS = new Set(["57", "67"]);

function onlyDigits(value) {
  return String(value ?? "").replace(/\D/g, "");
}

function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

export function isValidCpf(value) {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(cpf[i]) * (10 - i);
  let rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  if (rem !== Number(cpf[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i += 1) sum += Number(cpf[i]) * (11 - i);
  rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  return rem === Number(cpf[10]);
}

export function isValidCnpj(value) {
  const cnpj = onlyDigits(value);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const calc = (base, weights) => {
    let sum = 0;
    for (let i = 0; i < weights.length; i += 1) sum += Number(base[i]) * weights[i];
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };
  const d1 = calc(cnpj, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (d1 !== Number(cnpj[12])) return false;
  const d2 = calc(cnpj, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return d2 === Number(cnpj[13]);
}

export function isValidCpfOrCnpj(value) {
  const digits = onlyDigits(value);
  if (digits.length === 11) return isValidCpf(digits);
  if (digits.length === 14) return isValidCnpj(digits);
  return false;
}

export function parseCteVersion(version) {
  const match = String(version ?? "").trim().match(/^(\d+)\.(\d+)/);
  if (!match) return null;
  return Number(`${match[1]}.${match[2]}`);
}

export function extractTakerFromCte(cte = {}) {
  if (cte.tomador && typeof cte.tomador === "object") {
    return {
      source: cte.tomador.source || (cte.toma4 ? "toma4" : "toma3"),
      tomaCode: cte.tomador.tomaCode ?? cte.toma3?.toma ?? cte.toma4?.toma ?? null,
      document: onlyDigits(cte.tomador.document || cte.tomador.CNPJ || cte.tomador.CPF || ""),
      uf: String(cte.tomador.uf || cte.tomador.UF || cte.tomador.enderToma?.UF || "").trim().toUpperCase(),
      ie: cte.tomador.ie ?? cte.tomador.IE ?? null,
      indIEToma: cte.tomador.indIEToma ?? cte.indIEToma ?? null,
      name: cte.tomador.name || cte.tomador.xNome || null,
    };
  }

  if (cte.toma4 && typeof cte.toma4 === "object") {
    return {
      source: "toma4",
      tomaCode: String(cte.toma4.toma ?? "4"),
      document: onlyDigits(cte.toma4.CNPJ || cte.toma4.CPF || cte.toma4.document || ""),
      uf: String(cte.toma4.enderToma?.UF || cte.toma4.UF || cte.toma4.uf || "").trim().toUpperCase(),
      ie: cte.toma4.IE ?? cte.toma4.ie ?? null,
      indIEToma: cte.indIEToma ?? cte.toma4.indIEToma ?? null,
      name: cte.toma4.xNome || cte.toma4.name || null,
    };
  }

  if (cte.toma3 && typeof cte.toma3 === "object") {
    const code = String(cte.toma3.toma ?? "");
    const roleMap = {
      "0": cte.rem || cte.remetente,
      "1": cte.exped || cte.expedidor,
      "2": cte.receb || cte.recebedor,
      "3": cte.dest || cte.destinatario,
    };
    const party = roleMap[code] || {};
    const ender = party.enderReme || party.enderExped || party.enderReceb || party.enderDest || party.ender || {};
    return {
      source: "toma3",
      tomaCode: code,
      document: onlyDigits(party.CNPJ || party.CPF || party.document || ""),
      uf: String(ender.UF || party.UF || party.uf || "").trim().toUpperCase(),
      ie: party.IE ?? party.ie ?? null,
      indIEToma: cte.indIEToma ?? party.indIEToma ?? null,
      name: party.xNome || party.name || null,
    };
  }

  return null;
}

export function validateCtePayload(cte = {}) {
  const errors = [];
  const warnings = [];

  // 1. Leiaute v4.00+
  const rawVersion = cte.versao ?? cte.version ?? null;
  const parsedVersion = parseCteVersion(rawVersion);
  if (parsedVersion === null || parsedVersion < 4.0) {
    errors.push({
      code: "CTE_VERSION_INVALID",
      field: "versao",
      message: `Leiaute do CT-e deve ser v4.00 ou superior (recebido: ${rawVersion ?? "ausente"}).`,
    });
  }

  // 2. Modelo 57 (CT-e) ou 67 (CT-e OS)
  const model = String(cte.modelo ?? cte.mod ?? "").trim();
  if (!VALID_CTE_MODELS.has(model)) {
    errors.push({
      code: "CTE_MODEL_INVALID",
      field: "modelo",
      message: `Modelo do CT-e inválido: esperado 57 ou 67 (recebido: ${model || "ausente"}).`,
    });
  }

  // 3. Tomador (toma3 / toma4)
  const taker = extractTakerFromCte(cte);
  if (!taker) {
    errors.push({
      code: "CTE_TAKER_REQUIRED",
      field: "tomador",
      message: "Tomador do serviço (toma3 ou toma4) é obrigatório no CT-e.",
    });
  } else {
    if (taker.source === "toma3" && !["0", "1", "2", "3"].includes(String(taker.tomaCode))) {
      errors.push({
        code: "CTE_TOMA3_CODE_INVALID",
        field: "toma3.toma",
        message: `Código de tomador toma3 inválido: ${taker.tomaCode}. Esperado 0, 1, 2 ou 3.`,
      });
    }
    if (!taker.document || !isValidCpfOrCnpj(taker.document)) {
      errors.push({
        code: "CTE_TAKER_DOCUMENT_INVALID",
        field: `${taker.source}.document`,
        message: "CNPJ/CPF do tomador do CT-e é inválido ou ausente.",
      });
    }
    if (!taker.uf || !VALID_UFS.has(taker.uf)) {
      errors.push({
        code: "CTE_TAKER_UF_INVALID",
        field: `${taker.source}.uf`,
        message: `UF do tomador inválida ou ausente (${taker.uf || "vazio"}).`,
      });
    }
    const indIEToma = String(taker.indIEToma ?? "").trim();
    const ieClean = String(taker.ie ?? "").trim().toUpperCase();
    if (indIEToma === "1" && (!ieClean || ieClean === "ISENTO" || !/^\d{2,14}$/.test(ieClean))) {
      errors.push({
        code: "CTE_TAKER_IE_REQUIRED",
        field: `${taker.source}.ie`,
        message: "Inscrição Estadual numérica do tomador é obrigatória quando indIEToma=1 (Contribuinte ICMS).",
      });
    } else if (ieClean && ieClean !== "ISENTO" && !/^\d{2,14}$/.test(ieClean)) {
      errors.push({
        code: "CTE_TAKER_IE_INVALID",
        field: `${taker.source}.ie`,
        message: `Inscrição Estadual do tomador inválida (${taker.ie}).`,
      });
    }
  }

  // 4. Soma dos componentes do frete (Comp[].vComp vs vTPrest, tolerância R$ 0,01)
  const vTPrest = round2(cte.vTPrest ?? cte.totalAmount ?? 0);
  const components = Array.isArray(cte.componentes ?? cte.Comp) ? (cte.componentes ?? cte.Comp) : [];
  if (components.length > 0) {
    const sumComponents = round2(
      components.reduce((acc, item) => acc + Number(item?.vComp ?? item?.value ?? 0), 0),
    );
    const diff = round2(Math.abs(sumComponents - vTPrest));
    if (diff > 0.01) {
      errors.push({
        code: "CTE_FREIGHT_COMPONENTS_MISMATCH",
        field: "vPrest.Comp",
        message: `Soma dos componentes do frete (R$ ${sumComponents.toFixed(2)}) diverge de vTPrest (R$ ${vTPrest.toFixed(2)}) acima da tolerância de R$ 0,01.`,
        details: { sumComponents, vTPrest, diff },
      });
    }
  } else if (vTPrest <= 0) {
    warnings.push({
      code: "CTE_ZERO_FREIGHT_VALUE",
      field: "vTPrest",
      message: "Valor total da prestação (vTPrest) está zerado ou ausente.",
    });
  }

  // 5. Validação do DV módulo 11 de cada chave infNFe
  const nfeKeys = Array.isArray(cte.referencedNfeKeys ?? cte.infNFe)
    ? (cte.referencedNfeKeys ?? cte.infNFe).map((entry) =>
        typeof entry === "string" ? entry : String(entry?.chave ?? entry?.chNFe ?? ""),
      )
    : [];

  const invalidNfeKeys = [];
  for (const key of nfeKeys) {
    if (!isValidNfeAccessKey(key)) {
      invalidNfeKeys.push(key);
      errors.push({
        code: "CTE_INVALID_INFNFE_KEY",
        field: "infNFe.chave",
        message: `Chave de NF-e referenciada em infNFe possui formato ou DV módulo 11 inválido: ${key}.`,
        details: { key },
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    normalized: {
      versao: rawVersion ? String(rawVersion) : null,
      modelo: model || null,
      tomador: taker,
      vTPrest,
      componentsCount: components.length,
      referencedNfeKeysCount: nfeKeys.length,
      invalidNfeKeys,
    },
  };
}

export async function autoHealCteRejection(
  payload = {},
  { cStat, xMotivo = "", attempt = 1, useAuditorBridge = true } = {},
) {
  const code = String(cStat ?? "").trim();
  const healedPayload = structuredClone(payload);
  const actions = [];

  if (["215", "225", "239"].includes(code)) {
    healedPayload.versao = "4.00";
    actions.push({
      code: "CTE_UPGRADE_LAYOUT_400",
      field: "versao",
      description: "Versão de leiaute do CT-e ajustada para 4.00.",
    });
  }

  if (["412", "413", "580"].includes(code)) {
    const components = Array.isArray(healedPayload.componentes ?? healedPayload.Comp)
      ? (healedPayload.componentes ?? healedPayload.Comp)
      : [];
    if (components.length > 0) {
      const sumComponents = round2(
        components.reduce((acc, item) => acc + Number(item?.vComp ?? item?.value ?? 0), 0),
      );
      healedPayload.vTPrest = sumComponents;
      healedPayload.totalAmount = sumComponents;
      actions.push({
        code: "CTE_RECALCULATE_VTPREST",
        field: "vTPrest",
        description: `Valor vTPrest recalculado para R$ ${sumComponents.toFixed(2)} com base na soma de Comp[].vComp.`,
      });
    }
  }

  if (["678", "691"].includes(code)) {
    const rawKeys = Array.isArray(healedPayload.referencedNfeKeys) ? healedPayload.referencedNfeKeys : [];
    const validKeys = rawKeys.filter((key) => isValidNfeAccessKey(key));
    if (validKeys.length !== rawKeys.length) {
      healedPayload.referencedNfeKeys = validKeys;
      actions.push({
        code: "CTE_PRUNE_INVALID_INFNFE_KEYS",
        field: "referencedNfeKeys",
        description: `Removidas ${rawKeys.length - validKeys.length} chave(s) infNFe com DV inválido.`,
      });
    }
  }

  if (["209", "232", "401", "539"].includes(code)) {
    const target = healedPayload.tomador || healedPayload.toma4;
    if (target) {
      if (target.document) target.document = onlyDigits(target.document);
      if (target.CNPJ) target.CNPJ = onlyDigits(target.CNPJ);
      if (target.CPF) target.CPF = onlyDigits(target.CPF);
      if (!target.ie && !target.IE) {
        target.indIEToma = "9";
        healedPayload.indIEToma = "9";
      }
      actions.push({
        code: "CTE_NORMALIZE_TAKER",
        field: "tomador",
        description: "Dados cadastrais e indicador de IE do tomador sanitizados.",
      });
    }
  }

  let auditorBridge = null;
  if (actions.length === 0 && useAuditorBridge && attempt <= 2) {
    auditorBridge = await healSefazRejectionWithAuditor(
      { documentType: "CTE", ...healedPayload },
      code,
      xMotivo,
      attempt,
    );
    if (auditorBridge?.ok && auditorBridge.result?.payload_corrigido) {
      Object.assign(healedPayload, auditorBridge.result.payload_corrigido);
      actions.push({
        code: "CTE_AUDITOR_BRIDGE_HEALED",
        field: "payload",
        description: "Autocorreção aplicada via bridge do auditor fiscal.",
      });
    }
  }

  const validation = validateCtePayload(healedPayload);

  return {
    healed: actions.length > 0,
    cStat: code,
    xMotivo,
    attempt,
    actions,
    payload: healedPayload,
    validation,
    auditorBridge,
  };
}
