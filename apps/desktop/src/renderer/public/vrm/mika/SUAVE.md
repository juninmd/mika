# Mika Suave — skin candidata

Remodelagem da Mika Aurora em direção à key art 3D (bochechas redondas, queixo suave, olhos
grandes, cabelo glossy preto→azul com fluxo lateral, tricô com volume), para comparar lado a lado
antes de qualquer troca do modelo padrão. Selecione **Mika Suave (VRM)** na aba de skins; o padrão
continua sendo a Mika Aurora (`mika.vrm`).

Como foi feita (`scripts/generators/generate-mika-suave-vrm.mjs`, determinístico):

- Deriva do `mika.vrm` aprovado — não da base imutável da Haru — porque a identidade a preservar é
  a Aurora (jaqueta arcade, acessórios, meias). Meta e licença VRMC_vrm são preservados; ver
  `LICENSE-ASSETS.md`.
- Warp em espaço de bind (esqueleto intacto): bochechas, mandíbula/queixo, olhos +15%, cabeça com
  mais presença, cabelo com volume e pontas abertas para os lados, mangas infladas, dobras na saia.
  Morphs acompanham o warp (`delta' = warp(p+delta) − warp(p)`), então as 18 expressões e as vogais
  continuam deformando certo.
- Subdivisão curva em rosto, boca e cabelo: ~210 mil triângulos (Aurora: ~138 mil) e arquivo menor
  que o da Aurora (~13,8 MB contra ~15,1 MB), graças à compactação e à recodificação das texturas.
- Texturas repintadas: cabelo 1024×2048 com mechas e faixa de brilho, rosto 2048² com blush em
  gradiente, íris 2048×1024 com raios e anel de luz, trama de tricô sobre as estampas.
- Materiais MToon suaves embutidos (mesmos valores do passe de runtime), para a candidata já nascer
  macia em qualquer viewer VRM.

Regenerar: `node scripts/generators/generate-mika-suave-vrm.mjs`, na raiz do repositório. Depois,
`pnpm vrm:previews <browser> suave` atualiza o thumbnail e uma nova execução do gerador o embute.
