# TESTE QA V3.1 — RETESTE DOS 3 CORRIGIDOS + 2 ITENS NÃO TESTADOS

- **Data/Hora:** 2026-12-08 19:40–19:53 (-03:00)
- **Branch / Commit testado:** `master` (`02ca5bb`) — **nenhum arquivo de código foi alterado durante o QA**
- **Ambiente:** WEB `http://localhost:3000` (`200`), API `http://localhost:3333/api/health` (`200`)
- **Contas testadas:**
  - OWNER: `admin@nssistemas.com.br`
  - CONTADOR DEMO: `contador@doxnira.com.br` (vinculado à `NS Sistemas Demo Ltda`, `ced2f554-1f5e-432c-bbbb-afad74731d7e`)

---

## 1. RESUMO

- **5 itens retestados / 5 passaram / 0 falharam**
- **Veredicto:** **APROVADO PARA PRODUÇÃO** (com a ressalva conhecida das pendências de ambiente remoto listadas na seção 4).

---

## 2. TABELA RESUMO

| Item | Severidade | Resultado | Evidência principal |
| :--- | :--- | :--- | :--- |
| **RETESTE 1 — QA-01 (Banner Boleto Liquidado + Sino)** | ALTA | **PASSOU** | Banner visível em `/dashboard`, `/clients`, `/boletos` iniciando com `"Boleto liquidado!"` + 4 botões (`Ver boleto`, `Ver conta a receber`, `Marcar como lido`, `Fechar`). Sino bateu exatamente com `GET /api/companies/:cid/alerts?status=open` (`2` → `1` após marcar como lido → `2` após nova liquidação sem re-login). |
| **RETESTE 2 — QA-02 (`GET /api/companies/cnpj/:cnpj` + `/companies?new=1`)** | MÉDIA | **PASSOU** | `GET /api/companies/cnpj/00000000000191` → `200`; `GET /api/companies/cnpj/11111111111111` → `422 INVALID_CNPJ_FORMAT`; `/companies?new=1` abre `Nova empresa` com `Buscar dados`; `/companies` abre listagem; Trava 1 em `/clients/new` preencheu `BANCO DO BRASIL SA`; cadastro via `/companies?new=1` (CNPJ `33000167000101`) salvou com `POST /api/companies` → `201`. |
| **RETESTE 3 — QA-03 (Portal do Contador — OWNER + Contador Demo)** | MÉDIA | **PASSOU** | OWNER vê explicação + botão `Ir para Meu Contador`. Contador vê `Empresas Vinculadas (1) — NS Sistemas Demo`, `GET /api/accountant/dashboard` → `200` (`totalCompanies: 1`), todas as 6 abas carregadas, Financeiro marcado `SOMENTE LEITURA` sem ações de escrita (escritas diretas bloqueadas `403`/`404`), ZIP `200 application/zip` `1090 bytes` (`PK`), empresa não vinculada bloqueada com `403`. |
| **RETESTE 4 — ITEM A (Mobile 375px)** | MÉDIA | **PASSOU** | Em viewport `375x812` (`isSmUp: false`) com dados reais da `NS Sistemas Demo`: `/products`, `/clients`, `/boletos`, `/emitir-nota` e `/emitir-nota` (`Nova NF-e`, `NotaInfoStickyCard`) tiveram `document.body.scrollWidth = 367 <= 375` e `window.scrollX = 0`. Menus compactos ativos em `/products` (12) e `/clients` (6). |
| **RETESTE 5 — ITEM B (Exclusão Destrutiva em Clientes)** | ALTA | **PASSOU** | Cliente sem vínculo (`Cliente QA Exclusao Temp`) pediu modal `"Tem certeza?"` e foi excluído. Cliente com vínculo (`Mercado Central Varejo Express Ltda`) retornou `409 CLIENT_HAS_LINKED_RECORDS` + modal `"Não é possível excluir o cliente"` com botão `Inativar cliente`; ao inativar, `situacaoCadastral` foi para `INATIVA` preservando todos os 5 boletos e 3 NF-es. |

---

## 3. EVIDÊNCIAS DETALHADAS POR ITEM

### RETESTE 1 — QA-01 (ALTA) — Banner Boleto Liquidado no AppShell + Sino

