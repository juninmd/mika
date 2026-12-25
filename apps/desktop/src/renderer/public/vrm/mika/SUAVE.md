# Mika Suave — skin candidata

Remodelagem da Mika Aurora em estilo anime: cabelo azul curto, de pontas viradas para fora e com
uma mecha solta entre os olhos (corte no estilo da Rukia, de Bleach), olhos um pouco maiores e sombreado cel.
É adulta, no padrão de idade da Aurora (regra do dono, ver `MEL.md`).
Selecione **Mika Suave (VRM)** na aba de skins; o padrão continua sendo a Mika Aurora (`mika.vrm`).

Como foi feita (`scripts/generators/generate-mika-suave-vrm.mjs`, determinístico):

- Deriva do `mika.vrm` aprovado — não da base imutável da Haru — porque a identidade a preservar é
  a Aurora (jaqueta arcade, acessórios). Meta e licença VRMC_vrm são preservados; ver
  `LICENSE-ASSETS.md`.
- Cabelo (`suave-hair.mjs`): cada mecha VRoid é encurtada pelo próprio eixo até o ombro, a franja
  lateral dá lugar a mechas repartidas procedurais, e os ossos das molas encolhem pela mesma função,
  com matrizes de bind refeitas. Molas mais rígidas e finas seguram o corte sobre os ombros.
- Rosto: íris, cílios e abertura da pele crescem juntos; o cílio fica à frente da pele, então o
  piscar não some. Morphs acompanham o warp (`delta' = warp(p+delta) − warp(p)`).
- Meia-calça (`suave-tights.mjs`) no lugar da meia escolar branca, na perna do próprio corpo.
- Presilha e fone (`vrm-fit.mjs`) assentam no cabelo novo e seguem a mecha em que estão.
- Texturas (`suave-textures.mjs`): cabelo azul quase chapado, anel de brilho de borda dura (matcap),
  íris com dois brilhos, blush compacto, tricô nas estampas.
- Materiais MToon com banda dura e `extras.mikaCel`, que dispensa o passe suave do runtime.

## Traje: Haikara

**Suave Haikara (VRM)**, na mesma aba, troca a jaqueta arcade por quimono marfim florido, hakama
vinho, obi dourado e laço discreto na nuca, com a hakama no comprimento adulto. As malhas `Outfit_Haikara_*`
moram escondidas neste mesmo `.vrm` e o look `haikara` (`vrm-look.ts`) as revela.

- Montagem e pesos em `suave-outfits.mjs`, formas em `suave-outfit-shapes.mjs`, estampas em
  `suave-outfit-textures.mjs`. Nenhuma arte externa.
- O caimento sai da roupa atual: os painéis repousam no mapa de altura da jaqueta e da camisa, e
  cada vértice herda os pesos do ponto vestido mais próximo.
- Na barra, a frente da saia segue coxa e joelho e as costas seguem as molas `TopsUpperLeg`, então
  a saia cobre as pernas quando ela senta. Um pouco de peso no quadril baixa o pano no colo, senão ele
  arma uma tenda que engole as mãos.

Regenerar: `node scripts/generators/generate-mika-suave-vrm.mjs`, na raiz do repositório. Depois,
`pnpm vrm:previews <browser> suave,haikara` atualiza os thumbnails e uma nova execução do gerador embute o da Suave.
