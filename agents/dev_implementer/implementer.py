"""Motor de execução do agente desenvolvedor autônomo (dev-implementer-agent)."""

from __future__ import annotations

import ast
import json
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from agents.fiscal_auditor.nvidia_client import (
    DEFAULT_OPENAI_API_BASE,
    call_nvidia_auditor,
    load_system_prompt,
)
from agents.fiscal_auditor.self_healing import audit_sped, prevalidate_xml

SYSTEM_PROMPT_PATH = Path(__file__).resolve().parent / "system_prompt.md"
PROTECTED_BRANCHES = {"main", "master"}

DEFAULT_HOMOLOG_XML = """<NFe>
  <infNFe Id="NFe35260711222333000144550010000001231234567890" versao="4.00">
    <ide><cUF>35</cUF><mod>55</mod><tpAmb>2</tpAmb></ide>
    <emit><CNPJ>11222333000144</CNPJ><IE>123456789</IE><enderEmit><cMun>3550308</cMun><UF>SP</UF></enderEmit></emit>
    <dest><indIEDest>9</indIEDest></dest>
    <det nItem="1"><prod><cEAN>SEM GTIN</cEAN><vProd>100.00</vProd></prod></det>
    <total><ICMSTot><vProd>100.00</vProd><vNF>100.00</vNF></ICMSTot></total>
    <pag><detPag><vPag>100.00</vPag></detPag></pag>
  </infNFe>
</NFe>"""

DEFAULT_SPED_SAMPLE = "\n".join(
    [
        "|0000|018|0|01012026|31012026|EMPRESA|12345678000195||SP||123456|3550308|||A|1|",
        "|0150|P1|FORN|",
        "|0190|UN|UNIDADE|",
        "|0200|ITEM1|PRODUTO|||UN|",
        "|0990|5|",
        "|9001|0|",
        "|9990|2|",
        "|9999|8|",
    ]
)


def load_dev_system_prompt() -> str:
    """Carrega o system_prompt.md do dev-implementer-agent."""
    return load_system_prompt(SYSTEM_PROMPT_PATH)


def _run_cmd(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, cwd=str(cwd), text=True, capture_output=True, check=False)


def sanitize_branch_name(branch_hint: str | None = None, nt_code: str | None = None) -> str:
    """Gera nome de branch isolada e bloqueia alteração direta em main/master."""
    raw = (branch_hint or "").strip()
    if raw.lower() in PROTECTED_BRANCHES:
        raise ValueError(f"Branch protegida não permitida para implementação autônoma: {raw}")

    if raw:
        cleaned = re.sub(r"[^a-zA-Z0-9._/-]+", "-", raw).strip("-/")
        if cleaned.lower() in PROTECTED_BRANCHES or cleaned.split("/")[-1].lower() in PROTECTED_BRANCHES:
            raise ValueError(f"Branch protegida não permitida para implementação autônoma: {raw}")
        if not (cleaned.startswith("feat/") or cleaned.startswith("fix/")):
            cleaned = f"feat/{cleaned}"
        return cleaned

    if nt_code:
        slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", nt_code.strip().lower()).strip("-") or "update"
        return f"feat/nt-{slug}"

    ts = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    return f"fix/auto-{ts}"


