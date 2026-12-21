# QA ponta a ponta — 21/dez/2026

Base: `main` @ `e8bd6fb`. Ambiente: container Linux (4 cores, Xvfb sem gerenciador de janelas, swiftshader, sem GPU), binário E2E release (`build:e2e`), Rust 1.100.1, Node 26.15.

Roteiro: usar o app como usuário, feature por feature, pela suíte E2E inteira (152 testes) e por sondas Playwright nos pontos que falharam; corrigir o que era bug de produto, alinhar os specs que só estavam desatualizados e separar o que é limite do container.

## Resultado

| Etapa | Antes | Depois |
|---|---|---|
| `pnpm lint` | 0 erros, 1 aviso (`SpriteCanvas`) | 0 erros, 0 avisos |
| `pnpm typecheck` (tsc por workspace) | ✅ | ✅ |
| `pnpm gates` (40 gates + `cargo test --lib`) | ✅ | ✅ 3839 passam, 0 falham, 13 ignorados |
| Vitest (`test:unit`) | ✅ 2073 | ✅ + 7 casos novos (`sub-tab-icons`) |
| E2E completo | 127 ✅ · 19 ❌ · 6 ⏭️ (73 min) | as 19 reexecutadas: 15 ✅, 4 ❌ de ambiente (tabela abaixo) |
| E2E novo `llm-advanced-toggles` | falha no código antigo (`aria-checked` fica `false`) | ✅ |

## Bugs de produto corrigidos

| # | Onde o usuário vê | Causa | Prova | Print |
|---|---|---|---|---|
| 1 | Cognição › Núcleo LLM: **"Sugerir a próxima mensagem" não liga** e **"Aprender skills com correções" não desliga** de forma visível; cada clique grava o mesmo valor de novo | o painel montava o mapa `cfg` do cartão Avançado sem essas duas chaves; os interruptores liam `undefined` | `controls-audit` parava no switch 3; sonda: `false -> false`, `true -> true`. Spec novo `llm-advanced-toggles` falha antes e passa depois | `01-nucleo-llm-interruptores.png`, `llm-advanced-toggles.json` |
| 2 | HUD: **clicar no chip "Matrix · /matrix" não desliga o efeito** (B1 da validação de 11/dez) | o chip ficava abaixo do painel de telemetria do orbe; o foco/hover abria o painel e empurrava o chip 42 px entre `pointerdown` e `pointerup`, e o clique caía no painel | sonda: caixa do chip y=165 → 207 no `pointerdown`, `click` no `DIV` vizinho; `ui-components-homologation:90` verde | `02-chip-de-efeito.png` |
| 3 | Janela principal: **erro não tratado** quando o SO não tem inibidor de suspensão (Linux sem D-Bus de sistema/logind) | `useShellMic` fazia `void preventSleep(true)` sem `catch` | `controls-audit:545` (pageerror `system_bus_socket`) verde; agora vira `warn` no log | — |
| 4 | Menu de contexto da Mika **vaza ~6 px da borda direita** na janela de 400 px | o clamp media com `getBoundingClientRect` durante a animação `menu-pop` (scale 0,94) | `ux-audit:45` (405,9 > 400) verde | `03-menu-de-contexto.png` |
| 5 | Onboarding: quem **pula a etapa de IA termina em "Tudo pronto"** sem aviso de que a conversa não vai responder | o texto "Motor de IA: Configuração pendente" existia nos 10 idiomas, mas nada o renderizava desde `5cfdb58` | `homologation-extras:111` verde | `04-onboarding-ia-pendente.png` |
| 6 | Ferramentas › **Integrações é a única aba sem ícone** | faltava a entrada em `TAB_ICONS` | `sub-tab-icons.test.tsx` falha antes (`tab integrations`) e passa depois | `05-aba-integracoes-antes.png` → `05-aba-integracoes-depois.png` |
| 7 | (código) aviso do Biome em `SpriteCanvas` | flags de carga presas ao efeito do motor | `pnpm lint` sem avisos | — |

## Specs desatualizados alinhados (a UI estava certa)

| Spec | O que mudou na UI |
|---|---|
| homologation-capture-all, homologation-extras, homologation-full, ui-components-homologation, ux-audit | o selo "Onboarding da Mika" só aparece na etapa final; a 1ª etapa é "Escolha seu idioma" |
| memory-panel | o fato aparece também no mapa mental e na revisão semanal (com botões próprios); o passo armado do apagar agora é um botão "Apagar" ao lado de "Cancelar" |
| fullscreen | o cartão de modo de janela foi para Sistema › Resumo |
| smart-turn-settings, prompts-editor | `GlassCard` agora é `rounded-lg bg-surface-raise` |
| user-journey-all-features | o selo do módulo diz "Ligado" |
| homologation-api | 2 seletores de arquivo nativos (bloqueiam sem pessoa), 2 aberturas de pasta, 3 chamadas que exigem estado/modelo real e 9 comandos ACP entraram em `API_UNSAFE` com o motivo; 3 rotas ganharam argumento válido |

## Falhas que ficam (ambiente, não produto)

| Spec | Causa | Confiança |
|---|---|---|
| controls-audit:475 | agora audita as 30 abas e estoura os 15 min do teste no container (no baseline já estourava); as 270 respostas registradas antes do limite estão OK | alta (relatório parcial) |
| haru-vrm:41, vrm-life:72, puppet-ideas:76 | swiftshader a ~1 fps: o gesto não volta ao repouso, a piscada não acontece em 8 s, e os `pointermove` chegam espaçados > 600 ms, então o carinho por passada não acumula | média |
| user-journey-all-features:119 (passo `desktop window`) e homologation-extras:88 (screenshot) | Xvfb sem gerenciador de janelas (`_NET_CLIENT_LIST` vazio) e timeout de screenshot de página longa | média |

## Achados sem correção nesta PR (sugestões)

- **Agentes de código (ACP) sem cobertura E2E:** a tela usa comandos Tauri diretos (`acp_session_list` etc.) em vez do canal `mika_invoke`; o host E2E só roteia `mika_invoke`, então no E2E a tela mostra "comando Tauri sem suporte no host E2E". Sugestão: passar o ACP pelo canal tipado de `desktop-ipc.ts` (como as outras rotas) ou ensinar o host a encaminhar esses comandos.
- **Acessibilidade do apagar em dois passos:** depois de armado, o botão se chama só "Apagar" (antes era "Apagar: Apagar fato: …"); leitor de tela perde o contexto do item.
- **Tamanho de arquivo:** `TrucoBoard.tsx` (651 linhas), `truco-engine.ts` (448) e `acp-session-header.tsx` (310) passam do limite de 300 linhas.
- B4 e B5 da validação de 11/dez não se reproduzem mais (rádios de provedor quebrando palavra; nome falso no resumo do dia era do LLM falso do E2E).

## Como reproduzir

```
RUSTUP_TOOLCHAIN=1.100.1 pnpm --filter @mika/desktop build:e2e
cd apps/desktop && CI= MIKA_E2E_CHROMIUM=/opt/pw-browsers/chromium xvfb-run -a -s "-screen 0 1920x1080x24" dbus-run-session -- \
  pnpm exec playwright test -c e2e/playwright.config.ts --trace off e2e/specs/<spec>.spec.ts
```
`opportunity-settings` precisa de `xdotool` instalado. A suíte apaga `e2e/screenshots/` ao começar.
