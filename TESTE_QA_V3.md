# TESTE_QA_V3.md — Relatório de QA Funcional & Regressão (Doxnira-Fiscal V3)

>>> ONDE ESTOU: Conclusão do roteiro de QA V3 (TESTE 0 ao TESTE 6)
>>> ONDE PAREI: Execução e coleta de evidências reais no navegador (`http://localhost:3000`) e API (`http://localhost:3333`) — nenhum arquivo de código foi alterado
>>> PROXIMO PASSO: Devolver falhas encontradas ao time Dev (sem alterações feitas pelo QA)

**Ambiente testado:**
- Web: `http://localhost:3000` (`doxnira-web.service`: `active`, `/login` → `200 OK`)
- API: `http://localhost:3333` (`doxnira-api.service`: `active`, `/api/health` → `200 OK`)
- Usuário: `admin@nssistemas.com.br` (Empresa selecionada: `NS Sistemas Demo Ltda`, `id: ced2f554-1f5e-432c-bbbb-afad74731d7e`)

---

## 1. Resumo Executivo
- **Executados:** 26 verificações (navegador + API)
- **Passaram (APROVADO):** 21
- **Falharam (REPROVADO):** 3 (0 Críticas, 1 Alta, 2 Médias)
- **Não Testados / Bloqueados:** 2 (login separado de Contador sem credencial de senha no seed; viewport mobile `375px` não emulado nesta sessão)

---

## 2. Resultado Detalhado por Teste

### TESTE 0 — Sanidade / Login (`APROVADO`)
- **Passos:** Acesso a `http://localhost:3000/login`, preenchimento de `admin@nssistemas.com.br` / `123456`, clique em `Entrar na central`.
- **Resultado:** Redirecionou para `http://localhost:3000/dashboard` (`Dashboard | NS Fiscal Cloud`) sem tela branca nem loop de login, exibindo barra `ATALHOS RÁPIDOS`, KPIs e cards de boletos.
- **Observação:** Inicialmente a empresa selecionada no seletor do topo era a empresa de teste vazia; após trocar para `NS Sistemas Demo Ltda`, os dados demo carregaram.

### TESTE 1 — Cadastro de Clientes (`/clients` e `/clients/new`) (`APROVADO PARCIAL`)
- **1.1 Buscar Dados CNPJ (`PASSOU`):** Em `/clients/new`, inserido CNPJ `00000000000191` e clicado `Buscar Dados` → preencheu automaticamente `BANCO DO BRASIL SA`, `DIRECAO GERAL`, `SAUN Quadra 5 Lote B Torres I`, `ASA NORTE`, `Brasília`, `DF`, `5300108`, `(61) 3493-9002`, `secex@bb.com.br`.
- **1.2 Buscar CEP (`PASSOU`):** Na aba `Endereço & Contato`, botão `Buscar CEP` presente e habilitado ao lado do input `00000-000`.
- **1.3 Corrigir Dados (`PASSOU`):** Clique em `Validar e Corrigir` formatou automaticamente o CEP (`70040912` → `70040-912`) e exibiu resumo `"corrigido(s): CEP."`.
- **1.4 Lista / `<TabelaAcoes>` (`PASSOU`):** `/clients` listou 3 clientes com `<TabelaAcoes>` (`32x32` px: `Ver detalhes`, `Editar`, `Excluir cliente`, `Mais ações`).
- **Não testado:** Fluxo destrutivo completo de exclusão e modal `Deseja descartar alterações?` não foram disparados para preservar a base demo.

### TESTE 2 — Cadastro de Produtos (`/products`) (`APROVADO`)
- **Desktop (`PASSOU`):** `/products` listou 6 produtos com colunas exatas `["Foto", "Nome / SKU", "Categoria", "Estoque", "Preço", "Status", "Ações"]`.
- **Botão solto ao lado do nome (`PASSOU`):** `looseBtnsInName: []` em todas as linhas inspecionadas (0 botões soltos).
- **Coluna Ações (`PASSOU`):** Largura fixa à direita (`200px`), 5 botões exatos `32x32` px na ordem `[Ver detalhes] [Editar] [Duplicar] [Inativar produto] [Mais ações]`, `overflow: false`.
- **Não testado:** Viewport mobile `375px` não foi emulado nesta sessão.

