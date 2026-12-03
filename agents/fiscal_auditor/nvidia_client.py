"""Cliente compatível com OpenAI API (stdlib) para o servidor NVIDIA."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_OPENAI_API_BASE = "https://integrate.api.nvidia.com/v1"
DEFAULT_MODEL = "meta/llama-3.3-70b-instruct"
SYSTEM_PROMPT_PATH = Path(__file__).resolve().parent / "system_prompt.md"


def load_system_prompt(path: Path | None = None) -> str:
    target = path or SYSTEM_PROMPT_PATH
    return target.read_text(encoding="utf-8")


def get_api_base() -> str:
    return (os.environ.get("OPENAI_API_BASE") or DEFAULT_OPENAI_API_BASE).rstrip("/")


def get_api_key() -> str:
    return (
        os.environ.get("NVIDIA_API_KEY")
        or os.environ.get("OPENAI_API_KEY")
        or ""
    ).strip()


def call_nvidia_auditor(
    user_payload: dict[str, Any],
    system_prompt_path: Path | None = None,
    timeout: int = 30,
) -> dict[str, Any] | None:
    """Envia payload estruturado ao endpoint NVIDIA OpenAI-compatível e retorna JSON.

    Retorna None de forma segura quando não há chave configurada ou em falha de rede,
    permitindo fallback determinístico sem quebrar o fluxo fiscal.
    """
    api_key = get_api_key()
    if not api_key:
        return None

    system_prompt = load_system_prompt(system_prompt_path)
    model = os.environ.get("FISCAL_AUDITOR_MODEL", DEFAULT_MODEL)
    endpoint = f"{get_api_base()}/chat/completions"

    body = json.dumps(
        {
            "model": model,
            "temperature": 0.1,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
            ],
        },
        ensure_ascii=False,
    ).encode("utf-8")

    request = urllib.request.Request(
        endpoint,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = json.loads(response.read().decode("utf-8"))
        content = raw["choices"][0]["message"]["content"]
        return json.loads(content)
    except (urllib.error.URLError, TimeoutError, KeyError, ValueError, json.JSONDecodeError):
        return None
