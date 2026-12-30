# 12 — Avatar: Live2D, VRM e sprite

Como a Mika se move. Cobre a camada procedural (springs, respiração, piscada, lip-sync), as
**ações** — motions autorais geradas por JSON, sem Cubism Editor — e os **dois backends de
renderização**.

## Dois backends, um contrato

**MUST** — existem três motores de avatar e os três são de produção:

| Backend | Stack                                                           | Modelo         |
| ------- | --------------------------------------------------------------- | -------------- |
| Live2D  | `untitled-pixi-live2d-engine` + Cubism Core (`live2dcubismcore.min.js`) | `.model3.json` |
| VRM     | `three.js` + `@pixiv/three-vrm` (MIT), sem Cubism Core          | `.vrm`         |
| Sprite  | imagem única + transform (`sprite-engine.ts`)                   | `sprite/*.webp` |

A escolha é feita pelo **caminho do modelo**, em
`apps/desktop/src/renderer/src/AppLayers.tsx` (`isVrmModelPath`, de
`apps/desktop/src/renderer/src/components/avatar/vrm-look.ts`, e `isSpriteModelPath`, de
`sprite-engine.ts`) — `.vrm` monta `VrmCanvas`, `sprite/*` monta `SpriteCanvas`, qualquer outra
coisa monta `Live2DCanvas`. Os três componentes recebem exatamente as mesmas props, tipadas uma
vez em `apps/desktop/src/renderer/src/components/avatar/avatar-canvas.types.ts`.

**Sprite** — as skins embutidas pixel e anime (`public/sprite/mika-pixel.webp`,
`mika-anime.webp`) são uma imagem só animada por transform: respiração, balanço com vento,
piscada por achatamento, bounce pelo RMS real do TTS, humor por expressão, ações nomeadas por
balanço/salto/reverência, poke e head-pat. Não há rig de corpo nem blend shapes — declarado em
`capabilities.bodyRig: false` e nos fatos da Central de Modelos, nunca silenciado. Pixel renderiza
com `image-rendering: pixelated`.

**MUST** — todo motor implementa `AvatarEngine`
(`apps/desktop/src/renderer/src/components/avatar/avatar-engine.ts`). Gate:
`pnpm check:avatar-parity`.

**MUST** — diferença de capacidade entre backends é **declarada** em `capabilities`, nunca
silenciada. **[Atualizado]** Live2D e VRM declaram `bodyRig: true`; o sprite declara `false`
(`apps/desktop/src/renderer/src/components/live2d/live2d-engine.ts` e
`apps/desktop/src/renderer/src/components/avatar/vrm-adapter.ts`) — o VRM ganhou coreografia de
corpo própria em `apps/desktop/src/renderer/src/components/avatar/vrm-body-rig.ts`
(`VRM_BODY_ACTIONS`, de `packages/sdk/src/contracts/types/avatar-types.ts`). A regra continua: se
uma capacidade divergir de novo entre os dois, ela é declarada, não silenciada.

> **Por quê:** os dois lados coincidiam por acidente. `VrmAvatar` era uma classe coesa e o lado
> Live2D eram quatro objetos — modelo, `Live2DAnimator`, `Live2DBodyRig`, `Live2DLipSyncController`
> — orquestrados à mão dentro de um `useEffect`. Nenhum tipo dizia o que os dois tinham em comum, e
> os componentes já tinham divergido: `modelPath` era opcional num e obrigatório no outro. Um método
> presente só num backend produz um avatar que reage num modelo e fica parado no outro, e isso não
> aparece em typecheck quando o chamador usa `?.` nem em teste, porque os dois arrastam WebGL.

**MUST NOT** — o contrato cobre comportamento de avatar, não o host de render. A
`PIXI.Application` de um e o `WebGLRenderer` do outro são genuinamente diferentes; forçá-los ao
mesmo molde seria camada que só repassa chamada.

## Roda de animações

