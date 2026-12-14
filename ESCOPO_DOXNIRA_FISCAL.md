# ESCOPO COMPLETO — DOXNIRA FISCAL (FONTE DA VERDADE)

- **Data de atualização:** 2026-12-09
- **Versão:** `1.0.0` (Monorepo `ns-fiscal-cloud`: `@ns-fiscal/api-js@0.1.0` + `@ns-fiscal/web@0.1.0`)
- **Commit base:** Fase 3 concluída (`feat/fase-3-pdv-marketplaces-usabilidade` mesclada em `master`)
- **Status geral:** **FASE 3 CONCLUÍDA E TESTADA** *(pronto para Fase 4 — Deploy Produção / 8 pendências da Seção 8 — e Fase 5 — Bateria Final de QA)*

> **Regra de uso:** Este documento é a **fonte da verdade** do Doxnira Fiscal. Toda feature nova, teste de QA e checklist de deploy deve ser conferido e atualizado aqui (ver rodapé).

---

## SEÇÃO 1 — VISÃO GERAL DO SISTEMA

### O que o sistema faz
O **Doxnira Fiscal** (`NS Fiscal Cloud`) é uma plataforma SaaS multiempresa de gestão fiscal, financeira e contábil voltada para PMEs, transportadoras, vendedores de marketplaces e escritórios de contabilidade no Brasil. Resolve em um único fluxo: emissão e validação pré-SEFAZ de documentos fiscais (NF-e, NFC-e, CT-e, MDF-e), escrituração e correção de SPED/SINTEGRA, amarração automática de documentos fiscais com Contas a Receber, Contas a Pagar, Boletos (CNAB 240/400 + Webhooks), Fluxo de Caixa e DRE, além de Portal do Contador somente leitura com download em lote (ZIP) e inteligência fiscal assistida (FiscalAI).

### Perfis de uso
- [ ] **OWNER / ADMIN:** acesso total às empresas do tenant, cadastros, emissão fiscal, financeiro completo (pagar/receber/boletos/DRE), convite e permissões do contador, configurações e usuários.
- [ ] **CONTADOR (`ACCOUNTANT`):** acesso exclusivo ao **Portal do Contador** para empresas vinculadas (`AccountantCompanyLink` + `AccountantUserCompanyAccess`), com 6 abas, download ZIP/SPED e **Financeiro estritamente somente leitura**.
- [ ] **OPERADOR / VENDEDOR:** operação diária de cadastros, pedidos, vendas e emissão fiscal conforme permissões da empresa.
- [ ] **CLIENTE (final):** não possui login interno; recebe boleto/DANFE/XML via link/e-mail/WhatsApp (quando provedor real estiver configurado).

### Ambientes
- [ ] **Local (Homologação):**
  - WEB: `http://localhost:3000` (`doxnira-web.service` — `systemd --user`)
  - API: `http://localhost:3333` (`doxnira-api.service` — `systemd --user`, health em `/api/health`)
  - Watcher de Notas Técnicas: `doxnira-nt-watcher.timer` (diário às 08:00)
  - Banco local: PostgreSQL 16 em `127.0.0.1:5432`, banco **`ns_fiscal_test`**, **41/41 migrations aplicadas**
  - Credenciais locais: OWNER `admin@nssistemas.com.br` / `123456` | CONTADOR DEMO `contador@doxnira.com.br` / `123456`
- [ ] **Produção (Remoto):** **PENDENTE** (GitHub/Vercel/PostgreSQL remoto ainda não provisionados; ver Seção 8).

### Stack real (conferido nos `package.json`)
- **Monorepo:** `pnpm@11.8.0`, Node.js `>=20.19` (`workspaces: ["apps/*"]`)
- **Backend (`apps/api-js`):** Node ESM, `express@5.2.1`, `prisma@7.8.0` + `@prisma/client@7.8.0` + `@prisma/adapter-pg@7.8.0`, `pg@8.16.3`, `zod@4.1.12`, `jsonwebtoken@9.0.2`, `bcryptjs@3.0.2`, `helmet@8.1.0`, `cors@2.8.5`, `compression@1.8.1`, `pino@10.1.0` + `pino-http@11.0.0`, `bullmq@5.65.1` + `ioredis@5.8.2`, `multer@2.0.2`, `node-forge@1.3.1`, `fast-xml-parser@5.2.5`, `@xmldom/xmldom@0.8.11`, `xml-crypto@6.1.2`.
- **Frontend (`apps/web`):** `next@15.5.x`, `react@19`, TypeScript, Tailwind CSS, `@radix-ui/react-dialog` / dropdown / tabs, `@tanstack/react-query`, `lucide-react`, `vitest`.

---

## SEÇÃO 2 — MAPA DE MENUS E TELAS (CHECKLIST VISUAL)

> Padrão de ações em tabelas: **`<TabelaAcoes>`** (`w-10 sm:w-[168px]`, sem botão solto e sem estouro horizontal em 375px).

### 2.1 Dashboard
- [ ] `/dashboard` — **Dashboard Principal** (`dashboard-view.tsx`): visão consolidada de empresas, impostos previstos, pendências, faturamento 6 meses e 5 KPIs financeiros (`A Receber Hoje / Vencido`, `A Pagar Hoje / Vencido`, `Boletos a Vencer`, `Boletos Liquidados Hoje`, `Saldo do Mês`). **Status: PRONTO.** Botões clicáveis, valores batendo ao centavo com Financeiro.

