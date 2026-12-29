# Próxima pergunta em um clique (`next-prompt-chip`)

A sugestão de próxima mensagem já era calculada pelo backend (`llm.suggestNextPrompt`) e emitida em
`mika:event:chat:prompt-suggestion`, mas só aparecia como placeholder fantasma no campo de chat.
Agora ela vira um chip clicável acima do compositor, com botão `Perguntar` e botão `Ignorar sugestão`.

| Antes: texto fantasma | Depois: chip com botão | Enviado com um clique |
|---|---|---|
| ![Antes](next-prompt-chip-before.png) | ![Depois](next-prompt-chip-after.png) | ![Enviado](next-prompt-chip-sent.png) |

Os prints são do E2E no Linux, com o fake Ollama da suíte (`llm.setReply`) devolvendo a sugestão
determinística `E no modo difícil?`; o backend real valida e emite o evento, e o clique usa o mesmo
caminho de `sendMessage` de uma mensagem digitada.

## Reprodução

```bash
export EVIDENCE_PHASE=after
xvfb-run -a dbus-run-session -- \
  pnpm --filter @mika/desktop exec playwright test -c e2e/playwright.config.ts \
  e2e/specs/next-prompt-chip.spec.ts --trace off --retries 0
```

Artefatos gerados em `apps/desktop/e2e/screenshots/` (`next-prompt-chip-after.png`,
`next-prompt-chip-sent.png`, `next-prompt-chip.json`). O estado do Before foi capturado na `main`
sem o patch com `EVIDENCE_PHASE=before`.