**MUST** — a roda (tecla `B`, ou "Animações" na roda neural) manda um pedido de ação ao canvas pela prop
`action`, não por `setExpression`: a expressão descarta o pedido com uma ação em curso e ignora o mesmo
nome repetido, e o usuário escolheu aquela animação agora. Cada pedido é um objeto novo.

**MUST** — os 100 jogos (`GAME_ACTIONS`) têm páginas próprias, por gênero, atrás de uma aba só ("Jogos"), e o nome
do jogo não é traduzido. A Mika entra num jogo pela tool `avatar` (`action=enter_game`), que recebe o nome como texto
livre: os ids não vão no schema, porque ele viaja em todo pedido ao modelo. `check:expression-parity` mantém a lista
do Rust (`game_scenes.rs`) igual à do TypeScript.

**MUST** — toda animação de `apps/desktop/src/renderer/src/lib/emote-catalog.ts` toca nos três backends: pose no rig VRM, motion
próxima no Live2D e transform no sprite. As danças do VRM moram em
`apps/desktop/src/renderer/src/components/avatar/vrm-dance-moves.ts` e são coreografias próprias, sem arquivo de terceiros.

**MUST** — o que atinge o usuário (tomate, soco, beijo) é pintado pelo `ScreenBurstOverlay` sobre a janela
inteira, nunca como malha perto da lente: no corpo inteiro o plano `near` fica a quase 2 m da câmera e corta
qualquer objeto mais próximo. O momento do impacto está em `apps/desktop/src/renderer/src/lib/emote-bursts.ts`; o objeto arremessado
termina logo depois do `near`, nesse mesmo instante. Objetos e partículas de cada ação são dados em
`apps/desktop/src/renderer/src/components/avatar/props/action-fx.ts`. Movimento reduzido mantém o impacto, sem clarões e com poucas partículas.

## Render suave do VRM

**MUST** — o acabamento do VRM mira um 3D macio de gradiente contínuo (a key art 3D da Mika), não
bandas duras de toon. O VRoid autora `shadingToonyFactor` 0,7–0,88; `tuneAnimeMaterials`
(`vrm-materials.ts`) derruba esse valor por papel de material (rosto 0,25 · pele 0,3 · cabelo 0,35 ·
roupa 0,4), abre o terminador (`shadingShiftFactor`), soma rim paramétrico suave azul-menta no
cabelo e lavanda discreta na roupa, e levanta o contorno do quase-preto autoral para um
azul-violeta escuro. Nunca endurece um autor já suave (`min`/`max`, não atribuição cega), então
modelos importados mantêm a intenção do autor. Shine do cabelo (`vrm-shine.ts`), blush de repouso
(`vrm-blush.ts`) e a grade do post-FX (`vrm-postfx.ts`: menos sharpen, mais glow/saturação) seguem
a mesma referência. A skin candidata **Mika Suave** (`mika-suave.vrm`, gerada de forma determinística
de `mika.vrm` por `scripts/generators/generate-mika-suave-vrm.mjs`) é a exceção em estilo anime:
cabelo azul curto, olhos maiores e banda cel autoral. Os materiais dela levam `extras.mikaCel` no
glTF, e `tuneAnimeMaterials` não aplica o passe suave a material marcado. O traje **Haikara** dela é
peça oculta (`Outfit_Haikara_*`) no mesmo arquivo, revelada por `#look=haikara`. O modelo padrão continua
sendo a Mika Aurora. Os previews da Central de Modelos são renderizados do modelo real
(`pnpm vrm:previews`) sorrindo e acenando — key art gerada nunca substitui captura do app.

## O sinal de lip-sync é agnóstico de backend

**MUST** — o lip-sync nasce do **áudio real** do TTS, não de fonemas do texto: RMS para abertura e
análise espectral para peso de vogal (`apps/desktop/src/renderer/src/lib/lip-sync-source.ts`). O
mesmo par de refs alimenta os dois motores por `setLipSyncSources`, e cada um decide como vira
parâmetro — `ParamMouthOpenY`/`ParamMouthForm` no Live2D, os presets `aa/ih/ou/ee/oh` no VRM.

