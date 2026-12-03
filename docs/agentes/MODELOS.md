# MODELOS.md — Tabela de Modelos e Cotas (Modo Continuidade)

Defina abaixo a ordem de modelos e planos disponíveis para o projeto. O Orquestrador monitora o uso e faz a transição automática com `HANDOFF.md` conforme as faixas de consumo.

| Prioridade | Modelo / Provedor | Função Preferencial | Limite Estimado / Cota | Horário de Reset | Status Atual |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1º (Principal)** | **Antigravity (`agy` / `agy acp`)** | Execução principal, Arquitetura, Backend, Frontend, Segurança, Migração, Deploy | Cota do plano Google AI / Antigravity | Conforme janela do plano | **Ativo** |
| **2º (Apoio / Setores)** | **OpenCode — `nvidia/z-ai/glm-5.3-flash`** | Orquestração, triagem, revisões, QA, documentação, tarefas de alto volume | Cota do provedor configurado no OpenBot | Diário / N/A | Ativo (OpenBot) |
| **3º (Reserva)** | *Adicionar outro provedor/modelo seu no OpenBot (ex.: Gemini CLI / Claude / Codex)* | Fallback automático se 1º e 2º atingirem limite | Definir conforme plano | Definir | Em espera |

---

### Regras
- Liste apenas modelos e contas que são seus.
- Modelo mais fraco não faz migração, deploy em produção nem decisão de arquitetura.
- Atualize esta tabela se adicionar novos provedores no OpenBot ou se os limites mudarem.

### Como o OpenBot informa o uso atual
- [x] mostra uso / aviso de limite por provedor (quando suportado)
- [x] fallback automático entre provedores configurados no OpenBot (ou troca manual via `HANDOFF.md`)

---

### Registro de Consumo Atual
- **Modelo em uso**: Antigravity (`agy` v1.5.22 / `agy acp`) + `nvidia/z-ai/glm-5.3-flash` no OpenBot
- **Faixa de consumo**: `< 70%` (Operação Normal)
- **Último checkpoint**: N/A
