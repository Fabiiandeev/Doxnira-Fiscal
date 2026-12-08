# PROGRESSO - Doxnira-Fiscal

> Marcador de progresso oficial (Regra 0 — Prompt Master V2). Atualizado a cada entrega.

## Já estava pronto antes do Prompt Master V2
- **Pesquisa de CNPJ no Cadastro Fiscal (`JA PRONTO - NAO MEXER` — Trava 1):**
  - `apps/api-js/src/services/cnpj-lookup.service.js`, `cnpj-ws-provider.js`, `cnpj-wsv2-provider.js`, `apps/web/components/companies/cnpj-lookup-form.tsx`, `apps/web/lib/services/cnpj-service.ts`.
  - Status: Verificado intacto. Nenhuma alteração feita.
- **Stack & Base Multi-Tenant:** Monorepo pnpm (`apps/api-js` Express 5 + Prisma 7 + PostgreSQL 16; `apps/web` Next.js 15 + React 19 + TypeScript + Tailwind + TanStack Query + Vitest).
- **Motor Fiscal Nivelado na `master` (`063bffe`):**
  - NF-e (Mod. 55) e NFC-e (Mod. 65): validação XSD 4.00+, IBGE 7 dígitos, GTIN Mod. 10, batimento `vNF`/`detPag`/`vTroco`, `CRT`/`CSOSN`/`CST`/`CFOP`/`idDest`, `indIEDest`, Reforma Tributária (IBS/CBS/IS) com trava temporal, CSRT/`infRespTec`, autocorreção `cStat` + contingência (`SVC-AN`/`SVC-RS`/`tpEmis=9`).
  - MDF-e (Mod. 58 — 3.00a+): grafo de fronteiras 27 UFs (`cStat 662`), prevenção `cStat 663`, eventos (`110111`, `110112`, `110114`, `110115`), XML/DAMDFE, UI em 4 abas (`/mdfe/emitir`) e gestão (`/mdfe`), migration aplicada em `ns_fiscal_test`.
  - CT-e (Mod. 57 / OS 67 — 4.00+): chave Mod. 11, `toma3`/`toma4`, `Comp`/`vTPrest`/`vRec`, `RNTRC` 8 dígitos, eventos (`110111`, `110110`, `610110`), DACTE, `/cte` e `from-nfe`.
  - SPED (EFD ICMS/IPI, EFD-Contribuições, RET & Códigos de Ajuste): Bloco 0/C/D/E/F/M/1/9, bloqueio `C170` em `IND_EMIT=0`, `COD_SIT 02/04/05`, RET (`F200/F205/F210`, `1900/1910/1920`), Ajustes (`E111..E116`, `C197`, `M220/M620`), auto-fix PVA e UI (`/sped` e `/accountant/fiscal-exports`).
  - Watcher Contínuo de Notas Técnicas: `doxnira-nt-watcher.timer` ativo via `systemd --user`.
- **Cadastros & Outras Bases:** Empresas, Clientes, Fornecedores, Produtos, Serviços, Transportadoras, Certificado A1, Rejeições conectadas à API, Assinaturas, FiscalPay (Payables), base do Portal do Contador (`apps/api-js/src/modules/accountant`).

## Fazendo agora
- **Correções QA V3 (QA-01, QA-02, QA-03 + Itens A e B) concluídas na `master`** e serviços reiniciados para reteste final.

