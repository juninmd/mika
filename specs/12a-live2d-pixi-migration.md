# 12a — Live2D em pixi.js v8 (migrado em 2026-12-23)

Apêndice de [12-avatar-render.md](./12-avatar-render.md). `pixi-live2d-display@0.4.0` não publicava desde
2022-09-04 e prendia o app ao `pixi.js` 6. O backend agora é `untitled-pixi-live2d-engine` (MIT, Cubism 3 a
5, peer `pixi.js ^8.13`), pela entrada `/cubism`. O Cubism Core do repositório não mudou.

**MUST** — o modelo passa por `acceptParameterNames` (`live2d-parameter-ids.ts`) antes de chegar ao animador.

> **Por quê:** o framework do Cubism 5 procura o parâmetro pelo _handle_ do id, não pelo nome. Com o nome
> puro, `setParameterValueById('ParamAngleX', v)` grava num parâmetro virtual: nenhum erro, nenhum teste de
> unidade vermelho, e a Mika fica parada (cabeça, piscada, boca, corpo). O spike de 2026-09-26 leu os tipos
> e deu a API por idêntica; não era.

**MUST** — `Live2DModel.from` recebe `autoUpdate: false`.

> **Por quê:** o ticker do palco já chama `model.update`. O automático da biblioteca soma o mesmo tempo de
> novo e as motions tocam em velocidade dobrada, inclusive com o ticker do palco pausado.

**MUST** — as texturas carregam por `<img>` (`preferCreateImageBitmap: false`), não pelo worker do Pixi.

> **Por quê:** o worker roda num `blob:` e busca a textura de lá; o esquema `mika-live2d` só é garantido na
> página.

**MUST** — `pixi.js/unsafe-eval` é importado antes do palco (`apps/desktop/src/renderer/src/lib/pixi-unsafe-eval.ts`).

> **Por quê:** a CSP de produção é `script-src 'self'`. O pacote separado `@pixi/unsafe-eval` parou no v7; no
> v8 o substituto vem dentro do próprio `pixi.js`. A CSP não foi afrouxada.

O `Application` do v8 inicia de forma assíncrona: `mountLive2DStage` devolve a limpeza na hora e desfaz o
palco mesmo que o desmonte chegue no meio do `init`. O renderer é `webgl`; o caminho WebGPU da biblioteca
ainda é experimental.

## Prova

`e2e/specs/live2d-avatar.spec.ts`, com um modelo do usuário (nenhum vem no repositório):

```sh
MIKA_E2E_LIVE2D_DIR=/pasta/do/modelo pnpm exec playwright test -c e2e/playwright.config.ts e2e/specs/live2d-avatar.spec.ts
```

Ele roda no binário real, falha com qualquer erro de CSP/WebGL no console, vira a cabeça e abre a boca por
parâmetro medindo os pixels que mudam, e troca de skin e volta (textura em cache destruída reapareceria aqui).
