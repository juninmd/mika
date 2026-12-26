// Minimal ACP agent over stdio for E2E: one prompt plays thinking -> tool -> failed tool -> done,
// with pauses so the avatar shows each step. Same JSON-RPC 2.0 framing as the Rust tests' mock.
import { createInterface } from 'node:readline'

// Optional first argument: a longer step, for work that outlives several chat turns.
const STEP_MS = Number(process.argv[2] ?? 1500)
// Optional second argument `permission`: the agent stops at its tool until the user answers.
const ASKS_PERMISSION = process.argv[3] === 'permission'
const answers = new Map()
const select = (id, choices) => ({
  id,
  category: id,
  type: 'select',
  name: id,
  currentValue: choices[0][0],
  options: choices.map(([value, name]) => ({ value, name })),
})
const CONFIG_OPTIONS = [
  select('model', [['default', 'Recomendado'], ['opus', 'Opus'], ['sonnet', 'Sonnet'], ['haiku', 'Haiku']]),
  select('mode', [['default', 'Manual'], ['plan', 'Planejar']]),
]
const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
const update = (sessionId, body) => send({ method: 'session/update', params: { sessionId, update: body } })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function askPermission(sessionId) {
  const id = `permission-${answers.size + 1}`
  const options = [
    { optionId: 'allow', name: 'Permitir uma vez', kind: 'allow_once' },
    { optionId: 'reject', name: 'Recusar', kind: 'reject_once' },
  ]
  const toolCall = { toolCallId: 't1', title: 'pnpm test', kind: 'execute', rawInput: { command: 'pnpm test' } }
  send({ id, method: 'session/request_permission', params: { sessionId, toolCall, options } })
  return new Promise((resolve) => answers.set(id, resolve))
}

const STEPS = ['Ler o projeto', 'Rodar os testes', 'Corrigir o teste']
const plan = (sessionId, done) =>
  update(sessionId, {
    sessionUpdate: 'plan',
    entries: STEPS.map((content, index) => ({ content, priority: 'medium', status: index < done ? 'completed' : 'pending' })),
  })

async function prompt(id, sessionId) {
  plan(sessionId, 0)
  update(sessionId, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Lendo o projeto…' } })
  await sleep(STEP_MS)
  plan(sessionId, 1)
  update(sessionId, { sessionUpdate: 'tool_call', toolCallId: 't1', title: 'pnpm test', kind: 'execute', status: 'in_progress' })
  if (ASKS_PERMISSION) await askPermission(sessionId)
  await sleep(STEP_MS)
  update(sessionId, { sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'failed' })
  await sleep(STEP_MS)
  update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Corrigi o teste. PR aberto: https://github.com/exemplo/loja/pull/390' } })
  send({ id, result: { stopReason: 'end_turn' } })
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const message = JSON.parse(line)
  if (!message.method) {
    answers.get(message.id)?.(message.result)
  } else if (message.method === 'initialize') {
    send({ id: message.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true }, agentInfo: { name: 'Fake ACP', version: '1.0.0' } } })
  } else if (message.method === 'session/new') {
    send({ id: message.id, result: { sessionId: 'fake-session', configOptions: CONFIG_OPTIONS } })
  } else if (message.method === 'session/prompt') {
    void prompt(message.id, message.params.sessionId)
  } else if (message.id !== undefined && message.method) {
    send({ id: message.id, result: {} })
  }
})
