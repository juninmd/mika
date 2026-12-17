# Validação das features do Mika — 11/dez/2026

Base: `main` @ `ac8c045`. Ambiente: container Linux (4 cores, Xvfb, sem GPU, sem rede para HuggingFace), binário E2E release (`build:e2e`), Rust 1.100.1, Node 26.15.
Escopo: validar e reportar. Nenhum comportamento do app foi alterado.

## Resumo

| Etapa | Resultado | Prova |
|---|---|---|
| `pnpm lint` | ✅ 0 erros, 1 aviso (tipo `addNotification` em linha longa) | `logs/lint.txt` |
| `pnpm typecheck` | ✅ 4/4 workspaces | `logs/typecheck.txt` |
| `pnpm build` | ✅ | — |
| `pnpm gates` (40 gates + `cargo test --lib`) | ✅ 3605 testes Rust passam, 0 falham, 13 ignorados | `logs/gates.txt` |
| E2E completo (131 testes, 1,4 h) | ✅ 105 passam · ❌ 20 falham · ⏭️ 6 pulados | `logs/e2e-completo.md` |
| Recaptura de 33 specs para prints | ✅ 39 passam, 1 pulado | `prints/` |
| Vitest (`test:unit`) | não rodado (regra do projeto: só os arquivos tocados; nada foi tocado) | — |

**Conclusão:** nenhum defeito funcional confirmado nas features centrais (chat, voz, memória, papéis de LLM, permissões, skills, dock, atualização, temas, backup). As 20 falhas se dividem em: spec desatualizado depois do commit `5cfdb58` (7/dez, "reduz a interface ao essencial"), limites do container (dbus, swiftshader) e **4 casos sem causa isolada** que merecem atenção (tabela de bugs abaixo).

## Features validadas (com evidência)

| Feature | Spec(s) | Resultado | Evidência |
|---|---|---|---|
| Boot, saúde do runtime, janela de Configurações | boot | ✅ | `prints/boot-health.json`, `boot-settings-window.png` |
| Personagem (identidade, comportamento) | character-settings | ✅ | `character-behavior-flow.png` |
| Chat e histórico | chat, stop-thinking | ✅ | `chat-history-api.json`, `stop-thinking-before.png` → `stop-thinking-after.png` |
| Idioma da resposta | reply-language | ✅ | `reply-language-toggle.png` |
| Menu de contexto | context-menu | ✅ | `context-menu-open.png` |
| Dock na borda | edge-dock-menu | ✅ | `edge-dock-on.png`, `edge-dock-menu.png` |
| Avatar: 3 modos de fundo × repouso/falando/pensando/composer | avatar-background-modes | ✅ | `avatar-bg-*.png` (12 prints) |
| Resumo do dia (cartão e modo passageiro) | daily-summary | ✅ (ver B5) | `daily-summary-card.png`, `daily-summary-passenger.png` |
| Memória de longo prazo (extrai, grava, volta no prompt) | long-term-memory | ✅ | `long-term-memory.json` |
| Revisão de memória semanal | memory-review | ✅ | `memory-review.png` |
| Transparência de memória (privacidade) | privacy-settings | ✅ | `privacy-memory-card.png` |
| Humor e afinidade | mood-settings | ✅ | `mood-settings.png` |
| Catálogo de pessoas | person-catalog-settings | ✅ | `person-catalog-settings.png` |
| Papéis de LLM (fundo, subagente, reserva) e custo por papel | llm-roles | ✅ (ver B6) | `llm-roles-card.png`, `llm-usage-by-role.png` |
| Provedores na nuvem (Gemini, OpenRouter) sem tocar a rede | cloud-providers-mock | ✅ | `cloud-mock-google.png`, `cloud-mock-openrouter.png` |
| Créditos/cota por provedor (LLM, STT, TTS) | provider-billing | ✅ | `provider-billing-*.png` |
| Telas de modelo (Visão, Decisão, TTS ativos) | model-screens | ✅ | `vision-active-model.png`, `decision-openrouter-active-model.png`, `tts-active-voice*.png` |
| Visão: configuração, pré-filtro de decisão | vision-settings, decision-model | ✅ | `vision-settings.png`, `decision-model-card.png`, `decision-model-calm.json` |
| Voz: TTS, ElevenLabs, STT | voice-settings | ✅ | `voice-settings-*.png`, `tts-elevenlabs-picker.png` |
| Onda sonora do microfone | voice-waveform | ✅ | `voice-waveform-hearing.png` |
| Reação a mídia em foco (opt-in) | media-reactions | ✅ | `media-reaction-dock-card.png` |
| Co-piloto de jogo | game-copilot | ✅ | `game-copilot-toggle.png`, `game-copilot.json` |
| Loop de tools e aprovação de alto risco | tool-loop-junction, tool-approval-junction | ✅ | `tool-loop-junction.json`, `tool-approval-junction.json` |
| Permissões de tools (sempre permitir, revogar) | tool-permissions | ✅ | `tool-permissions-*.png` |
| Skills locais e de servidor MCP | skills | ✅ | `skills-settings.png`, `skills.json` |
| Aviso e fluxo de atualização (inclui "Depois" sem instalar) | update-announce, auto-update-settings | ✅ | `update-announce-prompt.png`, `auto-update-settings.png` |
| Backup TOML (exportar e reimportar) | settings-backup-toml | ✅ | `backup-toml-panel.png`, `backup-toml-imported.png` |
| Temas em todas as abas (aurora, grafite, claro…) | theme-gallery | ✅ | `prints/themes/` |
| Onboarding, primeira etapa | (prévia estática, sem bridge) | ✅ renderiza | `onboarding-primeira-tela.png` (a faixa vermelha é só da prévia sem backend) |