### 2.2 Inteligência
- [ ] `/fiscal-intelligence` — **Fiscal Intelligence**: indicadores tributários e alertas. **Status: PRONTO.**
- [ ] `/commerce-intelligence` — **Commerce Intelligence**: visão de rentabilidade e canais. **Status: PRONTO.**
- [ ] `/doxnira-insights` — **Doxnira Insights**: recomendações consolidadas. **Status: PRONTO.**
- [ ] `/decision-center` — **Centro de Decisão**: ações priorizadas de risco/oportunidade. **Status: PRONTO.**
- [ ] `/benchmark` — **Benchmark**: comparativo de indicadores. **Status: PRONTO.**
- [ ] `/stuck-money`, `/tax-reform`, `/simulador`, `/fiscal-maturity` — Telas auxiliares de simulação/reforma tributária. **Status: PRONTO.**

### 2.3 FiscalAI
- [ ] `/fiscal-autopilot` — **Fiscal Autopilot**: automações e impacto financeiro. **Status: PRONTO.**
- [ ] `/fiscal-ai` — **Chat Fiscal**: assistente fiscal integrado ao backend `/fiscal-ai`. **Status: PRONTO.**
- [ ] `/fiscal-radar` — **Radar Fiscal**: monitoramento de pendências. **Status: PRONTO.**
- [ ] `/fiscal-score` — **Score Fiscal**: pontuação cadastral e fiscal. **Status: PRONTO.**
- [ ] `/fiscal-rules` e `/segment-rules` — **Regras Fiscais / por Segmento**. **Status: PRONTO.**

### 2.4 Cadastros
- [ ] `/companies`, `/companies?new=1`, `/companies/new`, `/companies/[id]` — **Empresas**: listagem, busca CNPJ via `GET /api/companies/cnpj/:cnpj` (reutilizando Trava 1), cadastro e configuração fiscal. **Status: PRONTO.**
- [ ] `/clients` (alias `/customers`), `/clients/new`, `/clients/[id]` — **Clientes**: Buscar Dados (CNPJ Trava 1 / CPF / ViaCEP), Corrigir Dados, `<TabelaAcoes>`, exclusão com trava `409 CLIENT_HAS_LINKED_RECORDS` + **Inativar cliente**. **Status: PRONTO.**
- [ ] `/fornecedores`, `/fornecedores/new`, `/fornecedores/[id]` — **Fornecedores**: cadastro + trava `409 SUPPLIER_HAS_LINKED_RECORDS` + **Inativar fornecedor**. **Status: PRONTO.**
- [ ] `/products`, `/products/new`, `/products/[id]` — **Produtos**: listagem com `<TabelaAcoes>`, abas fiscal/estoque/preço/marketplace. **Status: PRONTO.**
- [ ] `/services`, `/transportadoras` — **Serviços e Transportadoras**. **Status: PRONTO.**

### 2.5 Fiscal
- [ ] `/emitir-nota` (aliases `/nfe`, `/notas-fiscais`) — **Emitir NF-e (Mod. 55)**: rascunho, itens, validação 4.00+, auto-fix, transmissão mock/SEFAZ, `NotaInfoStickyCard` responsivo 375px e card **Financeiro** (`Conta a Receber` + `[Ver conta]` + `[Gerar Boleto]` + selo `Pago`). **Status: PRONTO** *(EMIT-010 corrigido)*.
- [ ] `/nfce` — **NFC-e (Mod. 65)**: emissão consumidor final (PIX/dinheiro/cartão à vista → Receivable `SETTLED`). **Status: PRONTO** *(EMIT-010 corrigido)*.
- [ ] `/documents/incoming` — **NF-e Entrada**: importação XML idempotente + geração automática de `Payable` + manifestação + estoque. **Status: PRONTO.**
- [ ] `/cte`, `/cte/[id]` — **CT-e (Mod. 57 / OS 67)**: emissão (`POST /cte` / `from-nfe`), importação XML terceiro, DACTE, eventos, cancelamento com estorno automático e cards clicáveis **A Receber** / **A Pagar**. **Status: PRONTO.**
- [ ] `/mdfe`, `/mdfe/emitir` — **MDF-e (Mod. 58 — 3.00a+)**: grafo 27 UFs, eventos (`110111`..`110115`), XML/DAMDFE. **Status: PRONTO.**
- [ ] `/sped`, `/sintegra`, `/accountant/fiscal-exports` — **SPED & SINTEGRA**: geração, importação, RET, Ajustes e auto-fix PVA. **Status: PRONTO.**
- [x] `/nfse`, `/nfse-national` — **NFS-e / Padrão Nacional (ADN)**: emissão (modo MOCK ou provedor via env), DANFSe HTML, cancelamento, configuração municipal e amarração automática `NFSE_AUTO` no `Receivable` (estorno no cancelamento). **Status: PRONTO** *(testado ao vivo Fase 2.1; credenciais reais de prefeitura/ADN via env na Fase 4)*.
- [ ] `/xml-center` (`/xml-fiscal`), `/rejections` (`/rejeicoes`), `/monthly-closing` (`/fechamento-fiscal`), `/tax-forecast` (`/previsao-impostos`), `/guides` (`/guias`), `/nfe-validation`. **Status: PRONTO.**

### 2.6 Financeiro (Operação)
- [ ] `/financeiro/contas-receber` — **Contas a Receber**: filtros (`Aberta`, `Paga`, `Vencida`, `Parcial`, `Cancelada`), `<TabelaAcoes>`, vínculos clicáveis NF-e/CT-e/Boleto, gerar boleto (total ou saldo parcial), baixa manual/parcial (bloqueia se já liquidado por webhook). **Status: PRONTO.**
- [ ] `/financeiro/contas-pagar` — **Contas a Pagar**: filtros + categorias, vencidas em vermelho, `<TabelaAcoes>`, botão `Nova Conta a Pagar`, modal `Dar Baixa / Pagar` (idempotente `409`). **Status: PRONTO.**
- [ ] `/boletos` — **Boletos, Contas a Receber e Webhooks**: emissão vinculada a Receivable, exibição obrigatória dos 3 vínculos (`NF-e/CT-e`, `Conta a Receber`, `Cliente`, ou `"Sem vínculo - ERRO"` em vermelho), CNAB 240/400 (remessa + retorno), autorização bancária (`422`), logs e simulação de webhook. **Status: PRONTO.**
- [ ] `/financeiro/fluxo-caixa` — **Fluxo de Caixa**: entradas (`Receivables` pagos + NFC-e à vista) vs saídas (`Payables` pagos), saldo e gráfico de barras diárias. **Status: PRONTO.**
- [ ] `/financeiro/dre` — **DRE**: Receita Bruta (NF-e + CT-e + outras) − Despesas por categoria = Lucro Líquido + Margem %. **Status: PRONTO.**
- [ ] `/finance` — **Painel Financeiro consolidado** (visão legada unificada). **Status: PRONTO.**

