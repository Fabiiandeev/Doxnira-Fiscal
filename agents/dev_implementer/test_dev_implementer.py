"""Testes unitários do pacote dev-implementer-agent e integração com orchestrator.py."""

from __future__ import annotations

import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from agents.dev_implementer.implementer import (
    SYSTEM_PROMPT_PATH,
    apply_file_operations,
    implement_from_auditor,
    implement_task,
    load_dev_system_prompt,
    sanitize_branch_name,
    validate_implementation_contract,
)
from orchestrator import AGENTS, OPENAI_API_BASE, dispatch


def _fake_completed(returncode: int = 0, stdout: str = "", stderr: str = "") -> subprocess.CompletedProcess[str]:
    return subprocess.CompletedProcess(args=["mock"], returncode=returncode, stdout=stdout, stderr=stderr)


class DevImplementerTests(unittest.TestCase):
    def test_system_prompt_loaded_and_contains_contract(self) -> None:
        self.assertTrue(SYSTEM_PROMPT_PATH.is_file())
        prompt = load_dev_system_prompt()
        self.assertIn("Engenheiro Principal de Software Full-Stack & Arquiteto de Implementação Autônoma", prompt)
        self.assertIn("Doxnira-Fiscal", prompt)
        self.assertIn('"pronto_para_merge": true', prompt)
        self.assertIn("pnpm --filter @ns-fiscal/api-js prisma validate", prompt)

    def test_validate_implementation_contract(self) -> None:
        valid_plan = {
            "tarefa_id": "NT-2026-001",
            "branch_git": "feat/nt-2026-001",
            "resumo_implementacao": "Adiciona validação de nova tag fiscal.",
            "arquivos_modificados": [
                {
                    "caminho": "apps/api-js/src/fiscal.js",
                    "operacao": "EDITAR",
                    "search": "const x = 1;",
                    "replace": "const x = 2;",
                }
            ],
            "comandos_validacao": ["pnpm --filter @ns-fiscal/api-js build"],
            "testes_executados": [{"nome": "XML", "cenario": "tpAmb=2", "criterio_aprovacao": "cStat 100"}],
            "pronto_para_merge": True,
        }
        ok, errs = validate_implementation_contract(valid_plan)
        self.assertTrue(ok, errs)

        bad_plan = dict(valid_plan)
        bad_plan["branch_git"] = "main"
        bad_plan["arquivos_modificados"] = [{"caminho": "x.js", "operacao": "EDITAR", "search": "", "replace": "a"}]
        ok_bad, errs_bad = validate_implementation_contract(bad_plan)
        self.assertFalse(ok_bad)
        self.assertTrue(any("Branch protegida" in e for e in errs_bad))
        self.assertTrue(any("search" in e for e in errs_bad))

    def test_protected_branch_and_sanitization(self) -> None:
        with self.assertRaises(ValueError):
            sanitize_branch_name("main")
        with self.assertRaises(ValueError):
            sanitize_branch_name("master")
        self.assertEqual(sanitize_branch_name(nt_code="NT 2026.002"), "feat/nt-nt-2026.002")
        self.assertTrue(sanitize_branch_name().startswith("fix/auto-"))

    def test_safe_search_replace_blocks_path_traversal_and_invalid_syntax(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            target = root / "apps" / "api-js" / "config.json"
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text('{"version": 1}\n', encoding="utf-8")

            # Path traversal bloqueado
            res_trav = apply_file_operations(
                root,
                [{"caminho": "../etc/passwd", "operacao": "EDITAR", "search": "a", "replace": "b"}],
                dry_run=True,
            )
            self.assertFalse(res_trav["ok"])
            self.assertIn("Path traversal", res_trav["error"])

            # JSON inválido bloqueado
            res_json = apply_file_operations(
                root,
                [{"caminho": "apps/api-js/config.json", "operacao": "EDITAR", "search": '{"version": 1}', "replace": "{invalido"}],
                dry_run=True,
            )
            self.assertFalse(res_json["ok"])
            self.assertIn("JSON inválido", res_json["error"])

            # Dry-run válido não altera o arquivo
            res_ok = apply_file_operations(
                root,
                [{"caminho": "apps/api-js/config.json", "operacao": "EDITAR", "search": '"version": 1', "replace": '"version": 2'}],
                dry_run=True,
            )
            self.assertTrue(res_ok["ok"])
            self.assertEqual(target.read_text(encoding="utf-8"), '{"version": 1}\n')

    def test_self_healing_retry_loop_succeeds_on_second_attempt(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            target = root / "apps" / "api-js" / "sample.py"
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text("VALUE = 1\n", encoding="utf-8")

            initial_plan = {
                "tarefa_id": "TSK-RETRY-OK",
                "branch_git": "feat/nt-2026-retry",
                "resumo_implementacao": "Atualiza constante fiscal",
                "arquivos_modificados": [
                    {"caminho": "apps/api-js/sample.py", "operacao": "EDITAR", "search": "VALUE = 1", "replace": "VALUE = 2"}
                ],
                "comandos_validacao": [],
                "testes_executados": [],
                "pronto_para_merge": True,
            }
            corrected_plan = dict(initial_plan)
            corrected_plan["arquivos_modificados"] = [
                {"caminho": "apps/api-js/sample.py", "operacao": "EDITAR", "search": "VALUE = 1", "replace": "VALUE = 3"}
            ]

            build_calls = {"count": 0}

            def fake_run_cmd(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
                if cmd[:2] == ["git", "rev-parse"]:
                    return _fake_completed(0, stdout="main\n")
                if cmd[0] == "git":
                    return _fake_completed(0)
                if cmd[:4] == ["pnpm", "--filter", "@ns-fiscal/api-js", "build"]:
                    build_calls["count"] += 1
                    if build_calls["count"] == 1:
                        return _fake_completed(1, stderr="TS2322: Type mismatch on attempt 1")
                return _fake_completed(0)

            with mock.patch("agents.dev_implementer.implementer._run_cmd", side_effect=fake_run_cmd), \
                 mock.patch("agents.dev_implementer.implementer._request_plan_from_nvidia", return_value=corrected_plan) as mock_llm:
                res = implement_task({"plan": initial_plan}, repo_root=root, dry_run=False, max_retries=3)

            self.assertTrue(res["ok"])
            self.assertEqual(res["tentativas"], 2)
            self.assertTrue(res["committed"])
            self.assertEqual(target.read_text(encoding="utf-8"), "VALUE = 3\n")
            mock_llm.assert_called_once()

    def test_self_healing_exhausts_3_attempts_and_rolls_back(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            target = root / "apps" / "api-js" / "sample.py"
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text("VALUE = 1\n", encoding="utf-8")

            failing_plan = {
                "tarefa_id": "TSK-RETRY-FAIL",
                "branch_git": "fix/auto-rollback",
                "resumo_implementacao": "Tentativa com erro persistente",
                "arquivos_modificados": [
                    {"caminho": "apps/api-js/sample.py", "operacao": "EDITAR", "search": "VALUE = 1", "replace": "VALUE = 99"}
                ],
                "comandos_validacao": [],
                "testes_executados": [],
                "pronto_para_merge": True,
            }

            git_calls: list[list[str]] = []

            def fake_run_cmd(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
                if cmd[0] == "git":
                    git_calls.append(cmd)
                    if cmd[:2] == ["git", "rev-parse"]:
                        return _fake_completed(0, stdout="main\n")
                    return _fake_completed(0)
                if "build" in cmd:
                    return _fake_completed(1, stderr="Build error persistente")
                return _fake_completed(0)

            with mock.patch("agents.dev_implementer.implementer._run_cmd", side_effect=fake_run_cmd), \
                 mock.patch("agents.dev_implementer.implementer._request_plan_from_nvidia", return_value=failing_plan):
                res = implement_task({"plan": failing_plan}, repo_root=root, dry_run=False, max_retries=3)

            self.assertFalse(res["ok"])
            self.assertTrue(res["rollback"])
            self.assertEqual(res["tentativas"], 3)
            self.assertIn("Build error persistente", res["error"])
            # Workspace restaurado ao estado original
            self.assertEqual(target.read_text(encoding="utf-8"), "VALUE = 1\n")
            self.assertIn(["git", "checkout", "--", "."], git_calls)
            self.assertIn(["git", "checkout", "main"], git_calls)
            self.assertIn(["git", "branch", "-D", "fix/auto-rollback"], git_calls)

    def test_orchestrator_registration_and_audit_to_implement_pipeline(self) -> None:
        self.assertIn("fiscal-auditor-agent", AGENTS)
        self.assertIn("dev-implementer-agent", AGENTS)
        self.assertEqual(AGENTS["dev-implementer-agent"]["openai_api_base"], "https://integrate.api.nvidia.com/v1")
        self.assertEqual(OPENAI_API_BASE, "https://integrate.api.nvidia.com/v1")

        xml = """<NFe>
          <infNFe Id="NFe35260711222333000144550010000001231234567890" versao="4.00">
            <ide><cUF>35</cUF><mod>55</mod><tpAmb>2</tpAmb></ide>
            <emit><CNPJ>11.222.333/0001-44</CNPJ><IE>123456789</IE><enderEmit><cMun>3550308</cMun><UF>SP</UF></enderEmit></emit>
            <dest><indIEDest>9</indIEDest></dest>
            <det nItem="1"><prod><cEAN>SEM GTIN</cEAN><vProd>100.00</vProd></prod></det>
            <total><ICMSTot><vProd>100.00</vProd><vNF>100.00</vNF></ICMSTot></total>
            <pag><detPag><vPag>100.00</vPag></detPag></pag>
          </infNFe>
        </NFe>"""

        res = dispatch(
            "dev-implementer-agent",
            "audit_and_implement",
            {
                "auditMode": "dfe_prevalidate",
                "auditPayload": {"xml": xml, "context": {"model": "55"}},
                "dryRun": True,
                "patches": [
                    {
                        "arquivo": "apps/api-js/package.json",
                        "operacao": "EDITAR",
                        "search": '"name": "@ns-fiscal/api-js"',
                        "replace": '"name": "@ns-fiscal/api-js"',
                    }
                ],
            },
        )
        self.assertTrue(res["ok"])
        self.assertEqual(res["pipeline"], "fiscal-auditor-agent -> dev-implementer-agent")
        self.assertTrue(res["implementer"]["dry_run"])
        self.assertIn("apps/api-js/package.json", res["implementer"]["arquivos_validados"])


if __name__ == "__main__":
    unittest.main()
