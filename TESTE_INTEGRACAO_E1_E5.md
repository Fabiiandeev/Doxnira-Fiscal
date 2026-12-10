# TESTE QA — INTEGRAÇÃO FINANCEIRA E1 A E5 (DOXNIRA-FISCAL)

- **Data/Hora:** 2026-12-09 21:20–21:35 (-03:00)
- **Branch / Commit testado:** `master` (`cab1d80`) — **nenhum arquivo de código foi alterado durante o QA**
- **Ambiente:** WEB `http://localhost:3000` (`200`), API `http://localhost:3333/api/health` (`200`)
- **Contas testadas:** OWNER `admin@nssistemas.com.br`, CONTADOR `contador@doxnira.com.br`

---

## 1. RESUMO

- **E1–E5:** 5 suítes testadas / **2 passaram integralmente (E3, E5)** / **3 falharam ou ficaram bloqueadas por 1 bug único na validação de NF-e/NFC-e (`EMIT-010`) (E1, E2 e sub-item NFC-e de E4)**.
- **Regressão Rápida:** **5/5 passaram** (Trava 1, Boleto 422, Webhook duplicado + `409 ALREADY_SETTLED_VIA_WEBHOOK`, Dashboard batendo ao centavo com Financeiro, Mobile 375px).
- **RECOMENDAÇÃO FINAL:** **REPROVADO — VOLTAR PARA DEV** (corrigir o bug crítico `EMIT-010` na validação de NF-e/NFC-e em `nfe.routes.js` e retestar E1, E2 e NFC-e de E4).

---

## 2. TABELA RESUMO (E1 A E5 + REGRESSÃO)

| Teste | Resultado | Severidade | Evidência exata |
| :--- | :--- | :--- | :--- |
| **E1 — NF-e → Receber → Boleto → Pago → Liquidado** | **FALHOU** *(bloqueado na autorização NF-e)* | **CRÍTICA** | `POST /nfe/:id/validate` retornou `EMIT-010: Codigo IBGE do municipio do emitente ausente.` mesmo com `GET /nfe/:id` exibindo `emitente.codigoIbge: "4319505"` e empresa com `city: "São Paulo", uf: "SP"`. `POST /transmit-mock` travou em `409 NFE_NOT_READY`. *(Cadeia downstream Receivable → Boleto → 422 → Webhook liquidado → `409 ALREADY_SETTLED_VIA_WEBHOOK` validada com sucesso em E4.)* |
| **E2 — NF-e Cancelada / Boleto Pago / CC-e** | **FALHOU** *(bloqueado pelo mesmo `EMIT-010`)* | **CRÍTICA** | Sem conseguir autorizar NF-e devido ao bug `EMIT-010`, não foi possível executar cancelamento de NF-e autorizada nem CC-e com alteração de valor. |
| **E3 — CT-e → Pagar e Receber + Pagar 2x + Cancelar + NF-e Entrada** | **PASSOU** | — | Emitir CT-e R$ 500 (`POST /cte`) → `201`, 1 Receivable `CTE_AUTO` (`cteNumber: "9652"`, `OPEN`). Importar CT-e R$ 800 (`POST /cte/import-xml`) → `201`, 1 Payable `Frete` (`cteNumber: "90800"`, `OPEN`). Pagar R$ 800 → `200`, Fluxo de Caixa `2000 → 2800` (+800); pagar 2x → `409 PAYABLE_ALREADY_PAID`. Cancelar CT-e aberto → `200`, Receivable `CANCELED`. Cancelar CT-e pago → `200`, Payable preservado `PAID` + alerta `cte_cancelado_financeiro_pago`. NF-e Entrada (`POST /nfe-entry/import-xml`) 2x → `201`/`409`, 1 Payable R$ 450. |
| **E4 — Contas a Pagar Manual + Fornecedor 409 + DRE/Fluxo + NFC-e + Parcial** | **FALHOU PARCIALMENTE** *(5/6 passaram; NFC-e bloqueada por `EMIT-010`)* | **ALTA** | Payable Aluguel R$ 2.000 (`201`) → excluir fornecedor bloqueado `409 SUPPLIER_HAS_LINKED_RECORDS` → inativar fornecedor (`200`, `payableStillExists: true`) → pagar Aluguel (`200`, Fluxo de Caixa `2800 → 4800`). Pagamento parcial Receivable R$ 1.000 / baixa R$ 400 → `200`, `status: "PARTIAL"`, `remainingAmount: 600` → `POST /receivables/:id/generate-boleto` → `201`, boleto de `R$ 600,00` (`AGUARDANDO_REGISTRO`). **NFC-e à vista PIX R$ 100:** NÃO TESTADO (bloqueado por `EMIT-010`). |
| **E5 — Portal do Contador (Somente Leitura + ZIP + 403)** | **PASSOU** | — | UI Aba 4 com badge `SOMENTE LEITURA`, tabelas `Contas a Receber` (8), `Contas a Pagar` (5), `Boletos` (6), `Fluxo de Caixa` e `DRE`, **`forbiddenBtns: []`**. API `finance-readonly` → `200`, `readOnly: true`. Escritas diretas (`POST /payables`, `POST /payables/:id/pay`, `POST /boletos`) bloqueadas (`404`). ZIP → `200 application/zip`, `1704 bytes`, `isPK: true`. Empresa não vinculada → `403`. |
| **Regressão Rápida (5 itens)** | **PASSOU** | — | Trava 1 `/clients/new` CNPJ `00000000000191` → `BANCO DO BRASIL SA`; Boleto não autorizado → `422 BOLETO_NOT_AUTHORIZED_BY_BANK`; Webhook duplicado + baixa manual pós-webhook → `409 ALREADY_SETTLED_VIA_WEBHOOK` (`"Já baixado via webhook em 09/12/2026"`); Dashboard bateu ao centavo com Financeiro (`receivableOverdue: 2370`, `payableOverdue: 0`, `monthBalance: -1599`); Mobile 375px em `/financeiro/contas-receber` (8 linhas) e `/financeiro/contas-pagar` (5 linhas) ambos com `bodyScrollW: 367 <= 375` e `actualScrollX: 0`. |

