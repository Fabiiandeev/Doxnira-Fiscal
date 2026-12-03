"""Pacote do agente desenvolvedor autônomo dev-implementer-agent."""

from .implementer import (
    PROTECTED_BRANCHES,
    SYSTEM_PROMPT_PATH,
    apply_file_operations,
    implement_from_auditor,
    implement_task,
    load_dev_system_prompt,
    run_validation_pipeline,
    sanitize_branch_name,
    validate_implementation_contract,
)

__all__ = [
    "PROTECTED_BRANCHES",
    "SYSTEM_PROMPT_PATH",
    "apply_file_operations",
    "implement_from_auditor",
    "implement_task",
    "load_dev_system_prompt",
    "run_validation_pipeline",
    "sanitize_branch_name",
    "validate_implementation_contract",
]
