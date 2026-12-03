"""Orquestrador central de agentes autônomos do ecossistema Doxnira-Fiscal."""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path
from typing import Any

from agents.dev_implementer.implementer import (
    implement_from_auditor,
    implement_task,
)
from agents.fiscal_auditor.code_patcher import apply_nt_patches
from agents.fiscal_auditor.nt_watcher import check_portals_once
from agents.fiscal_auditor.nvidia_client import DEFAULT_OPENAI_API_BASE
from agents.fiscal_auditor.self_healing import (
    audit_sped,
    heal_sefaz_rejection,
    prevalidate_xml,
)

REPO_ROOT = Path(__file__).resolve().parent
OPENAI_API_BASE = os.environ.setdefault("OPENAI_API_BASE", DEFAULT_OPENAI_API_BASE)

AGENTS: dict[str, dict[str, Any]] = {
    "fiscal-auditor-agent": {
        "name": "fiscal-auditor-agent",
        "role": "Auditor Fiscal Chefe, Leiautes DF-e, Self-Healing SEFAZ e Validador PVA SPED",
        "system_prompt_path": str(REPO_ROOT / "agents" / "fiscal_auditor" / "system_prompt.md"),
        "openai_api_base": OPENAI_API_BASE,
        "modes": [
            "nt_watch",
            "dfe_prevalidate",
            "dfe_heal",
            "sped_audit",
            "apply_nt_patch",
            "audit_and_implement",
        ],
    },
    "dev-implementer-agent": {
        "name": "dev-implementer-agent",
        "role": "Engenheiro Principal Full-Stack & Implementador Autônomo (Prisma, API-JS, Web, Build/Testes)",
        "system_prompt_path": str(REPO_ROOT / "agents" / "dev_implementer" / "system_prompt.md"),
        "openai_api_base": OPENAI_API_BASE,
        "modes": [
            "implement",
            "implement_from_auditor",
            "dry_run",
            "audit_and_implement",
        ],
    },
}


def run_audit_and_implement(payload: dict[str, Any]) -> dict[str, Any]:
    """Encadeamento automático fiscal-auditor-agent -> dev-implementer-agent."""
    audit_mode = str(payload.get("auditMode") or "dfe_prevalidate")
    audit_payload = payload.get("auditPayload") or {}
    dry_run = bool(payload.get("dryRun", True))
    max_retries = int(payload.get("maxRetries", 3))

    auditor_result = dispatch("fiscal-auditor-agent", audit_mode, audit_payload)
    if payload.get("patches") and not auditor_result.get("patches_codigo"):
        auditor_result = dict(auditor_result)
        auditor_result["patches_codigo"] = payload["patches"]

    implementer_result = implement_from_auditor(
        auditor_result,
        repo_root=REPO_ROOT,
        dry_run=dry_run,
        max_retries=max_retries,
    )
    return {
        "pipeline": "fiscal-auditor-agent -> dev-implementer-agent",
        "audit_mode": audit_mode,
        "auditor": auditor_result,
        "implementer": implementer_result,
        "ok": bool(implementer_result.get("ok")),
    }


def dispatch(agent_name: str, mode: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    """Despacha execução para um agente registrado no orquestrador."""
    payload = payload or {}
    if agent_name not in AGENTS:
        raise ValueError(f"Agente não registrado: {agent_name}")

    if agent_name == "fiscal-auditor-agent":
        if mode == "dfe_prevalidate":
            return prevalidate_xml(payload.get("xml", ""), payload.get("context"))
        if mode == "dfe_heal":
            return heal_sefaz_rejection(
                payload.get("payload", {}),
                payload.get("cStat", ""),
                payload.get("xMotivo", ""),
                int(payload.get("attempt", 1)),
            )
        if mode == "sped_audit":
            return audit_sped(
                payload.get("content", ""),
                payload.get("spedType", "SPED_FISCAL"),
                bool(payload.get("autoFix", True)),
            )
        if mode == "nt_watch":
            return asyncio.run(
                check_portals_once(
                    dry_run=bool(payload.get("dryRun", False)),
                    apply_patches=bool(payload.get("applyPatches", False)),
                )
            )
        if mode == "apply_nt_patch":
            return apply_nt_patches(
                payload.get("ntCode", "update"),
                payload.get("patches", []),
                REPO_ROOT,
                dry_run=bool(payload.get("dryRun", True)),
            )
        if mode == "audit_and_implement":
            return run_audit_and_implement(payload)
        raise ValueError(f"Modo desconhecido para fiscal-auditor-agent: {mode}")

    if agent_name == "dev-implementer-agent":
        if mode == "implement":
            return implement_task(
                payload,
                repo_root=REPO_ROOT,
                dry_run=bool(payload.get("dryRun", False)),
                max_retries=int(payload.get("maxRetries", 3)),
                commit=bool(payload.get("commit", True)),
            )
        if mode == "dry_run":
            return implement_task(
                payload,
                repo_root=REPO_ROOT,
                dry_run=True,
                max_retries=int(payload.get("maxRetries", 3)),
                commit=False,
            )
        if mode == "implement_from_auditor":
            auditor_output = payload.get("auditorOutput") or payload
            return implement_from_auditor(
                auditor_output,
                repo_root=REPO_ROOT,
                dry_run=bool(payload.get("dryRun", True)),
                max_retries=int(payload.get("maxRetries", 3)),
            )
        if mode == "audit_and_implement":
            return run_audit_and_implement(payload)
        raise ValueError(f"Modo desconhecido para dev-implementer-agent: {mode}")

    raise ValueError(f"Dispatcher não implementado para: {agent_name}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Orquestrador de Agentes Doxnira-Fiscal")
    parser.add_argument("--list", action="store_true", help="Lista agentes registrados")
    parser.add_argument("--agent", default="fiscal-auditor-agent", help="Nome do agente")
    parser.add_argument("--mode", help="Modo de execução")
    parser.add_argument("--input", help="JSON de entrada (ou '-' para stdin)")
    args = parser.parse_args()

    if args.list:
        print(json.dumps({"openai_api_base": OPENAI_API_BASE, "agents": AGENTS}, ensure_ascii=False, indent=2))
        return 0

    if not args.mode:
        parser.error("--mode é obrigatório quando --list não é usado")

    if args.input == "-":
        raw = sys.stdin.read().strip()
        payload = json.loads(raw) if raw else {}
    elif args.input:
        payload = json.loads(args.input)
    else:
        payload = {}

    result = dispatch(args.agent, args.mode, payload)
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