### TESTE 3 — Emitir Nota Fiscal (`/emitir-nota` e `/notas-fiscais`) (`APROVADO`)
- **Lista `/notas-fiscais` (`PASSOU`):** Colunas `["Modelo", "Número / Série", "Cliente", "Emissão↓", "Valor", "Status", "Ambiente", "Protocolo", "Última atualização", "Ações"]`, exibindo `55 - NF-E` e `RASCUNHO`.
- **Card Fixo no topo (`/emitir-nota?id=...`) (`PASSOU`):** `position: sticky` confirmado via `getComputedStyle`. Exibiu:
  `INFORMAÇÕES DA NOTA | 55 - NF-e Nota Fiscal Eletrônica | Série: 1 | Nº: 000000002 | Saída · Normal | HOMOLOGAÇÃO | RASCUNHO | Você está em Rascunho — ainda não foi transmitida para SEFAZ. | Criada em → Validada em → Transmitida em → Autorizada em`.

### TESTE 4 — Boleto CNAB 240/400 + Autorização + Webhook (`/boletos`) (`REPROVADO — 1 FALHA ALTA`)
- **4.1 Config Bancária Caixa 104 × CNAB 400 (`PASSOU`):** `PUT /boletos/bank-config` com `bankCode: "104", cnabLayout: "400"` retornou `422 INVALID_BANK_CNAB_LAYOUT: "Caixa Econômica Federal (104) aceita apenas layout CNAB 240 (recebido: CNAB 400)."` e com `240` retornou `200`.
- **4.2 Remessa CNAB 240 e 400 (`PASSOU`):**
  - CNAB 240 (`POST /boletos/cnab/remessa`): `201`, `totalLines: 6`, `badLines: []` (100% das linhas com exatamente 240 caracteres).
  - CNAB 400 (Itaú `341`): `201`, `totalLines: 3`, `badLines: []` (100% das linhas com exatamente 400 caracteres).
- **4.4 Trava de Envio antes de Autorização (`PASSOU`):** Boleto criado com `requireBankAuthorization: true` nasceu `AGUARDANDO_REGISTRO` (`nossoNumero: "00000000002"`). `POST /boletos/:id/resend` foi **bloqueado com `422`**: `BOLETO_NOT_AUTHORIZED_BY_BANK: "Boleto ainda não autorizado pelo banco..."`. Após `simulate-webhook (boleto_registrado)` → status virou `REGISTRADO` e `resend` retornou `200`.
- **4.5 Webhook Pago → Liquidado → Idempotência (`PASSOU NA API`):**
  - `boleto_pago` → `200`, `Receivable` permaneceu `OPEN`.
  - `boleto_liquidado` → `200`, `Receivable` baixou automaticamente para `SETTLED`, `Alert` aberto criado (`"Boleto liquidado automaticamente"`).
  - Envio duplicado com mesmo `event_id` → `200 { ok: true, duplicate: true }` (idempotência validada).
- **4.5 Banner `"Boleto liquidado!"` na UI (`FALHOU — ALTA`):** Apesar de existir 1 alerta aberto `type: "boleto_liquidado"` retornado pela API (`openBoletoLiquidadoAlerts: 1`), o banner no topo do `AppShell` **não renderizou** ao abrir `/boletos` (`alertBanner: null`).

### TESTE 5 — CT-e / SPED Importar e Corrigir (`/cte`) (`APROVADO`)
- **2 Abas Visíveis (`PASSOU`):** `ABA 1 — EMITIR CT-e` (card topo `Modelo: 57 - CT-e | Série 1 | Número 102 | Status AUTHORIZED | Protocolo 135021000001026 | Chave 35261242851930000177570010000001021000001026`) e `ABA 2 — SPED / IMPORTAR E CORRIGIR`.
- **Sessão SPED Demo (`PASSOU`):** `SPED_FISCAL_DEMO_122026.txt` carregada (`12/2026`, `EFD_ICMS_IPI`, CNPJ `42.851.930/0001-77`, 15 linhas, 2 CT-es, 3 divergências abertas) com botões `Importar SPED (.TXT)`, `Corrigir todos automaticamente`, `Gerar SPED Corrigido (.TXT)` e `Exportar Relatório CSV`.
- **Arquivo SPED Inválido (`PASSOU`):** `POST /cte/sped/import` com linha sem pipe retornou `422 SPED_INVALID_PIPE_LAYOUT: "Layout SPED inválido na linha 1: a linha deve iniciar e terminar com pipe (|)."` (`details: { line: 1 }`).

