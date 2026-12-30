# 09 — Configuração e UI

## Princípio

O usuário configura a Mika inteira sem abrir arquivo, sem saber o nome de um provedor e sem
conseguir se colocar num estado quebrado sem ser avisado.

## Painéis são escritos à mão

**MUST**: cada painel de settings é um componente React manual.

**MUST NOT** gerar UI genérica a partir de schema.

O schema continua sendo contrato de validação e defaults no save — não fonte de layout.

## Padrão Ouro de UI/UX (Mika > Personagem & Mika > Usuário)

As telas de `features/character` e `features/user` definem o padrão estético e de UX do app:

1. **Hero Snapshot / Identidade no Topo:**
   - Cartão de cabeçalho (`GlassCard span="full"`) com avatar estilizado (`rounded-2xl border border-info-rim bg-info-soft text-info`), badge com tracking expandido (`tracking-[0.18em]`), título proeminente (`font-black tracking-tight text-text-main`) e pílulas de fatos rápidos (`bg-surface-raise`, labels uppercase `tracking-[0.14em]`).
   - Indicador de status claro (`StatusPill` ou barra de progresso / completude com percentual).

2. **Composição em Bento Grid & Glass:**
   - Agrupamentos em `GlassSection` com ícone temático e descrição concisa.
   - Grid em `BentoGrid` com `GlassCard`, seções internas com cabeçalhos trackeados (`font-black uppercase tracking-[0.12em] text-text-main`) e divisores visuais (`SectionDivider`).

3. **Controles Formais Exclusivos do SDK:**
   - Exclusivamente `@mika/sdk-ui/settings` (`AuroraField`, `GlassSelect`, `GlassSlider`, `GlassToggle`, `StatusPill`, `StatTile`).
   - Cores semânticas tokenizadas (`text-text-main`, `text-text-muted`, `border-border-subtle`, `bg-surface-raise`). Zero literais de cor.
   - **MUST**: gate `pnpm check:ui-controls` (`scripts/checks/ui-controls.mts`) pega controle de
     formulário cru (`select`/`input`/`checkbox`/`range`/`switch`) fora do design system.

## Toda aba precisa ser alcançável

**MUST**: a navegação mostra tanto abas vindas de feature quanto abas built-in.

> **Por quê:** o filtro do rail escondia qualquer seção cujas abas não estivessem na lista de
> _declarations_ — que só contém abas de feature. Isso apagou da navegação **Credenciais, Skin,
> Ferramentas, Tools e a seção Sistema inteira** (overview, logs, updates). Os painéis existiam,
> compilavam e eram inalcançáveis.

**MUST**: existe teste que falha se um painel registrado ficar sem rota de navegação.

**MUST**: a navegação tem duas camadas — rail vertical de seções e **abas horizontais** dentro da
seção ativa. Item de rail que carrega **uma aba só** é regressão: abre e fecha o mesmo painel.

> **Por quê:** o rail chegou a 14 itens, três deles (Humor, Skin, Cultura) apontando para um painel
> único, e os submenus eram uma segunda coluna vertical ao lado da primeira. Agrupar por domínio —
> Mika (personagem, skin, humor, usuário), Cognição (LLM, memória, fichas, visão), Voz, Interação,
> Ferramentas, Conta, Sistema — levou o rail a sete itens e as abas da seção passaram a ser
> horizontais. Gate `check:settings-nav` recusa seção de aba única e aba declarada sem rota.

## Cobertura de campos nos dois sentidos

Dois gates, porque um só deixa passar metade dos erros:

1. **schema → lista** — todo campo do schema está declarado como coberto por algum painel.
2. **lista → JSX** — todo campo declarado aparece de fato em algum painel.

**MUST**: ambos rodam em CI.

> **Por quê:** só o primeiro existia. Dava para declarar um campo como coberto sem renderizar
> nada, e a auditoria ficava verde. Doze campos de schema não tinham UI nenhuma.

Campos legitimamente sem UI (dicionários geridos por ferramenta, caches internos) ficam numa lista
de isenção **explícita e justificada**, e há teste que falha quando a isenção fica obsoleta.

## Cor é contrato, não decoração

