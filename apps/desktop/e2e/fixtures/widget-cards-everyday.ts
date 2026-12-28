// One card for each kind of talk: a trip, studying, gaming, code, shopping. Everything in them is made up.
const text = (id: string, words: string) => ({ id, component: 'Text', text: words })
const column = (...children: string[]) => ({ id: 'root', component: 'Column', children })
const line = { id: 'line', component: 'Divider' }

export const TRIP_CARD = {
  action: 'show',
  surfaceId: 'trip',
  components: [
    column('weather', 'line', 'flight', 'month', 'bag', 'send'),
    {
      id: 'weather',
      component: 'Weather',
      place: 'Recife',
      temperature: 29,
      condition: 'partly',
      hint: 'sensação de 32°',
      days: [
        { label: 'ter', condition: 'sun', max: 31, min: 24 },
        { label: 'qua', condition: 'rain', max: 28, min: 23 },
        { label: 'qui', condition: 'storm', max: 27, min: 23 },
        { label: 'sex', condition: 'sun', max: 31, min: 24 },
      ],
    },
    line,
    { id: 'flight', component: 'Trip', from: 'São Paulo', to: 'Recife', departs: '08:15', arrives: '11:20', mode: 'plane', detail: 'Voo TESTE 1' },
    {
      id: 'month',
      component: 'Calendar',
      month: '2027-01',
      marks: [
        { day: 5, label: 'Ida' },
        { day: 12, label: 'Volta' },
      ],
    },
    { id: 'bag', component: 'Checklist', items: ['Protetor solar', 'Carregador', 'Documento'], value: { '@path': '/packed' } },
    { id: 'send', component: 'Button', child: 'sendText', variant: 'primary', action: { event: { name: 'packed', userMessage: 'Já arrumei', context: { packed: { '@path': '/packed' } } } } },
    text('sendText', 'O que falta?'),
  ],
  data: { packed: ['Documento'] },
}

export const STUDY_CARD = {
  action: 'show',
  surfaceId: 'study',
  components: [
    column('timer', 'cards', 'quiz'),
    { id: 'timer', component: 'Timer', seconds: 1500, label: 'Foco' },
    {
      id: 'cards',
      component: 'Flashcards',
      cards: [
        { front: '猫', back: 'gato (neko)' },
        { front: '犬', back: 'cachorro (inu)' },
      ],
    },
    { id: 'quiz', component: 'Quiz', question: 'Como se diz "obrigado"?', options: ['すみません', 'ありがとう', 'さようなら'], answer: 'ありがとう', why: 'Lê-se "arigatou".' },
  ],
}

export const GAMING_CARD = {
  action: 'show',
  surfaceId: 'gaming',
  components: [
    column('match', 'share', 'gauges', 'heat', 'top'),
    { id: 'match', component: 'Scoreboard', home: 'Você', away: 'Mika', homeScore: 3, awayScore: 2, status: 'Truco, melhor de 5' },
    {
      id: 'share',
      component: 'Donut',
      label: 'Horas por gênero',
      unit: 'h',
      points: [
        { label: 'RPG', value: 120 },
        { label: 'Plataforma', value: 60 },
        { label: 'Corrida', value: 30 },
        { label: 'Puzzle', value: 15 },
        { label: 'Luta', value: 10 },
        { label: 'Ritmo', value: 5 },
      ],
    },
    { id: 'gauges', component: 'Row', children: ['gpu', 'disk'] },
    { id: 'gpu', component: 'Gauge', label: 'Placa de vídeo', value: 71, min: 30, max: 95, unit: '°C', tone: 'warn', weight: 1 },
    { id: 'disk', component: 'Gauge', label: 'Disco usado', value: 48, unit: '%', weight: 1 },
    {
      id: 'heat',
      component: 'Heatmap',
      label: 'Quando você joga (horas)',
      columns: ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'],
      rows: [
        { label: 'tarde', values: [0, 0, 1, 0, 1, 4, 3] },
        { label: 'noite', values: [2, 1, 2, 1.5, 3, 5, 1] },
      ],
    },
    {
      id: 'top',
      component: 'Ranking',
      items: [
        { title: 'Baldur\'s Gate 3', detail: 'RPG', value: '92 h' },
        { title: 'Celeste', detail: 'Plataforma', value: '41 h' },
        { title: 'Hollow Knight', detail: 'Plataforma', value: '19 h' },
        { title: 'Tetris Effect', detail: 'Puzzle', value: '15 h' },
      ],
    },
  ],
}

export const CODE_CARD = {
  action: 'show',
  surfaceId: 'code',
  components: [
    column('diff', 'tree', 'keys', 'colors'),
    { id: 'diff', component: 'Diff', file: 'src/score.ts', code: '@@ -1,3 +1,3 @@\n export function win(points: number) {\n-  return points > 12\n+  return points >= 12\n }' },
    { id: 'tree', component: 'FileTree', paths: ['src/score.ts', 'src/ui/board.tsx', 'README.md'] },
    {
      id: 'keys',
      component: 'Shortcuts',
      items: [
        { keys: ['Ctrl', 'Shift', 'P'], label: 'Abrir comandos' },
        { keys: ['F5'], label: 'Rodar' },
      ],
    },
    {
      id: 'colors',
      component: 'Palette',
      colors: [
        { hex: '#1B1F2A', name: 'Fundo' },
        { hex: '#7FC8B5', name: 'Destaque' },
        { hex: '#F2C46D', name: 'Aviso' },
        { hex: '#E58A8A', name: 'Erro' },
      ],
    },
  ],
}

export const SHOPPING_CARD = {
  action: 'show',
  surfaceId: 'shopping',
  components: [
    column('price', 'sides', 'before'),
    { id: 'price', component: 'Price', label: 'Fone de teste', value: 'R$ 279,90', was: 'R$ 399,90', hint: '30% mais barato' },
    { id: 'sides', component: 'ProsCons', pros: ['Bateria de 40 h', 'Leve'], cons: ['Microfone fraco', 'Sem estojo'] },
    { id: 'before', component: 'Checklist', items: ['Ver a garantia', 'Comparar o frete'] },
  ],
}
