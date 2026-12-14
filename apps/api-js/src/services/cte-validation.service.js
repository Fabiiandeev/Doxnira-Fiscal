import { isValidNfeAccessKey } from "../utils/nfe-access-key.js";
import { healSefazRejectionWithAuditor } from "./fiscal-auditor-bridge.service.js";

const VALID_UFS = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
  "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO", "EX",
]);

const VALID_CTE_MODELS = new Set(["57", "67"]);
const VALID_CTE_TP_EMIS = new Set(["1", "7", "8"]);
const VALID_CTE_ICMS_GROUPS = new Set([
  "ICMS00",
  "ICMS20",
  "ICMS40",
  "ICMS45",
  "ICMS51",
  "ICMS60",
  "ICMS90",
  "ICMSSN",
]);
export const INF_CTE_400_ORDER = [
  "ide",
  "compl",
  "emit",
  "rem",
  "exped",
  "receb",
  "dest",
  "vPrest",
  "imp",
  "infCTeNorm",
  "infCteComp",
  "autXML",
  "infRespTec",
  "infSolicNFF",
];

function computeMod11Dv(key43) {
  let weight = 2;
  let sum = 0;
  for (let i = key43.length - 1; i >= 0; i -= 1) {
    sum += Number(key43[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rem = sum % 11;
  return rem === 0 || rem === 1 ? 0 : 11 - rem;
}

export function isValidCteAccessKey(key) {
  const digits = onlyDigits(key);
  if (digits.length !== 44) return false;
  const model = digits.slice(20, 22);
  if (!VALID_CTE_MODELS.has(model)) return false;
  const tpEmis = digits.slice(34, 35);
  if (!VALID_CTE_TP_EMIS.has(tpEmis)) return false;
  return computeMod11Dv(digits.slice(0, 43)) === Number(digits[43]);
}

export function validateCteInfOrder(tags = []) {
  const present = (Array.isArray(tags) ? tags : []).filter((t) => INF_CTE_400_ORDER.includes(t));
  const expected = INF_CTE_400_ORDER.filter((t) => present.includes(t));
  const valid =
    present.length === expected.length && present.every((tag, idx) => tag === expected[idx]);
  return { valid, present, expected };
}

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

  // 2.1 Chave de acesso CT-e (44 dígitos, modelo 57/67, tpEmis 1/7/8, DV Módulo 11)
  if (cte.accessKey) {
    if (!isValidCteAccessKey(cte.accessKey)) {
      errors.push({
        code: "CTE_ACCESS_KEY_INVALID",
        field: "accessKey",
        message: `Chave de acesso do CT-e inválida (formato, modelo 57/67, tpEmis 1/7/8 ou DV Módulo 11): ${cte.accessKey}.`,
      });
    }
  }

  // 2.2 Ordem XSD <infCte versao="4.00"> quando informada
  if (Array.isArray(cte.infCteTags) && cte.infCteTags.length > 0) {
    const orderCheck = validateCteInfOrder(cte.infCteTags);
    if (!orderCheck.valid) {
      errors.push({
        code: "CTE_XSD_TAG_ORDER_INVALID",
        field: "infCte",
        message: `Ordem de tags em <infCte versao="4.00"> diverge do XSD: recebido [${orderCheck.present.join(", ")}], esperado [${orderCheck.expected.join(", ")}].`,
      });
    }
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
    const indIEToma = String(taker.indIEToma ?? cte.indIEDest ?? "").trim();
    const ieClean = String(taker.ie ?? "").trim().toUpperCase();
    if (indIEToma === "1" && (!ieClean || ieClean === "ISENTO" || !/^\d{2,14}$/.test(ieClean))) {
      errors.push({
        code: "CTE_TAKER_IE_REQUIRED",
        field: `${taker.source}.ie`,
        message: "Inscrição Estadual numérica do tomador é obrigatória quando indIEToma=1 (Contribuinte ICMS).",
      });
    } else if (indIEToma === "9" && ieClean && ieClean !== "ISENTO") {
      errors.push({
        code: "CTE_TAKER_IE_FORBIDDEN_NON_TAXPAYER",
        field: `${taker.source}.ie`,
        message: "Tomador não contribuinte (indIEToma/indIEDest=9) não deve informar Inscrição Estadual.",
      });
    } else if (ieClean && ieClean !== "ISENTO" && !/^\d{2,14}$/.test(ieClean)) {
      errors.push({
        code: "CTE_TAKER_IE_INVALID",
        field: `${taker.source}.ie`,
        message: `Inscrição Estadual do tomador inválida (${taker.ie}).`,
      });
    }
  }

  // 4. Soma dos componentes do frete (Comp[].vComp vs vTPrest, vRec <= vTPrest)
  const vTPrest = round2(cte.vTPrest ?? cte.totalAmount ?? 0);
  const vRec = cte.vRec !== undefined && cte.vRec !== null ? round2(cte.vRec) : null;
  if (vRec !== null && vRec > vTPrest + 0.001) {
    errors.push({
      code: "CTE_VREC_EXCEEDS_VTPREST",
      field: "vPrest.vRec",
      message: `Valor a receber (vRec R$ ${vRec.toFixed(2)}) não pode ser superior ao valor total da prestação (vTPrest R$ ${vTPrest.toFixed(2)}).`,
      details: { vRec, vTPrest },
    });
  }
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

  // 4.1 Impostos (ICMS00/20/40/45/51/60/90, ICMSSN e IBS/CBS com trava temporal >= 2026-01-01 em produção)
  if (cte.icms && typeof cte.icms === "object") {
    const group = String(cte.icms.group || cte.icms.tipo || "").trim();
    if (group && !VALID_CTE_ICMS_GROUPS.has(group)) {
      errors.push({
        code: "CTE_ICMS_GROUP_INVALID",
        field: "imp.ICMS",
        message: `Grupo de ICMS do CT-e inválido: ${group}. Esperado ICMS00/20/40/45/51/60/90 ou ICMSSN.`,
      });
    }
    if (["ICMS00", "ICMS20", "ICMS60", "ICMS90"].includes(group)) {
      const vBC = Number(cte.icms.vBC ?? 0);
      const pICMS = Number(cte.icms.pICMS ?? 0);
      const vICMS = Number(cte.icms.vICMS ?? 0);
      if (vBC > 0 && pICMS > 0) {
        const expectedIcms = round2((vBC * pICMS) / 100);
        if (Math.abs(expectedIcms - round2(vICMS)) > 0.02) {
          errors.push({
            code: "CTE_ICMS_CALC_MISMATCH",
            field: `imp.ICMS.${group}`,
            message: `Valor de ICMS (R$ ${round2(vICMS).toFixed(2)}) diverge do cálculo vBC * pICMS (R$ ${expectedIcms.toFixed(2)}).`,
          });
        }
      }
    }
  }

  if (cte.ibsCbs && typeof cte.ibsCbs === "object") {
    const tpAmb = String(cte.tpAmb ?? cte.environment ?? "1").trim();
    const emissionStr = String(cte.emissionDate ?? cte.dhEmi ?? "").slice(0, 10);
    if (tpAmb === "1" && emissionStr && emissionStr < "2026-01-01") {
      errors.push({
        code: "CTE_IBSCBS_BEFORE_2026_PROD",
        field: "imp.IBSCBS",
        message: `Grupo IBS/CBS não permitido em produção antes de 2026-01-01 (dhEmi=${emissionStr}).`,
      });
    }
  }

  // 4.2 Modal rodoviário (<rodo>/<RNTRC> com 8 dígitos numéricos)
  const rntrc = cte.rntrc ?? cte.rodo?.RNTRC ?? null;
  if (rntrc !== null && rntrc !== undefined && String(rntrc).trim() !== "") {
    const rntrcDigits = onlyDigits(rntrc);
    if (!/^\d{8}$/.test(rntrcDigits)) {
      errors.push({
        code: "CTE_RNTRC_INVALID",
        field: "infModal.rodo.RNTRC",
        message: `RNTRC inválido: esperado 8 dígitos numéricos (recebido: ${rntrc}).`,
      });
    }
  }

  // 5. Validação de duplicidade e DV módulo 11 de cada chave infNFe
  const rawNfeKeys = Array.isArray(cte.rawReferencedNfeKeys ?? cte.referencedNfeKeys ?? cte.infNFe)
    ? (cte.rawReferencedNfeKeys ?? cte.referencedNfeKeys ?? cte.infNFe).map((entry) =>
        typeof entry === "string" ? entry : String(entry?.chave ?? entry?.chNFe ?? ""),
      )
    : [];

  const seenNfeKeys = new Set();
  const duplicateNfeKeys = [];
  const invalidNfeKeys = [];
  for (const key of rawNfeKeys) {
    if (seenNfeKeys.has(key)) {
      duplicateNfeKeys.push(key);
      errors.push({
        code: "CTE_DUPLICATE_INFNFE_KEY",
        field: "infDoc.infNFe.chave",
        message: `Chave de NF-e duplicada em <infDoc>/<infNFe>: ${key}.`,
        details: { key },
      });
    } else {
      seenNfeKeys.add(key);
    }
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

  // 5.1 Validação de <infNF> e <infOutros> quando presentes
  const infNFList = Array.isArray(cte.infNF) ? cte.infNF : [];
  for (const [idx, nf] of infNFList.entries()) {
    if (!nf?.nDoc || !nf?.dEmi || Number(nf?.vNF ?? 0) <= 0) {
      errors.push({
        code: "CTE_INFNF_INVALID",
        field: `infDoc.infNF[${idx}]`,
        message: `Registro infNF[${idx}] incompleto: exige nDoc, dEmi e vNF > 0.`,
      });
    }
  }
  const infOutrosList = Array.isArray(cte.infOutros) ? cte.infOutros : [];
  for (const [idx, outro] of infOutrosList.entries()) {
    if (!outro?.tpDoc || (!outro?.nDoc && !outro?.descOutros)) {
      errors.push({
        code: "CTE_INFOUTROS_INVALID",
        field: `infDoc.infOutros[${idx}]`,
        message: `Registro infOutros[${idx}] incompleto: exige tpDoc e nDoc ou descOutros.`,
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
      vRec,
      componentsCount: components.length,
      referencedNfeKeysCount: seenNfeKeys.size,
      duplicateNfeKeys,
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

  if (["108", "109"].includes(code)) {
    const uf = String(healedPayload.uf || healedPayload.tomador?.uf || "").toUpperCase();
    const svcCode = ["SP", "AP", "PE", "RR"].includes(uf) ? "8" : "7";
    const svcName = svcCode === "8" ? "SVC-SP" : "SVC-RS";
    healedPayload.tpEmis = svcCode;
    healedPayload.contingencia = `tpEmis=${svcCode} (${svcName})`;
    actions.push({
      code: "CTE_ACTIVATE_SVC_CONTINGENCY",
      field: "ide.tpEmis",
      description: `Contingência ${svcName} (tpEmis=${svcCode}) acionada para cStat ${code}.`,
    });
  }

  if (code === "253" && healedPayload.accessKey) {
    const digits = onlyDigits(healedPayload.accessKey);
    if (digits.length === 44) {
      const fixedKey = `${digits.slice(0, 43)}${computeMod11Dv(digits.slice(0, 43))}`;
      healedPayload.accessKey = fixedKey;
      actions.push({
        code: "CTE_RECALCULATE_ACCESS_KEY_DV",
        field: "accessKey",
        description: `DV Módulo 11 da chave CT-e recalculado para ${fixedKey}.`,
      });
    }
  }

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
      if (healedPayload.vRec !== undefined && Number(healedPayload.vRec) > sumComponents) {
        healedPayload.vRec = sumComponents;
      }
      actions.push({
        code: "CTE_RECALCULATE_VTPREST",
        field: "vTPrest",
        description: `Valor vTPrest recalculado para R$ ${sumComponents.toFixed(2)} com base na soma de Comp[].vComp.`,
      });
    }
  }

  if (code === "517") {
    const cleanRntrc = onlyDigits(healedPayload.rntrc ?? healedPayload.rodo?.RNTRC ?? "");
    const fixedRntrc = cleanRntrc ? cleanRntrc.padStart(8, "0").slice(0, 8) : "00000000";
    healedPayload.rntrc = fixedRntrc;
    actions.push({
      code: "CTE_NORMALIZE_RNTRC",
      field: "infModal.rodo.RNTRC",
      description: `RNTRC normalizado para 8 dígitos (${fixedRntrc}) em resposta ao cStat 517.`,
    });
  }

  if (["678", "691"].includes(code)) {
    const rawKeys = Array.isArray(healedPayload.rawReferencedNfeKeys ?? healedPayload.referencedNfeKeys)
      ? (healedPayload.rawReferencedNfeKeys ?? healedPayload.referencedNfeKeys)
      : [];
    const validUniqueKeys = [...new Set(rawKeys.filter((key) => isValidNfeAccessKey(key)))];
    if (validUniqueKeys.length !== rawKeys.length) {
      healedPayload.referencedNfeKeys = validUniqueKeys;
      healedPayload.rawReferencedNfeKeys = validUniqueKeys;
      actions.push({
        code: "CTE_PRUNE_INVALID_INFNFE_KEYS",
        field: "referencedNfeKeys",
        description: `Removidas ${rawKeys.length - validUniqueKeys.length} chave(s) infNFe inválidas ou duplicadas.`,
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
