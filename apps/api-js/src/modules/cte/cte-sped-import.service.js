import crypto from "node:crypto";

import { prisma } from "../../config/prisma.js";
import { AppError } from "../../utils/app-error.js";
import { autoFixSpedContent } from "../../services/sped-validation.service.js";

function round2(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function parseSpedNumber(raw) {
  if (raw == null || raw === "") return 0;
  const normalized = String(raw).trim().replace(/\./g, "").replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

function formatSpedDecimal(value) {
  return Number(value || 0).toFixed(2).replace(".", ",");
}

function parseSpedDate(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length !== 8) return null;
  const dd = Number(digits.slice(0, 2));
  const mm = Number(digits.slice(2, 4));
  const yyyy = Number(digits.slice(4, 8));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  return new Date(Date.UTC(yyyy, mm - 1, dd, 12, 0, 0));
}

function formatSpedDate(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  if (Number.isNaN(d.getTime())) return "01012026";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = String(d.getUTCFullYear()).padStart(4, "0");
  return `${dd}${mm}${yyyy}`;
}

function extractCfopFromRawXml(rawXml) {
  if (!rawXml) return null;
  const match = String(rawXml).match(/<CFOP>\s*(\d{4})\s*<\/CFOP>/i);
  return match ? match[1] : null;
}

/**
 * Valida a estrutura de pipes `|` e extrai metadados (0000) + registros CT-e (D100 / D190).
 */
export function parseSpedCteContent(content) {
  const raw = String(content || "");
  const lines = raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    throw new AppError("Arquivo SPED vazio.", "SPED_IMPORT_EMPTY", 422);
  }

  let periodLabel = null;
  let companyName = null;
  let cnpj = null;
  let spedType = "EFD_ICMS_IPI";
  const cteRecords = [];
  let currentD100 = null;

  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const trimmed = lines[i].trim();
    if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) {
      throw new AppError(
        `Layout SPED inválido na linha ${lineNum}: a linha deve iniciar e terminar com pipe (|).`,
        "SPED_INVALID_PIPE_LAYOUT",
        422,
        { details: { line: lineNum, content: trimmed.slice(0, 120) } },
      );
    }

    const fields = trimmed.slice(1, -1).split("|");
    const reg = String(fields[0] || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(reg)) {
      throw new AppError(
        `Código de registro SPED inválido na linha ${lineNum}: "${reg || "(vazio)"}".`,
        "SPED_INVALID_REGISTER",
        422,
        { details: { line: lineNum, register: reg } },
      );
    }

    if (reg === "0000") {
      const dtIni = String(fields[3] || "").replace(/\D/g, "");
      const dtFin = String(fields[4] || "").replace(/\D/g, "");
      if (dtIni.length === 8) {
        periodLabel = `${dtIni.slice(2, 4)}/${dtIni.slice(4, 8)}`;
      } else if (dtFin.length === 8) {
        periodLabel = `${dtFin.slice(2, 4)}/${dtFin.slice(4, 8)}`;
      }
      companyName = String(fields[5] || "").trim() || null;
      const rawCnpj = String(fields[6] || "").replace(/\D/g, "");
      cnpj = rawCnpj.length === 14 ? rawCnpj : rawCnpj || null;
      if (String(fields[1] || "").trim() === "006") {
        spedType = "EFD_CONTRIBUICOES";
      }
    } else if (reg === "D100") {
      // Layout D100 EFD ICMS/IPI:
      // 0:REG 1:IND_OPER 2:IND_EMIT 3:COD_PART 4:COD_MOD 5:COD_SIT 6:SER 7:SUB 8:NUM_DOC
      // 9:CHV_CTE 10:DT_DOC 11:DT_A_P 12:TP_CT-e 13:CHV_CTE_REF 14:VL_DOC 15:VL_DESC ...
      const model = String(fields[4] || "57").trim();
      const codSit = String(fields[5] || "00").trim();
      const series = String(fields[6] || "1").trim();
      const number = String(fields[8] || "").trim();
      const accessKey = String(fields[9] || "").replace(/\D/g, "");
      const emissionDate = parseSpedDate(fields[10]);
      const amount = round2(parseSpedNumber(fields[14]));

      currentD100 = {
        lineNumber: lineNum,
        d190LineNumber: null,
        indOper: String(fields[1] || "1").trim(),
        codPart: String(fields[3] || "").trim(),
        model,
        codSit,
        series,
        number,
        accessKey,
        emissionDate: emissionDate ? emissionDate.toISOString() : null,
        amount,
        cfop: null,
        cstIcms: null,
      };
      cteRecords.push(currentD100);
    } else if (reg === "D190" && currentD100) {
      // 0:REG 1:CST_ICMS 2:CFOP 3:ALIQ_ICMS 4:VL_OPR 5:VL_BC_ICMS 6:VL_ICMS
      if (!currentD100.cfop) {
        currentD100.d190LineNumber = lineNum;
        currentD100.cstIcms = String(fields[1] || "").trim() || null;
        currentD100.cfop = String(fields[2] || "").trim() || null;
      }
    }
  }

  return {
    spedType,
    periodLabel,
    companyName,
    cnpj,
    totalLines: lines.length,
    lines,
    cteRecords,
  };
}

