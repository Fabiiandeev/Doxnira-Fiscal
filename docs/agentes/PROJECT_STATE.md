# PROJECT_STATE.md — Doxnira Fiscal

Estado operacional e memória viva do projeto. Só o Orquestrador edita. Atualizado em 2026-12-03.

---

## 1. Modo Continuidade e Monitoramento de Modelos
- **Modelo ativo**: Gemini 4 Carbon / Antigravity (`agy acp`) + `nvidia/z-ai/glm-5.3-flash` no OpenBot
- **Faixa de consumo**: `< 70%` (Operação Normal)
- **Horário previsto de reset**: Diário / N/A
- **Agentes pausados / Checkpoints ativos**: Nenhum no momento (pilha vazia)

---

## 2. Quadro de Tarefas (Pipeline Formal)
Estados: `BACKLOG` → `ATRIBUÍDA` → `EM_EXECUÇÃO` → `EM_REVISÃO` → `EM_QA` → `EM_SEGURANÇA` → `PRONTA_PARA_DEPLOY` → `EM_DEPLOY` → `CONCLUÍDA` (Laterais: `DEVOLVIDA`, `BLOQUEADA`)

| ID | Tarefa | Responsável | Estado Atual | Dependências | Gates Validados |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **TSK-00** | Aprovação da Fase 0 e Diagnóstico pelo Cliente | Orquestrador / Cliente | `CONCLUÍDA` | Nenhuma | N/A |
| **TSK-01** | Inicialização do Git e higienização de lockfiles | DevOps | `CONCLUÍDA` | TSK-00 aprovada | Gate: commit baseline 7457a7e |
| **TSK-02** | Instalação de dependências e baseline de gates | QA / DevOps | `CONCLUÍDA` | TSK-01 | Gate: pnpm install, prisma generate, lint 0, testes 2/2 |
| **TSK-03** | Piloto Marco 1 — teste unitário de healthcheck (OS #001) | Backend / Orquestrador | `CONCLUÍDA` | TSK-02 | Gates: Code Reviewer APROVADO, QA APROVADO |
| **TSK-04** | Conclusão da Landing Fullstack (Front + Testes) | Frontend / Backend | `BACKLOG` | TSK-02 | N/A |
| **TSK-05** | FiscalPay Sprint 01 (API de consulta) | Backend | `BACKLOG` | TSK-02 | N/A |
| **TSK-06** | Correção export nomeado `mdfeRouter` em `mdfe.routes.js` | Backend / Orquestrador | `CONCLUÍDA` | TSK-02 | Gate: API 54/54, Web 30/30 Vitest, lint 0, typecheck 0 |
| **TSK-07** | OS #002 / #003 / #004 — Correções de UI/UX, tradução pt-BR, acentuação e planos em `apps/web` | Frontend → Code Reviewer → QA → Caçador de Bugs | `CONCLUÍDA` | TSK-06 | Code Reviewer APROVADO; QA APROVADO (Vitest 36/36, typecheck 0, lint 0); Caçador de Bugs LIMPO em `http://localhost:3000` |
| **TSK-08** | Alinhamento de banco `test:e2e` (`incoming-nfe.e2e.test.js` exige `ns_fiscal_cloud_test` em `DATABASE_URL_TEST` vs `ns_fiscal_test` no `.env.test`) | Backend / QA / DevOps | `BACKLOG` | TSK-06 | Pendente |
| **TSK-09** | Criação e integração do `dev-implementer-agent` (`agents/dev_implementer/` + `orchestrator.py`, dupla com `fiscal-auditor-agent` via NVIDIA) | Backend → Code Reviewer → QA | `CONCLUÍDA` | TSK-02 | Code Reviewer APROVADO; QA APROVADO (13/13 unittest: 7 `dev_implementer` + 6 `fiscal_auditor`; `orchestrator.py --list` OK) |

---

## 3. Caça de Bugs e Estabilidade (Fluxo G)
- **Última varredura do Caçador de Bugs**: 2026-12-03 — **RELATÓRIO LIMPO** em dev local (`http://localhost:3000`) para TSK-07 (`/dashboard`, `/documents/incoming`, `/monthly-closing`, `/fechamento-fiscal`, `/reports/monthly-closing`, `/alerts`, `/settings/subscription`; zero regressões e zero erros de console).
- **Bugs Críticos/Altos abertos**: 0
- **Bugs Médios/Baixos abertos**: 0 (dívidas mapeadas abaixo)
- **Pilha de Checkpoints por interrupção**: Vazia

---

## 4. Estado dos Módulos (Evidenciado em Código/Docs)
- **Backend Express 5 (Pronto)**: 26 módulos multi-tenant (`nfe`, `cte`, `manifestations`, `sync BullMQ`, `certificates`, `reports`, `accountant`, `subscription`, `marketing`, `fiscal-pay`, etc.).
- **Schema Prisma (Pronto)**: ~100 models, 34 migrations íntegras.
- **Suítes de Testes (Pronto)**: 25 arquivos `node:test` + CI `build-certification.yml`.
- **Web Next 15 (Em andamento / Superfície ampla)**: ~50 áreas de rota, AppShell, dashboard; clientes Supabase inativos.
- **Landing Fullstack (Em andamento)**: Backend de marketing pronto (`feature/marketing-fullstack-landing`); frontend pendente.
- **MDF-e (Em andamento)**: Fundação de rotas e models pronta; suíte dedicada pendente.

---

## 5. Dívida Técnica e Riscos Priorizados
- **MÉDIO**: Pendência `test:e2e` — `apps/api-js/test/e2e/incoming-nfe.e2e.test.js` exige `DATABASE_URL_TEST` contendo `ns_fiscal_cloud_test`, enquanto `apps/api-js/.env.test` define `DATABASE_URL_TEST` com `ns_fiscal_test` (registrado no backlog como **TSK-08**).
- **MÉDIO**: Sessão de `dev-login` via query param (risco de vazamento em logs em staging/dev).
- **MÉDIO**: Código de Supabase remanescente/morto.
- **ALTO**: Drift em documentações históricas (menções a NestJS/Chakra UI).

---

## 6. Decisões Pendentes do Cliente
1. Onde vive o repositório oficial (GitHub?) e podemos inicializar/restaurar o clone aqui?
2. Qual o ambiente de deploy (produção e staging)?
3. Supabase é integração ativa planejada ou deve ser purgado?
4. Backend Express 5 é definitivo?
5. Qual a prioridade inicial pós-Fase 0 (Landing, FiscalPay 01, MDF-e)?
6. Autorização para executar `pnpm install` e rodar os gates locais.