### 2.7 Commerce & Operação
- [x] `/pdv` — **PDV Dedicado (Frente de Caixa)**: busca rápida por nome/SKU/código de barras, carrinho, desconto, PIX (com QR SVG + Copia e Cola), Dinheiro (troco), Cartão, Boleto, Abrir/Fechar Caixa consolidado por forma de pagamento, trava `422 INSUFFICIENT_STOCK` com opção de estoque negativo, emissão automática de NFC-e Mod. 65 + `Receivable` (`SETTLED`/`OPEN`) + baixa estoque + Fluxo de Caixa; responsivo 375px (`bodyScrollW: 367`). **Status: PRONTO** *(testado ao vivo Fase 3.1)*.
- [x] `/commerce`, `/commerce/products`, `/commerce/listings`, `/commerce/orders`, `/commerce/pricing`, `/commerce/margins`, `/commerce/competition`, `/commerce/opportunities` — **Módulos Commerce** conectados a `/operations/commerce/overview` com dados reais do banco (zero dados mock fixos). **Status: PRONTO**.
- [x] `/stock`, `/purchases`, `/sales`, `/automation` — **Estoque** (`StockMovement` + alerta mínimo), **Compras** (`PurchaseOrder` → `Payable` + entrada estoque), **Vendas** (`SalesOrder` → `Receivable` + baixa estoque + Boleto) e **Automação** (`AutomationRule` gerando alertas internos no sino sem depender de SMTP/WhatsApp). **Status: PRONTO** *(testado ao vivo Fase 2.2)*.

### 2.8 Marketplaces
- [x] `/marketplaces/mercado-livre` — **Mercado Livre**: conectar (Modo Demonstração / OAuth via env), sincronizar produtos/pedidos, importar pedido → `SalesOrder` → `Receivable`, webhook `order_created`/`payment_confirmed`/`order_canceled`. **Status: PRONTO (Modo Demonstração funcional; OAuth produção na Fase 4)**.
- [x] `/marketplaces/shopee` — **Shopee**: conectar (Modo Demonstração / OAuth via env), sync, importação e webhook. **Status: PRONTO (Modo Demonstração funcional; OAuth produção na Fase 4)**.
- [x] `/marketplaces/accounts`, `/marketplaces/sync`, `/marketplaces/webhooks` — **Contas, Sincronizações, Webhooks** conectados a `/marketplaces/*`. **Status: PRONTO (Fase 2.3)**.
- [x] `/marketplaces/amazon`, `/marketplaces/magalu`, `/marketplaces/shein`, `/marketplaces/tiktok-shop` — **Amazon, Magalu, Shein e TikTok Shop**: conectar, sincronizar, importar pedido → `SalesOrder` → `Receivable` e webhooks idempotentes; marcados **"Em breve • Modo Demonstração"** até o dono fornecer OAuth real (TikTok Shop com metadado `ugcReady`/`orangeCartReady`). **Status: PRONTO (Modo Demonstração — Fase 3.2)**.

### 2.9 Contabilidade (Portal do Contador)
- [ ] `/portal-contador` — **Portal do Contador**:
  - Para `OWNER`: mensagem explicativa + botão **Ir para Meu Contador**.
  - Para `ACCOUNTANT`: carteira de empresas vinculadas + **6 abas** (`1. Fiscal` + ZIP, `2. Apuração e Guias`, `3. SPED e Obrigações`, `4. Financeiro (Somente Leitura)` com Receivables + Payables + Boletos + Fluxo + DRE sem nenhum botão de escrita, `5. Documentos`, `6. Comunicação` + auditoria de downloads). **Status: PRONTO.**
- [ ] `/accountant/my-accountant`, `/accountant/documents`, `/accountant/risk-ranking`, `/accountant/work-queue`, `/accountant/requests`, `/accountant/value-report`, `/accountant/fiscal-book-preparation`, `/accountant/monthly-closing`. **Status: PRONTO.**

### 2.10 Configurações
- [ ] `/companies`, `/companies/[id]/settings` — **Empresa & Configuração Fiscal**. **Status: PRONTO.**
- [ ] `/boletos` (aba Config Bancária) — **Banco / CNAB 240/400**. **Status: PRONTO.**
- [ ] `/certificate` — **Certificado Digital A1** (validade exibida; senha nunca exposta). **Status: PRONTO** *(aguardando `.pfx` real de produção)*.
- [ ] `/settings/subscription` — **Planos e Assinatura**. **Status: PRONTO.**
- [x] `/users` — **Usuários & Permissões**: criar/editar/desativar usuário por empresa com papéis `OWNER`/`ADMIN`/`CONTADOR`/`OPERADOR`/`VENDEDOR` + Matriz de Permissões da Seção 9 (`GET /users/permissions/me`). **Status: PRONTO** *(testado ao vivo Fase 2.4)*.
- [x] `/certificate` — **Certificado Digital A1**: validade exibida com alertas diferenciados 30/15/7 dias; senha nunca exposta na API nem no frontend. **Status: PRONTO** *(aguardando `.pfx` real na Fase 4)*.

---

## SEÇÃO 3 — MAPA DE BANCO DE DADOS

