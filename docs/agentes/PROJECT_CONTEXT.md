# PROJECT_CONTEXT.md — Doxnira Fiscal (NS Fiscal Cloud)

Fonte única de verdade do projeto para toda a equipe. Só o Orquestrador edita.
Criado em 2026-11-10 (Fase 0).

## Visão e objetivo
- ERP fiscal brasileiro (NS Sistemas / Doxnira Fiscal): entrada, emissão, validação e sincronização de documentos fiscais (NF-e, CT-e, MDF-e, NFS-e), fechamento mensal, livros/exports, portal do contador, assinatura (planos/entitlements) e módulo financeiro FiscalPay (contas a pagar sobre NF-e de entrada).
- Integração real com SEFAZ é controlada por flags de ambiente e fica desligada por padrão (`SEFAZ_INTEGRATION_ENABLED=false`, `ALLOW_PRODUCTION_SEFAZ=false`, ambiente `homologation`).

## Stack real (verificada nos package.json)
- Monorepo pnpm (`pnpm@11.8.0`, Node >= 20.19; CI usa Node 22.13). Workspaces: `apps/web`, `apps/api-js`.
- **web**: Next.js 15 (App Router) + React 19 + TypeScript, Tailwind 3 + componentes padrão shadcn/ui, TanStack Query/Table, Recharts, lucide-react. Testes: Vitest (2 suítes em `apps/web/test`). Clients `@supabase/ssr` existem em `utils/supabase/` mas não são importados por ninguém (não usados hoje).
- **api-js**: Node ESM em JavaScript puro (sem TS), Express 5, Prisma 7.8 + PostgreSQL 16, BullMQ + Redis (worker de sincronização), JWT, Zod, helmet/cors/compression/rate-limit, pino, multer, e stack XML fiscal (`@xmldom/xmldom`, `fast-xml-parser`, `xml-crypto`, `node-forge`). Testes com `node:test` (unit/integration/e2e) + scripts de preflight.
- **Dados**: `apps/api-js/prisma/schema.prisma` (~100 models, 3.096 linhas), 34 migrations; migrations rejeitadas em `prisma/rejected-migrations/`, backups em `prisma/backups/`.

## Arquitetura
- `web` chama a API via `lib/api.ts` (`apiFetch`, `NEXT_PUBLIC_API_URL`, default `http://localhost:3333/api`); camada de serviços em `lib/services/*` (~50 arquivos; mistura de mocks e chamadas reais — substituição gradual planejada).
- `api-js`: `src/server.js` (shutdown gracioso; worker de sync embutido) → `app.js` → middlewares (`auth`, `company-access`, `accountant-company-access`, `subscription-company-context`, `rate-limit`, `validate`, `error`, `request-id`, `not-found`) → módulos por domínio em `src/modules/*` (26 módulos).
- Multi-tenant: consultas sempre escopadas por `companyId`; rotas no padrão `/companies/:companyId/<recurso>`.
- Domínios do backend: accountant, alerts, audit, auth, certificates, cfops, clients, companies, cte, dashboard, documents, fiscal-pay, fornecedores, manifestations, marketing, monthly-closing, nfe, nfe-entry, nfe-validation, preferences, products, reports, subscription, sync, tax-settings, transportadoras.

## Estrutura de pastas (resumo)
- Raiz: `docker-compose.yml` (Postgres 16 de teste, projeto `ns-fiscal-local-postgres`), `.env.example`/`.env.docker.example`, `docs/`, `.github/workflows/build-certification.yml`, `scripts/`, 8 patches `schema-prisma-corrupt-20260713-*` (incidentes passados).
- `apps/web`: `app/(app)/*` (~50 grupos de rotas), `app/(marketing)`, `app/login|register|onboarding|dev-login`, `components/*` (~40 domínios), `lib/services/*`, `hooks/`, `utils/supabase/`.
- `apps/api-js`: `src/{config,middlewares,modules,routes,services,utils}`, `prisma/`, `test/{unit,integration,e2e}` (25 arquivos de teste), `scripts/` (preflights, db-up/down/status/logs, test-db-migrate, audit-external-migrations).