| Passo | Esperado | Aconteceu | Status | Evidência exata |
| :--- | :--- | :--- | :--- | :--- |
| 1. Login OWNER e abertura de `/dashboard`, `/clients`, `/boletos` | Banner visível no topo começando com `"Boleto liquidado!"` | Banner exibido em todas as rotas autenticadas | **PASSOU** | DOM `/dashboard`: `"Boleto liquidado! + 1 alerta — Boleto liquidado! O boleto de R$ 150,50 do cliente Cliente QA Boleto foi liquidado e baixado automaticamente."`; 2º alerta: `"Boleto liquidado! Boleto liquidado automaticamente — O boleto da NF-e #1003 (Mercado Central Varejo Express Ltda) no valor de R$ 1.900,00 foi liquidado via webhook."` *(Obs. menor: a data/hora da liquidação aparece no card de alertas, não dentro da frase do banner.)* |
| 2. Botões do banner (`Ver boleto`, `Ver conta a receber`, `Marcar como lido`, `Fechar`) | Os 4 botões presentes e funcionais | Todos os 4 botões renderizados e testados | **PASSOU** | `Ver boleto` → `/boletos`; `Ver conta a receber` → `/boletos?tab=receivables`; `Fechar` fechou alerta 1 e depois alerta 2 na sessão, e após F5 ambos voltaram; `Marcar como lido` removeu alerta 1 permanentemente (não voltou após F5). |
| 3. Badge do sino vs API | Badge igual ao total de alertas abertos na API | Badge mostrou `2` inicialmente, caiu para `1` após marcar 1 como lido | **PASSOU** | `GET /api/companies/ced2f554-1f5e-432c-bbbb-afad74731d7e/alerts?status=open` → `200`, `pagination.total: 1`, badge do sino no header: `"1"`. |
| 4. Nova liquidação em `/boletos` + F5 + `focus` | Novo banner aparece sem logout/login e persiste até marcar como lido | Clicado `Liquidar` em `/boletos`, recarregado `/boletos` e disparado `window.dispatchEvent(new Event('focus'))` | **PASSOU** | Banner voltou com `"+ 1 alerta"` e badge do sino subiu de `"1"` para `"2"` sem novo login. |

---

### RETESTE 2 — QA-02 (MÉDIA) — `GET /api/companies/cnpj/:cnpj` + `/companies?new=1`

| Passo | Esperado | Aconteceu | Status | Evidência exata |
| :--- | :--- | :--- | :--- | :--- |
| 1. `GET /api/companies/cnpj/00000000000191` autenticado | `200` com dados da empresa | Retornou `200` com `{ empresa, inscricaoEstadual, fiscal }` | **PASSOU** | HTTP `200`, keys `["empresa","inscricaoEstadual","fiscal"]`. |
| 2. `GET /api/companies/cnpj/11111111111111` autenticado | `422` com mensagem clara, nunca `500` | Retornou `422` | **PASSOU** | HTTP `422`, `{"code":"INVALID_CNPJ_FORMAT","message":"CNPJ inválido."}`. |
| 3. Abrir `/companies?new=1` | Abrir formulário `CompanyFormView` com `Buscar dados` | Abriu formulário `Nova empresa` com seção `Buscar dados` | **PASSOU** | Headings: `["Nova empresa","Buscar dados","Dados cadastrais","Dados fiscais"]`. |
| 4. Abrir `/companies` sem query | Abrir listagem normal | Abriu listagem `Empresas` com `NS Sistemas Demo` | **PASSOU** | Heading: `["Empresas"]`, `hasDemoCompany: true`, `hasBuscarDados: false`. |
| 5. Regressão Trava 1 (`/clients/new`, CNPJ `00000000000191`) | Preencher `BANCO DO BRASIL SA` | Preencheu razão social, nome fantasia, natureza jurídica e abertura | **PASSOU** | Inputs preenchidos: `00.000.000/0001-91`, `BANCO DO BRASIL SA`, `DIRECAO GERAL`, `2038 - Sociedade de Economia Mista`, `31/07/1966`. |
| 6. Salvar empresa via `/companies?new=1` | Buscar CNPJ e persistir de verdade | Buscado `33000167000101` (`PETROLEO BRASILEIRO S A PETROBRAS`, 17 campos preenchidos) e clicado `Salvar empresa` | **PASSOU** | `POST http://localhost:3333/api/companies` → `201 Created`, `id: "36a29d19-7b7b-4229-8f14-a82215849674"`, redirecionou para `/companies/36a29d19-7b7b-4229-8f14-a82215849674`. |