**MUST**: toda cor da UI sai de um token do tema. Literal de paleta (`text-slate-500`,
`bg-emerald-500/10`, `bg-white/[0.04]`) é erro de build — gate `pnpm check:ui-style`
(`scripts/checks/ui-style.mts`; renomeado de `check:ui-colors`, hoje também pega fonte abaixo do
piso de legibilidade e `bg-accent`+`text-accent-text` — ver "Acessibilidade e idioma").

> **Por quê:** havia ~1.200 literais. Eles não acompanham tema nenhum, e é nos temas claros que o
> defeito aparece: `text-emerald-400` sobre fundo branco mede 1,9:1, e uma "superfície de realce"
> de branco a 4% sobre branco simplesmente não existe. Nenhum teste, typecheck ou build pega isso.

**MUST**: existe **um** sistema de acento. `--accent` e derivados saem da tripla `--accent-h/s/l`;
reacentuar uma subárvore é `accentVars(hue)`, que reescreve tripla e derivados juntos.

> **Por quê:** havia três concorrendo — acento do tema, hue por seção de navegação e
> `accentHue={n}` cravado em 25 painéis. Como propriedade customizada é substituída no computed
> value, a hue de subárvore não movia `--accent`: o mesmo cartão pintava a barra da esquerda de
> roxo e o gradiente que sai dela de ciano.

**MUST**: verde, âmbar e vermelho significam **estado** (ok / atenção / erro) e nada mais.
Seleção, ação primária e identidade de seção usam o acento.

> **Por quê:** a grade de provedores dava uma cor por provedor — Ollama em 155 (o verde de
> sucesso), OpenRouter em 38 (o âmbar de atenção). Escolher um provedor parecia um diagnóstico.

**MUST**: a polaridade do tema (`Theme.scheme`) chega ao CSS, e a rampa semântica inverte com ela.

## Uma primitiva por trabalho

**MUST**: selo é `StatusPill`, número é `StatTile`, lista vazia é `EmptyState`, cartão é
`GlassCard`/`GlassSection`. Componente novo com o mesmo trabalho é regressão.

> **Por quê:** chegamos a cinco superfícies de cartão e cinco selos, cada um com raio, tracking e
> paleta próprios — às vezes dois deles na mesma tela.

**MUST NOT**: a mesma informação em dois lugares da mesma janela.

> **Por quê:** o contador de ferramentas aparecia na barra de topo, no tile da visão geral e no
> tile do deck de módulos; o estado do boot, em três. E a grade de temas era renderizada por dois
> componentes diferentes, cada um com sua cópia da lógica de salvar.

**MUST**: gate `pnpm check:dead-ui` (`scripts/checks/dead-ui.mts`) pega componente React sem
importador de produção — compila e passa em review "parecendo" ligado, mas nada monta.

## Lista longa não esconde linha

**MUST**: lista grande usa `LazyList` (`content-visibility`), não corte de renderização.

**MUST NOT**: `slice(0, N)` silencioso na camada de exibição. Se o tamanho importa, mostre-o.

> **Por quê:** o terminal de logs guardava 500 e desenhava 250 — com o rodapé anunciando o total.
> O histórico de chat cortava em 300 e, **com busca ativa, cortava antes de filtrar**: o resultado
> na mensagem 350 não aparecia e a tela mandava "refinar a busca", conselho impossível de seguir.

## Seleção de modelo

**MUST**: por seletor com catálogo real, busca e badges de capacidade. Ver [02](02-providers.md).

**MUST NOT** por campo de texto livre.

**MUST NOT** por dropdown com lista embutida no código.

## Credenciais centralizadas

**MUST**: uma aba única com todas as chaves, tokens e URLs, agrupadas por domínio.

**MUST**: campos sensíveis são do tipo senha e nunca aparecem em log.

**SHOULD**: cada provedor tem ação de testar, e o teste é barato (listar modelos serve — se lista,
a credencial vale).

## Estado do sistema é visível

**MUST**: provedor desativado aparece em qualquer aba, com motivo e ação. Ver [03](03-resilience.md).

**MUST**: boot degradado aparece na UI, não só no health endpoint.

**MUST**: o usuário consegue ver o que a Mika aprendeu sobre ele e sobre as pessoas, e apagar.

## Diagramas

