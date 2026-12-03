"""Watcher assíncrono diário de Notas Técnicas (SEFAZ/ENCAT e SPED/RFB)."""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import re
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .code_patcher import apply_nt_patches
from .nvidia_client import call_nvidia_auditor

STATE_PATH = Path(__file__).resolve().parent / "processed_nts.json"
REPO_ROOT = Path(__file__).resolve().parents[2]

PORTALS = {
    "NFE_NFCE": "https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=04BIflQt1aY=",
    "CTE": "https://dfe-portal.svrs.rs.gov.br/Cte/Documentos",
    "MDFE": "https://dfe-portal.svrs.rs.gov.br/Mdfe/Documentos",
    "SPED_RFB": "https://www.gov.br/receitafederal/pt-br/assuntos/orientacao-tributaria/declaracoes-e-demonstrativos/sped-sistema-publico-de-escrituracao-digital",
}
NT_PATTERN = re.compile(r"(?:NT|Nota\s+T[eé]cnica)\s*[\d./-]+[^\n<]{0,100}", re.IGNORECASE)


def load_processed() -> dict[str, Any]:
    if not STATE_PATH.is_file():
        return {"entries": {}}
    try:
        return json.loads(STATE_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {"entries": {}}


def save_processed(state: dict[str, Any]) -> None:
    STATE_PATH.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def _fetch_portal(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "Doxnira-Fiscal-NT-Watcher/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


async def check_portals_once(dry_run: bool = False, apply_patches: bool = False) -> dict[str, Any]:
    state = load_processed()
    entries: dict[str, Any] = state.setdefault("entries", {})
    detected: list[dict[str, Any]] = []

    async def _scan(portal_key: str, url: str) -> None:
        if dry_run:
            return
        try:
            html = await asyncio.to_thread(_fetch_portal, url)
        except (urllib.error.URLError, TimeoutError, OSError):
            return
        matches = list(dict.fromkeys(m.strip() for m in NT_PATTERN.findall(html)))[:15]
        for title in matches:
            digest = hashlib.sha256(f"{portal_key}:{title}".encode("utf-8")).hexdigest()
            if digest in entries:
                continue
            analysis = call_nvidia_auditor({"modo": "NOTA_TECNICA", "portal": portal_key, "titulo": title, "url": url})
            patch_res = None
            if apply_patches and isinstance(analysis, dict) and analysis.get("patches_codigo"):
                patch_res = apply_nt_patches(title[:40], analysis["patches_codigo"], REPO_ROOT, dry_run=False)
            entries[digest] = {
                "portal": portal_key,
                "titulo": title,
                "detected_at": datetime.now(timezone.utc).isoformat(),
            }
            detected.append({"portal": portal_key, "titulo": title, "hash": digest, "patch": patch_res})

    await asyncio.gather(*(_scan(k, u) for k, u in PORTALS.items()))
    if not dry_run:
        save_processed(state)

    return {
        "ok": True,
        "dry_run": dry_run,
        "portals_monitored": list(PORTALS.keys()),
        "new_nts_detected": len(detected),
        "items": detected,
    }


async def run_loop(interval_hours: float, dry_run: bool, apply_patches: bool, once: bool) -> None:
    while True:
        summary = await check_portals_once(dry_run=dry_run, apply_patches=apply_patches)
        print(json.dumps(summary, ensure_ascii=False))
        if once:
            break
        await asyncio.sleep(max(60.0, interval_hours * 3600.0))


def main() -> int:
    parser = argparse.ArgumentParser(description="Watcher de Notas Técnicas SEFAZ/SPED")
    parser.add_argument("--once", action="store_true", help="Executa uma varredura e encerra")
    parser.add_argument("--dry-run", action="store_true", help="Não faz requests externos nem grava estado")
    parser.add_argument("--apply", action="store_true", help="Aplica patches em branch auto-nt/ quando retornados")
    parser.add_argument("--interval-hours", type=float, default=24.0, help="Intervalo entre varreduras")
    args = parser.parse_args()
    asyncio.run(run_loop(args.interval_hours, args.dry_run, args.apply, args.once))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
