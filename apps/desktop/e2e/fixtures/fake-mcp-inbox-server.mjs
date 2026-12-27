// Minimal MCP server over stdio with one tool, the inbox of a test account, for desktop-widgets.spec.ts.
import { createInterface } from 'node:readline'

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)

const INBOX = [
  { from: 'ana@example.com', subject: 'Reunião amanhã às 10h' },
  { from: 'contas@example.com', subject: 'Fatura de dezembro' },
]

const handlers = {
  initialize: (params) => ({
    protocolVersion: params.protocolVersion,
    capabilities: { tools: {} },
    serverInfo: { name: 'e2e-inbox', version: '1.0.0' },
  }),
  'tools/list': () => ({
    tools: [{ name: 'list_emails', description: 'Unread e-mails of the user', inputSchema: { type: 'object', properties: {} } }],
  }),
  'tools/call': () => ({ content: [{ type: 'text', text: JSON.stringify(INBOX) }] }),
  ping: () => ({}),
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const request = JSON.parse(line)
  const handler = handlers[request.method]
  if (request.id === undefined) return
  if (!handler) return send({ id: request.id, error: { code: -32601, message: `unknown method ${request.method}` } })
  send({ id: request.id, result: handler(request.params ?? {}) })
})