Alguns painéis explicam o fluxo do sistema com diagrama.

**MUST**: o diagrama renderizado é verificado — que ele **tem rótulos**, não só caixas e setas.

> **Por quê:** o "Mapa de decisão da resposta" renderizava 6 nós, 14 arestas e **zero texto**. A
> sanitização de HTML remove `foreignObject`, que é onde a lib põe os rótulos por padrão. Passava
> em qualquer teste que só checasse "o SVG existe".

**MUST**: rótulos de diagrama sobrevivem à sanitização (não dependem de HTML embutido no SVG).

## Atalhos globais (aba Atalhos)

**MUST**: toda tecla global pode ser trocada ou desligada em Configurações > Sistema > Atalhos. O
catálogo (id, tecla de fábrica, ação) vive em `src-tauri/src/modules/shortcuts/catalog.rs` e é espelhado por
`GLOBAL_SHORTCUTS` (`app-shortcuts.ts`) e pelo namespace `shortcuts` da config; um teste em Rust
compara os três.

**MUST**: o que o SO tem registrado é igual à config, em tempo real: `shortcuts/registry.rs` observa
`shortcuts.*`, então aba e backup importado passam pelo mesmo caminho. Desligar guarda a tecla
escolhida (`shortcuts.disabled` tem só os ids).

**MUST**: tecla recusada (repetida, reservada, letra sem Ctrl/Alt, ou de outro programa) não derruba a
anterior, e a tela diz o motivo. Enquanto uma tecla nova é gravada, as globais ficam soltas (o SO
engoliria a tecla), por no máximo 20 s.

**MUST NOT**: a parada de emergência do controle do PC (Ctrl+Alt+End) entrar nesse catálogo. Ela é uma
trava de segurança: não muda, não desliga e nenhum atalho pode tomar a tecla dela.

**MUST**: dica de tecla na interface (dock, menu, paleta, compositor, assistente) vem de
`shortcut-state.ts`, nunca de texto fixo; atalho desligado não é anunciado.

## Tela cheia da janela do avatar

**MUST**: a tela cheia é uma preferência (`app.fullscreen`), não um estado só da janela. O
interruptor de Configurações (`WindowModeCard`, aba Resumo), o **F11** com a janela em foco e o item
"Alternar tela cheia" da paleta chamam o mesmo canal (`window-toggle-fullscreen`), que grava a chave;
um observador do `ConfigStore` (`src-tauri/src/fullscreen.rs`) aplica `set_fullscreen`. Reaplicada
quando o avatar é revelado no boot; o Tauri devolve tamanho e posição de antes ao sair.

**MUST NOT**: F11 virar atalho global do SO (`modules/shortcuts`) — engoliria a tela cheia do jogo ou do
navegador do usuário. Vale só com a janela do avatar em foco (`WINDOW_SHORTCUTS` em `app-shortcuts.ts`).

**MUST**: o estado mostrado vem do backend (`window-get-fullscreen` + evento `window:fullscreen`),
nunca do último clique: o SO pode tirar a janela da tela cheia por fora (gesto no macOS), e
`on_resized` desliga a preferência para os dois lados não divergirem.

## Tarefas dos agentes ao lado da Mika

**MUST**: enquanto um agente de código trabalha, a janela principal mostra ao lado da Mika em quais projetos
e o passo atual (`components/agent-tasks/`). O indicador e o clique no notebook dela abrem o mesmo painel; o
indicador existe porque o notebook não é alcançável pelo teclado nem existe no Live2D.

**MUST**: o painel minimiza para o indicador de uma linha pelo botão "Minimizar" ou por Esc, e continua minimizado
até o dono abrir de novo. Rascunho e fila não se perdem.

**MUST**: o painel tem um campo de pedido e um botão de parar por tarefa. Pedido escrito com o agente ocupado
espera na fila; a fila pode ser enviada na hora, o que interrompe o turno atual.

**MUST**: parar é parar: o que estava na fila volta ao campo e nada é enviado sozinho depois.

**MUST**: tarefa pedida pela conversa e já terminada continua por `acp_task_continue`, o mesmo caminho do
`continueTaskId`, sem cartão de aprovação, porque quem escreveu o pedido foi o dono. A rota exige a janela
do dono (`ensure_owner`).