def validate_implementation_contract(plan: dict[str, Any]) -> tuple[bool, list[str]]:
    """Valida o contrato JSON retornado pelo dev-implementer-agent."""
    errors: list[str] = []
    if not isinstance(plan, dict):
        return False, ["Payload do plano de implementação deve ser um objeto JSON."]

    required_str = ("tarefa_id", "branch_git", "resumo_implementacao")
    for field in required_str:
        val = plan.get(field)
        if not isinstance(val, str) or not val.strip():
            errors.append(f"Campo obrigatório ausente ou inválido: '{field}'.")

    branch = str(plan.get("branch_git", "")).strip().lower()
    if branch in PROTECTED_BRANCHES:
        errors.append(f"Branch protegida proibida no contrato: '{branch}'.")

    arquivos = plan.get("arquivos_modificados")
    if not isinstance(arquivos, list):
        errors.append("Campo 'arquivos_modificados' deve ser uma lista.")
    else:
        for idx, item in enumerate(arquivos):
            if not isinstance(item, dict):
                errors.append(f"Item {idx} em 'arquivos_modificados' deve ser objeto.")
                continue
            caminho = item.get("caminho")
            operacao = str(item.get("operacao", "")).upper()
            if not isinstance(caminho, str) or not caminho.strip():
                errors.append(f"Item {idx} sem 'caminho' válido.")
            if operacao not in {"EDITAR", "CRIAR"}:
                errors.append(f"Item {idx} com 'operacao' inválida: '{operacao}'.")
            if not isinstance(item.get("replace"), str):
                errors.append(f"Item {idx} sem 'replace' do tipo string.")
            if operacao == "EDITAR" and (not isinstance(item.get("search"), str) or not item.get("search")):
                errors.append(f"Item {idx} com operacao EDITAR exige 'search' não vazio.")

    if not isinstance(plan.get("comandos_validacao", []), list):
        errors.append("Campo 'comandos_validacao' deve ser uma lista.")
    if not isinstance(plan.get("testes_executados", []), list):
        errors.append("Campo 'testes_executados' deve ser uma lista.")
    if not isinstance(plan.get("pronto_para_merge", False), bool):
        errors.append("Campo 'pronto_para_merge' deve ser booleano.")

    return len(errors) == 0, errors


def _resolve_safe_path(repo_root: Path, rel_path: str) -> Path:
    """Resolve caminho relativo impedindo path traversal para fora do repositório."""
    if not rel_path or rel_path.startswith("/") or rel_path.startswith("\\"):
        raise ValueError(f"Caminho inválido (deve ser relativo ao repositório): {rel_path}")
    resolved_root = repo_root.resolve()
    target = (resolved_root / rel_path).resolve()
    try:
        target.relative_to(resolved_root)
    except ValueError as exc:
        raise ValueError(f"Path traversal bloqueado: {rel_path}") from exc
    return target


def _validate_syntax(target: Path, content: str) -> str | None:
    """Validação rápida de sintaxe/AST para arquivos Python, JSON e Prisma."""
    suffix = target.suffix.lower()
    if suffix == ".py":
        try:
            ast.parse(content, filename=str(target))
        except SyntaxError as exc:
            return f"Erro de sintaxe Python em {target.name}: linha {exc.lineno}: {exc.msg}"
    elif suffix == ".json":
        try:
            json.loads(content)
        except json.JSONDecodeError as exc:
            return f"JSON inválido em {target.name}: {exc}"
    elif suffix == ".prisma":
        if content.count("{") != content.count("}"):
            return f"Chaves desbalanceadas no schema Prisma ({target.name})."
    return None


def apply_file_operations(
    repo_root: Path,
    operations: list[dict[str, Any]],
    dry_run: bool = False,
) -> dict[str, Any]:
    """Valida e aplica operações cirúrgicas EDITAR/CRIAR com proteção de path traversal e AST."""
    repo_root = repo_root.resolve()
    staged: list[tuple[Path, str, str, str | None]] = []

    for op in operations:
        rel_path = str(op.get("caminho", "")).strip()
        operacao = str(op.get("operacao", "")).upper()
        search = str(op.get("search", ""))
        replace = str(op.get("replace", ""))

        try:
            target = _resolve_safe_path(repo_root, rel_path)
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}

        if operacao == "EDITAR":
            if not target.is_file():
                return {"ok": False, "error": f"Arquivo para EDITAR não encontrado: {rel_path}"}
            original = target.read_text(encoding="utf-8")
            if not search or original.count(search) != 1:
                return {"ok": False, "error": f"Trecho 'search' ausente ou ambíguo em {rel_path}."}
            updated = original.replace(search, replace, 1)
            syntax_err = _validate_syntax(target, updated)
            if syntax_err:
                return {"ok": False, "error": syntax_err}
            staged.append((target, rel_path, updated, original))
        elif operacao == "CRIAR":
            if target.exists():
                return {"ok": False, "error": f"Arquivo para CRIAR já existe: {rel_path}"}
            syntax_err = _validate_syntax(target, replace)
            if syntax_err:
                return {"ok": False, "error": syntax_err}
            staged.append((target, rel_path, replace, None))
        else:
            return {"ok": False, "error": f"Operação desconhecida: {operacao}"}

    if dry_run:
        return {
            "ok": True,
            "dry_run": True,
            "applied": [rel for _, rel, _, _ in staged],
            "backups": {},
            "created": [],
        }

    backups: dict[Path, str] = {}
    created: list[Path] = []
    applied: list[str] = []
    for target, rel_path, new_content, original in staged:
        if original is None:
            target.parent.mkdir(parents=True, exist_ok=True)
            created.append(target)
        else:
            backups[target] = original
        target.write_text(new_content, encoding="utf-8")
        applied.append(rel_path)

    return {
        "ok": True,
        "dry_run": False,
        "applied": applied,
        "backups": backups,
        "created": created,
    }


