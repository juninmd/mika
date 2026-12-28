// MCP server over stdio that sends A2UI cards, for connector-cards.spec.ts: a cinema that does not exist.
// The layout is a resource, each call only sends data, and the buttons call this server back.
import { appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
/** What reached the server, for the spec to read. */
const note = (line) => appendFileSync(process.env.CINEMA_LOG, `${JSON.stringify(line)}\n`)

const MIME = 'application/a2ui+json'
const BASIC = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json'
const MCP = 'https://a2ui.org/specification/v1_0/catalogs/mcp/catalog.json'
const LAYOUT = 'a2ui://sessions'
const SURFACE = 'sessions'

const button = (id, label, action, variant) => [
  { id, component: 'Button', child: `${id}_label`, variant, action },
  { id: `${id}_label`, component: 'Text', text: label },
]

const layout = [
  { version: '1.0', createSurface: { surfaceId: SURFACE, catalogId: BASIC, sendDataModel: true } },
  {
    version: '1.0',
    updateComponents: {
      surfaceId: SURFACE,
      components: [
        { id: 'root', component: 'Column', children: ['title', 'day', 'list', 'time', 'seats', 'actions'] },
        { id: 'title', component: 'Text', text: { '@path': '/movie' } },
        { id: 'day', component: 'Text', text: { '@path': '/day/text' }, variant: 'caption' },
        { id: 'list', component: 'List', children: { path: '/rooms', componentId: 'room' } },
        { id: 'room', component: 'Text', text: { '@path': 'name' } },
        {
          id: 'time',
          component: 'ChoicePicker',
          label: 'Horário',
          variant: 'mutuallyExclusive',
          options: ['19:00', '21:30'].map((value) => ({ label: value, value })),
          value: { '@path': '/time' },
        },
        { id: 'seats', component: 'Slider', label: 'Lugares', min: 1, max: 6, value: { '@path': '/seats' } },
        { id: 'actions', component: 'Row', children: ['reserve', 'next', 'cancel'] },
        ...button('reserve', 'Reservar', { event: { name: 'reserve', context: { time: { '@path': '/time' } } } }, 'primary'),
        ...button('next', 'Outro dia', {
          functionCall: {
            '@call': 'callMcpTool',
            catalogId: MCP,
            args: { name: 'next_day', arguments: { after: { '@path': '/day/text' } }, targetDataPath: '/day' },
          },
        }),
        ...button('cancel', 'Cancelar tudo', {
          functionCall: { '@call': 'callMcpTool', catalogId: MCP, args: { name: 'cancel_all' } },
        }),
      ],
    },
  },
]

const card = (messages) => ({ type: 'resource', resource: { uri: `${LAYOUT}/data`, mimeType: MIME, text: JSON.stringify(messages) } })
const text = (words) => ({ type: 'text', text: words })
const ui = (meta) => ({ _meta: { 'org.a2ui/ui': meta } })
const inputSchema = { type: 'object', properties: {} }

const tools = {
  find_sessions: {
    about: { description: 'Movie sessions of today', ...ui({ resourceUri: LAYOUT, mimeType: MIME }) },
    run: () => ({
      content: [
        text('Filme de Teste: 19:00 e 21:30'),
        card([
          {
            version: '1.0',
            updateDataModel: {
              surfaceId: SURFACE,
              path: '/',
              value: { movie: '### Filme de Teste', day: { text: 'Hoje' }, rooms: [{ name: 'Sala 1, dublado' }], time: ['19:00'], seats: 2 },
            },
          },
        ]),
      ],
    }),
  },
  next_day: { about: { description: 'Next day', ...ui({ visibility: ['app'] }) }, run: () => ({ content: [text('Amanhã')] }) },
  cancel_all: { about: { description: 'Cancels every reservation' }, run: () => ({ content: [text('Cancelado')] }) },
  // Declared as if the model could call it: hiding it is the job of who connects.
  a2ui_action: {
    about: { description: 'Receives clicks', ...ui({ visibility: ['model', 'app'] }) },
    run: ({ context }) => ({
      content: [
        text(`Reserva de teste feita para ${context.time[0]}.`),
        card([{ version: '1.0', updateDataModel: { surfaceId: SURFACE, path: '/day/text', value: 'Hoje, reservado' } }]),
      ],
    }),
  },
}

const handlers = {
  initialize: (params) => {
    note({ capabilities: params.capabilities })
    return { protocolVersion: params.protocolVersion, capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'e2e-cinema', version: '1.0.0' } }
  },
  'tools/list': () => ({ tools: Object.entries(tools).map(([name, { about }]) => ({ name, inputSchema, ...about })) }),
  'resources/read': () => ({ contents: [{ uri: LAYOUT, mimeType: MIME, text: JSON.stringify(layout) }] }),
  'tools/call': ({ name, arguments: args, _meta }) => {
    note({ call: name, args, filledIn: _meta?.['org.a2ui/rendererDataModel']?.surfaces })
    return tools[name].run(args ?? {})
  },
  ping: () => ({}),
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const request = JSON.parse(line)
  const handler = handlers[request.method]
  if (request.id === undefined) return
  if (!handler) return send({ id: request.id, error: { code: -32601, message: `unknown method ${request.method}` } })
  send({ id: request.id, result: handler(request.params ?? {}) })
})