## Palco livre

**MUST**: com `app.freeStage` ligado (padrão ligado; desliga em `WindowModeCard`), a janela do avatar ganha uma
margem transparente de 240 px dos lados e 160 px em cima e embaixo (`src-tauri/src/free_stage.rs`), sem que a Mika
mude de lugar nem de tamanho na tela. Só os efeitos e o próprio desenho dela usam a margem; HUD, dock, chat e
painéis ficam dentro da área dela, o elemento `.stage` (`apps/desktop/src/renderer/src/lib/stage.ts`). O que chega ao fim da margem se apaga
aos poucos em vez de ser cortado.

**MUST**: com o palco livre, a janela só recebe o clique onde há algo visível (`apps/desktop/src/renderer/src/lib/visible-hit.ts`): o modelo pelo
alfa dos pixels sob o ponteiro (`apps/desktop/src/renderer/src/lib/avatar-solid.ts`), a interface pelo que ela pinta. Os efeitos de tela nunca
recebem clique. Um botão já pressionado mantém a janela até soltar.

**MUST**: o canto inferior direito (`StageGrip`) aparece com o ponteiro na área dela e muda o tamanho, por
arrasto ou pelas setas do teclado. O tamanho fica em `app.stageWidth`/`app.stageHeight` e volta no boot.

**MUST**: arrastada, ela fica onde foi solta, também com a margem para fora da tela. No Windows o arrasto não usa o
laço do sistema (`src-tauri/src/window_drag.rs`), que empurra a janela de volta para baixo do topo e a maximiza na
borda; a janela dela também não pode ser maximizada (Win + setas).

**MUST NOT**: haver margem no modo mini ou na tela cheia. Quem mede onde a Mika está (cartões ao lado, visão) usa
`free_stage::stage_bounds`, não o tamanho da janela.

## Modo mini da janela do avatar

**MUST**: o modo mini é uma preferência (`app.miniMode`) com a mesma rota da tela cheia: o
interruptor de Configurações (`WindowModeCard`), o item "Modo mini" do menu de contexto e o da paleta
chamam o mesmo canal (`window-set-mini-mode`), que grava a chave; um observador do `ConfigStore`
(`src-tauri/src/mini_mode.rs`) encolhe a janela para um quadrado de 240 px no canto inferior esquerdo
da área útil do monitor e devolve tamanho e posição anteriores ao sair. Reaplicado no boot.

**MUST**: em mini a janela mostra só a cabeça do modelo VRM (`frameShowcase` com o shot `head`, a
câmera segue o osso da cabeça); HUD, dock, painéis e toasts não são renderizados. Live2D mantém o
enquadramento de corpo inteiro, só menor.

**MUST**: o canal é `set`, não `toggle` — idempotente. O renderer sai do mini sozinho quando algo
precisa da janela inteira (chat, histórico, roda, aprovação de ferramenta, aceite legal, cartão de
crise), e ao entrar fecha o que estava aberto em vez de voltar atrás (`miniModeAction`).

**MUST NOT**: mini e tela cheia ao mesmo tempo. Quem entra desfaz o outro antes de gravar a própria
chave (`mini_mode::set` → `fullscreen::leave`; `fullscreen::toggle` → `mini_mode::leave`).

**MUST**: o estilo do mini é outra preferência (`app.miniModeStyle`: `head`, `dock-right`,
`dock-left`), escolhida em `WindowModeCard` ou no menu ⋯ do dock. `head` é o quadrado acima. Os dois
`dock-*` são o dock de borda (inspirado no Agent Dock do OpenBot): uma coluna de 432x600 px lógicos
colada à lateral da área útil e centrada na vertical, com o ícone oficial da Mika (anel que pulsa
quando ela fala e fica verde quando ouve), o microfone, um botão de volta à janela inteira e um chat
compacto que abre ao lado (`EdgeDock.tsx`). No dock o VRM não é renderizado, o chat compacto não tira
a janela do mini (`miniOverlayOpen`) e a faixa inferior de 80 px do click-through não existe: o
transparente da coluna deixa o clique passar. Trocar o estilo com o mini ligado só reposiciona a
janela; a geometria devolvida ao sair continua a de antes do mini.