def _restore_workspace(backups: dict[Path, str], created: list[Path]) -> None:
    for path, original in backups.items():
        path.write_text(original, encoding="utf-8")
    for path in created:
        if path.exists():
            path.unlink()


def run_validation_pipeline(
    repo_root: Path,
    schema_changed: bool = False,
    xml_sample: str | None = None,
    sped_sample: str | None = None,
) -> dict[str, Any]:
    """Executa pipeline completo: Prisma validate/generate, builds api-js e web, XML tpAmb=2 e SPED."""
    repo_root = repo_root.resolve()
    commands: list[list[str]] = [
        ["pnpm", "--filter", "@ns-fiscal/api-js", "prisma", "validate"],
    ]
    if schema_changed:
        commands.append(["pnpm", "--filter", "@ns-fiscal/api-js", "prisma", "generate"])
    commands.extend(
        [
            ["pnpm", "--filter", "@ns-fiscal/api-js", "build"],
            ["pnpm", "--filter", "@ns-fiscal/web", "build"],
        ]
    )

    steps: list[dict[str, Any]] = []
    for cmd in commands:
        proc = _run_cmd(cmd, repo_root)
        step_ok = proc.returncode == 0
        steps.append(
            {
                "command": " ".join(cmd),
                "ok": step_ok,
                "returncode": proc.returncode,
                "stdout": proc.stdout[-1000:],
                "stderr": proc.stderr[-1000:],
            }
        )
        if not step_ok:
            return {
                "ok": False,
                "steps": steps,
                "error_log": (proc.stderr or proc.stdout or f"Falha em {' '.join(cmd)}").strip(),
            }

    # Validação de emissão XML em homologação (tpAmb=2)
    xml_to_test = xml_sample or DEFAULT_HOMOLOG_XML
    xml_res = prevalidate_xml(xml_to_test, {"model": "55", "tpAmb": "2"})
    xml_ok = xml_res.get("autocorrecao_executada", {}).get("status") == "CORRIGIDO_AUTOMATICAMENTE"
    steps.append(
        {
            "command": "self_healing.prevalidate_xml(tpAmb=2)",
            "ok": xml_ok,
            "status": xml_res.get("autocorrecao_executada", {}).get("status"),
        }
    )
    if not xml_ok:
        return {
            "ok": False,
            "steps": steps,
            "error_log": f"Falha na validação XML homologação (tpAmb=2): {json.dumps(xml_res.get('auditoria_tecnica', {}), ensure_ascii=False)}",
        }

    # Validação estrutural do SPED
    sped_to_test = sped_sample or DEFAULT_SPED_SAMPLE
    sped_res = audit_sped(sped_to_test, sped_type="SPED_FISCAL", auto_fix=True)
    sped_ok = sped_res.get("autocorrecao_executada", {}).get("status") == "CORRIGIDO_AUTOMATICAMENTE"
    steps.append(
        {
            "command": "self_healing.audit_sped(SPED_FISCAL)",
            "ok": sped_ok,
            "status": sped_res.get("autocorrecao_executada", {}).get("status"),
        }
    )
    if not sped_ok:
        return {
            "ok": False,
            "steps": steps,
            "error_log": f"Falha na validação estrutural SPED: {json.dumps(sped_res.get('auditoria_tecnica', {}), ensure_ascii=False)}",
        }

    return {"ok": True, "steps": steps, "error_log": ""}


def _request_plan_from_nvidia(user_payload: dict[str, Any]) -> dict[str, Any] | None:
    """Chama o cliente NVIDIA compartilhado com o system_prompt do dev-implementer-agent."""
    return call_nvidia_auditor(user_payload, system_prompt_path=SYSTEM_PROMPT_PATH, timeout=60)


