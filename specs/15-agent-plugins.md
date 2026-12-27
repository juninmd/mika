# 15 — Agent Plugins

[Agent Plugins](https://agent-plugins.org) é um padrão aberto de pacote para agentes: a mesma pasta serve a
qualquer cliente que o siga. A Mika implementa as versões **1.0.0** (skills e servidores MCP) e **1.1.0**
(as mesmas mais hooks). A especificação do padrão manda; aqui fica só o que ela deixa para o cliente decidir.

Código: `apps/desktop/src-tauri/src/modules/agent_plugins/`. Tela: Ferramentas › MCP › Agent Plugins.

| Parte do pacote | Onde entra na Mika |
| --- | --- |
| `skills/<nome>/SKILL.md` | tool `skill`, id `plugin:<plugin>/<skill>`; `action=read` abre os arquivos de apoio |
| `mcp.json` | `mcp.json` da Mika, entrada `plugin.<plugin>.<servidor>`, no mesmo registro de tools |
| `hooks.json` (1.1.0) | `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop` do turno de chat |

## Instalar

**MUST**: a tela mostra cada comando, endereço e hook antes de instalar, e a instalação promove **a mesma
cópia** que foi mostrada (bilhete de uso único), nunca um novo download.

**MUST**: instalar ou atualizar deixa o plugin **desligado**. Nada do pacote roda até o usuário ligá-lo.

**MUST**: caminho do pacote que resolva para fora dele (`..`, link simbólico) é recusado.

**MUST**: componente inválido some sozinho, com motivo na tela. Um hook com erro não derruba os outros.

> **Por quê:** um plugin é código de terceiro com as permissões do usuário. O único momento em que a pessoa
> decide é a prévia, então o que ela leu tem de ser o que roda.

## Hooks no turno

**MUST**: o "allow" de um plugin **não** pula a aprovação da Mika ([14](14-agent-harness.md)); o "deny" vale
sempre, antes de qualquer janela, e não conta como falha da tool.

**MUST**: pedido negado em `UserPromptSubmit` não chega a modelo nenhum nem é gravado.

**MUST**: `Stop` só existe na conversa. Subagentes e tarefas de fundo rodam o mesmo laço sem ele. No máximo três
continuações por turno, e o que já foi dito nunca se perde se a continuação falhar.

**MUST**: hook que falha, passa de 10 s ou responde fora do formato não tem opinião. A última falha aparece no
cartão do plugin.

**MUST**: o processo recebe só a lista curta de variáveis dos servidores MCP, mais `PLUGIN_ROOT` e
`PLUGIN_DATA`. O segredo que decifra a configuração nunca chega a ele.

**MUST**: no modo offline nenhum hook roda, porque é um processo com rede própria.

## Consequências aceitas

- Quem escreve política em `PreToolUse` protege o chat e os subagentes, não o que o usuário clica na tela.
- A Mika não tem tool de shell nem de arquivo, então `tool_profile` só sai para MCP, busca e leitura de página.
- Ficam de fora: marketplaces, descoberta automática de pastas e o transporte SSE antigo, que o padrão deixa
  opcionais.
- Atualizar troca a pasta do pacote e guarda `PLUGIN_DATA`. Remover apaga as duas.

**Desfazer**: desligar o plugin na tela para tudo na hora. Sem a tela, apagar `<app_data>/agent-plugins/` e as
entradas `plugin.*` do `mcp.json` devolve a Mika ao estado anterior.
