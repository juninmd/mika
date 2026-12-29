// What a real model would call for the requests of the `desktop-widgets`, `widget-components`, `market-quote`, `live-cards`, `picture-cards`, `data-cards` and `game-cards` specs, one step per round trip.
// Every address and number here is a reserved test one: nobody is on the other side.
import { GAMES_CARD, ORDER_CARD, WEEK_CARD } from './widget-cards'
import { CODE_CARD, GAMING_CARD, SHOPPING_CARD, STUDY_CARD, TRIP_CARD } from './widget-cards-everyday'

export const TEST_PHONE = '+55 11 90000-0000'

type Call = { name: string; args: unknown }

const INBOX_CARD = {
  action: 'show',
  surfaceId: 'inbox',
  components: [
    { id: 'root', component: 'Column', children: ['title', 'list', 'tone', 'reply'] },
    { id: 'title', component: 'Text', text: '### 2 e-mails novos' },
    { id: 'list', component: 'List', children: { path: '/mails', componentId: 'mail' } },
    { id: 'mail', component: 'Card', child: 'mailBody' },
    { id: 'mailBody', component: 'Column', children: ['subject', 'from'] },
    { id: 'subject', component: 'Text', text: { '@path': 'subject' } },
    { id: 'from', component: 'Text', text: { '@path': 'from' }, variant: 'caption' },
    {
      id: 'tone',
      component: 'ChoicePicker',
      label: 'Tom da resposta',
      variant: 'mutuallyExclusive',
      options: [
        { label: 'Formal', value: 'formal' },
        { label: 'Leve', value: 'leve' },
      ],
      value: { '@path': '/tone' },
    },
    { id: 'replyLabel', component: 'Text', text: 'Responder Ana' },
    {
      id: 'reply',
      component: 'Button',
      child: 'replyLabel',
      variant: 'primary',
      action: { event: { name: 'reply', userMessage: 'Responde a Ana', context: { tone: { '@path': '/tone' } } } },
    },
  ],
  data: {
    tone: ['formal'],
    mails: [
      { subject: 'Reunião amanhã às 10h', from: 'ana@example.com' },
      { subject: 'Fatura de dezembro', from: 'contas@example.com' },
    ],
  },
}