/**
 * Compara registros D100/D190 do SPED com os CT-es do banco (`TransportDocument`).
 */
export function compareSpedCtesWithSystem(spedCtes = [], systemCtes = []) {
  const byKey = new Map();
  const byNumSeries = new Map();

  for (const sys of systemCtes) {
    const key = String(sys.accessKey || "").replace(/\D/g, "");
    if (key) byKey.set(key, sys);
    const numKey = `${String(sys.series || "1").replace(/^0+/, "") || "1"}:${String(sys.number || "").replace(/^0+/, "")}`;
    if (sys.number) byNumSeries.set(numKey, sys);
  }

  const matchedSystemIds = new Set();
  const divergences = [];

  for (let i = 0; i < spedCtes.length; i += 1) {
    const sped = spedCtes[i];
    const numKey = `${String(sped.series || "1").replace(/^0+/, "") || "1"}:${String(sped.number || "").replace(/^0+/, "")}`;
    let sys = sped.accessKey ? byKey.get(sped.accessKey) : null;
    let keyMismatch = false;

    if (!sys && sped.number && byNumSeries.has(numKey)) {
      sys = byNumSeries.get(numKey);
      if (sys && sped.accessKey && sys.accessKey && sped.accessKey !== sys.accessKey) {
        keyMismatch = true;
      }
    }

    if (!sys) {
      divergences.push({
        id: `div-sped-${i + 1}`,
        type: "MISSING_IN_SYSTEM",
        severity: "WARNING",
        lineNumber: sped.lineNumber,
        d190LineNumber: sped.d190LineNumber,
        number: sped.number || null,
        series: sped.series || "1",
        accessKey: sped.accessKey || null,
        spedAmount: round2(sped.amount),
        systemAmount: null,
        spedCfop: sped.cfop || null,
        systemCfop: null,
        spedAccessKey: sped.accessKey || null,
        systemAccessKey: null,
        systemCteId: null,
        emissionDate: sped.emissionDate,
        message: `CT-e nº ${sped.number || "-"} (linha ${sped.lineNumber}) presente no SPED, mas ausente no sistema.`,
        resolved: false,
      });
      continue;
    }

    matchedSystemIds.add(sys.id);
    const sysAmount = round2(Number(sys.totalAmount || 0));
    const spedAmount = round2(Number(sped.amount || 0));
    const sysCfop = extractCfopFromRawXml(sys.rawXml) || (sys.uf && sys.uf !== "SP" ? "6353" : "5353");

    if (keyMismatch) {
      divergences.push({
        id: `div-key-${sys.id}`,
        type: "KEY_MISMATCH",
        severity: "ERROR",
        lineNumber: sped.lineNumber,
        d190LineNumber: sped.d190LineNumber,
        number: sped.number || sys.number,
        series: sped.series || sys.series || "1",
        accessKey: sys.accessKey,
        spedAmount,
        systemAmount: sysAmount,
        spedCfop: sped.cfop || null,
        systemCfop: sysCfop,
        spedAccessKey: sped.accessKey,
        systemAccessKey: sys.accessKey,
        systemCteId: sys.id,
        emissionDate: sped.emissionDate || (sys.emissionDate ? new Date(sys.emissionDate).toISOString() : null),
        message: `Chave de acesso divergente no CT-e nº ${sped.number || sys.number} (SPED vs Sistema).`,
        resolved: false,
      });
    } else if (Math.abs(spedAmount - sysAmount) > 0.01) {
      divergences.push({
        id: `div-val-${sys.id}`,
        type: "VALUE_MISMATCH",
        severity: "ERROR",
        lineNumber: sped.lineNumber,
        d190LineNumber: sped.d190LineNumber,
        number: sped.number || sys.number,
        series: sped.series || sys.series || "1",
        accessKey: sys.accessKey,
        spedAmount,
        systemAmount: sysAmount,
        spedCfop: sped.cfop || null,
        systemCfop: sysCfop,
        spedAccessKey: sped.accessKey,
        systemAccessKey: sys.accessKey,
        systemCteId: sys.id,
        emissionDate: sped.emissionDate || (sys.emissionDate ? new Date(sys.emissionDate).toISOString() : null),
        message: `Divergência de valor no CT-e nº ${sped.number || sys.number}: SPED R$ ${spedAmount.toFixed(2)} × Sistema R$ ${sysAmount.toFixed(2)}.`,
        resolved: false,
      });
    } else if (sped.cfop && sysCfop && sped.cfop !== sysCfop) {
      divergences.push({
        id: `div-cfop-${sys.id}`,
        type: "CFOP_MISMATCH",
        severity: "WARNING",
        lineNumber: sped.lineNumber,
        d190LineNumber: sped.d190LineNumber,
        number: sped.number || sys.number,
        series: sped.series || sys.series || "1",
        accessKey: sys.accessKey,
        spedAmount,
        systemAmount: sysAmount,
        spedCfop: sped.cfop,
        systemCfop: sysCfop,
        spedAccessKey: sped.accessKey,
        systemAccessKey: sys.accessKey,
        systemCteId: sys.id,
        emissionDate: sped.emissionDate || (sys.emissionDate ? new Date(sys.emissionDate).toISOString() : null),
        message: `Divergência de CFOP no CT-e nº ${sped.number || sys.number}: SPED ${sped.cfop} × Sistema ${sysCfop}.`,
        resolved: false,
      });
    } else {
      divergences.push({
        id: `match-${sys.id}`,
        type: "MATCH",
        severity: "OK",
        lineNumber: sped.lineNumber,
        d190LineNumber: sped.d190LineNumber,
        number: sped.number || sys.number,
        series: sped.series || sys.series || "1",
        accessKey: sys.accessKey,
        spedAmount,
        systemAmount: sysAmount,
        spedCfop: sped.cfop || sysCfop,
        systemCfop: sysCfop,
        spedAccessKey: sped.accessKey,
        systemAccessKey: sys.accessKey,
        systemCteId: sys.id,
        emissionDate: sped.emissionDate || (sys.emissionDate ? new Date(sys.emissionDate).toISOString() : null),
        message: `CT-e nº ${sped.number || sys.number} conferido sem divergências.`,
        resolved: true,
      });
    }
  }

  for (const sys of systemCtes) {
    if (matchedSystemIds.has(sys.id)) continue;
    divergences.push({
      id: `div-sys-${sys.id}`,
      type: "MISSING_IN_SPED",
      severity: "WARNING",
      lineNumber: null,
      d190LineNumber: null,
      number: sys.number || null,
      series: sys.series || "1",
      accessKey: sys.accessKey,
      spedAmount: null,
      systemAmount: round2(Number(sys.totalAmount || 0)),
      spedCfop: null,
      systemCfop: extractCfopFromRawXml(sys.rawXml) || "5353",
      spedAccessKey: null,
      systemAccessKey: sys.accessKey,
      systemCteId: sys.id,
      emissionDate: sys.emissionDate ? new Date(sys.emissionDate).toISOString() : null,
      message: `CT-e nº ${sys.number || "-"} existe no sistema, mas falta incluir no SPED.`,
      resolved: false,
    });
  }

  return divergences;
}