**MUST**: o dock de borda é útil sem roubar a tela do jogo:
- **Esconde sozinho** (`app.dockAutoHide`, padrão ligado): parado por 5 s, sem chat, sem fala e sem
  nada flutuando, vira uma faixa fina na borda; o mouse sobre ela traz a coluna de volta
  (`dockVisibility`).
- **Modo discreto** (`app.dockDiscreet`, padrão ligado): com um app em tela cheia na frente
  (`dock_discreet.rs` sobre `active_window::foreground_fullscreen` — `SHQueryUserNotificationState`
  no Windows, `_NET_WM_STATE_FULLSCREEN` no X11, app em primeiro plano com cara de jogo no macOS;
  Wayland sem sonda fica como está), o dock some por inteiro e todo clique atravessa a janela.
- **Atalho global** `dockTalk`, Ctrl+Shift+Space de fábrica (`modules/shortcuts`, `DockTalk`): abre o chat compacto e o
  microfone sem trazer a janela para a frente; abrir, nunca alternar. Chat aberto vence o discreto.
- **Bolha e cartões** (`DockFeed`): com o chat fechado, a última fala da Mika (inclusive a proativa)
  e os pensamentos proativos aparecem numa bolha ao lado da coluna; resultados de `reminder`,
  `game_knowledge` (com o degrau da escada de ajuda), `game_session` describe e `game_session` today
  (resumo do dia: tempo, sessões, conquistas, mortes, sequência) viram cartões (`dockCard`). Qualquer um deles tira o dock da faixa.
- **Ações rápidas** na coluna: "Onde paramos?", "O que fizemos hoje?" e "Dica sem spoiler" vão como mensagem do usuário
  (quem responde é o LLM, com a retomada da sessão e a escada de ajuda), e o modo passageiro
  alterna `privacy.passengerMode`.
- **Resumo do dia** (`gamer::daily_summary`): com o modo passageiro ligado, só estatísticas do jogo;
  os resumos narrados das sessões (lembrança) ficam de fora, e os momentos da visão não são gravados.

## Cartões na área de trabalho (A2UI)

