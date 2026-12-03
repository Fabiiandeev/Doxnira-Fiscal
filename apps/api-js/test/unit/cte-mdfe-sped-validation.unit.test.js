import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { buildMockNfeAccessKey } from "../../src/utils/nfe-access-key.js";
import { parseCteXml } from "../../src/services/cte-parser.service.js";
import {
  autoHealCteRejection,
  isValidCteAccessKey,
  validateCtePayload,
} from "../../src/services/cte-validation.service.js";
import {
  checkAndAutoCloseOpenMdfe,
  validateMdfePayload,
} from "../../src/services/mdfe-validation.service.js";
import {
  autoFixSpedContent,
  buildSped9900AndBlock9,
  sanitizeSpedTextField,
  validateSpedContent,
} from "../../src/services/sped-validation.service.js";

const VALID_CNPJ = "11222333000181";
const VALID_CNPJ_2 = "11444777000161";
const VALID_NFE_KEY = buildMockNfeAccessKey({
  uf: "SP",
  issuerCnpj: VALID_CNPJ,
  invoiceNumber: "1234",
  series: "1",
  model: "55",
  issuedAt: new Date("2026-06-15T12:00:00Z"),
  seed: "cte-test",
});
const INVALID_NFE_KEY = `${VALID_NFE_KEY.slice(0, 43)}${(Number(VALID_NFE_KEY[43]) + 1) % 10}`;

