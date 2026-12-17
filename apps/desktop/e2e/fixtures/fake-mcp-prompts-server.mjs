// Minimal MCP server over stdio (newline-delimited JSON-RPC) that offers one prompt, for skills.spec.ts.
import { createInterface } from 'node:readline'

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)

const PROMPT = {
  name: 'resumo',
  description: 'Resume um assunto em tres topicos',
  arguments: [{ name: 'tema', description: 'Assunto', required: false }],
}

const handlers = {
  initialize: (params) => ({
    protocolVersion: params.protocolVersion,
    capabilities: { prompts: {}, tools: {} },
    serverInfo: { name: 'e2e-prompts', version: '1.0.0' },
  }),
  'tools/list': () => ({ tools: [] }),
  'prompts/list': () => ({ prompts: [PROMPT] }),
  'prompts/get': (params) => ({
    messages: [
      {
        role: 'user',
        content: { type: 'text', text: `MCP_SKILL_CORPO: resuma ${params.arguments?.tema ?? 'o assunto'} em tres topicos.` },
      },
    ],
  }),
  ping: () => ({}),
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const request = JSON.parse(line)
  const handler = handlers[request.method]
  if (request.id === undefined) return
  if (!handler) return send({ id: request.id, error: { code: -32601, message: `unknown method ${request.method}` } })
  send({ id: request.id, result: handler(request.params ?? {}) })
})
