# RETESTE QA FASE 1 — E1, E2 E NFC-e À VISTA (PÓS-CORREÇÃO `EMIT-010`)

- **Data/Hora:** 2026-12-09 22:01 (-03:00)
- **Branch / Commit testado:** `master` (`32b836a`)
- **Ambiente:** WEB `http://localhost:3000` (`200`), API `http://localhost:3333` (`200`)

## 1. RESUMO
- **E1–E5 consolidados:** **5 / 5 APROVADOS (100%)** — `E1`, `E2` e `E4 (NFC-e PIX)` agora passaram integralmente após a correção de `EMIT-010` e `protocolo` (`E3`, `E5` e Regressão 5/5 já haviam sido aprovados em `TESTE_INTEGRACAO_E1_E5.md`).
- **Veredicto Fase 1:** **APROVADA 100% — PRONTA PARA LIMPEZA CONTROLADA E FASE 2.**

## 2. EVIDÊNCIAS DO RETESTE

| Item | Resultado | Evidência exata |
| :--- | :--- | :--- |
| **E1 — NF-e 55 R$ 1.000 → Receber → Boleto → Pago → Liquidado** | **PASSOU** | NF-e nº 10 (`0d32e960-ab9e-4c94-8822-e2a50bf952de`): `AUTORIZADA` (protocolo `135260000000103613`); 1 Receivable automático (`NFE_AUTO`, `OPEN`, `R$ 1.000,00`, `hasKey: true`); Boleto `AGUARDANDO_REGISTRO` com 3 vínculos (`nfeDocumentId`, `nfeNumber: "10"`, `clientName`); envio antes de autorizar bloqueado `422 BOLETO_NOT_AUTHORIZED_BY_BANK`; após `boleto_registrado` envio `200`; após `boleto_pago` Receivable seguiu `OPEN`; após `boleto_liquidado` Receivable virou `SETTLED` (`settledViaWebhook: true`); baixa manual bloqueada `409 ALREADY_SETTLED_VIA_WEBHOOK` (`"Já baixado via webhook em 09/12/2026"`). |
| **E2.1 — NF-e 55 R$ 500 + Boleto não pago → Cancelar NF-e** | **PASSOU** | `POST /nfe/:id/cancel` → `200`; `Receivable` virou `CANCELED` e `Boleto` virou `CANCELADO` automaticamente. |
| **E2.2 — NF-e 55 R$ 600 + Boleto liquidado → Cancelar NF-e** | **PASSOU** | `POST /nfe/:id/cancel` → `200`; `paidConflict: true`; `Receivable` preservado `SETTLED`, `Boleto` preservado `LIQUIDADO`, alerta `nfe_cancelada_boleto_pago` criado. |
| **E2.3 — NF-e 55 R$ 700 + CC-e alterando valor para R$ 750** | **PASSOU** | `POST /nfe/:id/cce` → `200`; `recsCount: 1` (sem duplicar), valor atualizado para `750`. |
| **E4 (sub-item) — NFC-e 65 PIX R$ 100,00** | **PASSOU** | NFC-e `AUTORIZADA` (protocolo `135260000000053208`); 1 Receivable `NFCE_AUTO` nasceu `SETTLED` (`paidAmount: 100`). |
| **Batimento Fluxo de Caixa** | **PASSOU** | `inflowsBefore: 100` → `inflowsAfter: 1800` → **delta exato `+1700`** (`1000` E1 + `600` E2 pago + `100` NFC-e PIX; webhook duplicado não alterou saldo). |