Passaram no E2E completo, sem print recapturado: match_effect, plugin-init, tools, security (renderer sem Node), prompts, memory-reaction (15 de 17), settings, settings-full-audit, skin-boot, render-sharpness, live-transcript, parakeet-stt, homologation-chat-full, homologation-interactive, homologation-tools-live, homologation-remaining-surfaces, ui-components (4 de 6), dock-keyboard-reveal. Lista completa em `logs/e2e-completo.md`.
Não há GIF: os specs gravam estados (PNG/JSON), não movimento. O GIF de movimento já versionado em `docs/evidence/parakeet-stt/` e `phonon-tts/` continua válido.

## As 20 falhas, classificadas

Comparação com o baseline de 17/nov: controls-audit (2), haru-vrm, homologation-api, memory-reaction (2), prompts-editor, user-journey e ux-audit:45 já falhavam em main. São novas, ou mudaram de causa, as falhas de wizard, memory-panel, smart-turn, fullscreen, shutdown-persistence, ui-components e vrm-life.

| # | Spec | Causa | Tipo | Confiança |
|---|---|---|---|---|
| 1-5 | homologation-capture-all:56, homologation-extras:111, homologation-full:126, ui-components:205, ux-audit:132 | procuram o selo "Onboarding da Mika" na 1ª etapa; o commit `5cfdb58` deixou o selo só na etapa final (`DoneStep`). A tela renderiza normalmente (print acima) | spec desatualizado | alta (código + print) |
| 6 | memory-panel:27 | `getByText('gosta de café expresso')` agora casa 2 elementos (lista + cartão de revisão `memory-review`), violação de modo estrito | spec desatualizado | alta (mensagem do Playwright) |
| 7 | smart-turn-settings:41 | o toggle liga e persiste (`voice.smartTurnEnabled=true` conferido); trava no seletor `ancestor::div[contains(@class,"bg-glass")]` do cartão, que sumiu | spec desatualizado | alta (log `pw:api`) |
| 8 | fullscreen:22 | não acha `switch /Tela cheia/i` na tela de Configurações; o rótulo existe no i18n e em `WindowModeCard`, então o switch mudou de lugar na reorganização | spec desatualizado (provável) | média |
| 9 | prompts-editor:34 | espera classe `col-span-full` no editor; layout mudou | spec desatualizado (provável) | média |
| 10 | user-journey-all-features:119 | espera o texto "Ativo" em cartões de feature | spec desatualizado (provável) | média |
| 11 | memory-reaction:260 | espera "Em standby/Observando" no Live Monitor; o HUD reduzido deixou sensores só no hover | spec desatualizado (provável) | média |
| 12 | ux-audit:45 | limite de altura 400 px, medido 405,9 px | regressão de layout leve ou limite apertado | média |
| 13 | controls-audit:545 | `pageerror: system bus ... dbus ... No such file` | ambiente (baseline) | alta |
| 14 | controls-audit:475 | estoura os 15 min de timeout (mesmo ambiente) | ambiente (baseline) | média |
| 15 | haru-vrm:41 | ação "cheer" não volta ao repouso no swiftshader (≈1 fps) | ambiente/baseline | média |
| 16 | vrm-life:72 | "nenhuma piscada em 8 s", render por software | ambiente (provável) | média |
| 17 | memory-reaction:509 | texto "Um meme super engraçado…" não aparece no Live Monitor | mesmo caso do nº 11 (provável) | baixa |
| 18 | ui-components:90 | clicar no chip "efeito ativo" não o remove (`count` fica 1) | **possível bug** (ver B1) | baixa |
| 19 | shutdown-persistence:15 | trava depois de gravar a meta, antes de o app fechar no `quit` (timeout de 2 min, determinístico em 2 execuções) | **a investigar** (ver B2) | baixa |
| 20 | homologation-api:12 | timeout de 2 min; no baseline falhava com outro erro (`setMiniMode`) | **a investigar** (ver B3) | baixa |