const SCENARIOS: Array<{ asked: string; calls: Call[]; reply: string }> = [
  {
    asked: 'abre a calculadora, abaixa o volume e abre o example.com',
    calls: [
      { name: 'desktop', args: { action: 'launch', target: 'calculadora' } },
      { name: 'pc_control', args: { action: 'volume', direction: 'down' } },
      { name: 'desktop', args: { action: 'launch', target: 'https://example.com/' } },
    ],
    reply: 'Prontinho! Calculadora aberta, volume mais baixo e o site no navegador.',
  },
  {
    asked: 'manda um WhatsApp pro número de teste dizendo que chego em 10 minutos',
    calls: [{ name: 'widget', args: { action: 'message', channel: 'whatsapp', to: TEST_PHONE, body: 'Chego em 10 minutos!' } }],
    reply: 'Deixei a mensagem pronta aqui do lado. Confere e aperta para abrir no WhatsApp!',
  },
  {
    asked: 'veja meus e-mails',
    calls: [
      { name: 'mcp_e2e_inbox_list_emails', args: {} },
      { name: 'widget', args: INBOX_CARD },
    ],
    reply: 'Chegaram dois e-mails. O da Ana é sobre a reunião de amanhã.',
  },
  {
    asked: 'tem sessão de cinema hoje?',
    calls: [{ name: 'mcp_e2e_cinema_find_sessions', args: {} }],
    reply: 'Tem duas sessões hoje, às 19h e às 21h30. Escolhe aí do lado!',
  },
  {
    asked: 'mostra o resumo rápido de teste',
    calls: [
      {
        name: 'widget',
        args: {
          action: 'show',
          surfaceId: 'pin-demo',
          seconds: 20,
          components: [
            { id: 'root', component: 'Column', children: ['title', 'body'] },
            { id: 'title', component: 'Text', text: '### Resumo rápido' },
            { id: 'body', component: 'Text', text: 'Três coisas para hoje: revisar, testar e entregar.' },
          ],
          data: {},
        },
      },
    ],
    reply: 'Deixei o resumo rápido aí do lado!',
  },
  {
    asked: 'como foi minha semana de jogo?',
    calls: [{ name: 'widget', args: WEEK_CARD }],
    reply: 'Foram 14 horas e meia, quase tudo no sábado. Deixei o resumo aqui do lado!',
  },
  {
    asked: 'cadê meu teclado novo?',
    calls: [{ name: 'widget', args: ORDER_CARD }],
    reply: 'Está em rota de entrega e chega hoje!',
  },
  {
    asked: 'Celeste ou Hades, qual eu jogo?',
    calls: [{ name: 'widget', args: GAMES_CARD }],
    reply: 'Celeste, se você quer algo curto. Escolhe aí do lado!',
  },
  {
    asked: 'me ajuda com a viagem de teste',
    calls: [{ name: 'widget', args: TRIP_CARD }],
    reply: 'Vai fazer sol! Marca o que já está na mala.',
  },
  {
    asked: 'bora estudar japonês?',
    calls: [{ name: 'widget', args: STUDY_CARD }],
    reply: 'Bora! Começa pelos cartões e depois responde a pergunta.',
  },
  {
    asked: 'como está o meu ano nos jogos?',
    calls: [{ name: 'widget', args: GAMING_CARD }],
    reply: 'Você jogou mais RPG do que tudo!',
  },
  {
    asked: 'o que mudou no meu projeto de teste?',
    calls: [{ name: 'widget', args: CODE_CARD }],
    reply: 'Só uma linha, mas ela conserta o bug.',
  },
  {
    asked: 'vale a pena esse fone de teste?',
    calls: [{ name: 'widget', args: SHOPPING_CARD }],
    reply: 'Pelo preço de hoje, vale!',
  },
  {
    asked: 'quanto tá o dólar?',
    calls: [{ name: 'market_quote', args: { symbols: ['USD/BRL'], title: 'Dólar hoje' } }],
    reply: 'O dólar está em R$ 5,43, com queda de 0,42% no dia.',
  },
  {
    asked: 'e o euro e o Ibovespa?',
    calls: [{ name: 'market_quote', args: { symbols: ['EUR=BRL', 'Ibovespa'], title: 'Mercado hoje' } }],
    reply: 'Os dois subiram: euro a R$ 6,12 e Ibovespa em 123.456 pontos.',
  },
  {
    asked: 'quanto é 15% de 349?',
    calls: [{ name: 'calculator', args: { action: 'evaluate', expression: '349 * 0.15' } }],
    reply: 'Dá 52,35.',
  },
  {
    asked: 'me lembra em 1 minuto de tirar o bolo',
    calls: [{ name: 'reminder', args: { action: 'schedule', subject: 'Tirar o bolo do forno', amount: 1, unit: 'minutes' } }],
    reply: 'Combinado, te aviso em um minuto!',
  },
  {
    asked: 'pesquisa sobre auroras boreais',
    calls: [{ name: 'web', args: { action: 'search', query: 'auroras boreais' } }],
    reply: 'É a luz que aparece quando o vento solar encontra a atmosfera. Deixei as fontes aí do lado.',
  },
  {
    asked: 'me dê uma imagem do Cavaleiro de Vidro',
    calls: [{ name: 'web', args: { action: 'pictures', query: 'Cavaleiro de Vidro', from: 'Torre do Eco' } }],
    reply: 'Olha ele aí!',
  },
  {
    asked: 'como consigo a Espada do Eco?',
    calls: [{ name: 'game_knowledge', args: { action: 'ask', game: 'Torre do Eco', topic: 'onde pegar a Espada do Eco', query: 'Echo Sword' } }],
    reply: 'Deixei o caminho todo aí do lado!',
  },
  {
    asked: 'vai chover amanhã em Cidade Teste?',
    calls: [{ name: 'weather', args: { place: 'Cidade Teste', day: 1 } }],
    reply: 'Vai sim! 80% de chance, principalmente à tarde. Leva guarda-chuva.',
  },
  {
    asked: 'quanto é 349 dólares em reais?',
    calls: [{ name: 'market_quote', args: { symbols: ['USDBRL=X'], amount: 349 } }],
    reply: 'Dá uns R$ 1.895,80.',
  },
  {
    asked: 'fica de olho no dólar e me avisa se cair de 5,50 ou passar de 6',
    calls: [{ name: 'market_quote', args: { symbols: ['USDBRL=X'], title: 'Dólar', follow: 'start', below: 5.5, above: 6 } }],
    reply: 'Já está abaixo de 5,50! Continuo de olho nos 6 reais.',
  },
  {
    asked: 'acompanha o euro também',
    calls: [{ name: 'market_quote', args: { symbols: ['EURBRL=X'], follow: 'start' } }],
    reply: 'De olho no euro também!',
  },
  {
    asked: 'bom dia, Mika!',
    calls: [{ name: 'day_briefing', args: { agenda: [{ time: '10:00', title: 'Reunião de teste' }] } }],
    reply: 'Bom dia! Hoje tem reunião às 10h e deve fazer calor.',
  },
  {
    asked: 'que música é essa?',
    calls: [{ name: 'now_playing', args: {} }],
    reply: 'É Música de Teste, da Banda de Teste!',
  },
  {
    asked: 'onde pego a Espada do Eco?',
    calls: [{ name: 'game_knowledge', args: { action: 'ask', game: 'Torre do Eco', topic: 'onde pegar a Espada do Eco', query: 'Echo Sword' } }],
    reply: 'Deixei uma pista ali do lado, sem entregar tudo.',
  },
  {
    asked: '▣ [Cartão] Quero mais ajuda',
    calls: [{ name: 'game_knowledge', args: { action: 'ask', game: 'Torre do Eco', topic: 'onde pegar a Espada do Eco', query: 'Echo Sword', helpLevel: 'solution' } }],
    reply: 'Agora vai o caminho todo, com o lugar no mapa!',
  },
  {
    asked: 'quero ver imagens da Espada do Eco',
    calls: [{ name: 'game_knowledge', args: { action: 'pictures', game: 'Torre do Eco', query: 'Echo Sword' } }],
    reply: 'Olha que linda!',
  },
  {
    asked: 'quanto custa a Espada do Eco no Torre do Eco 2?',
    calls: [{ name: 'game_knowledge', args: { action: 'ask', game: 'Torre do Eco 2', topic: 'preço da Espada do Eco', query: 'Echo Sword', helpLevel: 'solution' } }],
    reply: 'Custa 2700.',
  },
  {
    asked: 'mostra a Arena de Vidro do Torre do Eco 2',
    calls: [{ name: 'game_knowledge', args: { action: 'map', game: 'Torre do Eco 2', query: 'Glass Arena' } }],
    reply: 'Aqui, com o nome de cada canto.',
  },
  {
    asked: 'onde fica o Palace na Arena de Vidro?',
    calls: [{ name: 'game_knowledge', args: { action: 'map', game: 'Torre do Eco 2', query: 'Palace Glass Arena' } }],
    reply: 'Marquei no mapa.',
  },
  {
    asked: 'como passo da Escada dos Sinos no Torre do Eco 2?',
    calls: [{ name: 'game_knowledge', args: { action: 'ask', game: 'Torre do Eco 2', topic: 'passar da Escada dos Sinos', query: 'The Bell Stairs', helpLevel: 'solution' } }],
    reply: 'Passo a passo no cartão.',
  },
  {
    asked: 'mostra o mapa do Torre do Eco',
    calls: [{ name: 'game_knowledge', args: { action: 'map', game: 'Torre do Eco', query: 'Ilha do Eco' } }],
    reply: 'Aí está a ilha inteira.',
  },
  {
    asked: 'quanto tá o Torre do Eco na Steam?',
    calls: [{ name: 'steam', args: { action: 'store', query: 'Torre do Eco' } }],
    reply: 'Tá com 40% de desconto!',
  },
  {
    asked: '▣ [Cartão] O que há de novo?',
    calls: [{ name: 'steam', args: { action: 'news', query: 'Torre do Eco' } }],
    reply: 'Saiu atualização nova!',
  },
  {
    asked: 'que jogo tá de graça agora?',
    calls: [{ name: 'game_knowledge', args: { action: 'free' } }],
    reply: 'Tem dois para pegar!',
  },
  {
    asked: 'qual o recorde mundial de Torre do Eco?',
    calls: [{ name: 'game_knowledge', args: { action: 'records', game: 'Torre do Eco' } }],
    reply: 'Menos de 25 minutos!',
  },
  {
    asked: 'quando sai o próximo episódio de Sinos da Ilha?',
    calls: [{ name: 'anime', args: { action: 'about', title: 'Sinos da Ilha' } }],
    reply: 'Falta pouco para o episódio 5!',
  },
  {
    asked: 'que anime sai hoje?',
    calls: [{ name: 'anime', args: { action: 'schedule', day: 0 } }],
    reply: 'Hoje tem dois.',
  },
  {
    asked: 'rola 4d6 e tira o menor',
    calls: [{ name: 'dice', args: { action: 'roll', notation: '4d6dl1' } }],
    reply: 'Rolei!',
  },
  {
    asked: 'como está meu PC?',
    calls: [{ name: 'get_system_info', args: {} }],
    reply: 'Tá tranquilo.',
  },
  {
    asked: 'quais são as minhas rotinas?',
    calls: [{ name: 'routine', args: { action: 'list' } }],
    reply: 'São essas.',
  },
]

const role = (message: unknown) => (message as { role?: string } | undefined)?.role

function scenarioOf(messages: unknown[], textOf: (message: unknown) => string) {
  const last = messages.findLastIndex((message) => role(message) === 'user')
  if (last < 0) return null
  const asked = textOf(messages[last]).trimStart()
  const scenario = SCENARIOS.find((entry) => asked.startsWith(entry.asked))
  return scenario ? { ...scenario, done: messages.slice(last).filter((message) => role(message) === 'tool').length } : null
}

/** The next call of the scenario the last user message asks for; null when it is over (or not one of these). */
export function widgetCallFor(messages: unknown[], textOf: (message: unknown) => string): Call | null {
  const scenario = scenarioOf(messages, textOf)
  return scenario?.calls[scenario.done] ?? null
}

/** What she says once the calls are over. */
export function widgetReplyFor(messages: unknown[], textOf: (message: unknown) => string): string | null {
  return scenarioOf(messages, textOf)?.reply ?? null
}