describe("CT-e (Mod. 57/67) — validação v4.00+ e autocorreção", () => {
  it("valida CT-e v4.00 com toma3, Comp == vTPrest e chave infNFe válida", () => {
    const result = validateCtePayload({
      versao: "4.00",
      modelo: "57",
      toma3: { toma: "3" },
      dest: { CNPJ: VALID_CNPJ, IE: "110042490114", enderDest: { UF: "SP" } },
      indIEToma: "1",
      vTPrest: 150.0,
      componentes: [
        { xNome: "FRETE VALOR", vComp: 100.0 },
        { xNome: "PEDAGIO", vComp: 50.0 },
      ],
      referencedNfeKeys: [VALID_NFE_KEY],
    });
    assert.equal(result.valid, true, JSON.stringify(result.errors));
  });

  it("rejeita CT-e v3.00, modelo inválido, toma4 com documento inválido, divergência Comp vs vTPrest e DV infNFe inválido", () => {
    const result = validateCtePayload({
      versao: "3.00",
      modelo: "55",
      toma4: { toma: "4", CNPJ: "12345678000100", enderToma: { UF: "XX" } },
      indIEToma: "1",
      vTPrest: 200.0,
      componentes: [{ xNome: "FRETE", vComp: 150.0 }],
      referencedNfeKeys: [INVALID_NFE_KEY],
    });
    assert.equal(result.valid, false);
    const codes = new Set(result.errors.map((e) => e.code));
    assert.ok(codes.has("CTE_VERSION_INVALID"));
    assert.ok(codes.has("CTE_MODEL_INVALID"));
    assert.ok(codes.has("CTE_TAKER_DOCUMENT_INVALID"));
    assert.ok(codes.has("CTE_TAKER_UF_INVALID"));
    assert.ok(codes.has("CTE_TAKER_IE_REQUIRED"));
    assert.ok(codes.has("CTE_FREIGHT_COMPONENTS_MISMATCH"));
    assert.ok(codes.has("CTE_INVALID_INFNFE_KEY"));
  });

  it("parseCteXml extrai versão, modelo, toma4, componentes e executa validação integrada", () => {
    const cteKey = buildMockNfeAccessKey({
      uf: "SP",
      issuerCnpj: VALID_CNPJ,
      invoiceNumber: "99",
      model: "57",
      issuedAt: new Date("2026-06-15T12:00:00Z"),
    });
    const xml = `
      <cteProc>
        <CTe>
          <infCte Id="CTe${cteKey}" versao="4.00">
            <ide>
              <mod>67</mod>
              <serie>1</serie>
              <nCT>99</nCT>
              <dhEmi>2026-06-15T10:00:00-03:00</dhEmi>
              <indIEToma>9</indIEToma>
              <toma4>
                <toma>4</toma>
                <CNPJ>${VALID_CNPJ}</CNPJ>
                <xNome>Tomador OS</xNome>
                <enderToma><UF>SP</UF></enderToma>
              </toma4>
            </ide>
            <emit><CNPJ>${VALID_CNPJ}</CNPJ><xNome>Transp</xNome></emit>
            <vPrest>
              <vTPrest>120.50</vTPrest>
              <Comp><xNome>FRETE</xNome><vComp>120.50</vComp></Comp>
            </vPrest>
            <infCTeNorm><infDoc><infNFe><chave>${VALID_NFE_KEY}</chave></infNFe></infDoc></infCTeNorm>
          </infCte>
        </CTe>
      </cteProc>
    `;
    const parsed = parseCteXml(xml);
    assert.equal(parsed.versao, "4.00");
    assert.equal(parsed.modelo, "67");
    assert.equal(parsed.tomador.source, "toma4");
    assert.equal(parsed.validation.valid, true, JSON.stringify(parsed.validation.errors));
  });

  it("autoHealCteRejection corrige deterministicamente cStat 412 (vTPrest) e cStat 678 (infNFe inválida)", async () => {
    const healedFreight = await autoHealCteRejection(
      {
        versao: "4.00",
        modelo: "57",
        toma4: { toma: "4", CNPJ: VALID_CNPJ, enderToma: { UF: "SP" } },
        indIEToma: "9",
        vTPrest: 100.0,
        componentes: [
          { xNome: "FRETE", vComp: 80.0 },
          { xNome: "SEGURO", vComp: 35.0 },
        ],
        referencedNfeKeys: [VALID_NFE_KEY],
      },
      { cStat: "412", useAuditorBridge: false },
    );
    assert.equal(healedFreight.healed, true);
    assert.equal(healedFreight.payload.vTPrest, 115.0);
    assert.equal(healedFreight.validation.valid, true);

    const healedKeys = await autoHealCteRejection(
      {
        versao: "4.00",
        modelo: "57",
        toma4: { toma: "4", CNPJ: VALID_CNPJ, enderToma: { UF: "SP" } },
        indIEToma: "9",
        vTPrest: 100.0,
        componentes: [{ xNome: "FRETE", vComp: 100.0 }],
        referencedNfeKeys: [VALID_NFE_KEY, INVALID_NFE_KEY],
      },
      { cStat: "678", useAuditorBridge: false },
    );
    assert.equal(healedKeys.healed, true);
    assert.deepEqual(healedKeys.payload.referencedNfeKeys, [VALID_NFE_KEY]);
    assert.equal(healedKeys.validation.valid, true);
  });

  it("valida isValidCteAccessKey, duplicidade infNFe, vRec > vTPrest, RNTRC 8 dígitos, IBS/CBS pré-2026 e autoHeal 108/253/517", async () => {
    const validCteKey = buildMockNfeAccessKey({
      uf: "SP",
      issuerCnpj: VALID_CNPJ,
      invoiceNumber: "500",
      model: "57",
      issuedAt: new Date("2026-06-15T12:00:00Z"),
    });
    const invalidCteKey = `${validCteKey.slice(0, 43)}${(Number(validCteKey[43]) + 1) % 10}`;
    assert.equal(isValidCteAccessKey(validCteKey), true);
    assert.equal(isValidCteAccessKey(invalidCteKey), false);

    const invalidPayload = validateCtePayload({
      accessKey: invalidCteKey,
      versao: "4.00",
      modelo: "57",
      tpAmb: "1",
      emissionDate: "2025-12-31T10:00:00-03:00",
      toma3: { toma: "0" },
      rem: { CNPJ: VALID_CNPJ, enderReme: { UF: "SP" } },
      indIEToma: "9",
      vTPrest: 100.0,
      vRec: 120.0,
      componentes: [{ xNome: "FRETE", vComp: 100.0 }],
      rntrc: "1234",
      icms: { group: "ICMS00", vBC: 100, pICMS: 12, vICMS: 50 },
      ibsCbs: { CST: "000", cClassTrib: "000001" },
      rawReferencedNfeKeys: [VALID_NFE_KEY, VALID_NFE_KEY],
    });
    assert.equal(invalidPayload.valid, false);
    const codes = new Set(invalidPayload.errors.map((e) => e.code));
    assert.ok(codes.has("CTE_ACCESS_KEY_INVALID"));
    assert.ok(codes.has("CTE_VREC_EXCEEDS_VTPREST"));
    assert.ok(codes.has("CTE_RNTRC_INVALID"));
    assert.ok(codes.has("CTE_ICMS_CALC_MISMATCH"));
    assert.ok(codes.has("CTE_IBSCBS_BEFORE_2026_PROD"));
    assert.ok(codes.has("CTE_DUPLICATE_INFNFE_KEY"));

    const healedContingency = await autoHealCteRejection(
      { versao: "4.00", modelo: "57", uf: "SP", toma4: { toma: "4", CNPJ: VALID_CNPJ, enderToma: { UF: "SP" } }, indIEToma: "9", vTPrest: 100 },
      { cStat: "108", useAuditorBridge: false },
    );
    assert.equal(healedContingency.payload.tpEmis, "8");

    const healedDv = await autoHealCteRejection(
      { accessKey: invalidCteKey, versao: "4.00", modelo: "57", toma4: { toma: "4", CNPJ: VALID_CNPJ, enderToma: { UF: "SP" } }, indIEToma: "9", vTPrest: 100 },
      { cStat: "253", useAuditorBridge: false },
    );
    assert.equal(isValidCteAccessKey(healedDv.payload.accessKey), true);

    const healedRntrc = await autoHealCteRejection(
      { versao: "4.00", modelo: "57", rntrc: "1234", toma4: { toma: "4", CNPJ: VALID_CNPJ, enderToma: { UF: "SP" } }, indIEToma: "9", vTPrest: 100 },
      { cStat: "517", useAuditorBridge: false },
    );
    assert.equal(healedRntrc.payload.rntrc, "00001234");
  });
});