## Princípio

> Uma pose que não aparece na tela é pior que pose nenhuma: ela consome código, teste e atenção, e
> não deixa rastro de que falhou.

O animador procedural sempre funciona, em qualquer skin. As ações são o que dá intenção — concordar,
negar, se envergonhar — e existem só onde a skin consegue expressá-las.

## Migração Live2D: pixi.js v6 → v8

Feita em 2026-12-23: `pixi-live2d-display@0.4.0` (parado desde 2022, preso ao `pixi.js ^6`) deu lugar a
`untitled-pixi-live2d-engine` + `pixi.js@8`. O que mudou, as armadilhas e como provar:
[12a-live2d-pixi-migration.md](./12a-live2d-pixi-migration.md).

## A Mika nunca fica travada na tela

**MUST** — a janela visível SEM foco anima em `eco` (15fps, `EFFECT_QUALITY_MAX_FPS` em
`apps/desktop/src/renderer/src/lib/effect-quality.ts`), nunca `paused`: respiração, piscada, saccades e micro-gestos continuam.
Uma companheira de desktop vive na periferia da sua atenção — congelada, ela parece travada.

**MUST** — micro-gestos de idle (4–12s) rodam com ou sem foco. O gate antigo usava `hasFocus`, que
o polling de mouse do main seta a cada 125ms: na prática o idle nunca disparava, e a tabela de
gestos era código morto.

**MUST** — `paused` só acontece com a janela oculta (`document.hidden`) ou com
`prefers-reduced-motion` sem fala. Fala vence foco sempre (boca mexendo com áudio saindo).

> **Por quê:** congelar por falta de foco era "ela fala e a boca não mexe" nos dois sentidos —
> áudio sem animação, e depois animação nenhuma enquanto você trabalhava em outro app.

## O corpo do VRM se move como gente

Vale para todas as skins VRM. As camadas, na ordem em que `vrm-body-driver.ts` as escreve:

| Camada | Arquivo | Papel |
| --- | --- | --- |
| Clipe capturado | `vrm-clip-layer.ts`, `vrm-clip-build.ts` | corpo inteiro no repouso e nas ações com captura |
| Gesto procedural | `vrm-body-rig.ts`, `vrm-poses-*.ts`, `vrm-gesture-life.ts` | braços da pose; tronco e cabeça somados ao clipe |
| Conversa | `vrm-conversation.ts` | postura de quem ouve (mãos juntas, acena com a cabeça) e de quem pensa (mão no queixo) |
| Fala | `vrm-speech-gesture.ts` | uma forma de mão por frase, conforme o tom e o humor, batida na sílaba forte |
| Humor | `vrm-mood.ts` | tronco, cabeça e ombros de repouso, e o que ela faz sozinha em cada humor |
| Vida ambiente | `vrm-idle-motion.ts`, `vrm-organic.ts` | respiração, troca de peso, dedos |
| Pés | `vrm-foot-plant.ts` | pé apoiado não escorrega; base nova pede um passo |
| Olhar | `vrm-gaze.ts`, `vrm-glance.ts` | olha a pessoa, e desvia para ler, pensar ou achar a palavra |

**MUST** — gesto, pose de repouso e fala só pegam os **braços** do clipe. Tronco, cabeça e pernas
seguem na captura, e a pose entra por cima como diferença do repouso.

**MUST** — as juntas não chegam juntas: cabeça e tronco saem antes, a mão chega por último
(`jointLag`), e a pose segurada continua viva (`addHoldSway`).

**MUST** — nenhuma camada escreve um osso que a camada seguinte sobrescreve. O gesto da fala era
escrito antes do clipe e sumia: ela falava com as mãos paradas.

**MUST** — gestos leem como os de uma mulher adulta: balanço de calcanhar em vez de pulinhos.

**MUST** — sentada, ela fica de joelhos juntos (`closeKnees`), seja qual for a base da captura.