---

### RETESTE 3 — QA-03 (MÉDIA) — Portal do Contador (OWNER + Contador Demo)

| Passo | Esperado | Aconteceu | Status | Evidência exata |
| :--- | :--- | :--- | :--- | :--- |
| 1. OWNER em `/portal-contador` | Explicação clara + botão `"Ir para Meu Contador"` | Exibiu orientação e botão `Ir para Meu Contador` | **PASSOU** | `hasExplanation: true`, `hasMeuContadorBtn: true`. |
| 2. Login como `contador@doxnira.com.br` em `/portal-contador` | `Empresas Vinculadas (1)` — `NS Sistemas Demo` | Listou `NS Sistemas Demo (42.851.930/0001-77 • SP)` | **PASSOU** | DOM: `"Empresas Vinculadas (1) ... NS Sistemas Demo 42.851.930/0001-77 • SP ... Notas 2 Pendências 2 Abrir Empresa"`. |
| 3. `GET /api/accountant/dashboard` como contador | `200`, `totalCompanies: 1` | Retornou `200` com `1` empresa | **PASSOU** | HTTP `200`, `totalCompanies: 1`. |
| 4. Abrir `NS Sistemas Demo` e validar as 6 abas | Todas as 6 abas carregadas; Financeiro somente leitura bloqueando edição | Todas as 6 abas renderizadas sem erro | **PASSOU** | **Aba 1 Fiscal:** NF-e `1004/1` (`R$ 1.469,90`), `1003/1` (`R$ 1.900,00`) + `Baixar XMLs em Lote (ZIP)`. **Aba 2 Apuração e Guias:** Faturamento `R$ 3.369,90`, DAS, DARE, DARF PIS/COFINS, DARF IPI. **Aba 3 SPED e Obrigações:** Checklist `12/2026` + `Baixar SPED`. **Aba 4 Financeiro (Somente Leitura):** Banner `Modo Somente Leitura`, badge `SOMENTE LEITURA`, Fluxo de Caixa (`R$ 2.201,00`), A Receber (`R$ 6.660,00`), DRE (`R$ 2.653,80`), Resumo de Boletos (9 status), Contas a Receber (5), `actionBtns: []`; `POST /api/accountant/companies/:cid/finance-readonly` → `403`, `POST /api/companies/:cid/boletos` → `404`. **Aba 5 Documentos:** Certificado A1 (`PROTEGIDO`) + Solicitações. **Aba 6 Comunicação:** Chat interno + Histórico de Downloads auditando o ZIP baixado. |
| 5. Download ZIP como contador | `200`, `application/zip`, magic bytes `PK`, > 0 bytes | Baixou ZIP válido | **PASSOU** | HTTP `200`, `content-type: application/zip`, `bytes: 1090`, `isPK: true`. |
| 6. Permissão empresa não vinculada | Bloqueio (`403` / vazio) | Tentativa de acessar empresa `36a29d19-7b7b-4229-8f14-a82215849674` (Petrobras, não vinculada) | **PASSOU** | `GET /api/accountant/companies/36a29d19-7b7b-4229-8f14-a82215849674/fiscal-documents` → `403`; `/finance-readonly` → `403`. |

---

### RETESTE 4 — ITEM A (MÉDIA) — Mobile 375px

