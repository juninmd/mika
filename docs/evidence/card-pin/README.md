# Fixar um cartão na área de trabalho

Um clique no alfinete mantém o cartão na tela até você soltar: nem a barra de tempo, nem a chegada de cartões novos o apagam.

| Antes: barra correndo | Fixado | Depois de 3 cartões novos | Soltar |
|---|---|---|---|
| ![Antes](card-pin-1-before.png) | ![Fixado](card-pin-2-pinned.png) | ![Depois de novos cartões](card-pin-3-survives-new-cards.png) | ![Soltar](card-pin-4-after-unpin.png) |

O cartão `pin-demo` usa dados de teste do fixture de Ollama falso da suíte E2E (`apps/desktop/e2e/fixtures/widget-scenarios.ts`): nada vem de modelo real, rede ou do seu PC. Os cartões de semana de jogo, entrega e comparação de jogos também são inventados.

## Como reproduzir

```bash
pnpm build
pnpm --filter @mika/desktop build:e2e
xvfb-run -a dbus-run-session -- \
  pnpm --filter @mika/desktop exec playwright test -c e2e/playwright.config.ts \
  e2e/specs/card-pin.spec.ts --trace off --retries 0
```

Artefato de estado: `card-pin.json` (gerado por `writeArtifact`).
