// Cards a real model could compose with the components of Mika's own catalog. Everything in them is made up.
const text = (id: string, words: string) => ({ id, component: 'Text', text: words })
const column = (...children: string[]) => ({ id: 'root', component: 'Column', children })
const HOUR = 3_600_000

export const WEEK_CARD = {
  action: 'show',
  surfaceId: 'week',
  components: [
    column('title', 'stats', 'days', 'games', 'goal', 'tip'),
    text('title', '### Sua semana de jogo'),
    { id: 'stats', component: 'Row', children: ['total', 'best', 'streak'], align: 'start' },
    { id: 'total', component: 'Stat', label: 'Total', value: '14,5 h', hint: '+2 h', tone: 'ok', weight: 1 },
    { id: 'best', component: 'Stat', label: 'Maior dia', value: 'Sábado', weight: 1 },
    { id: 'streak', component: 'Stat', label: 'Seguidos', value: 6, hint: 'dias', weight: 1 },
    { id: 'days', component: 'Chart', kind: 'line', label: 'Horas por dia', unit: 'h', points: { '@path': '/days' } },
    { id: 'games', component: 'Chart', label: 'Por jogo', unit: 'h', points: { '@path': '/games' } },
    { id: 'goal', component: 'Progress', label: 'Meta de conquistas', value: 18, max: 24 },
    { id: 'tip', component: 'Callout', tone: 'warn', title: 'Dormiu pouco na sexta', text: 'Você parou às 3h20 e acordou cedo.' },
  ],
  data: {
    days: [
      { label: 'seg', value: 1 },
      { label: 'ter', value: 1.5 },
      { label: 'qua', value: 0.5 },
      { label: 'qui', value: 2 },
      { label: 'sex', value: 3.5 },
      { label: 'sáb', value: 5 },
      { label: 'dom', value: 1 },
    ],
    games: [
      { label: 'Hollow Knight', value: 8 },
      { label: 'Celeste', value: 4.5 },
      { label: 'Stardew Valley', value: 2 },
    ],
  },
}

export const ORDER_CARD = {
  action: 'show',
  surfaceId: 'order',
  components: [
    column('head', 'facts', 'line', 'steps', 'left'),
    { id: 'head', component: 'Row', children: ['title', 'status'], justify: 'spaceBetween' },
    text('title', '### Teclado novo'),
    { id: 'status', component: 'Badge', text: 'A caminho', tone: 'ok' },
    {
      id: 'facts',
      component: 'Details',
      items: [
        { label: 'Pedido', value: 'TESTE-0001' },
        { label: 'Loja', value: 'Loja de exemplo' },
        { label: 'Total', value: 'R$ 349,90' },
      ],
    },
    { id: 'line', component: 'Divider' },
    {
      id: 'steps',
      component: 'Timeline',
      items: [
        { title: 'Pedido confirmado', time: '22/12', state: 'done' },
        { title: 'Saiu do depósito', time: '24/12', state: 'done' },
        { title: 'Em rota de entrega', detail: 'Última parada: São Paulo', time: 'hoje', state: 'current' },
        { title: 'Entregue', state: 'pending' },
      ],
    },
    { id: 'left', component: 'Countdown', label: 'Chega em até', until: { '@path': '/until' } },
  ],
  get data() {
    return { until: new Date(Date.now() + 3 * HOUR).toISOString() }
  },
}

export const GAMES_CARD = {
  action: 'show',
  surfaceId: 'games',
  components: [
    column('title', 'table', 'score', 'list', 'code'),
    text('title', '### Celeste ou Hades?'),
    {
      id: 'table',
      component: 'Table',
      columns: ['Jogo', 'Gênero', 'Horas'],
      rows: [
        ['Celeste', 'Plataforma', 8],
        ['Hades', 'Roguelike', 22],
      ],
    },
    { id: 'score', component: 'Rating', value: 4.5, label: 'Minha nota para Celeste' },
    { id: 'list', component: 'List', children: { path: '/links', componentId: 'link' } },
    {
      id: 'link',
      component: 'ListItem',
      icon: 'play',
      title: { '@path': 'title' },
      subtitle: { '@path': 'about' },
      detail: { '@path': 'length' },
      action: { event: { name: 'pick', userMessage: 'Quero este', context: { game: { '@path': 'title' } } } },
    },
    { id: 'code', component: 'CodeBlock', language: 'bash', code: 'steam steam://run/504230' },
  ],
  data: {
    links: [
      { title: 'Celeste', about: 'Curto, difícil e com uma história linda', length: '8 h' },
      { title: 'Hades', about: 'Cada fuga é diferente', length: '22 h' },
    ],
  },
}