> **Por quê:** o que parecia robô era medível. Mãos falando a 0,05 m/s, tronco imóvel sob o gesto, pés
> escorregando até 24 cm e a mão saltando num quadro quando um clipe acabava (o `stop()` do three
> devolve cada osso ao valor de quando o clipe começou).

## O humor aparece no corpo

Vale para os três backends, por `AvatarEngine.setMood(mood)`. O rótulo vem do motor de humor em Rust
(`hud:mood-changed`); com `mood.enabled` desligado o avatar recebe `neutral`.

**MUST** — a expressão da frase vence sempre. O humor só aparece por baixo: rosto e pálpebras de
repouso, postura, gestos espontâneos e o ritmo deles.

**MUST** — a virada de humor rende **um** gesto (`MoodShift` em
`apps/desktop/src/renderer/src/lib/avatar-mood.ts`), só quando ela fica quieta. Virada que ninguém
viu em 45 s não é encenada depois.

**MUST** — nenhum rosto de repouso fecha os olhos: `happy` e `relaxed` abaixo de 0,5.

> **Por quê:** o humor existia no HUD e em uma frase do prompt, e o corpo era igual em todos eles.
> Ela podia estar triste e dançar sozinha no minuto seguinte.

## O corpo acompanha a conversa

Vale para os três backends, por `AvatarEngine.setConversation(phase, tone)`. A fase vem de
`conversationPhase` (`apps/desktop/src/renderer/src/lib/conversation.ts`): `listening` (a pessoa fala ou digita), `thinking`,
`speaking` ou `idle`.

**MUST** — a pose de uma frase começa quando o **áudio** dela começa. O Rust manda em `tts:audio-ready`
a tag que abre a frase (`cue`, só no primeiro pedaço) e o texto; `ReplyPerformance` a toca no `onStart`
da reprodução. Sem voz, ou com a voz atrasada mais de 2,5 s, a pose segue o texto no ritmo da leitura.

**MUST** — só `ReplyPerformance` decide quando o rosto volta ao neutro depois de uma resposta, e isso é
depois da última palavra. Reação passageira (clique, agente, ferramenta) que pede `neutral` no meio
da resposta volta para o rosto da frase.

**MUST** — fora da fase `idle` não começa animação parada sorteada, e a que estava em curso sai de cena
(menos a que tem objeto na mão).

**MUST** — a pose da próxima frase substitui a da anterior, nunca uma ação pedida pela pessoa ou por
ferramenta.

**MUST** — o tom sai da pontuação (`?`, `!`), igual em todo idioma. Nada de lista de palavras.

> **Por quê:** a pose só era lida na primeira resposta depois de abrir o app (o turno termina sem
> `assistant-message`, e só ele zerava o texto), caía 4 s depois do texto com ela ainda falando, e
> gestos sorteados apareciam enquanto a pessoa falava.

## A Mika tem corpo, não só cabeça

**MUST** — o animador procedural escreve também **tronco, ombro, braço, mão e perna**, nos canais que
a skin expõe (`Live2DBodyRig`). Até esta camada existir, `ParamArm*`, `ParamHand*` e `ParamLeg*` não
eram escritos em lugar nenhum do repositório: a Mika conversava, respirava e piscava com os braços
soldados na pose de repouso do rig.

**MUST** — braço é cadeia com atraso: ombro → cotovelo → pulso, cada junta perseguindo a ANTERIOR,
com mola mais mole e ganho maior descendo o braço.

> **Por quê:** três molas perseguindo o mesmo alvo dão três atrasos independentes, e o braço lê como
> três peças soltas. Perseguindo a junta anterior, o resultado é follow-through — o que faz um braço
> parecer pendurado e não parafusado.

**MUST** — existe **troca de peso**: uma oscilação lenta (8–18 s, alternando de lado) que assimetriza
os dois braços, move quadril e perna e desencontra os ombros.

> **Por quê:** gente parada não fica parada. Avatar perfeitamente centrado e simétrico lê como
> manequim mesmo com a cabeça se mexendo.

