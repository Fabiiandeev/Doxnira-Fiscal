"""Pacote do agente autônomo especialista fiscal-auditor-agent (Doxnira-Fiscal)."""

from .code_patcher import apply_nt_patches
from .nvidia_client import DEFAULT_OPENAI_API_BASE, call_nvidia_auditor
from .self_healing import audit_sped, heal_sefaz_rejection, prevalidate_xml

__all__ = [
    "DEFAULT_OPENAI_API_BASE",
    "apply_nt_patches",
    "audit_sped",
    "call_nvidia_auditor",
    "heal_sefaz_rejection",
    "prevalidate_xml",
]
