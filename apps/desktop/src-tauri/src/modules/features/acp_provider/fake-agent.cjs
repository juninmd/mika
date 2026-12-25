// Agente ACP de teste: fala o protocolo pelo stdio e, no cenário `tools`, chama por HTTP as tools que
// a Mika ofereceu, como um agente de verdade faria.
const readline = require('node:readline')

const scenario = process.argv[2]
const sessions = new Map()
let prompts = 0
const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
const say = (sessionId, text) =>
  send({
    method: 'session/update',
    params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } },
  })
const usage = { inputTokens: 10, outputTokens: 5, totalTokens: 15 }

const modelOption = (current) => [
  {
    id: 'model',
    category: 'model',
    type: 'select',
    currentValue: current,
    options: [
      { value: 'vendor/text', name: 'Text' },
      { value: 'vendor/vision', name: 'Vision' },
    ],
  },
]

async function rpc(server, method, params) {
  const headers = Object.fromEntries(server.headers.map((h) => [h.name, h.value]))
  const response = await fetch(server.url, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const body = await response.text()
  const line = body.split('\n').findLast((l) => l.includes('"jsonrpc"')) ?? body
  return JSON.parse(line.replace(/^data: ?/, '')).result
}

const callTool = async (server, person) =>
  (await rpc(server, 'tools/call', { name: 'get_mood', arguments: { person } })).content[0].text

async function answer(id, { sessionId, prompt }) {
  const session = sessions.get(sessionId)
  const text = prompt
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
  prompts += 1
  const number = prompts
  if (scenario === 'dies') {
    console.error('sem login')
    process.exit(1)
  }
  if (scenario === 'echo') {
    const images = prompt.filter((b) => b.type === 'image').map((b) => `${b.mimeType}:${b.data}`)
    say(sessionId, JSON.stringify({ model: session.model, images, text }))
  } else if (scenario === 'chat') {
    // Cenário do E2E: usa uma tool de leitura da Mika quando ela oferece e conta o que recebeu.
    const offered = session.server ? (await rpc(session.server, 'tools/list', {})).tools.map((t) => t.name) : []
    const used = offered.includes('get_system_info')
    if (used) await rpc(session.server, 'tools/call', { name: 'get_system_info', arguments: {} })
    const images = prompt.filter((b) => b.type === 'image').length
    say(sessionId, `Respondi pelo agente com ${session.model}. Tool usada: ${used}. Imagens: ${images}.`)
  } else if (session.server) {
    const moods = await Promise.all([callTool(session.server, 'Ana'), callTool(session.server, 'Bia')])
    say(sessionId, `prompt ${number}: ${moods.join(' | ')}`)
  } else {
    say(sessionId, `prompt ${number}: ${text}`)
  }
  send({ id, result: { stopReason: 'end_turn', usage } })
}

const handlers = {
  initialize: () => ({
    protocolVersion: 1,
    agentInfo: { name: 'Falso', version: '1' },
    agentCapabilities: { promptCapabilities: { image: true }, mcpCapabilities: { http: true } },
  }),
  'session/new': ({ mcpServers }) => {
    const sessionId = `s${sessions.size + 1}`
    sessions.set(sessionId, { model: 'vendor/text', server: mcpServers[0] })
    return { sessionId, configOptions: modelOption('vendor/text') }
  },
  'session/set_config_option': ({ sessionId, value }) => {
    sessions.get(sessionId).model = value
    return { configOptions: modelOption(value) }
  },
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (method === 'session/prompt') answer(id, params)
  else if (handlers[method]) send({ id, result: handlers[method](params) })
  else if (id !== undefined) send({ id, error: { code: -32601, message: 'method not found' } })
})