- **SGBD:** PostgreSQL 16 (`ns_fiscal_test` em homologação local)
- **Total de models no `apps/api-js/prisma/schema.prisma`:** **124 models**
- **Total de migrations aplicadas:** **41 / 41** (`prisma migrate deploy` — nenhuma tabela fora de migration)
- **Última migration aplicada:** `20261209230000_fase3_pdv_cash_register`
- **Atenção operacional:** migration histórica `20260701120000_add_nfe_validation_runs` quebra shadow DB do `prisma migrate dev` (`P3006`). Sempre criar migrations SQL expansivas (`ADD COLUMN IF NOT EXISTS`) e aplicar via `prisma migrate deploy`.

### Tabelas Críticas e Relacionamentos Principais
- [ ] **Core / Auth / Multi-tenant:** `User`, `Company` (1:N com quase todas as tabelas), `CompanyTaxSetting`, `DigitalCertificate`, `UserPreference`, `AuditLog`, `Alert`, `FiscalAlert`.
- [ ] **Cadastros:** `Client` (clientes PJ/PF), `Fornecedor` (fornecedores — 1:N `Payable`), `Product`, `Cfop`, `Transportadora`, `TaxRule`, `StockMovement`.
- [ ] **NF-e / NFC-e (Saída):** `NfeDocument` (1:N `NfeItem`, `NfeTotal`, `NfeTransport`, `NfeBilling`, `NfeInstallment`, `NfeObservation`, `NfeReference`, `NfeValidationResult`/`Issue`, `NfeAutoFix`, `NfeTransmissionAttempt`, `NfeSefazReturn`, `NfeAuthorization`, `NfeFile`, `NfeLog`), `NfeNumberSequence`, `NfeValidationRun`.
- [ ] **NF-e Entrada & CT-e:** `NfeEntry` (1:N `NfeEntryItem`, `NfeEntryProductLink`, `NfeEntryManifestation`, `NfeEntryEvent`, `Payable`), `TransportDocument` (CT-e emitidos/importados), `CteEntry`, `CteEntryNfeLink`, `CteAllocation` (+ `Document`/`Item`/`AuditLog`), `FiscalDocument`, `FiscalDocumentItem`, `FiscalDocumentLink`, `FiscalEvent`, `Manifestation`, `SyncLog`, `DfeSyncLog`.
- [ ] **MDF-e:** `MdfeDraft` (1:N `MdfeRouteState`, `MdfeUnloadingCity`, `MdfeVehicle`, `MdfeDriver`, `MdfeFiscalDocumentLink`, `MdfeInsurance`, `MdfeValidationRun`/`Issue`, `MdfeEvent`, `MdfeAuditLog`).
- [ ] **Financeiro & Boletos (CRÍTICO):**
  - `Receivable`: `companyId`, `boletoId`, `nfeDocumentId`, `nfeNumber`, `nfeKey`, `cteEntryId`, `cteNumber`, `cteKey`, `clientId`, `clientName`, `amount`, `paidAmount`, `dueDate`, `status` (`OPEN`/`PARTIAL`/`SETTLED`/`CANCELED`), `source` (`NFE_AUTO`/`NFCE_AUTO`/`CTE_AUTO`/`BOLETO`/`MANUAL`), `settledViaWebhook`, `canceledAt`.
  - `Payable`: `companyId`, `nfeEntryId` (nullable), `cteEntryId`, `cteNumber`, `cteKey`, `supplierId`, `supplierName`, `description`, `category`, `costCenter`, `amount`, `dueDate`, `status` (`OPEN`/`PAID`/`CANCELED`), `source` (`NFE_ENTRY`/`CTE_AUTO`/`MANUAL`), `paidAt`, `bankAccount`, `receiptUrl`, `canceledAt`.
  - `Boleto` (1:N `BoletoEvent`, `Receivable`), `BoletoBankConfig`, `CnabBatch`, `WebhookLog` (`eventId @unique` para idempotência).
- [ ] **Portal do Contador & SPED:** `AccountantOffice`, `AccountantMembership`, `AccountantCompanyLink`, `AccountantUserCompanyAccess`, `AccountantInvitation`, `AccountantMonthlyChecklist`, `AccountantMessage`, `AccountantDownloadLog`, `AccountantDocumentReview`/`Note`/`Tag`/`Request`, `MonthlyTaxClosing` (+ `Item`/`Event`/`Warning`), `FiscalBookPreparation`, `FiscalExport`, `SpedAdjustment`, `SpedRetOperation`, `SpedImportSession`, `XmlDownloadLog`.
- [ ] **Assinaturas / Marketing:** `SubscriptionPlan`, `SubscriptionPlanPrice`, `SubscriptionFeature`, `Subscription`, `SubscriptionUsage`, `BillingCustomer`, `BillingProviderEvent`, `MarketingLead`.

---

## SEÇÃO 4 — MAPA DE INTEGRAÇÕES E AMARRAÇÕES (O CORAÇÃO DO SISTEMA)

