# QA, 2ª rodada (21/dez/2026): 10 revisores por área

Base: `main` @ `e2855e2` (depois da PR #233). Ambiente: container Linux, Xvfb, binário E2E release (`build:e2e`), Rust 1.100.1, Node 26.15.

Roteiro: 10 revisores leram o app por área (chat/HUD, Mika, Cognição, Voz, Gamer/minijogos, Ferramentas, Integrações/ACP, Onboarding, backend de conversa, config/memória). Cada achado foi conferido no código. Os reais ganharam um teste que falha antes da correção. Os de decisão de produto ficaram como sugestão.

## Resultado

| Etapa | Resultado |
|---|---|
| `pnpm lint` | 0 erros |
| `tsc --noEmit` (desktop, sdk, sdk-ui) | ✅ |
| `pnpm gates` (40 gates + `cargo test --lib`) | ✅ 3842 testes Rust |
| Vitest das áreas mexidas | 66 arquivos, 510 testes ✅ |
| E2E novos e vizinhos | 5/5 ✅ (`settings-provider-switch`, `reminder-edit-keeps-day`, `llm-roles`, `vision-settings`, `llm-advanced-toggles`) |

Os dois E2E novos falham no código anterior (prints "antes" abaixo) e passam com a correção.

## Bugs corrigidos

| # | Área | Bug | Prova |
|---|---|---|---|
| 1 | Lembretes | Editar só o título de um lembrete de daqui a dias mudava a data para hoje/amanhã (o form reenviava só `HH:mm`) | E2E `reminder-edit-keeps-day`: antes 4320 min de deriva, depois 0 |
| 2 | Cognição › Papéis | Trocar o provedor de fundo/subagente mantinha o modelo do provedor antigo (tag do Ollama enviada ao Google) | E2E `settings-provider-switch` |
| 3 | Cognição › Visão | Trocar o provedor de Visão mantinha `vision.model` (`llava:7b` ia para a OpenRouter) | E2E `settings-provider-switch` |
| 4 | Cognição › Visão | O slider "Comentário Proativo" existia mas nunca era renderizado | E2E `settings-provider-switch` |
| 5 | Cognição › Núcleo LLM | Slider de Max tokens ia até 65536 no Gemini Flash, mas o schema recusa acima de 32768 (salvar falhava) | Vitest `model-param-limits` |
| 6 | Onboarding | Escolher "Sem voz" ainda baixava o modelo de TTS | Vitest `wizard-assets` |
| 7 | Onboarding | Reabrir o wizard mostrava Ollama e o modelo padrão; "Continuar" sobrescrevia o provedor salvo | Vitest `wizard-app-saves` |
| 8 | Chat | Esc para parar o ditado também fechava o compositor e desligava o mic | Vitest `composer-escape-dictation` |
| 9 | Paleta (Ctrl+K) | Item do mic sempre dizia "Ligar microfone", mesmo ligado | Vitest `command-palette-mic-label` |
| 10 | Mika › Relação | Setas do teclado salvavam a mesma opção de novo (partiam do botão focado, não do valor salvo) | Vitest `relationship-selector-keys` |
| 11 | Agentes de código | Cancelar/fechar uma sessão deixava o pedido de permissão aberto, respondendo a um pedido que o backend já cancelou | Vitest `acp-panel` |
| 12 | Integrações (SecOps) | Erro de entrega do webhook gravava a URL no log (URLs do Discord/Slack levam o token) | `cargo test a_delivery_error_does_not_leak_the_webhook_url` |
| 13 | Memória | `episodicListLimit` editado à mão (-1) virava `LIMIT -1` sem teto no SQLite | `cargo test a_hand_edited_out_of_range_list_limit…` |
| 14 | Memória | Esquecer uma pessoa ou apagar uma memória deixava o texto no cache de embeddings em RAM | `cargo test forgetting_a_person_or_one_memory…` |

## Prints

| Antes | Depois |
|---|---|
| ![sem slider](before-no-proactive-slider.png) | ![slider](provider-switch-vision-proactive.png) |
| ![lembrete movido](before-reminder-moved.png) | ![lembrete mantido](reminder-edit-keeps-day.png) |

Papéis depois da troca para Google: ![papéis](provider-switch-roles.png)

Visão depois da troca para OpenRouter: ![visão](provider-switch-vision.png)

## Sugestões (não corrigidas aqui, pedem decisão ou rodada própria)

- ✅ Backend de conversa: um provedor remoto bloqueado (401) retorna antes do failover, então o Ollama local não responde até a config mudar (`chat/send.rs`). Corrigido em [qa-2026-12-22](../qa-2026-12-22/README.md).
- ✅ Backend de conversa: parar durante uma ferramenta destrutiva diz "cancelado", mas a ação continua e o histórico fica sem a linha (`brain/turn/tool_step.rs`). Corrigido em [qa-2026-12-22](../qa-2026-12-22/README.md).
- ✅ Backend de conversa: `maxToolSteps` limita rodadas, não chamadas por rodada; um modelo pequeno pode disparar 40 ferramentas de uma vez. Corrigido em [qa-2026-12-22](../qa-2026-12-22/README.md).
- Voz: o dispositivo de saída é salvo na config mas lido só do localStorage; o soltar do push-to-talk pode se perder num re-render; um mic USB desconectado cai no padrão sem aviso.
- Onboarding: falha ao baixar voz é marcada como ok (`desktop.rs`).
- Mika: aplicar um character card troca personalidade e instruções sem confirmação; idade e fuso aceitam qualquer valor e mostram o erro cru do Rust.
- Integrações: não dá para apagar um segredo de env salvo de um agente ACP.
- Pong: a raquete continua subindo se a janela perde o foco com a tecla apertada (mexe no hash de CSP do script).
- ✅ Memória: `forget_mentions` lê a memória inteira com uma consulta por item (N+1). Corrigido em [qa-2026-12-22](../qa-2026-12-22/README.md).
