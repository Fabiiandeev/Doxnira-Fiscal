# PROJECT_STATE.md — Doxnira Fiscal

Estado operacional e memória viva do projeto. Só o Orquestrador edita. Atualizado em 2026-11-10.

---

## 1. Modo Continuidade e Monitoramento de Modelos
- **Modelo ativo**: Gemini 3.8 Flash (ou Claude 3.5 Sonnet / conforme ambiente)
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

---

## 3. Caça de Bugs e Estabilidade (Fluxo G)
- **Última varredura do Caçador de Bugs**: Baseline da Fase 0 (sem execução dinâmica por falta de `node_modules`).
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
- **CRÍTICO**: Ausência de controle de versão Git no diretório de trabalho.
- **ALTO**: Lockfiles conflitantes (`pnpm-lock.yaml` vs `package-lock.json`).
- **ALTO**: Drift em documentações históricas (menções a NestJS/Chakra UI).
- **MÉDIO**: Sessão de `dev-login` via query param (risco de vazamento em logs em staging/dev).
- **MÉDIO**: Código de Supabase remanescente/morto.
- **MÉDIO**: Ausência de execução recente de testes locais (`node_modules` ausente).

---

## 6. Decisões Pendentes do Cliente
1. Onde vive o repositório oficial (GitHub?) e podemos inicializar/restaurar o clone aqui?
2. Qual o ambiente de deploy (produção e staging)?
3. Supabase é integração ativa planejada ou deve ser purgado?
4. Backend Express 5 é definitivo?
5. Qual a prioridade inicial pós-Fase 0 (Landing, FiscalPay 01, MDF-e)?
6. Autorização para executar `pnpm install` e rodar os gates locais.