## Bugs e achados

| ID | Severidade | Achado | Evidência | Sugestão |
|---|---|---|---|---|
| B1 | média | Chip de efeito ativo (`ActiveEffectChip`) não desliga o efeito ao clicar no teste; o código chama `applyMatchEffect({mode:'toggle'})`, então pode ser corrida com o evento do backend. Botão que "não responde" fere a regra de zero botões mortos | `logs/e2e-completo.md` linha de ui-components:90 | reproduzir com `match_effect` + clique e inspecionar a store |
| B2 | média | `quit` pelo hook E2E não fecha o processo em 2 min no container (a meta foi gravada, ver trecho do spec). Pode ser só Xvfb sem WM; pode ser shutdown travado | rodada isolada reproduz | testar em Windows/macOS ou com WM; olhar `RunEvent::ExitRequested` |
| B3 | baixa | `homologation-api` (toda API exposta responde) estoura o tempo; não sabemos qual chamada trava | idem | logar a chamada corrente, dar timeout por chamada |
| B4 | baixa | Botões de rádio de provedor quebram palavras no meio ("OpenRou ter", "Compati ble") em Configurações > Cognição > Modelos por papel | `prints/llm-roles-card.png` | `min-w-0`/`break-normal` ou grade de 2 colunas em largura estreita |
| B5 | baixa | No cartão de resumo do dia aparece a mensagem "peguei o nome Bond With The User Current e Established In This Conversation", um falso positivo da extração de nome (com LLM falso do E2E) e 3 cartões repetidos | `prints/daily-summary-card.png` | conferir com LLM real; filtrar nomes com mais de 3 palavras |
| B6 | processo | Os specs não foram atualizados no commit `5cfdb58` e a suíte E2E só roda a pedido, então 12 specs ficaram vermelhos sem alarme | — | atualizar os 12 specs numa PR própria; considerar rodar um subconjunto E2E no CI |

## Não verificável aqui

- Windows e macOS (captura de tela, atalhos, dbus): só o CI de release ou o PC do usuário.
- LLM, STT e TTS reais (modelos locais e nuvem): os specs usam LLM falso; specs que dependem de modelo baixado não puderam rodar com modelo real (sem acesso ao HuggingFace no container).
- Desempenho de GPU (bloom do avatar): swiftshader não mede.
- Android (`apps/mobile`): fora do escopo.
- Pulados (6): ver `logs/e2e-completo.md`; os motivos não foram investigados.

## Como reproduzir

```
RUSTUP_TOOLCHAIN=1.100.1 pnpm --filter @mika/desktop build:e2e
cd apps/desktop && CI= MIKA_E2E_CHROMIUM=/opt/pw-browsers/chromium xvfb-run -a dbus-run-session -- \
  pnpm exec playwright test -c e2e/playwright.config.ts --trace off e2e/specs/<spec>.spec.ts
```
A suíte apaga `e2e/screenshots/` ao começar: copie os prints antes de rodar de novo.