### TESTE 6 — Regressão (`REPROVADO PARCIAL — 2 FALHAS MÉDIAS + 1 BLOQUEIO`)
- **Dashboard (`PASSOU`):** Carregou sem tela branca nem erros de runtime.
- **API Build (`PASSOU`):** `pnpm --filter @ns-fiscal/api-js build` (`node scripts/check-syntax.js`) OK.
- **Cadastro Fiscal — Pesquisa CNPJ (`FALHOU — MÉDIA`):**
  - Acessar `/companies?new=1` abriu a listagem de empresas sem abrir automaticamente o formulário de cadastro; e a chamada direta `GET /api/companies/cnpj/00000000000191` retornou `500` (enquanto a consulta de CNPJ dentro do fluxo `/clients/new` funcionou normalmente via endpoint próprio).
- **Portal do Contador (`/portal-contador`) (`BLOQUEADO / MÉDIA`):** Logado como `admin@nssistemas.com.br` (`OWNER`), `/portal-contador` exibiu `Empresas Vinculadas: 0` porque o vínculo demo pertence ao escritório contábil, e não há credencial de login de contador informada para validar as 6 abas e o download ZIP como contador.

---

## 3. Tabela de Falhas Encontradas

| ID | Tela / Rota | Passo | Esperado | Aconteceu | Severidade | Evidência |
|---|---|---|---|---|---|---|
| **QA-01** | `/boletos` (`AppShell`) | Abrir sistema com alerta aberto `type: "boleto_liquidado"` | Exibir banner `"Boleto liquidado! ..."` no topo | Banner não apareceu (`alertBanner: null`), apesar de a API retornar `openBoletoLiquidadoAlerts: 1` (`"Boleto liquidado automaticamente"`) | **ALTO** | API `/alerts?status=open` retornou 1 alerta; DOM sem texto `Boleto liquidado!` |
| **QA-02** | `/companies?new=1` / API `/companies/cnpj/:cnpj` | Abrir cadastro de nova empresa / consultar CNPJ direto | Abrir form com Pesquisa CNPJ e retornar `200` | `/companies?new=1` mostrou apenas a listagem; `GET /api/companies/cnpj/00000000000191` retornou `500` | **MEDIO** | `t6_cnpjApi: { status: 500 }` |
| **QA-03** | `/portal-contador` | Acessar Portal do Contador com usuário seed | Ver carteira da empresa demo (`NS Sistemas Demo Ltda`) nas 6 abas | Mostrou `Empresas Vinculadas (0)` para `admin@nssistemas.com.br` (`OWNER`), sem credencial de usuário contador para teste end-to-end | **MEDIO** | `Empresas Vinculadas: 0` em `/portal-contador` |

---

## 4. Recomendação Final
**REPROVADO — VOLTAR PARA DEV (ajustes pontuais, sem bugs críticos de dinheiro/CNAB/SPED).**
O núcleo fiscal e bancário (CNAB 240/400 com contagem exata de caracteres, trava de envio antes de autorização bancária, idempotência do webhook, baixa automática `Receivable`, CT-e em 2 abas + SPED Importar/Corrigir, `<TabelaAcoes>` `32x32` em Produtos/Clientes e Card Fixo sticky em Emitir NF-e) **PASSOU**. Recomenda-se corrigir **QA-01** (banner de boleto liquidado no `AppShell`), **QA-02** (endpoint/atalho `/companies?new=1`) e **QA-03** (credencial de teste do contador no seed para validar as 6 abas + ZIP no navegador) antes de subir para produção.