def implement_task(
    task: dict[str, Any],
    repo_root: Path,
    dry_run: bool = True,
    max_retries: int = 3,
    commit: bool = True,
) -> dict[str, Any]:
    """Executa o fluxo completo do dev-implementer-agent com autocorreção (até 3 tentativas) e rollback."""
    repo_root = repo_root.resolve()
    plan = task.get("plan") if isinstance(task.get("plan"), dict) else None

    if plan is None:
        if isinstance(task.get("arquivos_modificados"), list) and task.get("tarefa_id"):
            plan = dict(task)
        else:
            plan = _request_plan_from_nvidia(
                {
                    "acao": "GERAR_IMPLEMENTACAO",
                    "tarefa": task,
                    "openai_api_base": DEFAULT_OPENAI_API_BASE,
                }
            )
            if not isinstance(plan, dict):
                return {
                    "ok": False,
                    "dry_run": dry_run,
                    "pronto_para_merge": False,
                    "error": "Não foi possível obter plano JSON do modelo NVIDIA (verifique NVIDIA_API_KEY ou forneça 'plan').",
                }

    nt_code = task.get("nt_code") or task.get("ntCode")
    try:
        branch_name = sanitize_branch_name(plan.get("branch_git"), nt_code=nt_code)
    except ValueError as exc:
        return {"ok": False, "dry_run": dry_run, "pronto_para_merge": False, "error": str(exc)}

    plan = dict(plan)
    plan["branch_git"] = branch_name

    valid, contract_errors = validate_implementation_contract(plan)
    if not valid:
        return {
            "ok": False,
            "dry_run": dry_run,
            "branch_git": branch_name,
            "pronto_para_merge": False,
            "error": "; ".join(contract_errors),
        }

    operations = plan.get("arquivos_modificados", [])

    if dry_run:
        apply_res = apply_file_operations(repo_root, operations, dry_run=True)
        if not apply_res["ok"]:
            return {
                "ok": False,
                "dry_run": True,
                "branch_git": branch_name,
                "pronto_para_merge": False,
                "error": apply_res["error"],
            }
        return {
            "ok": True,
            "dry_run": True,
            "tarefa_id": plan["tarefa_id"],
            "branch_git": branch_name,
            "resumo_implementacao": plan["resumo_implementacao"],
            "arquivos_validados": apply_res["applied"],
            "comandos_validacao": plan.get("comandos_validacao", []),
            "testes_executados": plan.get("testes_executados", []),
            "pronto_para_merge": bool(plan.get("pronto_para_merge", True)),
            "relatorio_tecnico": f"[DRY-RUN] Plano validado para branch {branch_name} ({len(apply_res['applied'])} arquivo(s)).",
        }

    # Modo real: cria branch isolada e nunca altera main/master diretamente
    prev_branch_proc = _run_cmd(["git", "rev-parse", "--abbrev-ref", "HEAD"], repo_root)
    prev_branch = prev_branch_proc.stdout.strip() or "main"

    checkout_proc = _run_cmd(["git", "checkout", "-B", branch_name], repo_root)
    if checkout_proc.returncode != 0:
        return {
            "ok": False,
            "dry_run": False,
            "branch_git": branch_name,
            "pronto_para_merge": False,
            "error": f"Falha ao criar branch {branch_name}: {checkout_proc.stderr.strip()}",
        }

    last_error = ""
    current_plan = plan
    attempts_used = 0

    for attempt in range(1, max_retries + 1):
        attempts_used = attempt
        ops = current_plan.get("arquivos_modificados", [])
        apply_res = apply_file_operations(repo_root, ops, dry_run=False)
        if not apply_res["ok"]:
            last_error = apply_res["error"]
        else:
            schema_changed = any(
                str(op.get("caminho", "")).endswith("schema.prisma") for op in ops
            )
            val_res = run_validation_pipeline(
                repo_root,
                schema_changed=schema_changed,
                xml_sample=task.get("xml_sample"),
                sped_sample=task.get("sped_sample"),
            )
            if val_res["ok"]:
                committed = False
                if commit and apply_res["applied"]:
                    _run_cmd(["git", "add", "--", *apply_res["applied"]], repo_root)
                    commit_msg = f"feat(auto): {current_plan['tarefa_id']} - {current_plan['resumo_implementacao'][:72]}"
                    commit_proc = _run_cmd(["git", "commit", "-m", commit_msg], repo_root)
                    committed = commit_proc.returncode == 0

                return {
                    "ok": True,
                    "dry_run": False,
                    "tarefa_id": current_plan["tarefa_id"],
                    "branch_git": branch_name,
                    "committed": committed,
                    "tentativas": attempts_used,
                    "resumo_implementacao": current_plan["resumo_implementacao"],
                    "arquivos_modificados": apply_res["applied"],
                    "validacao": val_res["steps"],
                    "testes_executados": current_plan.get("testes_executados", []),
                    "pronto_para_merge": True,
                    "relatorio_tecnico": (
                        f"Implementação concluída na branch {branch_name} em {attempts_used} tentativa(s). "
                        f"Arquivos: {', '.join(apply_res['applied'])}."
                    ),
                }

            last_error = val_res["error_log"]
            _restore_workspace(apply_res["backups"], apply_res["created"])

        if attempt < max_retries:
            retry_plan = _request_plan_from_nvidia(
                {
                    "acao": "CORRIGIR_ERRO_VALIDACAO",
                    "tentativa": attempt + 1,
                    "max_tentativas": max_retries,
                    "plano_anterior": current_plan,
                    "erro_log": last_error,
                }
            )
            if isinstance(retry_plan, dict):
                retry_plan["branch_git"] = branch_name
                retry_valid, _ = validate_implementation_contract(retry_plan)
                if retry_valid:
                    current_plan = retry_plan
                    continue
            # Sem resposta válida do modelo para corrigir: encerra com rollback
            break

    # Rollback seguro após esgotar tentativas
    _run_cmd(["git", "checkout", "--", "."], repo_root)
    _run_cmd(["git", "checkout", prev_branch], repo_root)
    _run_cmd(["git", "branch", "-D", branch_name], repo_root)
    return {
        "ok": False,
        "dry_run": False,
        "branch_git": branch_name,
        "rollback": True,
        "tentativas": attempts_used,
        "pronto_para_merge": False,
        "error": last_error or "Falha desconhecida no pipeline de implementação.",
    }