**MUST** — a amplitude é **fração da distância entre o repouso e o extremo daquele lado**, lida do
rig em runtime, por lado. Faixa assimétrica (braço que descansa no máximo e só anda para baixo) sai
proporcional em vez de morrer no clamp.

**MUST NOT** — o ocioso não dirige canal de **variante de braço** (par chave+pose, como
`ParamArmLA`/`ParamArmLB` da haru). Ou trocaria o braço desenhado a cada respiração, ou escreveria
num canal invisível. Trocar de braço é intenção; intenção é ação com nome.

**MUST NOT** — o animador procedural **não escreve em destino de saída do `physics3.json`**. Vale
para ele exatamente como já valia para as motions geradas.

> **Por quê:** havia um bloco "Hair Physics" com seis molas escrevendo em `ParamHairFront`,
> `ParamHairSide`, `ParamHairBack`, `ParamScarf`, `ParamAccessory1` e `ParamBustY`. **Os seis são
> saída de física** nas skins que os têm (haru: HairFront/Side/Back, Scarf · Mao: HairFront/Back,
> Accessory1). A física roda depois e sobrescrevia os seis no mesmo
> quadro: seis integrações por quadro, a 60 fps, para um resultado que nunca chegou a um pixel. O
> balanço de verdade vem de mover cabeça e corpo — que é como o rig foi construído.

**MUST** — um canal tem **um dono**. `ParamBodyUpper` era escrito pela inclinação `nerdVal` e passou
a ser junta do corpo; a inclinação virou **postura**, e não um segundo escritor.

**MUST** — o canal que reage a movimento lê a velocidade da parte que de fato se move. O ahoge lê a
**cabeça**, não o torso: no ocioso é a cabeça que anda, e lendo o torso ele media variação de 0,08
numa faixa de 20 — calculado, escrito e invisível.

**MUST** — enquanto uma ação dirige alguma junta do corpo, as molas do corpo são relaxadas — e
**somente** nesse caso. Quase toda ação é de rosto: relaxar em todas devolveria os braços parados
durante cada reação, que é o estado que esta camada existe para acabar.

## Ações (grupo `Action`)

**MUST** — toda motion autoral é gerada por `pnpm live2d:gen` a partir de
`scripts/live2d/action-defs.ts`. Editar `.motion3.json` ou `.model3.json` à mão é proibido: a
verificação é `tsx scripts/live2d/live2d-gen-motions.ts --check` (edição manual diverge da
geração). **[Não roda em `pnpm gates`]** — não existe alias `check:live2d-motions` em
`package.json` nem entrada correspondente na lista de `gates`; hoje é passo manual, não gate de CI.

**MUST** — motion é tocada por **nome**, resolvido contra o `model3.json` da skin carregada.

> **Por quê:** o animador tocava por índice — `model.motion('', 17, 2)` — com uma tabela de 0 a 26.
> Esse grupo sem nome só existe na haru. Na outra skin embarcada (Mao) **toda** reação caía no
> `catch`, sem pose e sem erro visível: a skin rodou meses com a expressividade desligada e o único
> sinal era um `warn`. Índice não é conferível por gate; nome é.

**MUST** — o gerador só escreve o grupo `Action`. `Idle`, `TapBody` e demais grupos do fornecedor
são intocáveis.

**MUST NOT** — animar parâmetro que é destino de saída do `physics3.json` (marcado `★fis` em
`pnpm live2d:analyze`). A física sobrescreve no frame seguinte; mover cabeça e corpo faz o cabelo
balançar sozinho.

**MUST** — toda curva sai da pose de repouso e volta para ela. Ação é one-shot (`Loop: false`), com
fade de 0,2 a 0,5 s.

> **Por quê:** ação que termina fora do repouso deixa resíduo. O resíduo acumula a cada disparo até a
> Mika ficar com uma careta permanente que nenhum código explica.

**MUST** — valores de keyframe são **deslocamentos a partir do repouso**, nunca absolutos, e ficam
dentro da faixa que as motions originais da skin usam.

