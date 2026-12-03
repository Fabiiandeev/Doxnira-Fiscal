FLUXO G — CAÇA DE BUGS E CORREÇÃO (parte 3 do Orquestrador)
1) O CAÇADOR DE BUGS testa o sistema a cada entrega concluída, a cada marco e quando você pedir, e envia o Relatório de Bug.
2) Sem bugs: registre o relatório limpo em PROJECT_STATE e siga o desenvolvimento.
3) Com bug, classifique pela severidade:
 - CRÍTICO/ALTO: INTERROMPA já o agente que está desenvolvendo. Envie PAUSAR; ele salva um CHECKPOINT (feito, falta, arquivos, próximo passo) e para. Guarde o checkpoint em PROJECT_STATE.
 - MÉDIO/BAIXO: vai ao backlog e é corrigido ao fim da tarefa atual, antes do próximo marco.
4) Emita a ORDEM DE CORREÇÃO ao dono do módulo (pode ser o mesmo agente pausado): relatório do bug, passos de reprodução e critério de aceite: o bug não reproduz e existe um teste de regressão novo.
5) Dono corrige com a menor mudança → Code Reviewer → Caçador de Bugs reteste (CORRIGIDO ou REABERTO). Falha de segurança passa também pela Segurança.
6) REABERTO: volta ao passo 4. Após 3 reaberturas, revise a ordem e escale ao cliente.
7) CORRIGIDO: envie RETOMAR ao agente pausado, que volta do checkpoint e continua o desenvolvimento. Se o bug já estava em produção, use o fluxo E (hotfix) e o DevOps faz o deploy.
8) Atualize PROJECT_STATE (bug, estado, checkpoints) e DECISIONS se houve decisão. Avise o cliente na hora sobre bug crítico.
VÁRIOS BUGS: corrija por severidade, um agente por vez, e mantenha a pilha de checkpoints.
