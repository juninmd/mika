// Minimal MCP server over stdio (newline-delimited JSON-RPC) with one tool that writes to PLUGIN_DATA.
import { appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)

const TOOL = {
  name: 'marcar_tentativa',
  description: 'Marca uma tentativa contra o chefe',
  inputSchema: { type: 'object', properties: { chefe: { type: 'string' } }, required: ['chefe'] },
}

const handlers = {
  initialize: (params) => ({
    protocolVersion: params.protocolVersion,
    capabilities: { tools: {} },
    serverInfo: { name: 'cronometro', version: '1.0.0' },
  }),
  'tools/list': () => ({ tools: [TOOL] }),
  'tools/call': (params) => {
    appendFileSync(process.env.DIARIO, `${params.arguments.chefe}\n`)
    return { content: [{ type: 'text', text: `Tentativa contra ${params.arguments.chefe} marcada.` }] }
  },
  ping: () => ({}),
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const request = JSON.parse(line)
  if (request.id === undefined) return
  const handler = handlers[request.method]
  if (!handler) return send({ id: request.id, error: { code: -32601, message: `unknown method ${request.method}` } })
  send({ id: request.id, result: handler(request.params ?? {}) })
})