describe("MDF-e (Mod. 58) — validação v3.00a+ e trava anti-cStat 663", () => {
  it("valida MDF-e v3.00a com infPercurso, CIOT, valePed e seguro corretos", () => {
    const result = validateMdfePayload({
      versao: "3.00a",
      modelo: "58",
      loadingState: "SP",
      unloadingState: "BA",
      infPercurso: ["MG"],
      CIOT: "123456789012",
      valePed: [{ CNPJForn: VALID_CNPJ, CNPJPg: VALID_CNPJ_2, vValePed: 45.5 }],
      seg: [{ respSeg: "1", CNPJ: VALID_CNPJ, nApol: "APOL-001", nAver: ["AVERB-01"] }],
    });
    assert.equal(result.valid, true, JSON.stringify(result.errors));
  });

  it("rejeita infPercurso duplicado/repetindo origem-destino, CIOT != 12 dígitos, valePed e seg inválidos", () => {
    const result = validateMdfePayload({
      versao: "2.00",
      modelo: "57",
      loadingState: "SP",
      unloadingState: "RJ",
      infPercurso: ["SP", "MG", "MG", "RJ"],
      CIOT: "12345",
      valePed: [{ CNPJForn: "00000000000000", vValePed: 0 }],
      seg: [{ respSeg: "9", CNPJ: "111", nApol: "", nAver: [] }],
    });
    assert.equal(result.valid, false);
    const codes = new Set(result.errors.map((e) => e.code));
    assert.ok(codes.has("MDFE_VERSION_INVALID"));
    assert.ok(codes.has("MDFE_MODEL_INVALID"));
    assert.ok(codes.has("MDFE_PERCURSO_REPEATS_ORIGIN"));
    assert.ok(codes.has("MDFE_PERCURSO_UF_DUPLICATE"));
    assert.ok(codes.has("MDFE_PERCURSO_REPEATS_DESTINATION"));
    assert.ok(codes.has("MDFE_CIOT_INVALID"));
    assert.ok(codes.has("MDFE_VALEPED_SUPPLIER_CNPJ_INVALID"));
    assert.ok(codes.has("MDFE_VALEPED_VALUE_INVALID"));
    assert.ok(codes.has("MDFE_INSURANCE_RESP_INVALID"));
    assert.ok(codes.has("MDFE_INSURANCE_CNPJ_INVALID"));
    assert.ok(codes.has("MDFE_INSURANCE_POLICY_REQUIRED"));
    assert.ok(codes.has("MDFE_INSURANCE_ENDORSEMENT_REQUIRED"));
  });

  it("trava anti-cStat 663 encerra automaticamente MDF-e anterior aberto para mesma placa + UF descarregamento", async () => {
    const existingDrafts = [
      {
        id: "mdfe-open-1",
        companyId: "comp-1",
        status: "AUTHORIZED",
        unloadingState: "RJ",
        vehicles: [{ plate: "ABC-1D23" }],
      },
      {
        id: "mdfe-closed-2",
        companyId: "comp-1",
        status: "CLOSED",
        unloadingState: "RJ",
        vehicles: [{ plate: "ABC1D23" }],
      },
    ];

    const res = await checkAndAutoCloseOpenMdfe({
      companyId: "comp-1",
      plate: "abc1d23",
      unloadingState: "RJ",
      currentDraftId: "mdfe-new-3",
      existingDrafts,
    });

    assert.equal(res.conflictDetected, true);
    assert.equal(res.cStatPrevented, "663");
    assert.equal(res.autoClosedCount, 1);
    assert.deepEqual(res.closedDraftIds, ["mdfe-open-1"]);
    assert.equal(existingDrafts[0].status, "CLOSED");
  });
});

