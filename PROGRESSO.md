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
- **SISTEMA COMPLETO FINALIZADO — ZERO ERRO (VERIFICAÇÃO TOTAL FASES A–F CONCLUÍDA NA `master`)** — 45/45 migrations, 148 models, 90/90 rotas do sidebar mapeadas (0 placeholders genéricos, 0 `"Em breve"`), **174/174** E2E Vertical Fábrica + **E1–E5** + **Jornadas 1–8** + **35/35** unit API + **36/36** web + **Mobile 375px 100%** + `GIT_SECRETS_CLEAN`. Relatório completo em `RELATORIO_VERIFICACAO_TOTAL.md`.

## Onde parei
- **Última entrega concluída (Fábrica de Calçado — FASE 4: 4.1 Dashboard 7 Cards + 4.2 Portal do Contador Fábrica Somente Leitura + ZIP por Mês):**
  - **Migration #45 (`20261213153000_fabrica_calcado_fase4_contador_zip_logs`, expand-only):** `shoe_accountant_zip_logs` (reutilizando `accountant_company_links`, `accountant_user_company_access` e `accountant_download_logs` já existentes, sem alterar nenhuma tabela das Fases 1–3) — total: **148 models**, **45/45 migrations aplicadas em `ns_fiscal_test`**.
  - **4.1 Dashboard de Fábrica (`/api/companies/:cid/fabrica/dashboard` + `/fabrica/dashboard`):** 1ª tela do menu **Fábrica de Calçado**, filtros unificados no topo (`Hoje / 7d / 30d / Mês atual / Personalizado`, `Modelo`, `Cor`) filtrando todos os 7 cards clicáveis com dados 100% reais (sem null, sem mock): `Produção`, `Estoque por Par` (alerta grade furada), `Qualidade AQL`, `Custeio Real` (alerta desvio `> 10%`), `Vendas Representante` (Top 3), `Marketplace 5 Canais` (Top 3 + % devolução) e `Financeiro Fábrica` (A Receber / Vencido / A Pagar Banca + margem estimada).
  - **4.2 Portal do Contador Fábrica (`/api/companies/:cid/contador-fabrica/*` + `/portal-contador/empresas/[companyId]/fabrica`):** extensão somente leitura do Portal do Contador existente, badge `Somente leitura`, 7 abas (`Resumo | OPs | Notas | Estoque | Custeio | Qualidade | Vendas`) sem botões Criar/Editar/Excluir, trava read-only absoluta (`403 METHOD_NOT_ALLOWED` / `403 ACCOUNTANT_READ_ONLY` em tentativas de escrita de contador em OP/estoque/pedido), isolamento de empresa não vinculada (`403` sem vazar CNPJ/nome), e geração de ZIP mensal `{CNPJ}_{YYYY-MM}_{FISCAL|FABRICA|COMPLETO}.zip` com assinatura `PK`, mês futuro `422`, mês sem movimento com `README.txt` + CSVs com cabeçalho, idempotência `< 5 min` (`reused: true`) e log auditável.
  - **Validação Completa (4 Fases juntas):** `api-js build` (OK), `api-js test:unit` (5/5) + `fabrica-rules` (7/7) + `fabrica-fase2-rules` (6/6) + `fabrica-fase3-rules` (8/8) + `fabrica-fase4-rules` (9/9) = **35/35**, `web build` Next.js 15.5.19 (OK) + Vitest (**36/36**), E2E ao vivo em sequência **174/174 PASS** (Fase 1 `51/51`, Fase 2 `35/35`, Fase 3 `45/45`, Fase 4 `43/43`), Navegador Desktop + Mobile 375px (**3/3 rotas Fase 4 com `bodyScrollW: 367 <= 375`**, 7 cards no Dashboard e 0 botões de edição no Portal do Contador). Trava 1 (CNPJ) 100% intacta.
- **Checklist Final da Vertical Fábrica de Calçado:**
  - [x] **FASE 1 — Fábrica Core (1.1–1.5):** Modelo/Grade/Ficha, BOM, PCP/Talão, Banca de Pesponto, Apontamento QR (`9266273`, Migration #42, 51/51 E2E).
  - [x] **FASE 2 — Qualidade AQL + Custeio Real + Estoque por Par (2.1–2.3):** ISO 2859-1/Gates/Lab/Laudo, Custeio Real/DRE, Estoque por Par/Grade Furada/Bipagem (`5e4bc82`, Migration #43, 35/35 E2E).
  - [x] **FASE 3 — Vender Mais (3.1–3.2):** Representante + Catálogo ao vivo + OP automática, Marketplace 5 Canais + NF-e em lote + Devolução (`18324bc`, Migration #44, 45/45 E2E).
  - [x] **FASE 4 — Gestão & Contabilidade (4.1–4.2):** Dashboard de Fábrica 7 cards + Portal do Contador Fábrica somente leitura + ZIP por mês (Migration #45, 43/43 E2E).
- **Credenciais locais de teste (`ns_fiscal_test`):**
  - **Admin / OWNER:** `admin@nssistemas.com.br` / `123456`
  - **Contador Demo (`ACCOUNTANT`):** `contador@doxnira.com.br` / `123456`
- **Próximo passo exato:** Pendências externas de produção com o dono (SEFAZ certificado A1 real + CSC, OAuth real dos 5 marketplaces, leitor físico USB/Bluetooth, banco/CNAB real, SMTP e deploy remoto).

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
