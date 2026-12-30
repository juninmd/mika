# E2E (Playwright)

Dirige o **binário release do Tauri** (WebView2) por CDP. Regras de AGENTS.md §1/§5 valem aqui; este
arquivo registra só o que é específico da suíte.

## Windows, Linux e macOS

Windows (WebView2) expõe CDP: o fixture (`fixtures/tauri-app.ts`) sobe `mika-desktop.exe` com
`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=…` e conecta o Playwright por
`connectOverCDP`. WebKitGTK (Linux) e WKWebView (macOS) **não** expõem CDP, então ali o fixture usa o
**host HTTP do E2E** (`fixtures/e2e-host.ts` ↔ `src-tauri/src/e2e_host.rs`, só na feature `e2e`):

- o binário serve o bundle embarcado e o IPC em `127.0.0.1:<porta>` (`MIKA_E2E_HOST_PORT`, com
  `MIKA_E2E_HOST_TOKEN` obrigatório em toda rota `/__e2e/*`);
- o Playwright abre um **Chromium** por janela que o backend criou e injeta um shim de
  `window.__TAURI_INTERNALS__` que leva `invoke`/`listen` — as únicas duas funções do Tauri que o
  renderer usa — ao backend Rust **real** (`bridge::dispatch`, o mesmo corpo de `mika_invoke`);
- as janelas nativas continuam existindo, mas em `about:blank`: só a página do Chromium roda a UI.

As specs são as mesmas nos três sistemas (`app.firstWindow()` devolve uma `Page` real). `MIKA_E2E_HOST=1`
força o host também no Windows. Em Linux precisa de display e de um barramento D-Bus de sessão:
`xvfb-run -a dbus-run-session -- pnpm test`. Limites do host: o esquema `mika-live2d:` (modelos
importados) não existe no Chromium; o host os serve em `/__e2e/live2d/`.

`free-stage-windows.spec.ts` olha a janela de verdade no Windows, de fora dela: pixels da tela, mouse do sistema e a
posição da janela (`fixtures/windows-desktop.ts`); no host HTTP ele é pulado. Num processo elevado, como no CI, o
WebView2 ignora `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`: a porta vem da política
`HKLM\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments` e de `MIKA_E2E_CDP_PORT` com o mesmo número.

`computer-control.spec.ts` controla a área de trabalho de verdade (calculadora, navegador e volume). No Linux,
rode-o dentro de uma: `dbus-run-session -- .github/scripts/linux-desktop.sh pnpm --filter @mika/desktop exec
playwright test -c e2e/playwright.config.ts e2e/specs/computer-control.spec.ts`. No Windows e no macOS ele
usa a sua sessão: abre janelas e mexe no volume. `now-playing.spec.ts` e `song-dance.spec.ts` tocam som num navegador (Chrome no Windows) e,
no macOS, no app Música, numa playlist que ele apaga no fim.

Atalhos globais e o seletor de arquivos do sistema ficam fora do alcance do Playwright: os specs que passam por eles
(`global-shortcuts`, `speech-mute-hud`, `opportunity-settings`, `topic-notes`) usam `xdotool`, que precisa estar instalado.

### Estado da suíte no host (medido em Linux/xvfb)

Rodada completa no host (2026-11-15): **100 de 118 specs passam, 3 pulados** (`MIKA_E2E_CHROMIUM=/opt/pw-browsers/chromium` no contêiner da nuvem). O que sobra não é do host — a CI
(`ci.yml`, job `e2e`) roda só `@smoke` até isto ser resolvido:

| Spec | Causa |
|---|---|
| `memory-reaction` (2 casos) | `real_person` não entra mais sozinho no catálogo (`vision::watcher::may_auto_catalog`); os specs ainda emitem `real_person`/`medium` |
| `user-journey-all-features` | espera resposta do assistente por 60 s no ambiente lento do contêiner |
| `controls-audit` | `keepawake` pede o barramento de sistema do D-Bus (ausente em contêiner); orçamento de 900 s |
| `mel-vrm`, `vrm-life` (3) | animação em tempo real: com GL por software (`swiftshader`) o quadro não anda no ritmo esperado |
| `settings-navigation-full`, `homologation-full` (2), `homologation-extras` (1), `ux-audit` (settings, wizard) | percorrer todas as abas de Configurações com GL por software estoura o timeout (240 s ainda não basta no contêiner de 4 núcleos) |
| `ux-audit` (shell) | menu de contexto medido 6 px além da viewport de 400 px (a janela real é mais larga que a viewport do Playwright) |
| `avatar-background-modes` | `transparent` precisa de compositor; o Xvfb não tem, então a borda sai opaca |

## Como rodar

```bash
pnpm --filter @mika/desktop build:e2e   # tauri build --no-bundle --features e2e, sem LTO; NUNCA `cargo build --release` cru
pnpm test                                                  # ou: playwright test -c e2e/playwright.config.ts e2e/specs/<spec>.spec.ts
```

A feature `e2e` compila os ganchos de teste (`mika:e2e-hook`, override da Wikipédia): o binário
distribuído não os tem, e este não deve ser distribuído. O binário é procurado em `<raiz>/target/e2e/release/mika-desktop[.exe]` (alvo próprio, sem LTO: `scripts/dev/build-e2e.mts`; o release de verdade levava ~15 min por mudança), ou em
`$CARGO_TARGET_DIR/release/` se a variável estiver definida — resolvido em um só lugar,
`apps/desktop/e2e/fixtures/app-binary.ts`.

## Artefatos

Todo spec termina com um artefato verificável em `apps/desktop/e2e/screenshots/` (recriada a cada run por
`global-setup.ts`): PNG (`page.screenshot`, `artifactPath()`) e/ou JSON com o estado que o spec
afirmou (`writeArtifact()` em `apps/desktop/e2e/fixtures/artifact.ts`). Abra os PNGs: gate verde não prova tela.

## Esperas

Sem `waitForTimeout` para "deixar assentar": use `expect.poll`/`toBeVisible`, ou `waitForUiIdle`
(`apps/desktop/e2e/fixtures/settled.ts`) antes de um print. Os poucos tempos que restam (`mel-vrm`, `vrm-life`)
são relógio de coreografia do avatar, sem API que diga "o gesto chegou ao pico".

## Perfil e `legal`

Os fixtures gravam `config.json` com `legal: legalAccepted()` (`apps/desktop/e2e/fixtures/legal-accepted.ts`): sem o
aceite da versão atual de EULA/PRIVACY o `LegalGate` cobre a UI inteira. `MIKA_HOMOLOG_FRESH=1`
(homologação) pula esse seed de propósito — é o primeiro boot real, com o diálogo.