def implement_from_auditor(
    auditor_output: dict[str, Any],
    repo_root: Path,
    dry_run: bool = True,
    max_retries: int = 3,
) -> dict[str, Any]:
    """Converte a saída JSON do fiscal-auditor-agent em tarefa estruturada para o dev-implementer-agent."""
    ident = auditor_output.get("identificacao_normativa") or {}
    referencia = str(ident.get("referencia") or "auto-fix")
    patches = auditor_output.get("patches_codigo") or []

    arquivos_modificados: list[dict[str, Any]] = []
    for patch in patches:
        if not isinstance(patch, dict):
            continue
        arquivos_modificados.append(
            {
                "caminho": str(patch.get("arquivo") or patch.get("caminho") or ""),
                "operacao": str(patch.get("operacao") or "EDITAR").upper(),
                "search": str(patch.get("search") or ""),
                "replace": str(patch.get("replace") or ""),
            }
        )

    task: dict[str, Any] = {
        "nt_code": referencia,
        "origem": "fiscal-auditor-agent",
        "auditor_output": auditor_output,
        "xml_sample": auditor_output.get("xml_corrigido"),
        "sped_sample": auditor_output.get("sped_corrigido"),
    }

    if arquivos_modificados:
        task["plan"] = {
            "tarefa_id": f"AUD-{re.sub(r'[^a-zA-Z0-9_-]+', '-', referencia).strip('-') or 'AUTO'}",
            "branch_git": sanitize_branch_name(nt_code=referencia),
            "resumo_implementacao": f"Implementação automática originada do fiscal-auditor-agent ({referencia}).",
            "arquivos_modificados": arquivos_modificados,
            "comandos_validacao": [
                "pnpm --filter @ns-fiscal/api-js prisma validate",
                "pnpm --filter @ns-fiscal/api-js build",
                "pnpm --filter @ns-fiscal/web build",
            ],
            "testes_executados": [
                {
                    "nome": "Validação DF-e Homologação (tpAmb=2) e SPED",
                    "cenario": f"Execução encadeada a partir de {referencia}",
                    "criterio_aprovacao": "Build 0 erros + XML válido + SPED estruturalmente íntegro",
                }
            ],
            "pronto_para_merge": True,
        }

    return implement_task(task, repo_root=repo_root, dry_run=dry_run, max_retries=max_retries)