## Onde parei
- **Última entrega concluída (Correções QA V3):**
  - **QA-01 (ALTO — Banner Boleto Liquidado):** Causa raiz: `BoletoLiquidationBanner` em `apps/web/components/app-shell.tsx` usava `activeCompany?.id` (sem `activeCompanyId` fallback), omitia o prefixo `"Boleto liquidado! "` e os botões `Ver conta a receber`/`Fechar`, e o sino usava `_count.alerts` histórico. Corrigido em `app-shell.tsx` e `boletos-view.tsx` (`?tab=receivables`).
  - **QA-02 (MÉDIO — `GET /api/companies/cnpj/:cnpj` 500 e `/companies?new=1`):** Causa raiz: ausência da rota `GET /cnpj/:cnpj` em `companies.routes.js` fazia `"cnpj"` cair em `/:companyId` (UUID inválido → 500), e `CompaniesView` não lia `?new=1`. Corrigido em `companies.routes.js` (reutilizando `lookupCompanyFiscalData` sem tocar na Trava 1) e `companies-view.tsx` / `companies/page.tsx`.
  - **QA-03 (MÉDIO — Portal do Contador para OWNER + Credencial Contador Demo):** Criado usuário contador demo em `seed-demo-v2.js` (**`contador@doxnira.com.br` / `123456`**, role `ACCOUNTANT`, vinculado à `NS Sistemas Demo Ltda` com as 7 permissões) e adicionada mensagem clara + botão **"Ir para Meu Contador"** para usuários sem vínculo em `accountant-portal-view.tsx`.
  - **Item A (Mobile 375px):** Ajustados `tabela-acoes.tsx` (`w-10 sm:w-[168px]`), `products-view.tsx`, `clients-view.tsx`, `boletos-view.tsx` e `nota-info-sticky-card.tsx` (zero overflow horizontal).
  - **Item B (Exclusão destrutiva em Clientes):** Backend (`clients.routes.js`) bloqueia exclusão de cliente com NF-e/boleto vinculado (`409 CLIENT_HAS_LINKED_RECORDS`) e frontend (`clients-view.tsx`) oferece botão **"Inativar cliente"** no modal de confirmação.
- **Credenciais locais de teste (`ns_fiscal_test`):**
  - **Admin / OWNER:** `admin@nssistemas.com.br` / `123456`
  - **Contador Demo (`ACCOUNTANT`):** `contador@doxnira.com.br` / `123456`
- **Próximo passo exato:** Retestar apenas os 3+2 itens (QA-01, QA-02, QA-03, A e B) e liberar para homologação/produção.

## O que falta fazer (V3 — 5 Correções Prioritárias)
- [x] **Trava 1:** Pesquisa de CNPJ no Cadastro Fiscal (`JA PRONTO - NAO MEXER`)
- [x] **Correção 1:** Cadastro de Clientes — auditar e implementar Buscar Dados (CNPJ reutilizando API existente / CPF / ViaCEP), Corrigir Dados, Novo, Editar, Excluir, Enviar Nota/Boleto, Voltar com aviso
- [x] **Correção 2:** Cadastro de Produtos — layout padronizado + componente reutilizável `<TabelaAcoes>` (sem botão solto ao lado do nome, 32x32, mobile 3 pontinhos)
- [x] **Correção 3:** Emitir Nota Fiscal — Card fixo no topo (Modelo, Série, Número, Operação, Finalidade, Ambiente, Status 8 estados, Chave/Protocolo + Linha do Tempo) + colunas Modelo/Status na lista
- [x] **Correção 4:** Boleto CNAB 240/400 — Config bancária, Gerar Remessa `.REM`, Importar Retorno `.RET`, fluxo `AGUARDANDO_REGISTRO` → `REGISTRADO / AUTORIZADO PELO BANCO` (travando envio antes de autorizar) + Webhook
- [x] **Correção 5:** CT-e + SPED — 2 abas (`/cte`: Emitir CT-e + SPED Importar/Comparar/Corrigir/Gerar Corrigido + vínculo no Portal do Contador) + seed 2 CT-e e 1 SPED de exemplo

