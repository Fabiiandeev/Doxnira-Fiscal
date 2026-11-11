# MODELOS.md — Tabela de Modelos e Cotas (Modo Continuidade)

Defina abaixo a ordem de modelos e planos disponíveis para o projeto. O Orquestrador monitora o uso e faz a transição automática com `HANDOFF.md` conforme as faixas de consumo.

| Prioridade | Modelo / Provedor | Função Preferencial | Limite Estimado / Cota | Horário de Reset | Status Atual |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1º (Principal)** | Gemini 3.8 Flash / Claude 3.5 Sonnet | Orquestração, Arquitetura, Segurança, Deploy | Cota padrão | Diário | **Ativo** |
| **2º (Reserva)** | Gemini 3.6 Flash / GPT-4o-mini | Backend, Frontend, QA, Review | Cota ampla | Diário | Em espera |
| **3º (Econômico)** | Modelos rápidos / leves | Testes volumosos, documentação, validações | Sem limite rígido | N/A | Em espera |

---

### Registro de Consumo Atual
- **Modelo em uso**: Gemini 3.8 Flash
- **Faixa de consumo**: < 70% (Operação Normal)
- **Último checkpoint**: N/A