```text
1) NF-e Mod. 55 Autorizada
   NfeDocument (AUTORIZADA) ──► Receivable (NFE_AUTO, OPEN, +30d)
       ──► [Gerar Boleto] ──► Boleto (AGUARDANDO_REGISTRO)
       ──► CNAB Retorno 02 / Webhook boleto_registrado ──► Boleto (REGISTRADO)
       ──► Enviar ──► Webhook boleto_pago ──► Boleto (PAGO) | Receivable segue OPEN
       ──► Webhook boleto_liquidado ──► Boleto (LIQUIDADO) + Receivable (SETTLED, settledViaWebhook=true)
                                        + Fluxo de Caixa (+entrada) + Banner AppShell + Sino + NF-e "Pago"
   Status: TESTADO E APROVADO (Reteste Fase 1 — E1 100%)

2) NFC-e Mod. 65 Autorizada
   NfeDocument (modelo=65, AUTORIZADA)
       ├── PIX / Dinheiro / Cartão à vista ──► Receivable (NFCE_AUTO, SETTLED, paidAmount=total) ──► Fluxo de Caixa (+entrada)
       └── A prazo / Boleto ──► Receivable (NFCE_AUTO, OPEN) ──► pode gerar Boleto
   Status: TESTADO E APROVADO (Reteste Fase 1 — NFC-e PIX R$ 100 → SETTLED + Fluxo)

3) NF-e Cancelada / CC-e
   NfeDocument (CANCELADA)
       ├── Receivable/Boleto NÃO pagos ──► Receivable (CANCELED) + Boleto (CANCELADO) automaticamente
       └── Receivable/Boleto JÁ pagos ──► PRESERVA ambos + Alert ("nfe_cancelada_boleto_pago")
   NfeDocument (CC-e com novo valor) ──► atualiza Receivable OPEN + Alert informativo
   Status: TESTADO E APROVADO (Reteste Fase 1 — E2 não pago, pago + alerta e CC-e 700→750)

4) CT-e Mod. 57 (2 lados)
   ├── Emitente = minha empresa (POST /cte, /from-nfe) ──► Receivable (CTE_AUTO, OPEN) + Card "A Receber"
   ├── Tomador = minha empresa (POST /cte/import-xml) ──► Payable (CTE_AUTO, Frete, OPEN) + Card "A Pagar"
   └── CT-e Cancelado (POST /cte/:id/cancel ou evento 110111)
         ├── Títulos OPEN ──► CANCELED automaticamente
         └── Títulos PAID/SETTLED ──► PRESERVA + Alert ("cte_cancelado_financeiro_pago")
   Status: TESTADO E APROVADO (QA E3 — 100%)

5) NF-e de Entrada Importada
   POST /nfe-entry/import-xml ──► NfeEntry + Payable automático (idempotente; importar 2x retorna 409)
   Status: TESTADO E APROVADO (QA E3 — 100%)

6) Boleto Nunca Solto + Pagamento Parcial
   POST /receivables/:id/generate-boleto (ou POST /boletos) ──► sempre vinculado a 1 Receivable + Cliente + NF-e/CT-e
   Baixa parcial (ex: R$ 400 de R$ 1.000) ──► Receivable (PARTIAL, saldo R$ 600) ──► permite novo Boleto de R$ 600
   Status: TESTADO E APROVADO (QA E4 — 100%)

7) Payable Manual → Fluxo de Caixa & DRE
   POST /payables (Aluguel/Salário/Imposto) ──► OPEN ──► POST /payables/:id/pay ──► PAID ──► Fluxo (-saída) + DRE (despesa)
   Status: TESTADO E APROVADO (QA E4 — 100%)

8) Portal do Contador
   ACCOUNTANT ──► GET /api/accountant/companies/:cid/finance-readonly (readOnly: true) + download-zip (PK)
   Escrita bloqueada (403/404); empresa não vinculada bloqueada (403)
   Status: TESTADO E APROVADO (QA V3.1 + QA E5 — 100%)
```

---

## SEÇÃO 5 — MAPA DE APIS E ROTAS (`apps/api-js/src/app.js`)

