/**
 * OpenAI-compatible loopback model for the vision "Testar" button. `sees: true` decodes the PNG it
 * receives and names its real colour, so the test only passes when the app truly sent the image;
 * `sees: false` answers like a text-only model.
 */
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { inflateSync } from 'node:zlib'

export interface FakeVision {
  baseUrl: string
  sees: boolean
  /** Anything but 200 answers with that refusal. */
  status: number
  close: () => Promise<void>
}

/** First pixel of a non-interlaced RGBA8 PNG: with one pixel to the left missing, every filter leaves it raw. */
function firstPixel(png: Buffer): [number, number, number] {
  const chunks: Buffer[] = []
  for (let at = 8; at < png.length; ) {
    const size = png.readUInt32BE(at)
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') chunks.push(png.subarray(at + 8, at + 8 + size))
    at += size + 12
  }
  const raw = inflateSync(Buffer.concat(chunks))
  return [raw[1], raw[2], raw[3]]
}

function colourName([r, g, b]: [number, number, number]): string {
  if (r > 150 && g > 150) return 'Yellow'
  if (r > g && r > b) return 'Red'
  return g > b ? 'Green' : 'Blue'
}

export async function startFakeVision(): Promise<FakeVision> {
  const state: FakeVision = { baseUrl: '', sees: true, status: 200, close: async () => {} }
  const server: Server = createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => {
      raw += chunk
    })
    req.on('end', () => {
      if (!req.url?.endsWith('/chat/completions')) {
        res.writeHead(404).end()
        return
      }
      if (state.status !== 200) {
        res.writeHead(state.status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: `refused with ${state.status}`, code: state.status } }))
        return
      }
      const image = raw.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/)?.[1]
      const content = state.sees && image ? colourName(firstPixel(Buffer.from(image, 'base64'))) : 'I cannot see images.'
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          id: 'chatcmpl-e2e',
          object: 'chat.completion',
          created: 1,
          model: 'gemma4-vision',
          choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
      )
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  state.baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
  state.close = () => new Promise((resolve) => server.close(() => resolve()))
  return state
}