A janela `widgets` (`modules/widgets/`, `WidgetsApp.tsx`) desenha superfícies
[A2UI 1.0](https://a2ui.org) ao lado da Mika, sempre no topo. O backend fala o protocolo
(`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`); o renderer usa
`@a2ui/web_core` e `@a2ui/react` com os componentes da própria Mika para o catálogo básico, mais trinta e seis
que um cartão pequeno pede (`desktop-*.tsx`):
- texto e listas: `Badge`, `Callout`, `Checklist`, `CodeBlock`, `Details`, `Diff`, `FileTree`, `ListItem`,
  `ProsCons`, `Ranking`, `Shortcuts`, `Table`, `Timeline`;
- números e datas: `Calendar`, `Chart`, `Countdown`, `Donut`, `Elapsed`, `Gauge`, `Heatmap`, `Price`, `Progress`,
  `Rating`, `Scoreboard`, `Stat`;
- dia a dia: `Flashcards`, `Palette`, `Quiz`, `Timer`, `Trip`, `Weather`;
- jogos: `Gallery`, `GameMap`, `ItemCard`, `Matchup`, `Spoiler`, `Walkthrough`.

`app.desktopWidgets` (Resumo, padrão ligado) apaga tudo.

- **MUST**: cada ação no computador ou num conector vira um passo com o estado verdadeiro
  (em andamento, esperando permissão, pronto, falhou). O estado sai de um ponto só,
  `ToolRegistry::execute_as` (`EventKey::ActionProgress`), nunca de um texto do modelo.
- **MUST**: o passo nunca mostra o texto digitado por `computer type_text`: pode ser uma senha, e o
  cartão fica por cima de tudo.
- **MUST**: a tool `widget` nunca envia mensagem. `action=message` abre um rascunho; o clique do
  usuário abre o WhatsApp ou o programa de e-mail, e quem envia é o usuário. O resultado leva `sent: false`.
- **MUST**: o que o modelo compõe é validado antes de chegar à janela (`compose.rs`), e o erro volta
  para ele na mesma rodada. Link abre só por clique, por `http(s)`, `mailto` ou `tel`, e passa pelo
  modo offline.
- **MUST**: `ActionStep` não está ao alcance do modelo: só quem viu a ação rodar (`activity.rs`) desenha
  um passo, senão um cartão poderia dizer que fez o que não fez.
- **MUST**: a pergunta da tool `ask` e o plano da `task_steps` ([14](14-agent-harness.md)) têm cartão próprio, que
  nenhum outro empurra para fora. `AnswerOption`, como `ActionStep`, não está ao alcance do modelo.
- **MUST**: a barra da pergunta não para com o ponteiro em cima: no fim dela a Mika deixa de esperar.
- **MUST**: lista de formato errado (`rows`, `points`, `items`) é recusada pelo nome (`records.rs`), nunca
  desenhada vazia, e valor que não é número não vira zero no gráfico.
- **MUST**: o que o usuário marca num `Checklist` fica nos dados do cartão, e um botão pode mandar de volta.
- **MUST**: `Image`, `Gallery` e os outros só desenham imagem que veio na mensagem ou que o app baixou
  (`mika-picture:`), nunca um endereço escrito pelo modelo: buscá-lo avisaria quem o mandou.
- **MUST**: texto de `Spoiler` só entra na tela, e no leitor de tela, depois do clique.
- **MUST**: a cor de uma `Palette` só chega ao estilo como `#RRGGBB`, no backend e na janela.
- **MUST**: o cartão novo aparece inteiro ou pelo topo quando a pilha passa da altura da janela, que rola.
- **MUST**: o botão de um cartão vira mensagem do usuário no chat, mas o texto dele não libera ação
  nenhuma (`untrusted_lock::CARD_MARK`, no próprio texto, para valer também na fila e no "tentar de
  novo"): quem escreveu o botão foi o modelo, talvez a partir de um e-mail.
- **MUST**: cartão que some sozinho mostra embaixo quanto falta, numa barra. Enquanto a ação roda não há
  barra. Com o ponteiro ou o foco do teclado no cartão o tempo para, e recomeça inteiro quando saem.
  O modelo pede isso com `seconds` em `action=show`; sem ele o cartão fica até ser fechado.
- **MUST**: o alfinete (`Fixar cartão`) prende o cartão até `Soltar cartão`: fixado não mostra a barra,
  não expira e não é escolhido para dar lugar quando a mesa passa de três cartões; soltar devolve o tempo
  inteiro de leitura, e a fixação continua depois de recarregar a janela. Atualizar um cartão fixado mantém
  o alfinete. O modelo não fixa nem solta cartão: só o clique na janela dos cartões.
- **MUST**: `market_quote` (`features/market_quote/`) desenha o cartão da cotação por conta própria, com o
  que a fonte respondeu (Yahoo Finance, sem chave) e o horário do preço: não depende de o modelo lembrar
  da tool `widget`, e número nenhum do cartão vem do texto dele.
- **MUST**: a janela não tira o teclado do app em uso ao aparecer, e sai da frente de um clique que a
  Mika vai dar naquele ponto (`widgets::clear_at`).

### Cartões que o app desenha (`features/live_cards/`)

Estes assuntos têm cartão próprio, sem o modelo pedir: conta e conversão de unidade ou moeda, fontes de uma
pesquisa (com até três imagens, que chegam depois), imagens pedidas ("me dá uma imagem do G-Man"), lembrete, conquistas da Steam, indicações, memória do PC no limite, agente de código em segundo
plano, previsão do tempo, cotação acompanhada, "bom dia", texto lido na tela, o que está tocando,
a ajuda num jogo, os jogos grátis, os recordes de speedrun, a loja, as novidades, a biblioteca e o tempo de jogo ([08](08-gamer-companion.md)), animes,
dados rolados, uso do PC e rotinas.

- **MUST**: o módulo só escuta o barramento (`ActionProgress`, `ReminderChanged`, `CodeTaskChanged`,
  `HardwareAlert`). A tool não sabe que tem cartão, e nenhum número dele vem do texto do modelo.
- **MUST**: o que cada botão faz fica no backend (`widgets/own.rs`), nunca no cartão. O modelo não troca nem
  fecha um desses cartões.
- **MUST**: botão que age (adiar, cancelar, abrir, fechar, parar) roda uma vez por clique e passa pela mesma
  permissão de um clique nas Configurações. Os outros viram mensagem para a Mika.
- **MUST**: `desktop` com `action=close` faz o que o X da janela faz: o programa ainda pergunta sobre o que
  não foi salvo. Só fecha programa com janela, nunca a própria Mika nem a área de trabalho. "Sempre permitir"
  vale só para aquele programa. No Wayland o sistema não deixa, e ela diz isso.
- **MUST**: a memória do PC conta tudo o que ainda pode ser alocado (RAM e memória virtual). No Windows é o "Confirmado"
  do Gerenciador de Tarefas, lido do sistema, nunca o tamanho do pagefile. O cartão some quando a memória volta.
- **MUST**: cartão de passagem (com barra) nunca tira da tela um rascunho nem um cartão que espera o dono.
- **MUST**: a previsão (`features/weather/`) vem do Open-Meteo, citado no cartão. Só sai do PC o nome da
  cidade, a pedida ou a de Configurações. Sem chave, e gratuito só para uso não comercial.
- **MUST**: os animes (`features/anime/`) vêm do AniList, citado no cartão, sem chave. Só sai do PC o título
  pedido, ou o dia. O cartão mostra a temporada no ar, e diz quando a próxima já foi anunciada. Nome que não
  bate avisa o modelo. "Me lembre" só aparece com os lembretes ligados.
- **MUST**: cotação acompanhada (`market_quote/watch.rs`) olha o preço a cada 5 minutos, no máximo 5 delas
  num cartão só, e avisa uma vez por limite. Com o acesso à web desligado não olha, e parar continua valendo. Fica em `followed-quotes.json`, que "apagar tudo" também apaga. Cartão fechado
  pelo dono só volta quando um limite passa ou o app reabre.
- **MUST**: `day_briefing` junta lembretes, previsão e cotações acompanhadas. O que falhar fica de fora, sem
  número inventado. Agenda só entra se um conector de calendário estiver ligado.
- **MUST**: o tempo de jogo não vira cartão no modo passageiro.
- **MUST**: `ListItem` aceita `image`, só de figura guardada pelo app (`mika-picture:`), nunca um endereço da rede.
- **MUST**: texto que vem de fora (faixa, tela lida) vai para a Mika com o rótulo de conteúdo não confiável. O
  botão do tocador não é uma tool: o modelo só comanda a música por `pc_control`, com a chave ligada.
- **MUST**: `now_playing` pergunta ao próprio tocador (MPRIS no Linux, sessão de mídia no Windows, Música e
  Spotify no macOS, onde o sistema não conta aos outros programas o que o navegador toca).

### Cartões de conectores (A2UI por MCP)

Um servidor MCP pode mandar o próprio cartão pela extensão
[`org.a2ui/ui`](https://github.com/a2ui-project/a2ui/blob/main/specification/v1_0/extensions/mcp/docs/a2ui_extension_specification.md)
(`mcp/ui.rs`, `widgets/connector.rs`). O layout é um recurso `a2ui://` do servidor, citado no `_meta` da tool
ou do resultado, ou vem no resultado; os dados vêm em cada resposta. A Mika anuncia o catálogo básico e o
dela. Servidor sem a extensão segue como antes.

- **MUST**: o layout do servidor passa pela mesma validação do que o modelo compõe, e campo de senha é recusado.
- **MUST**: a janela escreve embaixo do cartão de qual conector ele é. O servidor não assina por outro, e só
  mexe nos próprios cartões.
- **MUST**: o clique vai só ao servidor dono do cartão, pela tool `a2ui_action`. Sem ela, vira mensagem no
  chat, com a mesma trava de permissão dos outros botões.
- **MUST**: `callMcpTool` só roda por clique e passa pela mesma permissão de quando o modelo chama a tool.
- **MUST**: as tools `a2ui_*` e as que o servidor marca só para o app nunca chegam ao modelo, nem o desenho
  do cartão: ele recebe o texto da resposta.
- **MUST**: conector desligado ou que falha é dito no cartão, que continua na tela.
- Fora: mini-apps em HTML (MCP Apps), que pedem uma área isolada própria.

## Balões da conversa

**MUST**: resposta maior que o balão abre na primeira linha e a rolagem fica onde o leitor deixou, também
enquanto o texto chega. O fim do texto visível esmaece e um botão leva ao texto inteiro no histórico.

**MUST**: `app.chatBubbles` (padrão ligado) mostra ou esconde os balões ao lado da Mika: a resposta, os
passos do turno, o que ela ouviu e os pensamentos proativos, na janela inteira e no dock de borda. O
botão do dock, `Ctrl+Shift+B`, a paleta, o menu de contexto e `WindowModeCard` gravam a mesma chave.

**MUST**: com os balões escondidos, a voz, o histórico e os cartões de resultado seguem iguais, e um
turno que falhou ainda mostra o balão, porque o botão de tentar de novo mora nele (`bubbleVisibility`).
Uma resposta que chega com os balões escondidos deixa um ponto no botão do dock até os balões ou o
histórico abrirem (`useUnseenReply`); exibir os balões por esse botão abre a resposta.

## Onboarding

**MUST**: o primeiro uso pede o mínimo: um provedor, uma credencial, um modelo. Persona e
relacionamento têm default utilizável.

**MUST**: pular a configuração é permitido, e o app diz claramente o que fica indisponível.

## Falha isolada

**MUST**: falha de um subsistema visual derruba só ele, nunca a janela.

> **Por quê:** sem WebGL o Pixi lança, e a exceção subia até a barreira raiz: máquina sem GPU
> (VM, área de trabalho remota, driver quebrado) perdia dock, HUD, chat e o botão de Configurações
> — tudo trocado por uma tela de erro fatal — quando o que faltava era só o desenho da personagem.

## Tipografia é empacotada

**MUST**: as fontes vêm do bundle. A CSP não permite host de fonte externo.

> **Por quê:** as três famílias vinham de `fonts.googleapis.com`. Num app que "roda local no PC do
> usuário", sem rede a folha nunca chegava e `--font-display: "Space Grotesk", serif` caía no
> `serif` do sistema: todo título do wizard e das Configurações em Times New Roman. E o app pingava
> o Google a cada janela aberta, com uma etapa de privacidade no próprio onboarding.

## Acessibilidade e idioma

**MUST**: a UI é navegável por teclado.

**MUST**: o foco visível é um só, derivado do acento, e vale para todo controle.

**MUST NOT**: repetir em texto o estado que o próprio controle já mostra.

> **Por quê:** cada `GlassToggle` trazia um selo "ATIVO"/"INATIVO" a 2cm do interruptor, em toda
> linha dos 17 painéis. Não acrescenta leitura — para leitor de tela o estado vem de
> `role="switch"` + `aria-checked`, e o selo era um `<span>` mudo.

**MUST**: textos de interface vivem em arquivo de tradução, não espalhados. (A **fala** da Mika não
é tradução — é gerada no idioma configurado. Ver [07](07-persona-and-relationship.md).)

**MUST**: gate `pnpm check:ui-i18n` (`scripts/checks/ui-i18n.mts`) pega texto de interface escrito
direto no código em vez de `t()`; `pnpm check:i18n-orphans` (`scripts/checks/i18n-orphans.mts`) pega
chave do dicionário que nenhum código cita.

> **Por quê:** a varredura por screenshot em en-US/ja-JP achou ~120 strings fixas espalhadas por 30
> arquivos, e cada tela enxugada deixava chaves órfãs para trás (133 numa só varredura) — cada uma
> custa 10 traduções mantidas para nada.
>
> O gate cobre também `packages/sdk-ui/src` e, além de texto entre tags e props, braço de ternário
> (`ok ? 'Salvo' : …`), `setError(…)`, `throw new Error('…')`, `addNotification(…)`, o fallback de
> `?? '…'`/`toDisplayError(e, '…')` e `alt=`. Texto com contagem usa `t(key, { count })`: a chave base é a
> forma `other`, e `<chave>.one/.few/.many` existem só nos idiomas cuja regra de `Intl.PluralRules` as usa
> (`i18n.plural.test.ts`). O idioma do SO só vale para perfil novo, e quem o grava é o Rust no primeiro boot
> (`config/locale.rs::seed_first_run`); o renderer só lê `settings-ui-prefs.locale`.
