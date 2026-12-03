"""Testes unitários do pacote fiscal-auditor-agent."""

import unittest
from pathlib import Path

from orchestrator import AGENTS, OPENAI_API_BASE, dispatch


class FiscalAuditorTests(unittest.TestCase):
    def test_orchestrator_registration_and_nvidia_base(self) -> None:
        self.assertIn("fiscal-auditor-agent", AGENTS)
        self.assertEqual(OPENAI_API_BASE, "https://integrate.api.nvidia.com/v1")

    def test_prevalidate_xml_masks_gtin_and_math(self) -> None:
        xml = """
        <NFe>
          <infNFe Id="NFe35260711222333000144550010000001231234567890" versao="4.00">
            <ide><cUF>35</cUF><mod>55</mod></ide>
            <emit><CNPJ>11.222.333/0001-44</CNPJ><IE>123.456.789</IE><enderEmit><cMun>3550308</cMun><UF>SP</UF></enderEmit></emit>
            <dest><indIEDest>9</indIEDest><IE>ISENTO</IE></dest>
            <det nItem="1"><prod><cEAN>12345678</cEAN><vProd>100.00</vProd></prod></det>
            <total><ICMSTot><vProd>100.00</vProd><vNF>90.00</vNF></ICMSTot></total>
            <pag><detPag><vPag>120.00</vPag></detPag></pag>
          </infNFe>
        </NFe>
        """
        res = dispatch("fiscal-auditor-agent", "dfe_prevalidate", {"xml": xml, "context": {"model": "55"}})
        self.assertEqual(res["modo_operacao"], "CORRECAO_TRANSMISSAO_DFE")
        corrected = res["xml_corrigido"]
        self.assertIn("<CNPJ>11222333000144</CNPJ>", corrected)
        self.assertIn("<cEAN>SEM GTIN</cEAN>", corrected)
        self.assertIn("<vNF>100.00</vNF>", corrected)
        self.assertIn("<vTroco>20.00</vTroco>", corrected)

    def test_heal_sefaz_rejection_contingency_and_deterministic(self) -> None:
        cont = dispatch("fiscal-auditor-agent", "dfe_heal", {"payload": {"model": "55"}, "cStat": "108", "xMotivo": "Serviço paralisado"})
        self.assertEqual(cont["autocorrecao_executada"]["status"], "CONTINGENCIA_ACIONADA")

        ie_fix = dispatch("fiscal-auditor-agent", "dfe_heal", {"payload": {"model": "55", "indIEDest": "1"}, "cStat": "209"})
        self.assertEqual(ie_fix["autocorrecao_executada"]["status"], "CORRIGIDO_AUTOMATICAMENTE")
        self.assertEqual(ie_fix["payload_corrigido"]["indIEDest"], "9")

    def test_audit_sped_detects_violations_and_rebuilds_totals(self) -> None:
        sped = "\n".join([
            "|0000|018|0|01012026|31012026|EMPRESA|12345678000195||SP||123456|3550308|||A|1|",
            "|0150|P1|FORN|",
            "|0200|ITEM1|PRODUTO||UN|",
            "|0990|99|",
            "|C100|1|0||55|02|1|100|",
            "|C170|1|ITEM_INEXISTENTE|DESC|1|UN|100.00|",
            "|C990|99|",
            "|E111|SP050001|10.00|",
            "|F200|01|01|01012026|100.00|100.00|100.00|100.00|1000.00|",
            "|M200|1200.00|",
            "|9001|0|",
            "|9900|0000|1|",
            "|9990|3|",
            "|9999|999|",
        ])
        res = dispatch("fiscal-auditor-agent", "sped_audit", {"content": sped, "spedType": "SPED_FISCAL", "autoFix": True})
        codes = {f["codigo"] for f in res["auditoria_tecnica"]["falhas_ou_mudancas_detectadas"]}
        self.assertIn("COD_SIT_COM_FILHO_C170", codes)
        self.assertIn("C170_EMISSAO_PROPRIA_SAIDA", codes)
        self.assertIn("C170_COD_ITEM_AUSENTE", codes)
        self.assertIn("E111_DEBITO_ESPECIAL_SEM_E116", codes)
        self.assertIn("RET_DUPLICIDADE_M200_M600", codes)
        self.assertNotIn("|C170|", res["sped_corrigido"])
        self.assertIn("|0990|4|", res["sped_corrigido"])

    def test_code_patcher_dry_run(self) -> None:
        res = dispatch("fiscal-auditor-agent", "apply_nt_patch", {
            "ntCode": "NT-2026-001",
            "dryRun": True,
            "patches": [{
                "arquivo": "apps/api-js/package.json",
                "condicao_vigencia": "dhEmi >= 2026-12-01T00:00:00-03:00",
                "search": '"name": "@ns-fiscal/api-js"',
                "replace": '"name": "@ns-fiscal/api-js"',
            }],
        })
        self.assertTrue(res["ok"])
        self.assertTrue(res["dry_run"])

    def test_nt_watcher_dry_run(self) -> None:
        res = dispatch("fiscal-auditor-agent", "nt_watch", {"dryRun": True})
        self.assertTrue(res["ok"])
        self.assertIn("NFE_NFCE", res["portals_monitored"])


if __name__ == "__main__":
    unittest.main()
