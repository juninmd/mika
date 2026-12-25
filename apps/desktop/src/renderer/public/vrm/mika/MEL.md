# Mika Mel (ex-Haru) — VRM 7

Variante 3D adulta, de cabelo mel em rabo baixo ondulado e olhos âmbar. Até 24/12/2026 chamava-se Haru
(`haru.vrm`) e vestia um uniforme de blazer e saia lápis. As peças e os módulos do gerador mantêm o
prefixo interno `Haru_`/`haru-`.

**Regra do dono (24/12/2026):** a Mika é adulta em toda skin, no padrão de idade da Mika Aurora: adulta e
fofa, nunca infantil. `adult-proportions.test.ts` compara cabeça e ombros de cada skin com os da Aurora.
Rabo duplo, saia curta de boneca, meia caída e cabeça grande já leram como criança e saíram por isso.

Roupa: cardigã de tricô longo, usado aberto (`haru-cardigan.mjs`), blusa marfim com laço fino
(`haru-dress.mjs`), babadinhos e botões, saia midi vinho (`haru-skirt.mjs`) com flores bordadas, babado,
renda e laços (`haru-skirt-trim.mjs`), meia-calça (`haru-legwear.mjs`) e sapato de
salto (`haru-shoes.mjs`). O traje **Maid** usa o mesmo corpo, a mesma meia-calça e a mesma blusa,
tingida, com mangas e saia próprias.

Corpo (`haru-proportions.mjs`, `haru-anatomy.mjs`, `haru-garments.mjs`): cerca de 6,6 cabeças de altura
(a Aurora tem 6,1), ombros suaves, coluna em S e coxas que convergem para o joelho. O esqueleto
acompanha cada mudança. Sob a saia, um forro escuro fecha a vista e a meia-calça vai até a coxa.

Direção de arte (revisão de 15/09/2026, substitui a "HD" de 14/09, que usava PBR e ACES e deixava a
figura com aspecto de boneco de plástico):

- Todo material visível é MToon cel (sombra dura, `shadingToony` 0,93) com contorno bordô em
  coordenadas de mundo. `mel-asset.test.ts` falha se alguma peça voltar a ser PBR sem traço.
- Rosto, íris e cabelo partem das pinturas VRoid originais, recoloridas pela luminância
  (`recolorPng`): pupila, reflexos e gradientes sobrevivem. O rosto fica quase sempre iluminado.
- O penteado dobra as mechas longas da base até o rosto e a nuca, preservando as pontas afiladas.
- Estúdio de luz próprio, sem tone mapping; as outras skins mantêm a iluminação padrão.
- Densidade: ~465 mil triângulos (base: 36 mil). Corpo em dois níveis de tesselação curva;
  rosto e boca em um nível, com as 57 expressões interpoladas e regravadas como morphs esparsos.
- O gerador compacta o binário no fim (`haru-compact.mjs`): só vai ao arquivo o que o glTF referencia.

Física (`haru-springs.mjs`): 20 cadeias na saia, 1 no rabo, 2 nas mechas laterais, 3 na franja e 2 no
laço, com colisores de cabeça, tronco, ombros, costas, coxas, colo, joelhos e canelas. Cada cadeia fica mais
solta em direção à ponta. Cada cadeia da saia pende de um osso na
cintura que gira com as coxas à sua frente (`VRMC_node_constraint`): ao sentar, o tecido sobe com o colo e
cai solto dos joelhos. Presa direto aos ossos da perna, ela girava junto como uma casca. O rabo tem
colisores próprios do tamanho do cardigã. `mel-clothes-physics.test.ts` roda poses reais e reprova perna
fora da saia ou cabelo dentro da roupa. É movimento secundário por ossos, não simulação de tecido.

Regenerar: `node scripts/generators/generate-mika-mel-vrm.mjs`, na raiz do repositório.
O gerador preserva a base `mika.vrm` e os créditos/licença embutidos e escreve `mika-mel.vrm`.