## O que já foi concluído no V2 (na `master` `91f61e1`)
- [x] **Trava 1:** Verificar Pesquisa de CNPJ no Cadastro Fiscal (`JA PRONTO - NAO MEXER`)
- [x] **Etapa 1:** Finalizar Inteligência (5 páginas) + FiscalAI conectado à API + testes + merge `master`
- [x] **Etapa 2 (Prioritária):** Módulo **NF-e + Boleto + Webhook + Alerta** ponta a ponta:
  - [x] Schema Prisma (`Boleto`, `BoletoEvent`, `WebhookLog`, `Receivable` / Conta a Receber + vínculo NF-e ↔ Boleto ↔ Pedido) + migration
  - [x] 9 status do boleto (`AGUARDANDO_EMISSAO`, `EMITIDO`, `ENVIADO`, `VISUALIZADO`, `VENCIDO`, `PAGO`, `LIQUIDADO`, `CANCELADO`, `FALHA_NA_EMISSAO`) sincronizados em NF-e, Financeiro e Boletos
  - [x] Bloco Pagamento na emissão de NF-e ("Emitir NF-e + Gerar Boleto" e "Emitir só NF-e") + aba "Boleto Vinculado" no detalhe da NF-e
  - [x] Endpoint público `POST /api/webhooks/boleto` com validação de assinatura, idempotência por `event_id`, `webhook_logs`, baixa automática em Contas a Receber + Fluxo de Caixa + Alerta interno na Central de Notificações
  - [x] Tela `/boletos` (Fiscal > Boletos e Financeiro > Boletos) com filtros, baixa manual com motivo/auditoria, linha do tempo, logs de webhook e botões "Simular webhook de pago" / "Simular webhook de liquidado"
- [x] **Etapa 3 (Prioritária):** **Portal do Contador** completo:
  - [x] Fluxo de convite/vínculo em Contabilidade > Meu Contador + checkboxes de permissões + revogação 1 clique com log
  - [x] Login/rota dedicada (`/portal-contador` ou `/contador`), Dashboard do Escritório e Painel da Empresa em 6 abas (Fiscal com ZIP real, Apuração/Guias, SPED/Checklist, Financeiro **somente leitura**, Documentos, Comunicação/Histórico de downloads)
- [x] **Etapa 4:** Completar restante dos menus (Dashboard com cards de boletos/atalhos, Commerce/Curva ABC/Margens, Marketplaces/Webhooks, Operação/Estoque/Vendas/Compras, Financeiro/DRE/Fluxo de Caixa/OFX) + seed idempotente `seed-demo-v2.js` (1 empresa, 5 produtos, 3 clientes, 5 notas, 1 contador vinculado, 3 boletos: 1 enviado, 1 vencido, 1 liquidado)
- [ ] **Ambiente Remoto / Credenciais do Dono (fora do escopo local):**
  - [ ] Aplicar `prisma migrate deploy` no banco remoto de homologação/produção
  - [ ] Configurar certificado A1 real + `SEFAZ_INTEGRATION_ENABLED=true` em homologação (`tpAmb=2`)
  - [ ] Configurar credenciais reais de provedor bancário de boleto, SMTP/WhatsApp e OAuth de marketplaces

## O que foi testado / O que não foi testado
- **Testado (0 falhas):**
  - `prisma validate`, `prisma generate`, `prisma migrate deploy` (37/37 migrations em `ns_fiscal_test`)
  - `pnpm --filter @ns-fiscal/api-js build` e `pnpm --filter @ns-fiscal/web build` (lint + typecheck + Next.js)
  - 7 suítes unitárias `api-js` (**58/58** passando: NF-e/NFC-e, CT-e/SPED, MDF-e validação/lifecycle, FiscalAI/Inteligência, Boleto/Webhook, Portal do Contador) + `test:unit` (**5/5**) + Vitest `web` (**36/36**)
  - Seed idempotente `node apps/api-js/scripts/seed-demo-v2.js` (executado 2x com exit 0)
- **Não testado ainda:** transmissão real para SEFAZ (`SEFAZ_INTEGRATION_ENABLED=false`), disparo real de e-mail/WhatsApp externo e OAuth real de marketplaces (dependem de credenciais do dono).

## Bloqueios
- Nenhum bloqueio técnico no momento. (Emissão real SEFAZ e envio real de e-mail/WhatsApp dependem de credenciais/certificado A1 do dono em homologação/produção.)
