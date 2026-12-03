"""Executor seguro de patches search/replace com branch git isolada e rollback automático."""

from __future__ import annotations

import re
import subprocess
from pathlib import Path
from typing import Any


def _run(cmd: list[str], cwd: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, cwd=str(cwd), text=True, capture_output=True, check=False)


def _sanitize_branch_name(nt_code: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9._-]+", "-", nt_code.strip()).strip("-") or "update"
    return f"auto-nt/{slug}"


def apply_nt_patches(
    nt_code: str,
    patches: list[dict[str, Any]],
    repo_root: Path,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Aplica patches search/replace em branch `auto-nt/<codigo-nt>` e valida Prisma + build.

    Exige `condicao_vigencia` em cada patch e executa rollback automático se a validação falhar.
    """
    repo_root = repo_root.resolve()
    branch_name = _sanitize_branch_name(nt_code)
    applied: list[str] = []

    if not patches:
        return {"ok": True, "branch": branch_name, "dry_run": dry_run, "applied": [], "message": "Nenhum patch a aplicar."}

    # Validação prévia sem tocar arquivos
    for patch in patches:
        rel = str(patch.get("arquivo", "")).lstrip("/")
        if not rel:
            return {"ok": False, "error": "Patch sem campo 'arquivo'."}
        if not patch.get("condicao_vigencia"):
            return {"ok": False, "error": f"Patch em '{rel}' sem trava temporal 'condicao_vigencia'."}
        target = (repo_root / rel).resolve()
        if not str(target).startswith(str(repo_root)) or not target.is_file():
            return {"ok": False, "error": f"Arquivo inválido ou fora do repositório: {rel}"}
        content = target.read_text(encoding="utf-8")
        search = str(patch.get("search", ""))
        if not search or content.count(search) != 1:
            return {"ok": False, "error": f"Trecho 'search' ausente ou ambíguo em {rel}."}

    if dry_run:
        return {
            "ok": True,
            "branch": branch_name,
            "dry_run": True,
            "validated_files": [p["arquivo"] for p in patches],
            "message": "Dry-run validado com sucesso (nenhum arquivo alterado).",
        }

    prev_branch_proc = _run(["git", "rev-parse", "--abbrev-ref", "HEAD"], repo_root)
    prev_branch = prev_branch_proc.stdout.strip() or "main"

    branch_proc = _run(["git", "checkout", "-B", branch_name], repo_root)
    if branch_proc.returncode != 0:
        return {"ok": False, "error": f"Falha ao criar branch {branch_name}: {branch_proc.stderr}"}

    backups: dict[Path, str] = {}
    try:
        for patch in patches:
            target = (repo_root / str(patch["arquivo"]).lstrip("/")).resolve()
            original = target.read_text(encoding="utf-8")
            backups[target] = original
            updated = original.replace(str(patch["search"]), str(patch["replace"]), 1)
            target.write_text(updated, encoding="utf-8")
            applied.append(patch["arquivo"])

        prisma_check = _run(["pnpm", "--filter", "@ns-fiscal/api-js", "prisma:validate"], repo_root)
        build_check = _run(["pnpm", "--filter", "@ns-fiscal/api-js", "build"], repo_root)
        if prisma_check.returncode != 0 or build_check.returncode != 0:
            raise RuntimeError(f"Validação falhou: {prisma_check.stderr}\n{build_check.stderr}")

        return {
            "ok": True,
            "branch": branch_name,
            "dry_run": False,
            "applied": applied,
            "message": f"Patches aplicados e validados na branch {branch_name}.",
        }
    except Exception as exc:
        for path, original in backups.items():
            path.write_text(original, encoding="utf-8")
        _run(["git", "checkout", prev_branch], repo_root)
        _run(["git", "branch", "-D", branch_name], repo_root)
        return {
            "ok": False,
            "branch": branch_name,
            "rollback": True,
            "error": str(exc),
        }
