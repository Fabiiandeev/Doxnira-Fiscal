import { XMLParser } from "fast-xml-parser";

import { AppError } from "../utils/app-error.js";
import { extractTakerFromCte, validateCtePayload } from "./cte-validation.service.js";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
});

function findAll(node, key, results = []) {
  if (!node || typeof node !== "object") return results;
  if (Object.prototype.hasOwnProperty.call(node, key)) {
    const values = Array.isArray(node[key]) ? node[key] : [node[key]];
    results.push(...values);
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach((item) => findAll(item, key, results));
    else findAll(value, key, results);
  }
  return results;
}

function first(node, key) {
  return findAll(node, key)[0];
}

function value(input) {
  if (input == null) return null;
  if (typeof input === "object") return input["#text"] ?? null;
  return String(input);
}

export function parseCteXml(xml) {
  let parsed;
  try {
    parsed = parser.parse(xml);
  } catch {
    throw new AppError("XML de CT-e inválido.", "CTE_XML_INVALID", 422);
  }
  const infCte = first(parsed, "infCte");
  const accessKey =
    value(first(parsed, "chCTe")) ||
    value(infCte?.["@_Id"])?.replace(/^CTe/, "") ||
    null;
  if (!accessKey || !/^\d{44}$/.test(accessKey)) {
    throw new AppError("Chave do CT-e inválida.", "CTE_ACCESS_KEY_INVALID", 422);
  }
  const issuer = first(parsed, "emit") || {};
  const recipient = first(parsed, "dest") || {};
  const rem = first(parsed, "rem") || null;
  const exped = first(parsed, "exped") || null;
  const receb = first(parsed, "receb") || null;
  const toma3 = first(parsed, "toma3") || null;
  const toma4 = first(parsed, "toma4") || null;
  const indIEToma = value(first(parsed, "indIEToma"));
  const versao = value(infCte?.["@_versao"]);
  const modelo = value(first(parsed, "mod"));
  const tpEmis = value(first(parsed, "tpEmis"));
  const tpAmb = value(first(parsed, "tpAmb")) || "1";
  const emissionDate = value(first(parsed, "dhEmi"));
  const vTPrest = Number(value(first(parsed, "vTPrest")) || 0);
  const rawVRec = value(first(parsed, "vRec"));
  const vRec = rawVRec !== null ? Number(rawVRec) : null;
  const rntrc = value(first(parsed, "RNTRC"));
  const infCteTags =
    infCte && typeof infCte === "object"
      ? Object.keys(infCte).filter((k) => !k.startsWith("@_"))
      : [];

  const componentes = findAll(parsed, "Comp")
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      xNome: value(item.xNome),
      vComp: Number(value(item.vComp) || 0),
    }));

  const rawReferencedNfeKeys = [...findAll(parsed, "chave"), ...findAll(parsed, "chNFe")]
    .map(value)
    .filter((key) => /^\d{44}$/.test(key || ""));
  const referencedNfeKeys = [...new Set(rawReferencedNfeKeys)];

  const infNF = findAll(parsed, "infNF")
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      nDoc: value(item.nDoc),
      mod: value(item.mod),
      serie: value(item.serie),
      dEmi: value(item.dEmi),
      vNF: Number(value(item.vNF) || 0),
    }));

  const infOutros = findAll(parsed, "infOutros")
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      tpDoc: value(item.tpDoc),
      descOutros: value(item.descOutros),
      nDoc: value(item.nDoc),
      dEmi: value(item.dEmi),
      vDocFisc: Number(value(item.vDocFisc) || 0),
    }));

  const icmsNode = first(parsed, "ICMS");
  let icms = null;
  if (icmsNode && typeof icmsNode === "object") {
    const groupKey = Object.keys(icmsNode).find((k) => !k.startsWith("@_"));
    if (groupKey) {
      const inner = icmsNode[groupKey] || {};
      icms = {
        group: groupKey,
        CST: value(inner.CST),
        vBC: inner.vBC !== undefined ? Number(value(inner.vBC) || 0) : null,
        pICMS: inner.pICMS !== undefined ? Number(value(inner.pICMS) || 0) : null,
        vICMS: inner.vICMS !== undefined ? Number(value(inner.vICMS) || 0) : null,
      };
    }
  }

  const ibsCbsNode = first(parsed, "IBSCBS");
  const ibsCbs =
    ibsCbsNode && typeof ibsCbsNode === "object"
      ? {
          CST: value(ibsCbsNode.CST),
          cClassTrib: value(ibsCbsNode.cClassTrib),
          vBC: ibsCbsNode.vBC !== undefined ? Number(value(ibsCbsNode.vBC) || 0) : null,
        }
      : null;

  const tomador = extractTakerFromCte({
    toma3,
    toma4,
    rem,
    exped,
    receb,
    dest: recipient,
    indIEToma,
  });

  const validation = validateCtePayload({
    accessKey,
    versao,
    modelo,
    tpEmis,
    tpAmb,
    emissionDate,
    infCteTags,
    tomador,
    toma3,
    toma4,
    indIEToma,
    componentes,
    vTPrest,
    vRec,
    totalAmount: vTPrest,
    rntrc,
    icms,
    ibsCbs,
    infNF,
    infOutros,
    rawReferencedNfeKeys,
    referencedNfeKeys,
  });

  return {
    accessKey,
    versao,
    modelo,
    tpEmis,
    rntrc,
    number: value(first(parsed, "nCT")),
    series: value(first(parsed, "serie")),
    emissionDate,
    issuerCnpj: value(issuer.CNPJ || issuer.CPF),
    issuerName: value(issuer.xNome),
    recipientCnpj: value(recipient.CNPJ || recipient.CPF),
    recipientName: value(recipient.xNome),
    tomador,
    componentes,
    vRec,
    icms,
    ibsCbs,
    infNF,
    infOutros,
    totalAmount: vTPrest,
    status: value(first(parsed, "cStat")) === "101" ? "CANCELLED" : "AUTHORIZED",
    rawReferencedNfeKeys,
    referencedNfeKeys,
    validation,
  };
}