| Prefixo | Auth | Principais endpoints / funções | Testado? |
| :--- | :--- | :--- | :--- |
| `/api/health` | Pública | `GET /` (status da API) | [x] Sim |
| `/api/auth` | Pública / JWT | `POST /login`, `/register`, `GET /me` | [x] Sim |
| `/api/webhooks/boleto` | Assinatura/Token | `POST /` (`boleto_registrado`, `boleto_pago`, `boleto_liquidado`, `boleto_cancelado`, idempotente via `WebhookLog.eventId`) | [x] Sim |
| `/api/companies` | JWT + `requireCompanyAccess` | `GET /`, `POST /`, `GET /cnpj/:cnpj` (Trava 1), `GET/PATCH /:id` | [x] Sim (QA-02) |
| `/api/companies/:cid/clients` (`/clientes`) | JWT + Company | `GET/POST/PUT/DELETE` (trava `409` exclusão), busca CNPJ/CPF/ViaCEP | [x] Sim (QA V3/V3.1) |
| `/api/companies/:cid/fornecedores` | JWT + Company | `GET/POST/PUT/DELETE` (trava `409 SUPPLIER_HAS_LINKED_RECORDS`) | [x] Sim (QA E4) |
| `/api/companies/:cid/products` | JWT + Company | `GET/POST/PUT/DELETE`, fiscal/estoque/CSV | [x] Sim (QA V3) |
| `/api/companies/:cid/nfe` | JWT + Company | `GET/POST/PUT`, `/:id/items`, `/:id/billing`, `/:id/validate`, `/:id/auto-fix`, `/:id/transmit`, `/:id/transmit-mock`, `/:id/cancel`, `/:id/cce` | [ ] Reteste QA E1/E2 |
| `/api/companies/:cid/nfe-entry` | JWT + Company | `GET`, `POST /import-xml` (Payable automático), manifestação, estoque | [x] Sim (QA E3) |
| `/api/companies/:cid/cte` + `/cte-entries` | JWT + Company | `GET/POST /`, `/from-nfe`, `/import-xml`, `/:id/dacte`, `/:id/events`, `/:id/cancel`, rateio | [x] Sim (QA E3) |
| `/api/companies/:cid/mdfe` | JWT + Company | Rascunho, validação 3.00a+, eventos, XML/DAMDFE | [x] Sim (Unit/E2E) |
| `/api/companies/:cid/boletos` | JWT + Company | `GET/POST /`, `/:id`, `/:id/pdf`, `/:id/resend` (`422` se não autorizado), `/:id/cancel`, `/:id/manual-settle`, `/:id/simulate-webhook`, `/bank-config`, `/cnab/remessa`, `/cnab/retorno`, `/webhook-logs` | [x] Sim (QA V3/E4) |
| `/api/companies/:cid/receivables` | JWT + Company | `GET/POST /`, `PATCH /:id`, `POST /:id/settle`, `/:id/cancel`, `/:id/generate-boleto` | [x] Sim (QA E3/E4) |
| `/api/companies/:cid/payables` | JWT + Company | `GET/POST /`, `POST /:id/pay` (`409` duplicado), `/:id/cancel` | [x] Sim (QA E3/E4) |
| `/api/companies/:cid/finance` | JWT + Company | `GET /cash-flow`, `GET /dre`, `GET /summary` | [x] Sim (QA E3/E4) |
| `/api/companies/:cid/alerts` | JWT + Company | `GET /?status=open`, marcar como lido (alimenta Banner + Sino) | [x] Sim (QA-01) |
| `/api/companies/:cid/dashboard`, `/documents`, `/sync`, `/certificate`, `/tax-settings`, `/monthly-closing`, `/reports`, `/fiscal-ai`, `/transportadoras`, `/cfops`, `/nfe-validation`, `/accountant-links` | JWT + Company | Módulos operacionais e fiscais | [x] Parcial/Sim |
| `/api/accountant/*` | JWT + `requireAccountantCompanyAccess` | `/dashboard`, `/companies/:cid/fiscal-documents`, `/download-zip`, `/sped-imports`, `/finance-readonly` (`readOnly: true`), `/monthly-closing`, `/fiscal-exports`, `/documents` | [x] Sim (QA-03/E5) |
| `/api/companies/:cid/fabrica/*` | JWT + Company | **Fábrica de Calçado — Fase 1 (1.1–1.5):** `/modelos`, `/modelos/:id/ficha`, `/modelos/:id/segunda-linha`, `/bom`, `/bom/:id/calcular`, `/insumos/estoque`, `/pcp`, `/ordens`, `/ordens/:id/liberar-corte`, `/bancas`, `/banca/remessas`, `/banca/remessas/:id/{comprovante,confirmar-recebimento,retorno,aprovar-retrabalho,gerar-pagamento}`, `/banca/saldo`, `/apontamento` **+ Fase 2 (2.1–2.3):** `/qualidade` (`sugestao/:talaoId`, `/:id`, `/:id/lab`, `/:id/aprovar`, `/:id/laudo`), `/custeio` (`/:talaoId`, `/modelo/:modeloId`, `/recalcular/:talaoId`, `/:talaoId/motivo`), `/estoque` (`/:skuId`, `/entrada`, `/reservar`, `/liberar`, `/saida`, `/alertas/grade-furada`, `/bipar`) | [x] Sim (Fase 1: 51/51 + Fase 2: 35/35) |
| `/api/companies/:cid/vendas/*` | JWT + Company | **Fábrica de Calçado — Fase 3.1 (Representante + Catálogo):** `/representantes`, `/catalogo`, `/clientes/:id/posicao-financeira`, `/pedidos-representante`, `/:id/{aprovar,rejeitar,gerar-op}` | [x] Sim (Fase 3: 45/45) |
| `/api/companies/:cid/marketplaces/*` | JWT + Company | **Marketplaces + Fase 3.2 (5 Canais Fábrica):** `/canais`, `/pedidos`, `/pedidos/:id`, `/nota-lote` (1 NF por pedido + baixa por par), `/devolucoes`, `/devolucoes/:id/aprovar` | [x] Sim (10 NFs em lote + devolução) |
| `/api/companies/:cid/fabrica/dashboard` + `/contador-fabrica/*` | JWT + Company / Accountant | **Fábrica de Calçado — Fase 4 (VERTICAL FÁBRICA COMPLETA):** `GET /fabrica/dashboard` (7 cards reais filtrados por período/modelo/cor) + `/contador-fabrica/{resumo,ops,notas,estoque,custeio,qualidade,vendas,downloads,zip,zip/:token/download}` (somente leitura absoluta `403` + ZIP mensal `{CNPJ}_{YYYY-MM}_{tipo}.zip` idempotente `<5min`) | [x] Sim (Fase 4: 43/43 + Regressões F1–F3: 131/131) |
| `/api/subscription`, `/api/public/marketing`, `/api/preferences` | JWT / Pública | Assinatura, leads, preferências | [x] Unit Web |

---

## SEÇÃO 6 — MAPA DE REGRAS E TRAVAS INQUEBRÁVEIS

- [ ] **TRAVA 1 (Absoluta):** Pesquisa de CNPJ (`cnpj-lookup.service.js`, `cnpj-ws-provider.js`, `cnpj-wsv2-provider.js`, `cnpj-lookup-form.tsx`, `cnpj-service.ts`) — **PROIBIDO reescrever**.
- [ ] **Boleto não autorizado não pode ser enviado:** HTTP `422 BOLETO_NOT_AUTHORIZED_BY_BANK`.
- [ ] **Webhook duplicado não duplica baixa:** idempotência via `WebhookLog.eventId @unique` (`duplicate: true` / status 200 sem nova baixa).
- [ ] **Baixa manual bloqueada após liquidação por webhook:** HTTP `409 ALREADY_SETTLED_VIA_WEBHOOK` (`"Já baixado via webhook em [data]"`).
- [ ] **Pagar Payable 2x bloqueado:** HTTP `409 PAYABLE_ALREADY_PAID`.
- [ ] **Excluir Cliente com vínculo (NF-e/Boleto/Receivable) bloqueado:** HTTP `409 CLIENT_HAS_LINKED_RECORDS` + opção **Inativar cliente**.
- [ ] **Excluir Fornecedor com Payable aberto bloqueado:** HTTP `409 SUPPLIER_HAS_LINKED_RECORDS` + opção **Inativar fornecedor**.
- [ ] **Contador nunca escreve no Financeiro nem acessa empresa não vinculada:** HTTP `403` / `404` (e senha de certificado A1 nunca exposta).
- [ ] **CNAB 240/400 comprimento exato:** linhas de exatamente `240` chars (CNAB 240) ou `400` chars (CNAB 400).
- [ ] **Validação NF-e/NFC-e `EMIT-010` / `EMIT-009`:** código IBGE de 7 dígitos obrigatório e compatível com a UF do emitente (agora repassado corretamente por `buildValidationPayload` sem desligar a regra).
- [ ] **Receivable / Payable automáticos idempotentes:** nunca duplicar Receivable para a mesma NF-e ou mesmo CT-e, nem Payable para o mesmo CT-e ou NF-e de entrada (`409`).
- [ ] **Cancelamento de documento fiscal com título já pago:** nunca apagar pagamento; preservar título e emitir `Alert` de estorno manual (`nfe_cancelada_boleto_pago` / `cte_cancelado_financeiro_pago`).
- [ ] **Justificativa de cancelamento CT-e/NF-e:** mínimo de 15 caracteres (`422` se menor).
- [ ] **Mobile 375px:** `document.body.scrollWidth <= 375` e `window.scrollX === 0` nas telas críticas (`/products`, `/clients`, `/boletos`, `/emitir-nota`, `/financeiro/contas-receber`, `/financeiro/contas-pagar`).

