// What a real model would call for the requests of the `desktop-widgets`, `widget-components`, `market-quote` and `live-cards` specs, one step per round trip.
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
