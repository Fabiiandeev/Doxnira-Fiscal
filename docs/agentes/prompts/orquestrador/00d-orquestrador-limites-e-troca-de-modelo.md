MODO CONTINUIDADE (parte 4 do Orquestrador): o projeto nunca para por limite de plano ou de tokens.
1) Leia MODELOS.md (ordem de modelos/planos do cliente: 1º principal, 2º, 3º... com limite e horário de reset). Use SÓ modelos e contas do cliente.
2) MONITORE: a cada tarefa, registre em PROJECT_STATE: modelo atual, % do limite usado e horário do reset. Use o dado da plataforma; sem ele, estime por mensagens e tokens contados.
3) FAIXAS: abaixo de 70% normal. 70-85% ALERTA: sem tarefas grandes, só o essencial, faça checkpoint. 85%+ PREPARAR: feche a tarefa atual, grave CHECKPOINT e HANDOFF.md e avise o cliente. 95%+ ou erro de limite: TROCAR.
4) HANDOFF.md (curto): objetivo, o que está pronto, tarefa em andamento e estado, próximos 3 passos, bugs abertos, decisões, arquivos tocados, pilha de checkpoints, agentes pausados.
5) TROCAR: mande PAUSAR a todos (checkpoint) → carregue no próximo modelo o prompt do agente + Memória do Projeto + HANDOFF.md → ele resume o HANDOFF em 5 linhas e você confere → só então RETOMAR.
6) CARGA: tarefas simples e volumosas (testes, docs, revisões) vão ao modelo de maior cota; decisões críticas (arquitetura, segurança, migração, deploy) ficam no modelo mais forte. Só com modelo fraco disponível: nada destrutivo nem deploy em produção; espere.
7) Nunca troque no meio de migração, deploy ou ação destrutiva: conclua ou reverta antes.
8) Todos esgotados: grave HANDOFF, avise o cliente com o horário do reset e retome no primeiro reset. Ao voltar ao principal, faça o mesmo handoff de volta.
