# CHECKLIST FINAL — PRODUÇÃO — VERTICAL FÁBRICA DE CALÇADO DOXNIRA

> **Baseline:** `master` `7137068` | **45/45** migrations | **148** models | **174/174** E2E (`51+35+45+43`) + **35/35** unit API + **36/36** web

## Vertical Completa
- [x] **Fase 1** — Fábrica Core: Modelo/Grade/Ficha, BOM por Grade, PCP/Talão, Banca, Apontamento QR (`51/51`)
- [x] **Fase 2** — Qualidade AQL + Gates + Lab + Laudo + Custeio Real + Estoque por Par (`35/35`)
- [x] **Fase 3** — Representante + Catálogo ao vivo + OP automática + Marketplace 5 canais + NF lote + Devolução (`45/45`)
- [x] **Fase 4** — Dashboard 7 cards + Portal Contador Read-Only + ZIP por mês (`43/43`)

---

## 1. SEFAZ Real
- [ ] Enviar certificado A1 (`.pfx`) + senha
- [ ] Enviar CSC NFC-e por UF (produção e homologação separados)
- [ ] Ativar `SEFAZ_INTEGRATION_ENABLED=true` primeiro em homologação
- [ ] Emitir 1 NF-e teste em homologação, depois 1 NF-e real de 1 par
- [ ] Validar XML retornado + DANFE

## 2. OAuth 5 Marketplaces
- [ ] Mercado Livre — app produção + redirect URL produção
- [ ] Shopee — app produção
- [ ] Shein — credenciais produção
- [ ] TikTok Shop — app produção
- [ ] Amazon — SP-API produção
- [ ] Testar importação de 1 pedido real por canal, sem faturar
- [ ] Testar NF em lote com 2 pedidos reais

## 3. Chão de Fábrica — Leitor + Impressora
- [ ] Leitor USB/Bluetooth — bipar GTIN de 1 SKU 38 (deve retornar SKU 38)
- [ ] Impressora térmica — imprimir 1 etiqueta de talão `TAL-YYYY-NNN` + QR
- [ ] Imprimir 1 comprovante de remessa banca
- [ ] Imprimir 1 laudo de qualidade

## 4. Banco / CNAB / Boleto
- [ ] Credenciais banco + convênio + carteira
- [ ] Webhook HTTPS público configurado (não localhost)
- [ ] Testar: gerar boleto → pagar teste → webhook auto-baixa → banner `"Boleto liquidado!"`
- [ ] Validar CNAB 240/400 linha por linha antes de enviar remessa real

## 5. SMTP / WhatsApp
- [ ] SMTP transacional produção
- [ ] Testar e-mail de ZIP do contador + alerta de boleto liquidado
- [ ] WhatsApp (se usar) — número oficial

## 6. Deploy Remoto
- [ ] Banco remoto: `prisma migrate deploy` = `45/45`
- [ ] Backup automático ligado
- [ ] Trocar senha padrão `123456` do admin
- [ ] Limpar dados de teste (empresa PETROBRAS teste, cliente Mercado Central reativado/inativado)
- [ ] Monitoramento + logs ligados
- [ ] Rodar smoke test: login → `/fabrica/dashboard` abre 7 cards → criar OP teste → apontar 1 par → gerar ZIP contador

## 7. Go-Live Fábrica — Piloto Real (1 dia)
- [ ] Escolher 1 modelo piloto real (1 modelo, 1 cor, grade 34–44)
- [ ] Abrir 1 talão real de 12 ou 24 pares
- [ ] Cortar → pesponto → montagem → acabamento → expedição com QR
- [ ] Fazer 1 IQC + 1 IPC + 1 PSI com laudo
- [ ] Vender 1 pedido representante + 1 pedido marketplace
- [ ] Contador baixar ZIP do mês e validar
- [ ] Se piloto real passar, liberar para toda a fábrica

---

> **TRAVA FINAL:** Não liberar a fábrica inteira sem piloto real de 1 talão completo. Se o piloto real falhar em qualquer trava (qualidade, custo, estoque, NF), voltar e corrigir antes de escalar.