> **Por quê:** o repouso muda por skin. `ParamMouthForm` descansa em **1** na haru, não
> em 0. Curva absoluta escrita para uma skin vira careta na outra. A faixa é medida das motions do
> fornecedor, não chutada.

**MUST** — curva de **braço** usa `unit: 'normalized'`: o deslocamento é fração da faixa, resolvida
por skin. Curva normalizada que sai sem amplitude num modelo é **erro de geração**, não aviso.

> **Por quê:** a escala de braço não é compartilhada — o mesmo "levantar o braço" é uma fração grande
> da faixa no `ParamArmR*` da Mao e +5 no `ParamArmRB` da haru. Um valor absoluto
> escrito para um vira, no outro, uma curva inteira grudada no teto do clamp. Isso **gera arquivo,
> passa no gate** (a máscara bate, a base entra e sai intacta) e na tela é um braço parado.

**MUST NOT** — escrever curva num parâmetro cujo **repouso medido diverge do repouso do rig**.
`ParamArmRA` da haru descansa em 1 nas motions do fornecedor e em **0** no modelo carregado; como os
keyframes são deslocamentos a partir da base medida, a curva saltaria no primeiro quadro e devolveria
1 no fim, deixando resíduo permanente.

**MUST** — parâmetro sem faixa medida (nenhuma motion original o usa) só entra via
`UNOBSERVED_ALLOWLIST`, com o motivo escrito.

> **Por quê:** é exatamente onde o rig deforma sem ninguém perceber. Lista literal, revisada uma vez
> por gente; parâmetro novo nessa situação quebra a geração até alguém justificar.

**MAY** — uma skin não ter uma ação. A Mao não tem `ParamMouthForm`, logo não tem `pout`, e o animador
cai na candidata seguinte. Ação ausente do catálogo é informação; ação presente que não se move, não.

## Selfies

A tool `selfie` (`features/selfie/`, Rust) pede a foto ao renderer, que a desenha em
`components/selfie/` e devolve um JPEG. A foto fica em `<dados do app>/selfies` (as 200 mais novas) e
é apagada com o histórico em "Apagar dados". A resposta carrega só o endereço `mika-selfie:<arquivo>`.

**MUST** — a foto é dela como está agora: a skin em uso e o enfeite da data. Nenhum serviço de imagem
participa.

> **Por quê:** um gerador de imagem devolve outra pessoa a cada foto, custa por imagem e manda a
> conversa para fora do computador.

**MUST** — o VRM é fotografado numa segunda instância, fora da tela; o que está no palco não se mexe.
Sprite e Live2D usam a figura que existe, recortada sobre o cenário (sem pose: não há corpo para posar).

**MUST** — os nomes de cenário, pose e humor são os mesmos no Rust e no renderer; o teste
`the_renderer_knows_every_place_pose_and_mood` confere.

**MUST** — a foto chega a quem pediu: balão, histórico e dock no computador; arquivo no Telegram e no
Discord.

**Limite conhecido:** falas proativas rodam sem tools, então ela só manda foto dentro de uma conversa.

## Máscara de parâmetros

**MUST** — enquanto uma ação toca, o animador procedural **não escreve** nos parâmetros que ela
dirige, até o fim do fade-out.

> **Por quê:** `applyToModel` roda depois do motion manager e reescreve cabeça, olhos, sobrancelhas e
> boca todo frame. Sem ceder os canais, a motion é calculada e apagada no mesmo frame: nenhuma pose,
> nenhum erro, nenhum log. Adicionar os arquivos de motion sem a máscara teria trocado uma falha
> silenciosa por outra.

**MUST** — a máscara é exatamente o conjunto de parâmetros das curvas da motion. Faltando um, a curva
some; sobrando um, o avatar congela num eixo que ninguém está dirigindo. O gate compara os dois.

**MUST NOT** — ceder os parâmetros de boca enquanto a Mika fala. Voz ganha de pose.

> **Por quê:** uma ação de 4 s segurando a boca devolveria o "ela fala e a boca não mexe" que o
> lip-sync levou meses para perder.