/**
 * Aplica uma correção em um conteúdo SPED (atualizando linha D100/D190 ou inserindo D100 faltante)
 * e regenera contadores via `autoFixSpedContent`.
 */
export function applySpedLineCorrection(content, divergence, { field, newValue } = {}) {
  const lines = String(content || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  if (divergence.type === "MISSING_IN_SPED") {
    const dt = formatSpedDate(divergence.emissionDate);
    const amountStr = formatSpedDecimal(newValue != null ? Number(newValue) : divergence.systemAmount || 0);
    const cfop = divergence.systemCfop || "5353";
    const d100 = `|D100|1|0||57|00|${divergence.series || "1"}||${divergence.number || "1"}|${divergence.systemAccessKey || ""}|${dt}|${dt}|0||${amountStr}|0,00|0|${amountStr}|${amountStr}|0,00|0,00|0,00||`;
    const d190 = `|D190|000|${cfop}|12,00|${amountStr}|${amountStr}|${formatSpedDecimal(round2((divergence.systemAmount || 0) * 0.12))}|0,00||`;

    const d990Index = lines.findIndex((l) => l.trim().startsWith("|D990|"));
    if (d990Index >= 0) {
      lines.splice(d990Index, 0, d100, d190);
    } else {
      const b9Index = lines.findIndex((l) => l.trim().startsWith("|9001|"));
      if (b9Index >= 0) {
        lines.splice(b9Index, 0, "|D001|0|", d100, d190, "|D990|4|");
      } else {
        lines.push(d100, d190);
      }
    }
  } else if (divergence.lineNumber && divergence.lineNumber >= 1 && divergence.lineNumber <= lines.length) {
    if (field === "cfop" && divergence.d190LineNumber && divergence.d190LineNumber <= lines.length) {
      const idx = divergence.d190LineNumber - 1;
      const fields = lines[idx].trim().slice(1, -1).split("|");
      fields[2] = String(newValue || divergence.systemCfop || "5353").trim();
      lines[idx] = `|${fields.join("|")}|`;
    } else {
      const idx = divergence.lineNumber - 1;
      const fields = lines[idx].trim().slice(1, -1).split("|");
      if (field === "accessKey") {
        fields[9] = String(newValue || divergence.systemAccessKey || "").replace(/\D/g, "");
      } else {
        // default: amount (VL_DOC = index 14, VL_SERV = 17, VL_BC_ICMS = 18)
        const formatted = formatSpedDecimal(newValue != null ? Number(newValue) : divergence.systemAmount || 0);
        fields[14] = formatted;
        if (fields.length > 17 && fields[17]) fields[17] = formatted;
        if (fields.length > 18 && fields[18]) fields[18] = formatted;
      }
      lines[idx] = `|${fields.join("|")}|`;

      if (field === "amount" && divergence.d190LineNumber && divergence.d190LineNumber <= lines.length) {
        const d190Idx = divergence.d190LineNumber - 1;
        const d190Fields = lines[d190Idx].trim().slice(1, -1).split("|");
        const formatted = formatSpedDecimal(newValue != null ? Number(newValue) : divergence.systemAmount || 0);
        if (d190Fields.length > 4) d190Fields[4] = formatted;
        if (d190Fields.length > 5) d190Fields[5] = formatted;
        lines[d190Idx] = `|${d190Fields.join("|")}|`;
      }
    }
  }

  const fixed = autoFixSpedContent(lines.join("\n"));
  return fixed.fixedContent;
}

export async function importSpedSession(companyId, { fileName, content } = {}, db = prisma) {
  const safeFileName = String(fileName || `SPED_${Date.now()}.txt`).trim().slice(0, 255);
  const parsed = parseSpedCteContent(content);

  const systemCtes = await db.transportDocument.findMany({
    where: { companyId },
    select: {
      id: true,
      accessKey: true,
      number: true,
      series: true,
      emissionDate: true,
      issuerCnpj: true,
      issuerName: true,
      recipientCnpj: true,
      recipientName: true,
      totalAmount: true,
      status: true,
      rawXml: true,
    },
    orderBy: { emissionDate: "desc" },
    take: 500,
  });

  const divergences = compareSpedCtesWithSystem(parsed.cteRecords, systemCtes);
  const openDivergences = divergences.filter((d) => d.type !== "MATCH").length;

  const session = await db.spedImportSession.create({
    data: {
      companyId,
      fileName: safeFileName,
      spedType: parsed.spedType,
      periodLabel: parsed.periodLabel,
      cnpj: parsed.cnpj,
      originalContent: String(content),
      correctedContent: null,
      totalLines: parsed.totalLines,
      cteCount: parsed.cteRecords.length,
      divergencesJson: divergences,
      correctionLogsJson: [],
      status: openDivergences === 0 ? "RECONCILED" : "IMPORTED",
    },
  });

  return {
    session,
    summary: {
      fileName: session.fileName,
      spedType: session.spedType,
      periodLabel: session.periodLabel,
      companyName: parsed.companyName,
      cnpj: session.cnpj,
      totalLines: session.totalLines,
      cteCount: session.cteCount,
      openDivergences,
      matchedCount: divergences.filter((d) => d.type === "MATCH").length,
    },
    divergences,
  };
}

export async function listSpedImportSessions(companyId, db = prisma) {
  const sessions = await db.spedImportSession.findMany({
    where: { companyId },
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

  return {
    data: sessions.map((s) => ({
      ...s,
      hasCorrectedContent: Boolean(s.correctedContent),
      correctedContent: undefined,
    })),
  };
}

export async function importMissingCteFromSped(companyId, importId, { divergenceId } = {}, user = null, db = prisma) {
  const session = await db.spedImportSession.findFirst({
    where: { id: importId, companyId },
  });
  if (!session) {
    throw new AppError("Sessão de importação SPED não encontrada.", "SPED_IMPORT_NOT_FOUND", 404);
  }

  const divergences = Array.isArray(session.divergencesJson) ? [...session.divergencesJson] : [];
  const logs = Array.isArray(session.correctionLogsJson) ? [...session.correctionLogsJson] : [];
  const idx = divergences.findIndex((d) => d.id === divergenceId && d.type === "MISSING_IN_SYSTEM");
  if (idx < 0) {
    throw new AppError("Divergência MISSING_IN_SYSTEM não encontrada nesta importação.", "SPED_DIVERGENCE_NOT_FOUND", 404);
  }

  const div = divergences[idx];
  const accessKey =
    (div.spedAccessKey && div.spedAccessKey.length === 44 ? div.spedAccessKey : null) ||
    `352612${String(session.cnpj || "00000000000191").padStart(14, "0").slice(0, 14)}57001${String(div.number || Date.now()).replace(/\D/g, "").padStart(9, "0").slice(-9)}1000000010`;

  const rawXml = `<CTe><infCte Id="CTe${accessKey}"><ide><mod>57</mod><serie>${div.series || "1"}</serie><nCT>${div.number || "1"}</nCT><CFOP>${div.spedCfop || "5353"}</CFOP></ide><vPrest><vTPrest>${Number(div.spedAmount || 0).toFixed(2)}</vTPrest></vPrest></infCte></CTe>`;
  const rawXmlHash = crypto.createHash("sha256").update(rawXml).digest("hex");

  let cte = await db.transportDocument.findFirst({
    where: { companyId, accessKey },
  });
  if (!cte) {
    cte = await db.transportDocument.create({
      data: {
        companyId,
        accessKey,
        number: div.number || "1",
        series: div.series || "1",
        emissionDate: div.emissionDate ? new Date(div.emissionDate) : new Date(),
        issuerCnpj: session.cnpj || null,
        issuerName: "Importado via SPED Fiscal",
        totalAmount: Number(div.spedAmount || 0),
        status: "AUTHORIZED",
        xmlStorageKey: `cte/${companyId}/${accessKey}.xml`,
        rawXml,
        rawXmlHash,
      },
    });
  }

  const actor = user?.name || user?.email || "Operador";
  const nowIso = new Date().toISOString();
  divergences[idx] = {
    ...div,
    type: "MATCH",
    severity: "OK",
    systemCteId: cte.id,
    systemAmount: Number(cte.totalAmount || 0),
    systemAccessKey: cte.accessKey,
    systemCfop: div.spedCfop || "5353",
    resolved: true,
    message: `CT-e nº ${cte.number} importado para o sistema com sucesso.`,
  };

  logs.push({
    at: nowIso,
    actor,
    divergenceId: div.id,
    action: "IMPORT_MISSING_CTE",
    field: "TransportDocument",
    oldValue: "AUSENTE",
    newValue: `CT-e ${cte.number} (${cte.accessKey})`,
  });

  const remaining = divergences.filter((d) => !d.resolved && d.type !== "MATCH").length;
  const updated = await db.spedImportSession.update({
    where: { id: session.id },
    data: {
      divergencesJson: divergences,
      correctionLogsJson: logs,
      status: remaining === 0 ? "CORRECTED" : "IN_PROGRESS",
    },
  });

  return {
    cte: { ...cte, totalAmount: Number(cte.totalAmount || 0) },
    session: updated,
    divergences,
    correctionLogs: logs,
  };
}

export async function correctSpedDivergence(
  companyId,
  importId,
  { divergenceId, source = "SYSTEM", field, manualValue } = {},
  user = null,
  db = prisma,
) {
  const session = await db.spedImportSession.findFirst({
    where: { id: importId, companyId },
  });
  if (!session) {
    throw new AppError("Sessão de importação SPED não encontrada.", "SPED_IMPORT_NOT_FOUND", 404);
  }

  const divergences = Array.isArray(session.divergencesJson) ? [...session.divergencesJson] : [];
  const logs = Array.isArray(session.correctionLogsJson) ? [...session.correctionLogsJson] : [];
  const idx = divergences.findIndex((d) => d.id === divergenceId);
  if (idx < 0) {
    throw new AppError("Divergência não encontrada.", "SPED_DIVERGENCE_NOT_FOUND", 404);
  }

  const div = divergences[idx];
  const resolvedField =
    field ||
    (div.type === "CFOP_MISMATCH"
      ? "cfop"
      : div.type === "KEY_MISMATCH"
        ? "accessKey"
        : "amount");

  let oldValue;
  let newValue;

  if (resolvedField === "cfop") {
    oldValue = div.spedCfop;
    newValue = source === "MANUAL" && manualValue ? String(manualValue).trim() : div.systemCfop || "5353";
  } else if (resolvedField === "accessKey") {
    oldValue = div.spedAccessKey;
    newValue = source === "MANUAL" && manualValue ? String(manualValue).replace(/\D/g, "") : div.systemAccessKey;
  } else {
    oldValue = div.spedAmount;
    newValue =
      source === "MANUAL" && manualValue != null && manualValue !== ""
        ? round2(Number(manualValue))
        : round2(Number(div.systemAmount ?? div.spedAmount ?? 0));
  }

  const baseContent = session.correctedContent || session.originalContent;
  const correctedContent = applySpedLineCorrection(baseContent, div, {
    field: resolvedField,
    newValue,
  });

  const actor = user?.name || user?.email || "Operador";
  const logEntry = {
    at: new Date().toISOString(),
    actor,
    divergenceId: div.id,
    action: "MANUAL_CORRECTION",
    field: resolvedField,
    oldValue: oldValue != null ? String(oldValue) : "—",
    newValue: newValue != null ? String(newValue) : "—",
  };
  logs.push(logEntry);

  divergences[idx] = {
    ...div,
    spedAmount: resolvedField === "amount" ? Number(newValue) : div.spedAmount,
    spedCfop: resolvedField === "cfop" ? String(newValue) : div.spedCfop,
    spedAccessKey: resolvedField === "accessKey" ? String(newValue) : div.spedAccessKey,
    type: "MATCH",
    severity: "OK",
    resolved: true,
    message: `Corrigido (${resolvedField}: ${logEntry.oldValue} → ${logEntry.newValue}).`,
  };

  const remaining = divergences.filter((d) => !d.resolved && d.type !== "MATCH").length;
  const updated = await db.spedImportSession.update({
    where: { id: session.id },
    data: {
      correctedContent,
      divergencesJson: divergences,
      correctionLogsJson: logs,
      status: remaining === 0 ? "CORRECTED" : "IN_PROGRESS",
    },
  });

  return {
    session: updated,
    divergences,
    correctionLogs: logs,
    logEntry,
  };
}

export async function autoCorrectSpedSession(companyId, importId, user = null, db = prisma) {
  const session = await db.spedImportSession.findFirst({
    where: { id: importId, companyId },
  });
  if (!session) {
    throw new AppError("Sessão de importação SPED não encontrada.", "SPED_IMPORT_NOT_FOUND", 404);
  }

  const divergences = Array.isArray(session.divergencesJson) ? [...session.divergencesJson] : [];
  const logs = Array.isArray(session.correctionLogsJson) ? [...session.correctionLogsJson] : [];
  let workingContent = session.correctedContent || session.originalContent;
  const actor = user?.name || user?.email || "Auto-Correção SPED";
  let correctedCount = 0;

  for (let i = 0; i < divergences.length; i += 1) {
    const div = divergences[i];
    if (div.resolved || div.type === "MATCH" || div.type === "MISSING_IN_SYSTEM") continue;

    const field =
      div.type === "CFOP_MISMATCH"
        ? "cfop"
        : div.type === "KEY_MISMATCH"
          ? "accessKey"
          : "amount";
    const oldValue =
      field === "cfop" ? div.spedCfop : field === "accessKey" ? div.spedAccessKey : div.spedAmount;
    const newValue =
      field === "cfop"
        ? div.systemCfop || "5353"
        : field === "accessKey"
          ? div.systemAccessKey
          : div.systemAmount;

    workingContent = applySpedLineCorrection(workingContent, div, { field, newValue });
    correctedCount += 1;

    logs.push({
      at: new Date().toISOString(),
      actor,
      divergenceId: div.id,
      action: "AUTO_CORRECTION",
      field,
      oldValue: oldValue != null ? String(oldValue) : "AUSENTE",
      newValue: newValue != null ? String(newValue) : "—",
    });

    divergences[i] = {
      ...div,
      spedAmount: field === "amount" ? Number(newValue) : div.spedAmount,
      spedCfop: field === "cfop" ? String(newValue) : div.spedCfop,
      spedAccessKey: field === "accessKey" ? String(newValue) : div.spedAccessKey,
      type: "MATCH",
      severity: "OK",
      resolved: true,
      message: `Corrigido automaticamente (${field}: ${oldValue ?? "AUSENTE"} → ${newValue}).`,
    };
  }

  if (correctedCount === 0) {
    workingContent = autoFixSpedContent(workingContent).fixedContent;
  }

  const remaining = divergences.filter((d) => !d.resolved && d.type !== "MATCH").length;
  const updated = await db.spedImportSession.update({
    where: { id: session.id },
    data: {
      correctedContent: workingContent,
      divergencesJson: divergences,
      correctionLogsJson: logs,
      status: remaining === 0 ? "CORRECTED" : "IN_PROGRESS",
    },
  });

  return {
    session: updated,
    correctedCount,
    divergences,
    correctionLogs: logs,
  };
}
