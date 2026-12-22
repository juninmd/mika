# QA, 3ª rodada (22/dez/2026): os 4 bugs de backend de conversa que ficaram abertos

Base: `main` @ `e4cfb65`. Itens da lista "Sugestões" de [qa-2026-12-21-rodada2](../qa-2026-12-21-rodada2/README.md).

| # | Bug | Antes (medido na main) | Depois |
|---|---|---|---|
| 1 | Provedor remoto com a chave recusada (401) | A 1ª mensagem trocava para o Ollama sem avisar; da 2ª em diante vinha "Provedor desativado" (`role: system`) | Todas têm resposta da reserva, com aviso de qual chave falhou. O provedor travado não é chamado de novo, nem pelas tarefas de fundo |
| 2 | Parar no meio de uma ação destrutiva | Resultado "cancelled" e nenhuma linha no histórico | Aviso na tela; o histórico guarda o pedido, a ação e "Resposta interrompida." |
| 3 | `maxToolSteps` limita rodadas, não chamadas | 40 chamadas pedidas, 40 executadas | No máximo 8 por rodada; as outras voltam ao modelo como "não executada" |
| 4 | N+1 em `forget_mentions` | 158 ms com 2000 memórias (build de debug) | 24 ms: uma consulta e uma transação |

## Prints

| | Antes | Depois |
|---|---|---|
| Chave recusada | ![antes](before-key-refused.png) | ![depois](provider-key-refused-notice.png) |
| Parar ação destrutiva | ![antes](before-stop-destructive.png) | ![depois](stop-destructive-warning.png) |
| Histórico | nenhuma linha | ![histórico](stop-destructive-history.png) |

Os prints mostraram dois defeitos que os testes não viam: o aviso era cortado em duas linhas, e expirava
escondido atrás da janela de confirmação. Os specs agora falham se o aviso estiver cortado ou coberto.

## Provas

- E2E novos: `provider-key-refused` e `stop-destructive-tool`. Falham na `main` e passam com a correção.
- Rust: `tool_step_tests` (teto e parada), `chat::failover`, `model_route`, `chat::send`, `provider_health`.
