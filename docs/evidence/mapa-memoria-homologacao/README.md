# Homologação do mapa mental da memória (PR #201)

Rodado no app Tauri real (`build:e2e`, binário de release com WebView), não em harness: memórias semeadas pelas ferramentas de produção (`memory_console`, `person_catalog`) e um turno de chat real contra o LLM de teste.

- `apps/desktop/e2e/specs/memory-map.spec.ts` (novo): estado vazio, mapa alimentado pelo armazenamento, abrir/fechar ramo e pessoa, detalhe do fato, zoom (botões e roda), arrastar, centralizar, editar e apagar fato refletindo no mapa, e 30 fatos + 26 pessoas com o teto de 24 por ramo ("Mostrando 24 de 30").
- `memory-review.spec.ts`: o mapa passou a casar `getByText` junto com a lista (violação de modo estrito). Seletor escopado em `p`.
- Prints: `memory-map-empty|initial|person-open|after-edit|many.png`; GIF: `mapa-mental-app-real.gif`; estado assertado: `memory-map*.json`.
