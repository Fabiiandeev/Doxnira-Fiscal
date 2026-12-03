const INACTIVE_COD_SIT = new Set(["02", "04", "05"]);
const VALID_SPED_UFS = new Set([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
  "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO",
]);
const TABLE_511_REGEX = /^[A-Z]{2}\d{6}$/; // Tabela 5.1.1 (8 chars: UF + 6 dígitos)
const TABLE_52_REGEX = /^[A-Z]{2}\d{6}$/;  // Tabela 5.2 (8 chars: UF + 6 dígitos)
const TABLE_53_REGEX = /^[A-Z]{2}\d{8}$/;  // Tabela 5.3 (10 chars: UF + 8 dígitos)
const CONTRIB_AJ_CODE_REGEX = /^\d{2}$/;

function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function parseSpedNumber(raw) {
  if (raw == null || raw === "") return 0;
  const normalized = String(raw).trim().replace(/\./g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function splitSpedLine(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) {
    return null;
  }
  return trimmed.slice(1, -1).split("|");
}

export function validateSpedContent(content, { spedType = "EFD_ICMS_IPI" } = {}) {
  const errors = [];
  const warnings = [];

  const rawLines = String(content ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0);

  if (rawLines.length === 0) {
    return {
      valid: false,
      spedType,
      lineCount: 0,
      errors: [{ code: "SPED_EMPTY", line: 0, message: "Arquivo SPED está vazio." }],
      warnings,
    };
  }

  const recordCounts = new Map();
  const blockCounts = new Map();
  const declaredParticipants = new Set();
  const declaredUnits = new Set();
  const declaredItems = new Set();

  const c197Adjustments = [];
  const e111Adjustments = [];
  const declared9900 = [];

  let currentC100 = null;
  let currentD100 = null;
  let currentC195 = false;
  let currentD195 = false;
  let currentF200 = false;
  let current1900 = false;
  let current1910 = false;
  let retF200Total = 0;
  let m200m600Total = 0;
  let hasE113 = false;
  let hasE115 = false;
  let hasE116 = false;

  for (let i = 0; i < rawLines.length; i += 1) {
    const lineNum = i + 1;
    const fields = splitSpedLine(rawLines[i]);
    if (!fields) {
      errors.push({
        code: "SPED_PIPE_STRUCTURE_INVALID",
        line: lineNum,
        message: `Linha ${lineNum} não inicia e termina com delimitador pipe (|).`,
      });
      continue;
    }

    const reg = fields[0];
    recordCounts.set(reg, (recordCounts.get(reg) || 0) + 1);
    const block = reg[0];
    blockCounts.set(block, (blockCounts.get(block) || 0) + 1);

    // Bloco 0 cadastros
    if (reg === "0150" && fields[1]) declaredParticipants.add(fields[1]);
    if (reg === "0190" && fields[1]) declaredUnits.add(fields[1]);
    if (reg === "0200") {
      if (fields[1]) declaredItems.add(fields[1]);
      if (fields[5] && declaredUnits.size > 0 && !declaredUnits.has(fields[5])) {
        errors.push({
          code: "SPED_0200_UNIT_NOT_FOUND",
          line: lineNum,
          record: reg,
          message: `Unidade '${fields[5]}' referenciada no registro 0200 não foi declarada no registro 0190.`,
        });
      }
    }

    // Hierarquia Bloco C
    if (reg === "C100") {
      currentC100 = {
        line: lineNum,
        indOper: fields[1] || "",
        indEmit: fields[2] || "",
        codPart: fields[3] || "",
        codMod: fields[4] || "",
        codSit: fields[5] || "",
      };
      currentC195 = false;

      if (
        !INACTIVE_COD_SIT.has(currentC100.codSit) &&
        currentC100.codPart &&
        declaredParticipants.size > 0 &&
        !declaredParticipants.has(currentC100.codPart)
      ) {
        errors.push({
          code: "SPED_C100_PARTICIPANT_NOT_FOUND",
          line: lineNum,
          record: reg,
          message: `Participante '${currentC100.codPart}' no C100 não declarado no registro 0150.`,
        });
      }
    } else if (reg === "C170") {
      if (!currentC100) {
        errors.push({
          code: "SPED_C170_ORPHAN",
          line: lineNum,
          record: reg,
          message: "Registro C170 encontrado sem registro pai C100.",
        });
      } else {
        if (INACTIVE_COD_SIT.has(currentC100.codSit)) {
          errors.push({
            code: "SPED_C100_INACTIVE_HAS_CHILDREN",
            line: lineNum,
            record: reg,
            message: `Registro C170 não permitido para C100 com COD_SIT=${currentC100.codSit} (Cancelada/Denegada/Inutilizada).`,
          });
        }
        if (currentC100.indEmit === "0" && (currentC100.indOper === "1" || currentC100.codMod === "55")) {
          errors.push({
            code: "SPED_C170_FORBIDDEN_OWN_OUTBOUND",
            line: lineNum,
            record: reg,
            message: "Registro C170 é proibido para NF-e de emissão própria de saída (IND_EMIT=0).",
          });
        }
      }

      const codItem = fields[2];
      const unid = fields[5];
      if (codItem && declaredItems.size > 0 && !declaredItems.has(codItem)) {
        errors.push({
          code: "SPED_C170_ITEM_NOT_FOUND",
          line: lineNum,
          record: reg,
          message: `Item '${codItem}' no C170 não declarado no registro 0200.`,
        });
      }
      if (unid && declaredUnits.size > 0 && !declaredUnits.has(unid)) {
        errors.push({
          code: "SPED_C170_UNIT_NOT_FOUND",
          line: lineNum,
          record: reg,
          message: `Unidade '${unid}' no C170 não declarada no registro 0190.`,
        });
      }
    } else if (reg === "C190") {
      if (!currentC100) {
        errors.push({
          code: "SPED_C190_ORPHAN",
          line: lineNum,
          record: reg,
          message: "Registro C190 encontrado sem registro pai C100.",
        });
      } else if (INACTIVE_COD_SIT.has(currentC100.codSit)) {
        errors.push({
          code: "SPED_C100_INACTIVE_HAS_CHILDREN",
          line: lineNum,
          record: reg,
          message: `Registro C190 não permitido para C100 com COD_SIT=${currentC100.codSit} (Cancelada/Denegada/Inutilizada).`,
        });
      }
    } else if (reg === "C195") {
      if (!currentC100) {
        errors.push({
          code: "SPED_C195_ORPHAN",
          line: lineNum,
          record: reg,
          message: "Registro C195 encontrado sem registro pai C100.",
        });
      }
      currentC195 = true;
    } else if (reg === "C197") {
      if (!currentC195) {
        errors.push({
          code: "SPED_C197_ORPHAN",
          line: lineNum,
          record: reg,
          message: "Registro C197 encontrado sem registro pai C195.",
        });
      }
      const codAj = String(fields[1] || "").trim().toUpperCase();
      const vlIcms = round2(parseSpedNumber(fields[6] ?? fields[4] ?? 0));
      if (!TABLE_53_REGEX.test(codAj)) {
        errors.push({
          code: "SPED_C197_ADJUSTMENT_CODE_INVALID",
          line: lineNum,
          record: reg,
          message: `Código de ajuste C197 inválido pela Tabela 5.3 (esperado 10 caracteres UF+8 dígitos): '${codAj}'.`,
        });
      }
      c197Adjustments.push({ line: lineNum, codAj, value: vlIcms });
    }

    // Hierarquia Bloco D
    if (reg === "D100") {
      currentD100 = { line: lineNum, codPart: fields[3] || "", codSit: fields[5] || "" };
      currentD195 = false;
      if (
        !INACTIVE_COD_SIT.has(currentD100.codSit) &&
        currentD100.codPart &&
        declaredParticipants.size > 0 &&
        !declaredParticipants.has(currentD100.codPart)
      ) {
        errors.push({
          code: "SPED_D100_PARTICIPANT_NOT_FOUND",
          line: lineNum,
          record: reg,
          message: `Participante '${currentD100.codPart}' no D100 não declarado no registro 0150.`,
        });
      }
    } else if (reg === "D190") {
      if (!currentD100) {
        errors.push({
          code: "SPED_D190_ORPHAN",
          line: lineNum,
          record: reg,
          message: "Registro D190 encontrado sem registro pai D100.",
        });
      }
    } else if (reg === "D195") {
      if (!currentD100) {
        errors.push({
          code: "SPED_D195_ORPHAN",
          line: lineNum,
          record: reg,
          message: "Registro D195 encontrado sem registro pai D100.",
        });
      }
      currentD195 = true;
    } else if (reg === "D197") {
      if (!currentD195) {
        errors.push({
          code: "SPED_D197_ORPHAN",
          line: lineNum,
          record: reg,
          message: "Registro D197 encontrado sem registro pai D195.",
        });
      }
      const codAj = String(fields[1] || "").trim().toUpperCase();
      if (!TABLE_53_REGEX.test(codAj)) {
        errors.push({
          code: "SPED_D197_ADJUSTMENT_CODE_INVALID",
          line: lineNum,
          record: reg,
          message: `Código de ajuste D197 inválido pela Tabela 5.3: '${codAj}'.`,
        });
      }
    }

    // Bloco E — Códigos de Ajuste (Tabelas 5.1.1 e 5.2)
    if (reg === "E111") {
      const codAj = String(fields[1] || "").trim().toUpperCase();
      const vlAj = round2(parseSpedNumber(fields[3] ?? 0));
      if (!TABLE_511_REGEX.test(codAj)) {
        errors.push({
          code: "SPED_E111_ADJUSTMENT_CODE_INVALID",
          line: lineNum,
          record: reg,
          message: `Código de ajuste E111 inválido pela Tabela 5.1.1 (esperado 8 caracteres UF+6 dígitos): '${codAj}'.`,
        });
      } else {
        const ufPrefix = codAj.slice(0, 2);
        const digit4 = codAj[3];
        if (!VALID_SPED_UFS.has(ufPrefix)) {
          errors.push({
            code: "SPED_E111_UF_INVALID",
            line: lineNum,
            record: reg,
            message: `Prefixo de UF '${ufPrefix}' inválido na Tabela 5.1.1 (E111): '${codAj}'.`,
          });
        }
        if (!["0", "1", "2", "3", "4", "5"].includes(digit4)) {
          errors.push({
            code: "SPED_E111_FOURTH_DIGIT_INVALID",
            line: lineNum,
            record: reg,
            message: `4º dígito '${digit4}' inválido no código E111 '${codAj}' (esperado 0 a 5 conforme Tabela 5.1.1).`,
          });
        }
      }
      e111Adjustments.push({ line: lineNum, codAj, value: vlAj });
    } else if (reg === "E112" || reg === "E113") {
      if (reg === "E113") hasE113 = true;
      if ((recordCounts.get("E111") || 0) === 0) {
        errors.push({
          code: `SPED_${reg}_ORPHAN`,
          line: lineNum,
          record: reg,
          message: `Registro ${reg} encontrado sem registro pai E111.`,
        });
      }
    } else if (reg === "E115") {
      hasE115 = true;
      const codInf = String(fields[1] || "").trim().toUpperCase();
      if (!TABLE_52_REGEX.test(codInf)) {
        errors.push({
          code: "SPED_E115_CODE_INVALID",
          line: lineNum,
          record: reg,
          message: `Código E115 inválido pela Tabela 5.2: '${codInf}'.`,
        });
      }
    } else if (reg === "E116") {
      hasE116 = true;
      const codOr = String(fields[1] || "").trim();
      const vlOr = parseSpedNumber(fields[2]);
      if (!codOr || Number.isNaN(vlOr) || vlOr < 0) {
        errors.push({
          code: "SPED_E116_INVALID",
          line: lineNum,
          record: reg,
          message: "Registro E116 exige código de obrigação (COD_OR) e valor (VL_OR) válidos.",
        });
      }
    }

    // Bloco F — RET (EFD-Contribuições: F200, F205, F210)
    if (reg === "F200") {
      currentF200 = true;
      const vlTotRec = parseSpedNumber(fields[8] ?? fields[7] ?? fields[6] ?? 0);
      if (!fields[1] || !fields[2] || Number.isNaN(vlTotRec) || vlTotRec < 0) {
        errors.push({
          code: "SPED_RET_F200_INVALID",
          line: lineNum,
          record: reg,
          message: "Registro F200 (RET) exige IND_OPER, UNID_IMOB e valor de receita válidos.",
        });
      } else {
        retF200Total = round2(retF200Total + vlTotRec);
      }
      // Valida alíquota RET (4% padrão ou 1% PMCMV) se presente no campo 12 (ALIQ_PIS/COFINS agregada)
      const aliqRet = fields[12] ? parseSpedNumber(fields[12]) : null;
      if (aliqRet !== null && !Number.isNaN(aliqRet) && aliqRet > 0 && ![1, 4].includes(aliqRet)) {
        errors.push({
          code: "SPED_RET_F200_RATE_INVALID",
          line: lineNum,
          record: reg,
          message: `Alíquota RET (${aliqRet}%) inválida no F200: esperado 4% (padrão) ou 1% (PMCMV).`,
        });
      }
    } else if (reg === "F205" || reg === "F210") {
      if (!currentF200) {
        errors.push({
          code: `SPED_RET_${reg}_ORPHAN`,
          line: lineNum,
          record: reg,
          message: `Registro ${reg} (RET) encontrado sem registro pai F200.`,
        });
      }
    }

    // Bloco M — Apuração e Ajustes EFD-Contribuições (M200, M600, M110, M220, M510, M620)
    if (reg === "M200" || reg === "M600") {
      const vlTot = parseSpedNumber(fields[1] ?? 0);
      if (!Number.isNaN(vlTot) && vlTot > 0) {
        m200m600Total = round2(m200m600Total + vlTot);
      }
    }
    if (["M110", "M220", "M510", "M620"].includes(reg)) {
      const indAj = String(fields[1] || "").trim();
      const vlAj = parseSpedNumber(fields[2]);
      const codAj = String(fields[3] || "").trim();
      if (!["0", "1"].includes(indAj) || Number.isNaN(vlAj) || vlAj <= 0 || !CONTRIB_AJ_CODE_REGEX.test(codAj)) {
        errors.push({
          code: `SPED_${reg}_ADJUSTMENT_INVALID`,
          line: lineNum,
          record: reg,
          message: `Registro ${reg} possui IND_AJ (${indAj}), VL_AJ (${fields[2]}) ou COD_AJ (${codAj}) inválido.`,
        });
      }
    }

    // Bloco 1 — Sub-apuração estadual RET (1900 / 1910 / 1920)
    if (reg === "1900") {
      current1900 = true;
      current1910 = false;
      const indApur = String(fields[1] || "").trim();
      const descr = String(fields[2] || "").trim();
      if (!["3", "4", "5", "6", "7", "8"].includes(indApur) || !descr) {
        errors.push({
          code: "SPED_RET_1900_INVALID",
          line: lineNum,
          record: reg,
          message: "Registro 1900 exige IND_APUR_ICMS entre 3 e 8 e descrição complementar.",
        });
      }
    } else if (reg === "1910") {
      if (!current1900) {
        errors.push({
          code: "SPED_RET_1910_ORPHAN",
          line: lineNum,
          record: reg,
          message: "Registro 1910 (período de sub-apuração) encontrado sem registro pai 1900.",
        });
      }
      current1910 = true;
    } else if (reg === "1920") {
      if (!current1900 && !current1910) {
        errors.push({
          code: "SPED_RET_1920_ORPHAN",
          line: lineNum,
          record: reg,
          message: "Registro 1920 (sub-apuração estadual) encontrado sem registro pai 1900/1910.",
        });
      }
    }

    // Bloco 9 — 9900
    if (reg === "9900") {
      declared9900.push({
        line: lineNum,
        targetReg: fields[1],
        declaredCount: Number(fields[2]),
      });
    }

    // Encerramento de blocos (X990) e arquivo (9999)
    if (/^[0CDEFHM19]990$/.test(reg)) {
      const expected = blockCounts.get(block) || 0;
      const declared = Number(fields[1]);
      if (declared !== expected) {
        errors.push({
          code: `SPED_${reg}_COUNT_MISMATCH`,
          line: lineNum,
          record: reg,
          message: `Totalizador ${reg} informa ${declared} linha(s), mas o bloco ${block} possui ${expected} linha(s).`,
        });
      }
    }

    if (reg === "9999") {
      const declaredTotal = Number(fields[1]);
      if (declaredTotal !== rawLines.length) {
        errors.push({
          code: "SPED_9999_COUNT_MISMATCH",
          line: lineNum,
          record: reg,
          message: `Totalizador 9999 informa ${declaredTotal} linha(s), mas o arquivo possui ${rawLines.length} linha(s).`,
        });
      }
    }
  }

  // Integridade obrigatória do Bloco 0 e Bloco 9
  for (const requiredReg of ["0000", "0001", "0990", "9001", "9990", "9999"]) {
    if (!recordCounts.has(requiredReg)) {
      errors.push({
        code: `SPED_MISSING_${requiredReg}`,
        line: 0,
        record: requiredReg,
        message: `Registro obrigatório ${requiredReg} ausente no arquivo SPED.`,
      });
    }
  }

  // Conferência de 9900
  for (const entry of declared9900) {
    const actual = recordCounts.get(entry.targetReg) || 0;
    if (entry.declaredCount !== actual) {
      errors.push({
        code: "SPED_9900_COUNT_MISMATCH",
        line: entry.line,
        record: "9900",
        message: `Registro 9900 declara ${entry.declaredCount} ocorrência(s) de '${entry.targetReg}', mas existem ${actual}.`,
      });
    }
  }

  // Obrigatoriedade de filhos do E111 (4º dígito: 4 -> E115, 5 -> E116; 0/2 -> aviso E113)
  for (const e111 of e111Adjustments) {
    if (TABLE_511_REGEX.test(e111.codAj)) {
      const d4 = e111.codAj[3];
      if (d4 === "4" && !hasE115) {
        errors.push({
          code: "SPED_E111_DEDUCAO_REQUIRES_E115",
          line: e111.line,
          record: "E111",
          message: `Ajuste E111 '${e111.codAj}' (4º dígito=4, Dedução) exige registro E115 correspondente.`,
        });
      }
      if (d4 === "5" && !hasE116) {
        errors.push({
          code: "SPED_E111_DEBITO_ESPECIAL_REQUIRES_E116",
          line: e111.line,
          record: "E111",
          message: `Ajuste E111 '${e111.codAj}' (4º dígito=5, Débito Especial) exige registro E116 correspondente.`,
        });
      }
      if ((d4 === "0" || d4 === "2") && !hasE113) {
        warnings.push({
          code: "SPED_E111_RECOMMEND_E113",
          line: e111.line,
          record: "E111",
          message: `Ajuste E111 '${e111.codAj}' recomenda detalhamento por documento fiscal em E113.`,
        });
      }
    }
  }

  // Segregação RET (F200) vs apuração comum (M200/M600)
  if (retF200Total > 0 && m200m600Total >= retF200Total) {
    errors.push({
      code: "SPED_RET_DUPLICATE_M200_M600",
      line: 0,
      record: "F200",
      message: `Receita RET no F200 (R$ ${retF200Total.toFixed(2)}) não pode ser duplicada na apuração comum M200/M600 (R$ ${m200m600Total.toFixed(2)}).`,
    });
  }

  // Bloqueio explícito de duplicidade entre C197 e E111
  for (const c197 of c197Adjustments) {
    const duplicate = e111Adjustments.find(
      (e111) =>
        (e111.codAj === c197.codAj || e111.codAj.slice(0, 2) === c197.codAj.slice(0, 2)) &&
        Math.abs(e111.value - c197.value) <= 0.01 &&
        c197.value > 0,
    );
    if (duplicate) {
      errors.push({
        code: "SPED_ADJUSTMENT_DUPLICATE_C197_E111",
        line: duplicate.line,
        record: "E111",
        message: `Duplicidade de ajuste detectada entre C197 (linha ${c197.line}, ${c197.codAj}, R$ ${c197.value.toFixed(2)}) e E111 (linha ${duplicate.line}, ${duplicate.codAj}, R$ ${duplicate.value.toFixed(2)}).`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    spedType,
    lineCount: rawLines.length,
    recordCounts: Object.fromEntries(recordCounts),
    errors,
    warnings,
  };
}

export function buildSped9900AndBlock9(linesWithoutBlock9) {
  const counts = new Map();
  for (const line of linesWithoutBlock9) {
    const fields = splitSpedLine(line);
    if (!fields) continue;
    counts.set(fields[0], (counts.get(fields[0]) || 0) + 1);
  }

  const block9 = ["|9001|0|"];
  counts.set("9001", 1);
  counts.set("9990", 1);
  counts.set("9999", 1);
  const total9900 = counts.size + 1; // inclui o próprio 9900
  counts.set("9900", total9900);

  for (const [reg, qty] of counts.entries()) {
    block9.push(`|9900|${reg}|${qty}|`);
  }
  block9.push(`|9990|${block9.length + 1}|`);
  const totalLines = linesWithoutBlock9.length + block9.length + 1;
  block9.push(`|9999|${totalLines}|`);
  return [...linesWithoutBlock9, ...block9];
}

export function sanitizeSpedTextField(value) {
  return String(value ?? "")
    .replace(/\|/g, " ")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function autoFixSpedContent(content, { spedType = "EFD_ICMS_IPI" } = {}) {
  const fixesApplied = [];
  const rawLines = String(content ?? "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0);

  if (rawLines.length === 0) {
    return {
      fixedContent: "",
      fixesApplied,
      validation: validateSpedContent("", { spedType }),
    };
  }

  // 1. Enquadramento pipe |...| e remoção de filhos proibidos em C100 inativo (02/04/05) e Bloco 9 antigo
  const cleanedRows = [];
  let currentC100Sit = null;
  for (let i = 0; i < rawLines.length; i += 1) {
    let line = rawLines[i].trim();
    if (!line.startsWith("|") || !line.endsWith("|")) {
      line = `|${line.replace(/^\|+|\|+$/g, "")}|`;
      fixesApplied.push({
        code: "SPED_FIX_PIPE_BOUNDARY",
        line: i + 1,
        description: `Linha ${i + 1} enquadrada com delimitadores '|'.`,
      });
    }
    const fields = line.slice(1, -1).split("|");
    const reg = fields[0];

    // Descarta bloco 9 antigo para reconstruir 9001/9900/9990/9999 com exatidão
    if (reg === "9001" || reg === "9900" || reg === "9990" || reg === "9999") {
      continue;
    }

    if (reg === "C100") {
      currentC100Sit = fields[5] || "";
      cleanedRows.push({ reg, fields });
      continue;
    }
    if ((reg === "C170" || reg === "C190") && INACTIVE_COD_SIT.has(currentC100Sit)) {
      fixesApplied.push({
        code: "SPED_REMOVE_INACTIVE_C100_CHILD",
        line: i + 1,
        description: `Removido registro ${reg} filho de C100 com COD_SIT=${currentC100Sit}.`,
      });
      continue;
    }

    cleanedRows.push({ reg, fields });
  }

  // 2. Recalcula encerramentos de bloco (0990, C990, D990, E990, F990, H990, M990, 1990)
  const blockCounts = new Map();
  for (const row of cleanedRows) {
    const block = row.reg[0];
    blockCounts.set(block, (blockCounts.get(block) || 0) + 1);
  }

  const linesWithoutBlock9 = cleanedRows.map((row) => {
    if (/^[0CDEFHM1]990$/.test(row.reg)) {
      const expected = String(blockCounts.get(row.reg[0]) || 0);
      if (row.fields[1] !== expected) {
        fixesApplied.push({
          code: `SPED_RECALC_${row.reg}`,
          record: row.reg,
          description: `Totalizador ${row.reg} recalculado de ${row.fields[1] || "vazio"} para ${expected}.`,
        });
        return `|${row.reg}|${expected}|`;
      }
    }
    return `|${row.fields.join("|")}|`;
  });

  // 3. Reconstrói Bloco 9 (9001, 9900, 9990, 9999)
  const rebuiltLines = buildSped9900AndBlock9(linesWithoutBlock9);
  fixesApplied.push({
    code: "SPED_REBUILD_BLOCK_9",
    record: "9999",
    description: `Bloco 9 (9900/9990/9999) recalculado para ${rebuiltLines.length} linha(s).`,
  });

  const fixedContent = `${rebuiltLines.join("\r\n")}\r\n`;
  const validation = validateSpedContent(fixedContent, { spedType });

  return {
    fixedContent,
    fixesApplied,
    validation,
  };
}