---

## 3. FALHAS DETALHADAS

### FALHA CRÍTICA #1 — Validador de NF-e/NFC-e acusa `EMIT-010` mesmo com `emitente.codigoIbge` preenchido
- **Afeta:** **E1**, **E2** e sub-item **NFC-e à vista** de **E4**.
- **Passo:**
  1. Empresa `1fe6a479-c072-4cd0-9a16-39485e8201e9` (`Empresa Teste Homologacao Ltda`, CNPJ válido `11222333000181`, IE `110042490114`, `uf: "SP"`, `city: "São Paulo"`).
  2. Criada NF-e `b724c358-a086-497d-9ca1-0a3248d7587f` com cliente SP (`indicadorIe: "9"`, IBGE `3550308`), item real R$ 1.000,00 (CFOP `5102`, CSOSN `102`) e cobrança R$ 1.000,00.
  3. Chamado `POST /api/companies/1fe6a479-c072-4cd0-9a16-39485e8201e9/nfe/b724c358-a086-497d-9ca1-0a3248d7587f/validate` e `POST /auto-fix`.
- **Esperado:** NF-e passar na validação (`status: "PRONTA_TRANSMISSAO"`, `canTransmit: true`) e autorizar via `POST /transmit-mock`, disparando `createAutoReceivableFromNfe`.
- **Aconteceu:**
  - `GET /nfe/b724c358-a086-497d-9ca1-0a3248d7587f` mostra `emitente.codigoIbge: "4319505"` (7 dígitos válidos!).
  - Porém `POST /nfe/:id/validate` retorna continuamente `EMIT-010: Codigo IBGE do municipio do emitente ausente.` (`field: "emitente.codigoIbge"`, `severity: "ERROR"`, `autoCorrectAvailable: false`), travando `status: "EM_VALIDACAO"` e `POST /transmit-mock` em `409 NFE_NOT_READY`.
- **Severidade:** **CRÍTICA** (bloqueia 100% das emissões de NF-e e NFC-e no ambiente local).
- **Ação para o Dev:** Verificar no endpoint `POST /:nfeId/validate` em `apps/api-js/src/modules/nfe/nfe.routes.js` por que o objeto `emitente` passado ao motor de validação não recebe `emitter.codigoIbge` (que já é resolvido por `loadCompanyEmitter`), e garantir que `emitente.codigoIbge` preenchido satisfaça `EMIT-010`.

---

## 4. RECOMENDAÇÃO FINAL

**REPROVADO — VOLTAR PARA DEV**

1. **Corrigir apenas o bug `EMIT-010`** na validação de NF-e/NFC-e (`nfe.routes.js`), sem alterar nada de E3, E5, Pagamento Parcial, Fornecedor 409, Trava 1, CNAB/Webhook ou Portal do Contador (que já passaram 100%).
2. **Devolver para o QA** retestar apenas **E1**, **E2** e o sub-item **NFC-e à vista PIX** de **E4**.