---

## SEÇÃO 7 — MAPA DE TESTES E QUALIDADE

### Histórico de Baterias Executadas
| Bateria | Data | Resultado | Relatório |
| :--- | :--- | :--- | :--- |
| **QA V3 (26 testes)** | 2026-12-08 | 21 passou / 3 falhou / 2 não testados | `TESTE_QA_V3.md` |
| **QA Reteste V3.1 (3 falhas + 2 itens)** | 2026-12-08 | **5 / 5 APROVADO** | `TESTE_QA_V3_1_RETESTE.md` |
| **QA Integração E1–E5 + Regressão** | 2026-12-09 | E3 ✅, E5 ✅, Regressão 5/5 ✅; E1/E2/NFC-e bloqueados por `EMIT-010` *(corrigido agora)* | `TESTE_INTEGRACAO_E1_E5.md` |
| **QA Reteste Fase 1 (E1, E2, NFC-e PIX)** | 2026-12-09 | **E1–E5 5/5 APROVADO (100%)** | `TESTE_INTEGRACAO_E1_E5_RETESTE.md` |
| **Testes Unitários Backend (`api-js`)** | 2026-12-09 | **5 / 5 PASSOU** | `pnpm --filter @ns-fiscal/api-js test:unit` |
| **Testes Unitários Frontend (`web`)** | 2026-12-09 | **36 / 36 PASSOU** | `pnpm --filter @ns-fiscal/web test -- --run` |
| **Fábrica de Calçado — Fase 1 (Lote Piloto 24 pares + 8 telas Mobile 375px)** | 2026-12-12 | **51/51 E2E API + 7/7 Unit Regras + 8/8 Telas (367px ≤ 375px) PASSOU** | `apps/api-js/test/unit/fabrica-rules.unit.test.js` + E2E ao vivo |
| **Fábrica de Calçado — Fase 2 (Qualidade AQL + Custeio Real + Estoque por Par + Regressão Fase 1)** | 2026-12-13 | **Regressão Fase 1 51/51 + Fase 2 35/35 E2E + 6/6 Unit + 6/6 Telas (367px ≤ 375px) PASSOU** | `apps/api-js/test/unit/fabrica-fase2-rules.unit.test.js` + E2E ao vivo |
| **Fábrica de Calçado — Fase 3 (Representante + Catálogo + Marketplace 5 Canais + Regressões F1/F2)** | 2026-12-13 | **Regressão F1 51/51 + F2 35/35 + Fase 3 45/45 E2E + 8/8 Unit + 7/7 Telas (367px ≤ 375px) PASSOU** | `apps/api-js/test/unit/fabrica-fase3-rules.unit.test.js` + E2E ao vivo |
| **Fábrica de Calçado — Fase 4 (Dashboard 7 Cards + Portal Contador ZIP + Regressões F1–F3 — VERTICAL COMPLETA)** | 2026-12-13 | **174/174 E2E (F1 51/51 + F2 35/35 + F3 45/45 + F4 43/43) + 35/35 Unit API + 36/36 Web + 3/3 Telas (367px ≤ 375px) PASSOU** | `apps/api-js/test/unit/fabrica-fase4-rules.unit.test.js` + E2E ao vivo |
| **Verificação Total Fases A–F (SISTEMA COMPLETO FINALIZADO — ZERO ERRO)** | 2026-12-13 | **90/90 rotas sidebar + Jornadas 1–8 + 174/174 E2E + E1–E5 + Mobile 375px + Segurança + 4 correções PASSOU** | `RELATORIO_VERIFICACAO_TOTAL.md` |

### Testes que FALTAM executar (Fases 2–5)
- [x] **Reteste QA E1** (aprovado em `TESTE_INTEGRACAO_E1_E5_RETESTE.md`).
- [x] **Reteste QA E2** (aprovado em `TESTE_INTEGRACAO_E1_E5_RETESTE.md`).
- [x] **Reteste QA E4 (sub-item NFC-e PIX)** (aprovado em `TESTE_INTEGRACAO_E1_E5_RETESTE.md`).
- [ ] **Bateria QA Fases 2–3** (NFS-e, Commerce/Estoque/Compras/Vendas/Automação, Marketplaces, Usuários/Permissões, PDV dedicado).

### Comandos para rodar testes
```bash
export PATH="/home/fabian/.nvm/versions/node/v24.22.2/bin:$PATH"
pnpm --filter @ns-fiscal/api-js build
pnpm --filter @ns-fiscal/api-js test:unit
pnpm --filter @ns-fiscal/web build
pnpm --filter @ns-fiscal/web test -- --run
```

