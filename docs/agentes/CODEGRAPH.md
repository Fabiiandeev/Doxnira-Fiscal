# CODEGRAPH.md — Mapa do código para os agentes

> Coloque este arquivo em `docs/agentes/`. Todos os agentes já leem essa pasta, então a regra abaixo vale para a equipe inteira sem mexer nos prompts. Este arquivo substitui o `GRAPHIFY.md`.

## O que é
O CodeGraph lê o código do projeto, guarda os símbolos e as relações entre eles (quem chama quem, o que depende de quê) num índice local e deixa os agentes consultarem esse índice por MCP. Em vez de procurar arquivo por arquivo, o agente pergunta ao índice.

Pontos do README oficial (confirme lá antes de instalar):
- **Projeto certo:** `github.com/colbymchenry/codegraph`, licença MIT, pacote npm `@colbymchenry/codegraph`. Existem muitos forks e projetos com nome parecido: use só este.
- **Instalação:** `npm i -g @colbymchenry/codegraph`. Também há um instalador de uma linha (`curl ... | sh`), que baixa e executa um script: prefira o npm ou leia o script antes.
- **Ligar aos agentes:** `codegraph install` detecta os agentes e escreve a configuração MCP de cada um. Suporta Claude Code, Codex CLI, Gemini CLI, Cursor, opencode, GitHub Copilot e outros. Esse comando altera arquivos de configuração (como `~/.claude.json`) e pode escrever uma seção em `CLAUDE.md`, `AGENTS.md` ou `GEMINI.md` e liberar permissões automáticas. A opção `--location=local` faz isso só no projeto, `--no-permissions` evita as permissões automáticas, e `codegraph uninstall` desfaz tudo.
- **Criar o índice:** `codegraph init` dentro da pasta do projeto cria `.codegraph/` (banco SQLite local). `--local-only` mantém essa pasta fora do Git.
- **Atualização:** o servidor MCP observa os arquivos e sincroniza sozinho. Manualmente: `codegraph sync` ou `codegraph index --force`.
- **Ferramentas MCP:** por padrão só `codegraph_explore` fica ativa. As outras (`codegraph_search`, `codegraph_callers`, `codegraph_callees`, `codegraph_impact`, `codegraph_node`, `codegraph_files`, `codegraph_status`) ligam com a variável `CODEGRAPH_MCP_TOOLS`.
- **Exclusões:** respeita o `.gitignore`, ignora `node_modules`, `vendor`, `dist`, `.venv` e arquivos acima de 1 MB.
- **Linguagens:** TypeScript, JavaScript, Python, Go, Rust, Java, C#, PHP, Ruby, C, C++, Swift, Kotlin, Scala, Dart, Vue, Svelte e outras. Confira se a do seu projeto está na lista.
- **Só código:** documentos, PDFs e imagens não entram no índice.

## Quem faz o quê
| Quem | Papel |
|------|-------|
| Orquestrador | Manda a Ordem de Serviço e registra a configuração em `PROJECT_CONTEXT.md` |
| Arquiteto | Instala, cria o índice e testa |
| Todos os agentes | Só consultam; ninguém instala, desinstala nem reindexa por conta própria |

## Regra para todos os agentes (vale depois da aprovação)
1. Antes de varrer arquivos, use as ferramentas do CodeGraph para localizar código, chamadores e impacto de uma mudança.
2. O resultado do índice é uma pista: **leia o arquivo antes de editar**.
3. Se a ferramenta não responder ou a resposta parecer desatualizada, avise o Orquestrador.
4. Nunca rode `codegraph install`, `uninstall` ou `index --force` por conta própria.
5. Não envie `.codegraph/` ao repositório.

## Mensagem pronta para o Orquestrador (copie e cole)

```
Quero conectar o CodeGraph ao projeto. Delegue ao Arquiteto, por Ordem de
Serviço, estes passos, na ordem:

1) Confirmar que o projeto é github.com/colbymchenry/codegraph (pacote npm
   @colbymchenry/codegraph). Não usar forks nem pacotes com nome parecido.
   Ler o README oficial.
2) Verificar se a linguagem do nosso projeto está na lista de suportadas. Se
   não estiver, PARE e me avise.
3) Verificar se o workspace tem terminal e permissão para instalar pacotes.
   Se faltar algo, PARE e me diga exatamente o que falta.
4) Instalar com npm (npm i -g @colbymchenry/codegraph) e verificar a
   procedência conforme o README. NÃO usar o instalador "curl | sh" sem eu
   aprovar antes de ler o script.
5) ANTES de rodar "codegraph install", liste para mim quais arquivos de
   configuração ele vai alterar (na home e no projeto) e quais agentes serão
   configurados. Só rode depois da minha aprovação, com --location=local e
   --no-permissions.
6) Desligar a telemetria (codegraph telemetry off).
7) Criar o índice com "codegraph init" na pasta do projeto, confirmando que
   .env, chaves e dados pessoais estão no .gitignore e que .codegraph/ ficou
   fora do Git.
8) Testar: faça 2 perguntas de arquitetura ao agente, confira as respostas no
   código e compare o número de buscas com e sem o CodeGraph. Me mostre.
9) Registrar em docs/agentes/PROJECT_CONTEXT.md a seção "Grafo do código
   (CodeGraph)": data, comandos usados, agentes configurados e o que foi
   excluído.

Depois que eu aprovar, valem para todos as regras de docs/agentes/CODEGRAPH.md.
```

## Cuidados
- **Nome parecido:** há vários repositórios chamados `codegraph`. Confira o endereço antes de instalar qualquer coisa.
- **Acesso dos agentes:** os agentes do OpenBot rodam com acesso total e sem pedir confirmação, então revise o que o `codegraph install` vai alterar antes de rodar.
- **Telemetria:** o README diz ao mesmo tempo que nada sai da máquina e que há estatísticas anônimas de uso. Desligue com `codegraph telemetry off`, `CODEGRAPH_TELEMETRY=0` ou `DO_NOT_TRACK=1`.
- **Números do fabricante:** o README anuncia grande redução de chamadas de ferramenta e de custo, medida com um modelo e repositórios específicos, e os resultados variam por projeto. Meça no seu (passo 8 da mensagem).
- **Cópias do projeto:** o índice fica dentro da pasta do projeto. Se cada agente usar a sua própria cópia, cada cópia precisa do seu índice.
- **Teste primeiro** numa cópia do projeto.