| Rota (viewport `375x812`, `NS Sistemas Demo`) | `body.scrollWidth` | `window.scrollX` (após `scrollTo(200,0)`) | Detalhes observados | Status |
| :--- | :--- | :--- | :--- | :--- |
| `/products` (6 produtos) | `367` (`<= 375`) | `0` | `htmlScrollW: 367`, 12 menus compactos (`aria-haspopup="menu"`) | **PASSOU** |
| `/clients` (3 clientes) | `367` (`<= 375`) | `0` | `htmlScrollW: 367`, 6 menus compactos | **PASSOU** |
| `/boletos` (5 boletos) | `367` (`<= 375`) | `0` | `htmlScrollW: 367`, lista e status legíveis sem estouro | **PASSOU** |
| `/emitir-nota` (listagem, 2 NF-es) | `367` (`<= 375`) | `0` | Sem scroll horizontal da janela *(obs. menor: tabela interna `min-w-[1120px]` reporta `documentElement.scrollWidth = 1205`, porém contida sem rolagem horizontal do viewport)* | **PASSOU** |
| `/emitir-nota` → `Nova NF-e` (`NotaInfoStickyCard`) | `367` (`<= 375`) | `0` | `htmlScrollW: 367`, card `INFORMAÇÕES DA NOTA` (Modelo 55 / Série 1 / Rascunho) sem quebra nem estouro | **PASSOU** |

---

### RETESTE 5 — ITEM B (ALTA) — Exclusão Destrutiva em Clientes

| Passo | Esperado | Aconteceu | Status | Evidência exata |
| :--- | :--- | :--- | :--- | :--- |
| 1. Criar cliente sem nota/boleto e excluir | Modal `"Tem certeza?"` → confirmar → sumir da lista | Criado `Cliente QA Exclusao Temp` (`201`), aberto modal de confirmação antes de enviar `DELETE`, confirmado e removido | **PASSOU** | Modal: `"Excluir cliente — Tem certeza que deseja excluir este cliente (Cliente QA Exclusao Temp)?"` (`Cancelar`, `Excluir`, `Fechar`); após confirmar: `stillInList: false`. |
| 2. Tentar excluir cliente COM vínculo (`Mercado Central Varejo Express Ltda`) | Bloquear com `409 CLIENT_HAS_LINKED_RECORDS` + mensagem + botão `"Inativar cliente"` | Não excluiu; retornou `409` e exibiu modal com opção de inativação | **PASSOU** | API `DELETE /api/companies/:cid/clients/2baf02f6-c7b4-492f-bae2-2a8f92b1632b` → `409`, `code: "CLIENT_HAS_LINKED_RECORDS"`, `message: "Cliente possui notas/boletos vinculados e não pode ser excluído. Deseja inativar?"`; Modal UI com botões `["Cancelar","Inativar cliente","Fechar"]`. |
| 3. Clicar em `"Inativar cliente"` | Cliente fica inativo; notas/boletos preservados | Cliente alterado para `INATIVA` (`INATIVO` na UI); zero registros vinculados apagados | **PASSOU** | API pós-inativação: `situacaoCadastral: "INATIVA"`, `boletosAfter: 5` (antes: `5`), `nfesAfter: 3` (antes: `3`). |
| 4. Tentar excluir sem confirmação | Sempre pedir confirmação | Fluxo sempre abre `role="dialog"` antes de chamar `DELETE` | **PASSOU** | Validado em ambos os clientes (com e sem vínculo). |

---

## 4. RECOMENDAÇÃO FINAL E PENDÊNCIAS DE AMBIENTE REMOTO

**RECOMENDAÇÃO FINAL: APROVADO PARA PRODUÇÃO (Homologação Local 100% aprovada nos 5 itens do Reteste V3.1).**

**Pendências de ambiente remoto** (não bloqueiam homologação local, mas são obrigatórias antes de abrir produção real para clientes):
1. **Migrate remoto:** aplicar as 38 migrations (`prisma migrate deploy`) no banco PostgreSQL de produção.
2. **Credenciais SEFAZ / Certificado A1 real:** configurar certificado digital A1 de produção e CSC/token NFC-e reais por empresa.
3. **Integração bancária real (Boleto / CNAB / Webhook):** configurar credenciais de produção do banco emissor (Sicoob/Bradesco/Itaú/Inter/Asaas) e segredo de assinatura de webhook em produção.
4. **SMTP / WhatsApp:** configurar provedor real de e-mail transacional (SMTP) e gateway de WhatsApp para envio de XML/DANFE/boletos.
5. **OAuth Marketplaces:** cadastrar `client_id` / `client_secret` e URLs de callback de produção do Mercado Livre e Shopee.
