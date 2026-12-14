# DECISIONS.md — Log de decisões (ADR simplificado)

Só o Orquestrador edita. Formato: decisão, motivo, alternativas descartadas, data.

| Data | Decisão | Motivo | Alternativas descartadas |
|---|---|---|---|
| s/data (docs/adr/ADR-001, status Accepted) | Ruflo + OpenCode como harness de agentes dev-time, via `npx ruflo@latest`, sem entrar no `package.json` | produtividade sem contaminar runtime/lockfile | Ruflo como dependência runtime; plugins Claude Code lite |
| ~2026-07 (Sprint 00 FiscalPay) | Escopo congelado do 1º ciclo FiscalPay: apenas consulta sobre `Payable` (vinculado a `NfeEntry`), sem schema novo, sem banco, sem pagamento real; entrada futura `/finance` | reduzir risco; reusar o que já existe (docs/fiscalpay) | expandir domínio `Payable` (boleto/contrato/NFS-e/CT-e/lançamento manual) no 1º ciclo |
| ~2026-07 (README/docs) | Postgres de teste isolado via docker-compose novo (`ns-fiscal-local-postgres`), sem `container_name`; nunca tocar containers legados (ex.: `doxnira-postgres`); `db:down` sem `-v` (nada destrutivo) | segurança operacional local | reutilizar/gerenciar containers legados existentes |
| ~2026-07 (CI) | Credenciais de Postgres do CI efêmeras, definidas no workflow; migrações aplicadas só em banco de teste, nunca em produção/Supabase | segurança de credenciais e dados | usar `.env.test` local no CI |
| 2026-07-20 (audit-external-migrations) | Migration MDF-e marcada como rejeitada/contaminada em `prisma/rejected-migrations/` | conter contaminação do schema | aplicar a migração contaminada |
| 2026-11-10 | Memória do Projeto criada em `docs/agentes/` (pasta própria, distinta de `docs/agents/`, catálogo Ruflo em inglês pré-existente) | fonte única de verdade para a equipe de agentes; evitar colisão de propósito | reusar `docs/agents/` |
