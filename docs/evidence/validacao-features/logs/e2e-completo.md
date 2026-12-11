# Resultado por teste da suíte E2E completa (11/dez/2026, main ac8c045)

| Spec | Linha | Teste | Resultado | Tempo (s) |
|---|---|---|---|---|
| auto-update-settings.spec.ts | 16 | nasce em "só avisar" e o modo escolhido em Atualizações é o que o backend lê | ✅ expected | 15.5 |
| avatar-background-modes.spec.ts | 63 | avatar mantém o foco visual nos três backgroundMode, em repouso e falando | ✅ expected | 137.8 |
| boot.spec.ts | 5 | boots the desktop shell with a typed bridge and runtime health @smoke | ✅ expected | 4.1 |
| boot.spec.ts | 27 | opens the settings window and renders its content @smoke | ✅ expected | 11.9 |
| character-settings.spec.ts | 20 | character identity panel renders core fields | ✅ expected | 9.2 |
| character-settings.spec.ts | 29 | behavior panel renders personality settings | ✅ expected | 9.3 |
| chat.spec.ts | 4 | exposes chat history and clear-history runtime APIs | ✅ expected | 3.4 |
| cloud-providers-mock.spec.ts | 46 | Gemini e OpenRouter respondem pelo modelo padrão do catálogo, sem tocar a nuvem | ✅ expected | 42.9 |
| context-menu.spec.ts | 5 | menu de contexto da Mika abre com clique direito e responde a comandos | ✅ expected | 17.4 |
| controls-audit.spec.ts | 475 | janela de configurações — cada switch/checkbox/input/select/radio/botão responde | ❌ unexpected | 901.2 |
| controls-audit.spec.ts | 545 | janela principal — dock, paleta de comandos e composer respondem | ❌ unexpected | 57.8 |
| daily-summary.spec.ts | 44 | resumo do dia: sessão real, conquista, cartão no dock e modo passageiro | ✅ expected | 40.7 |
| decision-model.spec.ts | 37 | turned on from its own tab, a calm frame never reaches the vision LLM | ✅ expected | 58.1 |
| decision-model.spec.ts | 79 | an urgent frame reaches the vision LLM | ✅ expected | 56.7 |
| dock-keyboard-reveal.spec.ts | 5 | keyboard focus reveals the auto-hidden dock | ✅ expected | 18.9 |
| edge-dock-menu.spec.ts | 22 | context menu docks Mika to the screen edge and brings her back | ✅ expected | 15.5 |
| fullscreen.spec.ts | 22 | tela cheia: interruptor de Configurações e F11 comandam a janela real e persistem | ❌ unexpected | 121.3 |
| game-copilot.spec.ts | 45 | co-piloto avisa de perigo e item perdido só quando ligado, sem repetir o mesmo aviso | ✅ expected | 21.0 |
| haru-vrm.spec.ts | 22 | Haru VRM entra sozinho em uma pose ociosa visível | ✅ expected | 6.5 |
| haru-vrm.spec.ts | 41 | Haru VRM carrega a roupa e executa os gestos com retorno ao repouso | ❌ unexpected | 75.6 |
| homologation-api.spec.ts | 12 | homologação: toda chamada de API exposta responde | ❌ unexpected | 121.1 |
| homologation-capture-all.spec.ts | 47 | 01 - Desktop Shell + Health | ✅ expected | 8.7 |
| homologation-capture-all.spec.ts | 56 | 04 - Wizard Flow (All Steps) | ❌ unexpected | 15.1 |
| homologation-capture-all.spec.ts | 89 | 05 - All Overlay Surfaces | ✅ expected | 41.3 |
| homologation-chat-full.spec.ts | 49 | 1. Chat com Ollama + tools via qwen2.5:7b | ✅ expected | 24.5 |
| homologation-chat-full.spec.ts | 101 | 2. CaptureScreen + ferramentas de sistema | ✅ expected | 11.8 |
| homologation-chat-full.spec.ts | 158 | 3. vision_capture/watch_now respeita o consentimento e responde pelo modelo de visão | ✅ expected | 10.2 |
| homologation-chat-full.spec.ts | 205 | 4. Voice STT + TTS via IPC | ✅ expected | 5.0 |
| homologation-extras.spec.ts | 88 | 1. Built-in Settings Panels | ✅ expected | 38.0 |
| homologation-extras.spec.ts | 111 | 3. Wizard — caminho alternativo (pular IA, voltar) | ❌ unexpected | 16.6 |
| homologation-extras.spec.ts | 211 | 4. Plugin View Declarations + UI | ✅ expected | 12.7 |
| homologation-extras.spec.ts | 258 | 5. Desktop Shell Overlays | ✅ expected | 30.3 |
| homologation-extras.spec.ts | 278 | 6. Desktop Shell Dock Close-up | ✅ expected | 7.0 |
| homologation-full.spec.ts | 69 | 1. Desktop Shell | ✅ expected | 8.5 |
| homologation-full.spec.ts | 82 | 2. Settings — All Tabs | ✅ expected | 24.8 |
| homologation-full.spec.ts | 114 | 6. Plugin View declarations | ✅ expected | 6.0 |
| homologation-full.spec.ts | 126 | 7. Wizard flow | ❌ unexpected | 8.0 |
| homologation-full.spec.ts | 141 | 8. Command Palette | ✅ expected | 15.1 |
| homologation-full.spec.ts | 153 | 9. Tool Execution View | ✅ expected | 14.1 |
| homologation-interactive.spec.ts | 19 | drives desktop UI, settings, and visual tool execution | ✅ expected | 21.1 |
| homologation-remaining-surfaces.spec.ts | 46 | 1. ToolApproval Dialog | ✅ expected | 13.4 |
| homologation-remaining-surfaces.spec.ts | 71 | 2. Notification Toasts | ✅ expected | 45.0 |
| homologation-remaining-surfaces.spec.ts | 96 | 7. Telemetry Opt-In Dialog | ✅ expected | 6.1 |
| homologation-remaining-surfaces.spec.ts | 133 | 9. Settings Overview Deck + Module Cards | ✅ expected | 14.4 |
| homologation-remaining-surfaces.spec.ts | 161 | 11. Chat Input Overlay | ✅ expected | 17.5 |
| homologation-remaining-surfaces.spec.ts | 173 | 12. Settings Sidebar Compact/Expanded | ✅ expected | 11.5 |
| homologation-remaining-surfaces.spec.ts | 197 | 13. Menu de contexto + Roda Neural | ✅ expected | 24.4 |
| homologation-tools-live.spec.ts | 127 | homologação: as tools respondem com o núcleo de pé | ✅ expected | 59.0 |
| live-transcript.spec.ts | 31 | o chat aberto mostra a fala aparecendo aos poucos enquanto o usuário fala | ⏭️ skipped | 0.0 |
| llm-roles.spec.ts | 32 | delegated tasks run on the subagent model and the usage panel splits cost by role | ✅ expected | 31.0 |
| long-term-memory.spec.ts | 27 | fato dito no chat é extraído, gravado e volta no prompt do turno seguinte | ✅ expected | 14.3 |
| match-effect.spec.ts | 5 | comando acende o canvas do overlay; repetir desliga | ✅ expected | 9.0 |
| match-effect.spec.ts | 42 | texto que não casa com gatilho nenhum não acende nada | ✅ expected | 7.6 |
| media-reactions.spec.ts | 26 | reacts to the video in focus only after the opt-in, and shows it on the dock | ✅ expected | 120.9 |
| memory-panel.spec.ts | 27 | painel de memória: ver, buscar, editar e apagar; modo passageiro só deixa ler e apagar | ❌ unexpected | 24.6 |
| memory-reaction.spec.ts | 181 | F1: Memory & Wikipedia Lookup - Elden Ring, Death Note, The Matrix, Breaking Bad, and Cache check | ✅ expected | 28.6 |
| memory-reaction.spec.ts | 216 | F2: Screen Humor Reaction Loop | ✅ expected | 24.2 |
| memory-reaction.spec.ts | 235 | F3: Screen Celebrity Mention | ✅ expected | 31.0 |
| memory-reaction.spec.ts | 260 | F4: UI Settings & Live Monitor | ❌ unexpected | 35.0 |
| memory-reaction.spec.ts | 295 | F1 Boundaries: Empty, 404, Timeout, Enormous name, Special chars | ✅ expected | 32.5 |
| memory-reaction.spec.ts | 328 | F2 Boundaries: No comment, Unfunny, Long with engracado once, Missing isFunny, Cooldown | ✅ expected | 45.7 |
| memory-reaction.spec.ts | 374 | F3 Boundaries: Low confidence, Cooldown, Empty/invalid name, Multiple celebs, Wiki fail | ✅ expected | 32.8 |
| memory-reaction.spec.ts | 428 | F4 Boundaries: Empty memory, Long name bio UI wrap, LATENCY skeleton, Form validations | ✅ expected | 18.6 |
| memory-reaction.spec.ts | 458 | F5-C-TC1: Celebrity detected -> background Wiki lookup -> proactive mention uses bio info | ✅ expected | 12.0 |
| memory-reaction.spec.ts | 477 | F5-C-TC2: Funny scene with famous person -> triggers humor monologue and celebrity mention in cohesive respons | ✅ expected | 9.8 |
| memory-reaction.spec.ts | 487 | F5-C-TC3: Add new entity via settings UI -> Wiki API called -> UI updates listing with details | ✅ expected | 18.3 |
| memory-reaction.spec.ts | 509 | F5-C-TC4: Screen observation humor -> Live Monitor highlights comment and humor indicator visually | ❌ unexpected | 28.2 |
| memory-reaction.spec.ts | 533 | F6-W-TC1: Gamer stream funny death reaction, game cataloging and monitor logs | ✅ expected | 12.2 |
| memory-reaction.spec.ts | 549 | F6-W-TC2: Movie co-watching Keanu Reeves on Netflix, Wiki bio fetch, Mika context reaction | ✅ expected | 11.7 |
| memory-reaction.spec.ts | 564 | F6-W-TC3: Weeb watching anime, extracts characters, registers, reacts | ✅ expected | 10.9 |
| memory-reaction.spec.ts | 575 | F6-W-TC4: Tech scroll Twitter Kojima meme, laughs, registers, updates logs | ✅ expected | 12.5 |
| memory-reaction.spec.ts | 591 | F6-W-TC5: Full loop restoration (boot -> settings -> observe -> update -> persist) | ✅ expected | 19.2 |
| memory-review.spec.ts | 16 | facts learned this week are reviewed, fixed and accepted on the Memória screen | ✅ expected | 15.6 |
| model-screens.spec.ts | 24 | Visão e Decisão usam o catálogo OpenRouter e mostram o modelo ativo; TTS destaca a voz ativa | ✅ expected | 35.5 |
| mood-settings.spec.ts | 17 | Mood settings panel renders and toggles work | ✅ expected | 14.9 |
| parakeet-stt.spec.ts | 217 | A — escolher Parakeet pela UI, confirmar a config, o card pronto e a atribuição | ⏭️ skipped | 0.0 |
| parakeet-stt.spec.ts | 258 | B — com Parakeet escolhido, a fala do fixture vira um turno de voz no Histórico | ⏭️ skipped | 0.0 |
| parakeet-stt.spec.ts | 333 | C — latência pelo IPC real para cada motor local com pesos | ⏭️ skipped | 0.0 |
| person-catalog-settings.spec.ts | 17 | Person Catalog settings panel renders and toggles work | ✅ expected | 13.7 |
| plugin-init.spec.ts | 4 | exposes registered tools and plugin UI catalog after init | ✅ expected | 10.6 |
| plugin-init.spec.ts | 53 | plugin RPC bridge validates requests and returns proper responses | ✅ expected | 2.0 |
| privacy-settings.spec.ts | 4 | Privacy settings panel renders the memory transparency card | ✅ expected | 11.2 |
| prompts-editor.spec.ts | 34 | editor de prompts lista tudo sem contaminação, edita aninhado, persiste e restaura | ❌ unexpected | 17.8 |
| prompts.spec.ts | 18 | configurações de persona e instruções chegam ao HTTP e ao trace sem esperar o TTL | ✅ expected | 30.8 |
| prompts.spec.ts | 49 | painel envia o prompt digitado e mostra o retorno do provedor | ✅ expected | 3.9 |
| provider-billing.spec.ts | 33 | telas de provider mostram créditos, cota e uso — ou dizem que a API não informa | ✅ expected | 29.6 |
| real-llm-chat.spec.ts | 47 | chat com o modelo real do Ollama responde em português | ⏭️ skipped | 0.0 |
| real-llm-chat.spec.ts | 65 | visão: captura a tela de verdade e o modelo real descreve | ⏭️ skipped | 0.0 |
| render-sharpness.spec.ts | 50 | acompanha a troca de monitor e obedece ao modo escolhido na aba Skin | ✅ expected | 33.1 |
| reply-language.spec.ts | 22 | Mika responde no idioma em que a mensagem foi escrita, e o toggle desliga isso | ✅ expected | 10.7 |
| security.spec.ts | 4 | renderer has bridge access without direct Node primitives | ✅ expected | 0.5 |
| settings-backup-toml.spec.ts | 9 | Backup exporta e reimporta configurações em TOML | ✅ expected | 15.4 |
| settings-full-audit.spec.ts | 5 | all registered settings panels render without Manual panel required | ✅ expected | 20.1 |
| settings-navigation-full.spec.ts | 69 | Deve navegar e validar cada seção do menu lateral e cada submenu @standard-controls | ✅ expected | 40.2 |
| settings.spec.ts | 4 | loads settings declarations and can persist a simple setting | ✅ expected | 5.4 |
| shutdown-persistence.spec.ts | 15 | graceful quit persists a newly added goal and shuts down without core errors | ❌ unexpected | 122.4 |
| skills.spec.ts | 41 | skills from a folder and from an MCP server are listed, offered to the model and loadable | ✅ expected | 21.0 |
| skin-boot.spec.ts | 8 | o avatar padrão monta e o modelo dele é servido | ✅ expected | 2.3 |
| smart-turn-settings.spec.ts | 41 | Smart Turn toggle is opt-in and persists voice.smartTurnEnabled | ❌ unexpected | 120.8 |
| stop-thinking.spec.ts | 10 | parar durante "pensando" cancela o turno travado e libera o próximo | ✅ expected | 40.8 |
| theme-gallery.spec.ts | 39 | cada tema pinta as Configurações reais com os tokens do tema | ✅ expected | 47.1 |
| tool-approval-junction.spec.ts | 4 | aprovação: tool de alto risco pedida pelo modelo pára no gate | ✅ expected | 1.9 |
| tool-loop-junction.spec.ts | 4 | laço de tools: o turno de chat chama, executa e conclui | ✅ expected | 1.9 |
| tool-permissions.spec.ts | 39 | an always-allowed launch target is not asked again and can be revoked on the Permissões screen | ✅ expected | 26.6 |
| tool-permissions.spec.ts | 92 | the third one-time approval of the same action offers to allow it always | ✅ expected | 24.5 |
| tools.spec.ts | 4 | tool catalog entries expose stable metadata | ✅ expected | 1.8 |
| ui-components-homologation.spec.ts | 37 | 1. Painel de Histórico de Chat — busca, contadores, cópia, limpeza com confirmação e fechar | ✅ expected | 13.3 |
| ui-components-homologation.spec.ts | 90 | 2. SpeechBubble & ThinkingHUD & HUD Sensors — renderização e controles interativos | ❌ unexpected | 27.3 |
| ui-components-homologation.spec.ts | 134 | 3. ChatComposer — Quick Actions preenchendo texto e atalhos de teclado | ✅ expected | 29.6 |
| ui-components-homologation.spec.ts | 168 | 4. CommandDock — botões de microfone, chat, roda neural e configurações | ✅ expected | 43.9 |
| ui-components-homologation.spec.ts | 205 | 5. Wizard Dedicado (1280x860) — abertura em janela própria e navegação | ❌ unexpected | 25.0 |
| ui-components-homologation.spec.ts | 239 | 6. Plugin View Window — renderização em janela dedicada | ✅ expected | 8.9 |
| update-announce.spec.ts | 21 | versão nova: Mika avisa, pergunta, e "Depois" não instala nada | ✅ expected | 12.9 |
| update-announce.spec.ts | 56 | versão nova: "pode atualizar" chama app_update e o backend tenta baixar | ✅ expected | 14.1 |
| user-journey-all-features.spec.ts | 119 | um boot, uma conversa, as 9 features do roster + núcleo, desligamento gracioso | ❌ unexpected | 74.3 |
| ux-audit.spec.ts | 45 | shell surfaces | ❌ unexpected | 41.4 |
| ux-audit.spec.ts | 95 | settings surfaces | ✅ expected | 21.4 |
| ux-audit.spec.ts | 132 | wizard surfaces | ❌ unexpected | 13.0 |
| vision-settings.spec.ts | 5 | vision settings panel renders all sections | ✅ expected | 9.0 |
| voice-settings.spec.ts | 33 | TTS settings panel renders and toggles work | ✅ expected | 18.2 |
| voice-settings.spec.ts | 73 | STT settings panel renders and options are visible | ✅ expected | 9.6 |
| voice-settings.spec.ts | 95 | ElevenLabs: a chave salva lista as vozes, toca a prévia e a escolhida vira a voz da Mika | ✅ expected | 14.6 |
| voice-waveform.spec.ts | 9 | o HUD mostra a onda sonora enquanto o microfone está ligado | ✅ expected | 7.4 |
| vrm-life.spec.ts | 55 | a cabeça segue o cursor para os dois lados | ✅ expected | 15.1 |
| vrm-life.spec.ts | 72 | pisca em repouso e não pisca por cima do sorriso | ❌ unexpected | 14.5 |
| vrm-life.spec.ts | 86 | molas se movem com a brisa e continuam finitas | ✅ expected | 9.7 |
| vrm-life.spec.ts | 97 | a boca sincroniza com volume e vogal sintéticos, e fecha quando o áudio para | ✅ expected | 10.6 |
| vrm-life.spec.ts | 121 | acabamento anime continua ligado na bateria e ao voltar para a tomada | ✅ expected | 16.7 |
| vrm-life.spec.ts | 132 | sobrevive a redimensionar sem vazar GPU | ✅ expected | 20.3 |
| vrm-life.spec.ts | 154 | carrega com acabamento anime e entra em movimento ocioso, sem erro no console | ✅ expected | 8.0 |
| vrm-life.spec.ts | 154 | carrega com acabamento anime e entra em movimento ocioso, sem erro no console | ✅ expected | 12.0 |