Selecione **Mika Mel (VRM)** na aba de skins. Configurações antigas com `haru.vrm` ou
`mika.vrm#look=haru` também carregam esta variante. As demais skins continuam usando a base.

O catálogo do VRM oferece 12 coreografias: `wave`, `shrug`, `cheer`, `shy`, `thinking`, `laugh`,
`bow`, `stretch`, `presenting`, `peace`, `heart` e `victory`. Cabeça, tronco, punhos e dedos participam
dos gestos; a preparação, a pausa da pose e o retorno têm curvas próprias. Interromper um gesto
inicia uma transição de 240 ms a partir da pose atual. Negação e piscadela continuam disponíveis.
São coreografias do adaptador Mika, não clips VRMA exportados no arquivo. O movimento secundário
do cabelo, da saia e do laço faz parte do VRM e pode ser interpretado por outros leitores compatíveis.

Vida em runtime (16/09/2026). Vale para qualquer VRM VRoid, não só para a Haru:

- Cabeça e pescoço acompanham o cursor, com 55% do ângulo e limites de 40°, 10° para cima e 22°
  para baixo (`vrm-gaze.ts`). O olho faz sacadas curtas em volta do alvo e chega ao giro máximo com
  25° de olhar, em vez de 90°.
- A piscada pausa enquanto happy ou relaxed já fecham os olhos, e às vezes é dupla (`vrm-blink.ts`).
- Os visemas abrem rápido e fecham devagar (`vrm-mouth.ts`). O som da fala sai 50 ms depois do
  analisador, para a boca não chegar atrasada.
- Uma brisa entra na gravidade das molas, na ordem de grandeza da gravidade autoral (`vrm-wind.ts`).
- Íris e brilho nunca recebem sombra. O rosto só sombreia na borda (`shadingShift` ≥ 0,5). A sombra
  da pele tende ao coral. O contorno engrossa na silhueta (`vrm-materials.ts`).
- Um passe de tela aplica nitidez limitada, brilho difuso só nas partes claras, tons divididos e
  saturação, preservando o alfa. Fica ligado apenas na qualidade `full` (`vrm-postfx.ts`).

Técnicas estudadas no [AnimeVRM](https://github.com/uemegu/AnimeVRM), que não tem licença:
nenhum código ou asset foi copiado.

Conferência isolada, sem iniciar o app: `pnpm -s exec tsx scripts/generators/render-mel-preview.mts`.
Para apenas produzir imagens, sem as verificações do estúdio, acrescente `--art-only`;
essa modalidade escreve em `.homologation/mel-art/`, fora das pastas que a suíte E2E limpa.
Acrescente `--video` para registrar os gestos em WebM, ou `--thumbnail` para atualizar a miniatura;
após atualizar a miniatura, rode novamente o gerador para embuti-la no VRM. As capturas e o relatório
ficam em `apps/desktop/e2e/screenshots/mel-studio/`. Requer o Chromium do Playwright instalado.
Os testes `mel-asset.test.ts` e `vrm-body-rig.test.ts` verificam o arquivo distribuído e as curvas.
O E2E do app permanece em `apps/desktop/e2e/specs/mel-vrm.spec.ts`; a renderização isolada não o substitui.

Referências consultadas em 13/09/2026, aplicadas como princípios e sem copiar assets:

- [AnimSchool — Acting Through Anticipation, 19/07/2024](https://blog.animschool.edu/2024/07/19/acting-through-anticipation/): preparação e intenção antes do gesto.
- [VRoid — Hair Materials](https://vroid.pixiv.help/hc/en-us/articles/900005965706-How-to-edit-hair-color-and-texture-material): base, reflexos e contraste de mechas; página sem data editorial explícita.
- [VRM — SpringBone 1.0](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_springBone-1.0/README.md): inércia, rigidez e amortecimento para cabelo e roupa.
- [VRM Animation](https://vrm.dev/en/vrma/): distinção entre animação portátil VRMA e a coreografia executada pelo adaptador.