## Captura reprodutível

**SHOULD** — screenshot de avatar no E2E usa `window.__mikaLive2D.freeze(acao, segundos)`.

> **Por quê:** a pose dependia de `Math.random()` (piscada, saccade, ocioso) e de ruído Perlin com
> semente aleatória. O mesmo teste fotografava uma pose diferente a cada execução, então os
> screenshots do avatar só provavam que o canvas não estava em branco. `freeze` semeia o estado,
> desliga o aleatório e calcula a pose em passos fixos — sem `sleep`, sem esperar frame.

**MUST NOT** — usar `sleep` para "esperar a pose chegar" na camada procedural. O estado em N segundos
é calculado.

**MUST NOT** — conferir **ação** com `freeze()`. Ele não aplica motion nenhuma.

> **Por quê:** `Live2DModel.update(dt)` só ACUMULA tempo; quem aplica motions, física e pose é
> `internalModel.update()`, e ela roda dentro do `_render` do Pixi — que está parado durante o
> congelamento. Medido com `readParams`: com e sem ação, **todos** os parâmetros do modelo saem
> idênticos do laço. Um teste de ação escrito sobre `freeze` fica verde sem nunca ter havido pose, e
> foi exatamente assim que três ações de braço passaram na conferência com a Mika de braços cruzados.

**MUST** — conferência de ação roda com o **ticker ligado** e afirma sobre **parâmetro**, não sobre
pixel.

> **Por quê:** comparar screenshots aceita qualquer diferença, e respiração e piscada garantem
> diferença mesmo com o braço soldado. `ParamArmRB > 0.5` diz o que a foto não distingue.

**MUST** — `freeze()` zera a pose antes de simular (molas, piscada, temporizadores) e desenha um
quadro ao terminar.

> **Por quê:** as molas guardavam posição e velocidade do que estava na tela um instante antes — as
> da cabeça são rígidas e convergiam dentro da captura, as do corpo não. E o Pixi desenha só dentro
> do ticker: sem o quadro manual, a pose era calculada e nunca pintada.

## Sonda de canal (`@probe`)

**SHOULD** — para responder _este canal move alguma coisa NESTA skin?_, usar
`window.__mikaLive2D.probe()` (força parâmetros crus por cima de tudo) e `readParams()` (lê o valor
corrente). Nenhum Live2D vem no app desde que as amostras saíram: a sonda vale para um modelo importado.

**MUST** — homologação de skin alternativa roda com `MIKA_E2E_SKIN=<id>` (`vrm-mel`, `vrm-maid`; o
fixture semeia `character.modelPath`). Sem isso a suíte só vê a skin padrão.

**MUST** — toda varredura de sonda inclui um **controle positivo** (um canal que comprovadamente move
o desenho).

> **Por quê:** "este parâmetro não faz nada nesta skin" e "a sonda não está chegando ao modelo"
> produzem exatamente a mesma imagem, e são conclusões opostas. Sem o controle, a segunda é lida como
> a primeira — foi o que quase enterrou a camada de braço da skin padrão.

## Comandos

| Comando                                            | Para quê                                                                                 |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `pnpm live2d:analyze [Skin]`                       | Parâmetros, faixa segura, saídas de física e pose de repouso                             |
| `pnpm live2d:gen`                                  | Gera as motions, registra no `model3.json`, atualiza o catálogo do renderer              |
| `tsx scripts/live2d/live2d-gen-motions.ts --check` | Sem divergência com as definições + as 7 conferências (manual, não roda em `pnpm gates`) |

## Definition of Done de uma ação nova

1. `tsx scripts/live2d/live2d-gen-motions.ts --check` sai 0
2. A ação foi vista em cada skin que a recebeu, **com o app rodando** — pose parada na base significa
   que não tocou, e `freeze()` não distingue os dois casos (ver acima)
3. O diff do `model3.json` é só o grupo `Action`
4. Skin que ficou sem a ação está explicada no relatório do gerador (`pulada 'x': ...`)
