// MCP server over stdio that explains itself on connecting and has one tool with a very long answer,
// for long-answer.spec.ts.
import { createInterface } from 'node:readline'

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)

const pages = Array.from({ length: 600 }, (_, n) => `Página ${n + 1}: instruções gerais da estação espacial, sem nada de especial.`)
pages[590] = 'Página 591: o código da comporta é ORION-7391.'

const handlers = {
  initialize: (params) => ({
    protocolVersion: params.protocolVersion,
    capabilities: { tools: {} },
    serverInfo: { name: 'e2e-manual', version: '1.0.0' },
    instructions: 'Use ler_manual para qualquer dúvida sobre a estação.\nO manual é longo: os códigos ficam nas últimas páginas.',
  }),
  'tools/list': () => ({ tools: [{ name: 'ler_manual', description: 'Devolve o manual da estação inteiro', inputSchema: { type: 'object', properties: {} } }] }),
  'tools/call': () => ({ content: [{ type: 'text', text: pages.join('\n') }] }),
  'prompts/list': () => ({ prompts: [] }),
  ping: () => ({}),
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const request = JSON.parse(line)
  if (request.id === undefined) return
  const handler = handlers[request.method]
  if (!handler) return send({ id: request.id, error: { code: -32601, message: `unknown method ${request.method}` } })
  send({ id: request.id, result: handler(request.params ?? {}) })
})