## Convenções
- Docs e UI em pt-BR; código, variáveis e rotas em inglês (exceções de domínio em pt: `fechamento-fiscal`, `fornecedores`).
- Backend em JS ESM; módulo = pasta em `src/modules/<dominio>` com service/routes.
- Frontend em TS; componentes por domínio em `components/<dominio>`; dados via TanStack Query.
- Gates de qualidade (ordem): `prisma:validate` → `prisma:generate` → `test:db:migrate` → `preflight:e2e` → `test` → `test:http` → `test:e2e` (2x) → `lint` → `typecheck` → `build` → `test -s apps/web/.next/BUILD_ID`.
- Segurança (docs/security-rules.md): nunca versionar certificados A1/chaves privadas; nunca logar tokens/credenciais/XML sensível; mascarar CNPJ/CPF em logs; `.env` nunca versionado.

## Ambientes
- **Dev local**: `pnpm dev` (web :3000) e `pnpm dev:api` (:3333); Postgres de teste via `docker-compose.yml` (`db:up/down/status/logs`); nunca toca containers legados (ex.: `doxnira-postgres`).
- **CI**: GitHub Actions `build-certification.yml` — Postgres 16 efêmero via `services:`, `REDIS_DISABLED=true`, SEFAZ off, credenciais efêmeras no workflow.
- **Produção**: não documentada no repo (sem Dockerfile de app, sem pipeline de deploy). README menciona "Supabase remoto" apenas como algo que migrações não devem tocar. Pergunta aberta ao cliente.

## Como rodar / testar
- Instalar: `corepack enable` + `pnpm install`.
- Banco de teste: `cp .env.docker.example .env.docker`; `cp apps/api-js/.env.test.example apps/api-js/.env.test`; `pnpm --filter @ns-fiscal/api-js db:up`; `prisma:generate`; `test:db:migrate`.
- Gates: ver "Convenções". Front: `pnpm lint`, `pnpm typecheck`, `pnpm build`.
- Migrações só em banco de teste — nunca em produção/Supabase.

## Integrações externas
- SEFAZ: NFeDistribuicaoDFe e NFeRecepcaoEvento4 (URLs hom/prod em env; desligado por default).
- CT-e: URLs de integração vazias (não implementado).
- Supabase: clients prontos no web, sem uso atual.
- Redis: BullMQ para sync (desabilitado no CI).

## Grafo do código (CodeGraph)
- **Data da instalação/indexação**: 2026-12-02
- **Pacote verificado**: `@colbymchenry/codegraph` v1.6.7 (`github.com/colbymchenry/codegraph`, licença MIT)
- **Comandos usados**:
  - `npm i -g @colbymchenry/codegraph`
  - `codegraph telemetry off` (telemetria desativada e buffer limpo)
  - `codegraph init --local-only -y` (índice local em `.codegraph/`, fora do Git e listado em `.gitignore`)
- **Estatísticas do índice**: 608 arquivos (`tsx`: 241, `javascript`: 207, `typescript`: 153, `yaml`: 7), 8.346 nós, 22.195 arestas, 415 rotas (24,33 MB em SQLite WAL local).
- **Exclusões**: respeita `.gitignore` (inclui `.env`, `.env.local`, `.env.*`, `.env.docker`, `apps/api-js/.env.test`, `node_modules`, `.next`, `coverage`, `.codegraph/`).
- **Agentes MCP configurados**:
  - **OpenCode (local no projeto)**: `codegraph install --target=opencode --location=local --no-permissions -y` → gerou `opencode.jsonc` e `AGENTS.md` na raiz do projeto.
  - **Antigravity (global)**: `codegraph install --target=antigravity --location=global --no-permissions -y` → atualizou `~/.gemini/config/mcp_config.json` (reiniciar o Antigravity para ativar o MCP).
  - **OpenBot (MCP)**: conectado e testado via STDIO com `/home/fabian/.local/bin/codegraph-mcp` (sem argumentos, `CODEGRAPH_TELEMETRY=0` embutido, `codegraph_explore` ativa).
- **Validação**: 2 consultas testadas e conferidas no código (`apiFetch` em `apps/web/lib/api.ts:158` e `requireCompanyAccess` em `apps/api-js/src/middlewares/company-access.middleware.js:5`).
