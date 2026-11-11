# Relatório de Diagnóstico — Fase 0 (Doxnira Fiscal / NS Fiscal Cloud)

Data: 2026-11-10 · Orquestrador · Base: `/home/fabian/APP/Doxnira-Fiscal-master` (sem Git, zip `-master`)

## 1. Resumo executivo
ERP fiscal brasileiro (NF-e/CT-e/MDF-e/NFS-e) em monorepo pnpm: web Next.js 15 + React 19 e API Node/Express 5 com Prisma 7 + PostgreSQL 16. Backend maduro (26 módulos, ~100 models, 34 migrations, 25 suítes de teste e CI completo); frontend com superfície muito grande (~50 áreas de rota) e serviços ainda parcialmente mockados. Trabalho em andamento: landing fullstack (backend pronto, frontend pendente) e fundação MDF-e. O risco nº 1 é operacional: o projeto não tem Git — incidentes de corrupção do schema Prisma (8 patches na raiz) mostram o custo disso. Doc de execução antiga reportava erro de sintaxe em `fiscal-pay.service.js`; verifiquei hoje e está corrigido. Nenhum teste/build foi executado nesta Fase 0 (não há `node_modules`).

## 2. Stack e arquitetura atual
- **web** (`apps/web`): Next.js 15 App Router, React 19, TS, Tailwind 3 + shadcn/ui, TanStack Query/Table, Recharts, Vitest. Clients Supabase presentes porém sem uso.
- **api-js** (`apps/api-js`): Node ESM (JS puro), Express 5, Prisma 7.8 + Postgres 16, BullMQ + Redis (worker de sync), JWT, Zod, helmet/rate-limit, pino, stack XML fiscal (xmldom, fast-xml-parser, xml-crypto, node-forge).
- Multi-tenant por `companyId`; middlewares de auth/acesso/assinatura; módulos por domínio em `src/modules/*`; rotas `/companies/:companyId/...`.
- CI `build-certification.yml`: Postgres efêmero, prisma validate/generate/migrate, testes (2x), lint, typecheck, build + BUILD_ID.
- Convenções e gates documentados em `docs/agentes/PROJECT_CONTEXT.md`.

## 3. Estado de andamento
- **Pronto**: backend multi-tenant (auth, nfe-entry com validate/generate-payables/DANFE/XML, cte+allocation, sync, accountant, subscription, marketing, monthly-closing, fiscal book/exports…), schema Prisma íntegro (100 models), 25 arquivos de teste, CI completo, FiscalPay Sprint 00 aprovada "com ressalva".
- **Em progresso**: landing fullstack (backend de marketing pronto; frontend + testes pendentes, doc 2026-07-22); MDF-e (migration de fundação + rotas web, sem testes dedicados).
- **Quebrado**: nada ativo; incidentes passados (erro de sintaxe em fiscal-pay — já corrigido; corrupções do schema Prisma em 2026-07-13 — schema hoje íntegro).
- **Pendente**: FiscalPay Sprint 01 (API de consulta sobre `Payable`), conclusão da landing, migração limpa de MDF-e.

## 4. Dívida técnica e riscos (priorizados)
- **Crítico**: sem Git (sem histórico, sem backup de versionamento; patches manuais na raiz como sintoma).
- **Alto**: lockfiles duplicados (pnpm + package-lock) e `fix-package.cjs`; drift de documentação (NestJS/Chakra citados, stack real é Express/shadcn).
- **Médio**: token de sessão em query string no `dev-login` (404 em produção, mas vaza em dev/staging); clients Supabase mortos; migration MDF-e rejeitada/contaminada a refazer; gates locais não executados nesta fase.
- **Baixo**: `Microsoft.Services.Store.winmd` na raiz; cobertura de testes do frontend baixa (2 suítes).

## 5. Perguntas abertas para o cliente
1. Repositório oficial (GitHub?) e autorização para inicializar Git aqui?
2. Onde roda produção/staging e como é o deploy?
3. Supabase: integração real ou código remanescente?
4. Express definitivo ou migração para NestJS?
5. Prioridade da próxima demanda (landing / FiscalPay Sprint 01 / MDF-e / outra)?
6. Autorização para `pnpm install` + rodar os gates locais?

## 6. Premissas assumidas
- O zip `-master` corresponde ao estado mais recente do branch `master` do projeto.
- Docs de sprints (fiscalpay, landing) refletem trabalho real já executado.
- `dev-login` inativo em produção (`NODE_ENV=production` → 404).
- Flags SEFAZ desligadas = nenhuma chamada real à SEFAZ no estado atual.

## 7. Recomendação de próximos passos
1. Aprovar este diagnóstico; resolver Git e lockfiles (crítico/alto).
2. `pnpm install` + gates locais → baseline verde com evidência.
3. Planejar (Fase 1) a demanda priorizada pelo cliente e só então delegar (Fase 2).
