import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";

import { buildZipBuffer, crc32 } from "../../src/modules/accountant/accountant-zip.service.js";
import {
  ACCOUNTANT_PORTAL_PERMISSION_KEYS,
  DEFAULT_ACCOUNTANT_PORTAL_PERMISSIONS,
  accountantPortalPermissionsSchema,
  hasPortalPermission,
  isFinanceWriteMethod,
  isLinkRevoked,
  mapPortalPermissionsToGranular,
  normalizeAccountantPermissions,
} from "../../src/modules/accountant/accountant-permissions.service.js";

test("buildZipBuffer gera arquivo ZIP real com magic bytes PK\\x03\\x04 e EOCD PK\\x05\\x06", () => {
  const xml1 = "<nfeProc><NFe><infNFe Id=\"NFe123\"><emit><CNPJ>12345678000199</CNPJ></emit></infNFe></NFe></nfeProc>";
  const xml2 = "<nfeProc><NFe><infNFe Id=\"NFe456\"><emit><CNPJ>12345678000199</CNPJ></emit></infNFe></NFe></nfeProc>";

  const zip = buildZipBuffer([
    { name: "xml/NFe123.xml", content: xml1 },
    { name: "xml/NFe456.xml", content: xml2 },
    { name: "manifesto-periodo.json", content: JSON.stringify({ total: 2 }) },
  ]);

  assert.equal(Buffer.isBuffer(zip), true);
  assert.ok(zip.length > 60);

  // Magic bytes do primeiro Local File Header: PK\x03\x04
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.equal(zip[2], 0x03);
  assert.equal(zip[3], 0x04);

  // End of Central Directory signature: PK\x05\x06 nos últimos 22 bytes
  const eocdOffset = zip.length - 22;
  assert.equal(zip.readUInt32LE(eocdOffset), 0x06054b50);
  assert.equal(zip.readUInt16LE(eocdOffset + 8), 3); // 3 arquivos no ZIP
  assert.equal(zip.readUInt16LE(eocdOffset + 10), 3);

  // Valida que o primeiro arquivo pode ser descompactado e bate CRC32
  const method = zip.readUInt16LE(8);
  const expectedCrc = zip.readUInt32LE(14);
  const compSize = zip.readUInt32LE(18);
  const nameLen = zip.readUInt16LE(26);
  const extraLen = zip.readUInt16LE(28);
  const dataStart = 30 + nameLen + extraLen;
  const rawPayload = zip.subarray(dataStart, dataStart + compSize);
  const extracted = method === 8 ? zlib.inflateRawSync(rawPayload) : rawPayload;

  assert.equal(extracted.toString("utf8"), xml1);
  assert.equal(crc32(extracted), expectedCrc);
});

test("valida exatamente os 7 checkboxes de permissão do Portal do Contador", () => {
  assert.deepEqual(ACCOUNTANT_PORTAL_PERMISSION_KEYS, [
    "viewFiscal",
    "downloadXml",
    "viewFinance",
    "viewStock",
    "viewClients",
    "viewSped",
    "viewDocuments",
  ]);

  const parsed = accountantPortalPermissionsSchema.parse({
    viewFiscal: true,
    downloadXml: true,
    viewFinance: true,
    viewStock: false,
    viewClients: true,
    viewSped: true,
    viewDocuments: false,
  });

  assert.equal(parsed.viewFiscal, true);
  assert.equal(parsed.downloadXml, true);
  assert.equal(parsed.viewFinance, true);
  assert.equal(parsed.viewStock, false);
  assert.equal(parsed.viewClients, true);
  assert.equal(parsed.viewSped, true);
  assert.equal(parsed.viewDocuments, false);

  const normalized = normalizeAccountantPermissions({ viewFinance: true, extraIgnored: true });
  assert.equal(normalized.viewFinance, true);
  assert.equal(normalized.viewFiscal, DEFAULT_ACCOUNTANT_PORTAL_PERMISSIONS.viewFiscal);
  assert.equal("extraIgnored" in normalized, false);

  const granular = mapPortalPermissionsToGranular(parsed);
  assert.ok(granular.includes("fiscal.documents.read"));
  assert.ok(granular.includes("fiscal.documents.download_xml"));
  assert.ok(granular.includes("finance.readonly"));
  assert.ok(granular.includes("clients.read"));
  assert.ok(granular.includes("fiscal.exports.read"));
  assert.ok(!granular.includes("stock.read"));
  assert.ok(!granular.includes("documents.read"));
});

test("revogação imediata invalida vínculo revogado ou inativo", () => {
  assert.equal(isLinkRevoked({ status: "ACTIVE", revokedAt: null }), false);
  assert.equal(isLinkRevoked({ status: "REVOKED", revokedAt: new Date() }), true);
  assert.equal(isLinkRevoked({ status: "REVOKED", revokedAt: null }), true);
  assert.equal(isLinkRevoked({ status: "ACTIVE", revokedAt: new Date() }), true);
  assert.equal(isLinkRevoked({ status: "INACTIVE", revokedAt: null }), true);
  assert.equal(isLinkRevoked(null), true);
});

test("proteção somente leitura do financeiro bloqueia escrita e exige permissão viewFinance explícita", () => {
  // Métodos HTTP de escrita são sempre bloqueados no financeiro do contador
  assert.equal(isFinanceWriteMethod("GET"), false);
  assert.equal(isFinanceWriteMethod("HEAD"), false);
  assert.equal(isFinanceWriteMethod("OPTIONS"), false);
  assert.equal(isFinanceWriteMethod("POST"), true);
  assert.equal(isFinanceWriteMethod("PUT"), true);
  assert.equal(isFinanceWriteMethod("PATCH"), true);
  assert.equal(isFinanceWriteMethod("DELETE"), true);

  // Mesmo com accessLevel FULL, viewFinance = false no vínculo bloqueia acesso
  const blockedCtx = {
    link: { permissions: { ...DEFAULT_ACCOUNTANT_PORTAL_PERMISSIONS, viewFinance: false } },
    access: { accessLevel: "FULL", permissions: [] },
  };
  assert.equal(hasPortalPermission(blockedCtx, "viewFinance"), false);

  // Sem opt-in explícito no link ou array, viewFinance permanece bloqueado
  const implicitCtx = {
    link: { permissions: {} },
    access: { accessLevel: "FULL", permissions: [] },
  };
  assert.equal(hasPortalPermission(implicitCtx, "viewFinance"), false);

  // Quando o cliente habilita viewFinance: true, leitura é liberada
  const allowedCtx = {
    link: { permissions: { ...DEFAULT_ACCOUNTANT_PORTAL_PERMISSIONS, viewFinance: true } },
    access: { accessLevel: "READ_ONLY", permissions: ["finance.readonly"] },
  };
  assert.equal(hasPortalPermission(allowedCtx, "viewFinance"), true);
});