---

## SEÇÃO 8 — MAPA DE PENDÊNCIAS PARA PRODUÇÃO

| # | Pendência | Responsável | Bloqueia Produção? | Como verificar |
| :--- | :--- | :--- | :--- | :--- |
| 1 | [ ] **Repositório GitHub + Deploy Vercel/API + Migrate remoto (39/39)** | Dono (conectar GitHub/Vercel/DB) + Dev | **SIM** | `prisma migrate deploy` = 39/39 sem erro após backup; WEB e `/api/health` retornando `200` em HTTPS |
| 2 | [ ] **SEFAZ Certificado A1 real (`.pfx`) + senha em env + CSC NFC-e por UF** | Dono (fornecer `.pfx`/CSC) + Dev | **SIM** | 1 NF-e Mod. 55 e 1 NFC-e Mod. 65 autorizadas com protocolo real; alerta vencimento 30/15/7d ativo; senha nunca exposta |
| 3 | [ ] **Banco / Boleto real (CNAB 240/400) + Webhook público HTTPS** | Dono (dados bancários) + Dev | **SIM** | Boleto R$ 1,00 emitido → autorizado → pago → webhook real liquida e exibe banner; remessa/retorno `.RET` validados |
| 4 | [ ] **SMTP transacional real + SPF/DKIM (+ WhatsApp se contratado)** | Dono (provedor/DNS) + Dev | **SIM** | E-mails reais entregues (convite contador, boleto, alerta liquidação, DANFE/XML) fora do spam |
| 5 | [ ] **OAuth Marketplaces produção (Mercado Livre e Shopee)** | Dono (apps ML/Shopee) + Dev | **SIM** *(para quem usa marketplaces)* | Conexão real de loja, importação de 1 pedido, sync estoque/preço, reconexão após expiração |
| 6 | [ ] **Limpeza de dados de teste** (Petrobras teste, boletos/CT-es de QA, cliente `Mercado Central` inativado) | Dev (com confirmação do Dono) | **SIM** | Banco de produção limpo sem registros fictícios |
| 7 | [ ] **Admin real + troca da senha padrão `123456`** | Dono + Dev | **SIM** | Login com admin real ativo e senha `123456` revogada/desativada |
| 8 | [ ] **Backup diário automático do PostgreSQL + Redis + Monitoramento** | Dev / DevOps | **SIM** | Dump diário verificado + alerta de queda de API/WEB |

---

## SEÇÃO 9 — MAPA DE PERMISSÕES

| Papel | Ver Telas | Criar | Editar | Excluir | Baixar ZIP/SPED | Pagar / Baixar Financeiro | Emitir NF-e / CT-e / MDF-e |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **OWNER** | ✓ | ✓ | ✓ | ✓ *(com travas 409)* | ✓ | ✓ | ✓ |
| **ADMIN** | ✓ | ✓ | ✓ | ✓ *(com travas 409)* | ✓ | ✓ | ✓ |
| **CONTADOR (`ACCOUNTANT`)** | ✓ *(só empresas vinculadas)* | — *(só chat/solicitações/checklist)* | — | — | ✓ *(auditado)* | **— (PROIBIDO / 403)** | — |
| **OPERADOR** | ✓ | ✓ | ✓ | — *(restrito)* | — | — *(restrito)* | ✓ |
| **VENDEDOR** | ✓ *(vendas/clientes)* | ✓ *(pedidos/clientes)* | ✓ *(próprios)* | — | — | — | ✓ *(se habilitado)* |

> **Regra inviolável do Contador:** nunca pode criar/editar/excluir/pagar no Financeiro (`Payable`, `Receivable`, `Boleto`), nunca vê senha de certificado A1 e nunca acessa empresa sem `AccountantCompanyLink` + `AccountantUserCompanyAccess` ativos (`403`).

---

## SEÇÃO 10 — PRÓXIMOS PASSOS ORDENADOS

- [ ] **Passo 1 — QA Retestar E1, E2 e NFC-e à vista (E4):**
  - *O que precisa:* serviços locais já estão rodando com a correção de `EMIT-010` + `protocolo`.
  - *Quem faz:* Agente QA Sênior (sem alterar código).
  - *Como testar:* executar E1, E2 e NFC-e PIX R$ 100 de `TESTE_INTEGRACAO_E1_E5.md` e emitir aprovação final.
- [ ] **Passo 2 — Limpeza de dados de teste + Deploy Produção (8 pendências da Seção 8):**
  - *O que precisa:* Dono conectar GitHub (Connectors) e fornecer `DATABASE_URL` remoto, `.pfx`/CSC, credenciais do banco, SMTP e OAuth via formulário seguro.
  - *Quem faz:* DevOps/Dev + Dono.
  - *Como testar:* checklist da Seção 8 item a item + rollback documentado.
- [ ] **Passo 3 — Backlog de Próximas Features (sem promessa de data):**
  - PDV dedicado (frente de caixa rápido com NFC-e + PIX/cartão).
  - Marketplaces adicionais: Amazon, Magalu, Shein, TikTok Shop (manter como "Em breve" até ter credencial).
  - NFS-e Padrão Nacional em produção por município.
  - Gestão granular de usuários/papéis (`OPERADOR` / `VENDEDOR`) na tela `/users`.

---

## COMO ATUALIZAR ESTE ESCOPO
Sempre que uma feature nova for criada, um bug crítico for corrigido ou uma bateria de QA terminar:
1. Atualize a data, o commit e o **Status geral** no topo.
2. Atualize todas as seções afetadas (Menu/Tela, Banco/Migration, Amarração, API, Trava, Testes, Pendências ou Permissões).
3. Nunca marque `[x]` sem evidência real de execução/teste.
4. Atualize também `PROGRESSO.md` apontando para este arquivo.