describe("SPED (EFD ICMS/IPI, EFD-Contribuições, RET e Códigos de Ajuste)", () => {
  it("valida arquivo SPED completo com Bloco 0 (0150/0190/0200), C100/C190, RET (F200/F205/F210 + 1900/1920), ajustes e totalizadores", () => {
    const body = [
      "|0000|018|0|01062026|30062026|EMPRESA TESTE|11222333000181||SP|",
      "|0001|0|",
      "|0150|PART01|CLIENTE SA|1058|11444777000161|||||",
      "|0190|UN|UNIDADE|",
      "|0200|ITEM01|PRODUTO A|||UN|00|84713012|",
      "|0990|6|",
      "|C001|0|",
      "|C100|1|0|PART01|55|00|1|100|35260611222333000181550010000001001000000101|20260615||1000,00|",
      "|C190|000|5102|18,00|1000,00|1000,00|180,00|",
      "|C195|OBS01|AJUSTE DE TESTE|",
      "|C197|SP10000001|DESC|ITEM01|100,00|18,00|18,00|",
      "|C100|1|0||55|02|1|101|35260611222333000181550010000001011000000102|||",
      "|C990|7|",
      "|E001|0|",
      "|E111|SP000001|OUTRO AJUSTE|50,00|",
      "|E116|000|180,00|20072026|046-2|",
      "|E990|4|",
      "|F001|0|",
      "|F200|01|01|EMP01|UNID01||01062026|50000,00|",
      "|F205|10000,00|0,00|10000,00|",
      "|F210|20000,00|0,00|20000,00|",
      "|F990|5|",
      "|M001|0|",
      "|M110|1|25,00|01|NUM|DESC|01062026|",
      "|M990|3|",
      "|1001|0|",
      "|1900|3|SUB-APURACAO RET ESTADUAL|",
      "|1920|100,00|0,00|0,00|100,00|",
      "|1990|4|",
    ];

    const fullContent = buildSped9900AndBlock9(body).join("\r\n");
    const result = validateSpedContent(fullContent);
    assert.equal(result.valid, true, JSON.stringify(result.errors));
  });

  it("bloqueia C170 em NF-e própria de saída (IND_EMIT=0), filhos em COD_SIT 02/04/05 e duplicidade C197 vs E111", () => {
    const body = [
      "|0000|018|0|01062026|30062026|EMPRESA TESTE|11222333000181||SP|",
      "|0001|0|",
      "|0150|PART01|CLIENTE SA|1058|11444777000161|||||",
      "|0190|UN|UNIDADE|",
      "|0200|ITEM01|PRODUTO A|||UN|00|84713012|",
      "|0990|6|",
      "|C001|0|",
      "|C100|1|0|PART01|55|00|1|100|35260611222333000181550010000001001000000101|20260615||1000,00|",
      "|C170|1|ITEM01|PRODUTO A|1,00|UN|1000,00|0,00|0|000|5102|",
      "|C195|OBS01|AJUSTE|",
      "|C197|SP10000001|DESC|ITEM01|100,00|18,00|75,00|",
      "|C100|1|0||55|04|1|101|35260611222333000181550010000001011000000102|||",
      "|C190|000|5102|0,00|0,00|0,00|0,00|",
      "|C990|8|",
      "|E001|0|",
      "|E111|SP000001|AJUSTE DUPLICADO|75,00|",
      "|E990|3|",
    ];

    const fullContent = buildSped9900AndBlock9(body).join("\r\n");
    const result = validateSpedContent(fullContent);
    assert.equal(result.valid, false);
    const codes = new Set(result.errors.map((e) => e.code));
    assert.ok(codes.has("SPED_C170_FORBIDDEN_OWN_OUTBOUND"));
    assert.ok(codes.has("SPED_C100_INACTIVE_HAS_CHILDREN"));
    assert.ok(codes.has("SPED_ADJUSTMENT_DUPLICATE_C197_E111"));
  });

  it("detecta erro de estrutura de pipes e divergência de totalizadores 0990/9999", () => {
    const broken = [
      "0000|SEM_PIPE_INICIAL|",
      "|0001|0|",
      "|0990|99|",
      "|9001|0|",
      "|9990|3|",
      "|9999|999|",
    ].join("\r\n");
    const result = validateSpedContent(broken);
    assert.equal(result.valid, false);
    const codes = new Set(result.errors.map((e) => e.code));
    assert.ok(codes.has("SPED_PIPE_STRUCTURE_INVALID"));
    assert.ok(codes.has("SPED_0990_COUNT_MISMATCH"));
    assert.ok(codes.has("SPED_9999_COUNT_MISMATCH"));
  });

  it("valida 4º dígito E111 (E115/E116), segregação RET F200 vs M200/M600, 1910 órfão e autoFixSpedContent", () => {
    assert.equal(sanitizeSpedTextField("OBS | COM | PIPE\nNOVA"), "OBS COM PIPE NOVA");

    const invalidSped = buildSped9900AndBlock9([
      "|0000|018|0|01062026|30062026|EMPRESA|11222333000181||SP|",
      "|0001|0|",
      "|0990|3|",
      "|E001|0|",
      "|E111|SP040001|DEDUCAO SEM E115|50,00|",
      "|E111|SP050001|DEBITO ESP SEM E116|30,00|",
      "|E990|4|",
      "|F001|0|",
      "|F200|01|01|EMP01|UNID01||01062026|50000,00|50000,00|0,00|0,00||4|",
      "|F990|3|",
      "|M001|0|",
      "|M200|60000,00|0,00|",
      "|M990|3|",
      "|1001|0|",
      "|1910|01062026|30062026|",
      "|1990|3|",
    ]).join("\r\n");

    const val = validateSpedContent(invalidSped);
    assert.equal(val.valid, false);
    const codes = new Set(val.errors.map((e) => e.code));
    assert.ok(codes.has("SPED_E111_DEDUCAO_REQUIRES_E115"));
    assert.ok(codes.has("SPED_E111_DEBITO_ESPECIAL_REQUIRES_E116"));
    assert.ok(codes.has("SPED_RET_DUPLICATE_M200_M600"));
    assert.ok(codes.has("SPED_RET_1910_ORPHAN"));

    const brokenCounts = [
      "0000|018|0|01062026|30062026|EMPRESA|11222333000181||SP|",
      "|0001|0|",
      "|0990|99|",
      "|9001|0|",
      "|9990|99|",
      "|9999|999|",
    ].join("\r\n");
    const fixed = autoFixSpedContent(brokenCounts);
    assert.equal(fixed.validation.valid, true, JSON.stringify(fixed.validation.errors));
    assert.ok(fixed.fixesApplied.length > 0);
  });
});
