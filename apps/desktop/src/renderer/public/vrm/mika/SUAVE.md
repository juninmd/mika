# Mika Suave — skin candidata

Remodelagem da Mika Aurora em estilo anime: cabelo azul curto, de pontas viradas para fora e com
uma mecha solta entre os olhos (corte no estilo da Rukia, de Bleach), olhos maiores e sombreado cel.
Selecione **Mika Suave (VRM)** na aba de skins; o padrão continua sendo a Mika Aurora (`mika.vrm`).

Como foi feita (`scripts/generators/generate-mika-suave-vrm.mjs`, determinístico):

- Deriva do `mika.vrm` aprovado — não da base imutável da Haru — porque a identidade a preservar é
  a Aurora (jaqueta arcade, acessórios, meias). Meta e licença VRMC_vrm são preservados; ver
  `LICENSE-ASSETS.md`.
- Cabelo (`suave-hair.mjs`): cada mecha VRoid é encurtada pelo próprio eixo até o ombro, a franja
  lateral dá lugar a mechas repartidas procedurais, e os ossos das molas encolhem pela mesma função,
  com matrizes de bind refeitas. Molas mais rígidas e finas seguram o corte sobre os ombros.
- Rosto: íris, cílios e abertura da pele crescem juntos; o cílio fica à frente da pele, então o
  piscar não some. Morphs acompanham o warp (`delta' = warp(p+delta) − warp(p)`).
- Texturas (`suave-textures.mjs`): cabelo azul quase chapado, anel de brilho de borda dura (matcap),
  íris com dois brilhos, blush compacto, tricô nas estampas.
- Materiais MToon com banda dura e `extras.mikaCel`, que dispensa o passe suave do runtime.

Regenerar: `node scripts/generators/generate-mika-suave-vrm.mjs`, na raiz do repositório. Depois,
`pnpm vrm:previews <browser> suave` atualiza o thumbnail e uma nova execução do gerador o embute.
