/**
 * OpenAI-compatible loopback model for the vision "Testar" button. `sees: true` decodes the image it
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
function firstPixelPng(png: Buffer): [number, number, number] {
  const chunks: Buffer[] = []
  for (let at = 8; at < png.length; ) {
    const size = png.readUInt32BE(at)
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') chunks.push(png.subarray(at + 8, at + 8 + size))
    at += size + 12
  }
  const raw = inflateSync(Buffer.concat(chunks))
  return [raw[1], raw[2], raw[3]]
}

/** Zigzag index -> natural row-major coefficient index. */
const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34,
  27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51,
  58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
]

/** IDCT contribution of each coefficient to pixel (0, 0). */
const IDCT_CORNER = ZIGZAG.map((_, k) => {
  const u = k & 7
  const v = k >> 3
  return 0.25 * (u ? 1 : 1 / Math.SQRT2) * (v ? 1 : 1 / Math.SQRT2) * Math.cos((u * Math.PI) / 16) * Math.cos((v * Math.PI) / 16)
})

type Huffman = Array<Map<number, number>>
interface JpegComponent { id: number; h: number; v: number; tq: number }
interface JpegScan { id: number; td: number; ta: number }

function firstPixelJpeg(jpeg: Buffer): [number, number, number] {
  const quant: Array<number[] | undefined> = []
  const dc: Array<Huffman | undefined> = []
  const ac: Array<Huffman | undefined> = []
  const components: JpegComponent[] = []
  let scan: JpegScan[] = []
  let entropy = -1
  for (let at = 2; at < jpeg.length; ) {
    let markerAt = at
    while (jpeg[markerAt] === 0xff) markerAt++
    const marker = jpeg[markerAt] ?? 0
    at = markerAt + 1
    if (marker === 0xd9) break
    if (marker === 0xda) {
      const len = jpeg.readUInt16BE(at)
      const p = at + 2
      const count = jpeg[p] ?? 0
      scan = []
      for (let i = 0; i < count; i++) {
        const id = jpeg[p + 1 + i * 2] ?? 0
        const sel = jpeg[p + 2 + i * 2] ?? 0
        scan.push({ id, td: sel >> 4, ta: sel & 15 })
      }
      entropy = at + len
      break
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    const len = jpeg.readUInt16BE(at)
    const start = at + 2
    const end = at + len
    if (marker === 0xdb) {
      for (let p = start; p < end; ) {
        const precision = jpeg[p] ?? 0
        const id = precision & 15
        const table: number[] = []
        p++
        for (let i = 0; i < 64; i++) {
          if (precision >> 4 === 0) table.push(jpeg[p++] ?? 0)
          else {
            table.push(jpeg.readUInt16BE(p))
            p += 2
          }
        }
        quant[id] = table
      }
    } else if (marker === 0xc0 || marker === 0xc1) {
      const count = jpeg[start + 5] ?? 0
      for (let i = 0; i < count; i++) {
        const p = start + 6 + i * 3
        const hv = jpeg[p + 1] ?? 0
        components.push({ id: jpeg[p] ?? 0, h: hv >> 4, v: hv & 15, tq: jpeg[p + 2] ?? 0 })
      }
    } else if (marker === 0xc2) {
      throw new Error('progressive JPEG is not supported')
    } else if (marker === 0xc4) {
      for (let p = start; p < end; ) {
        const kind = jpeg[p] ?? 0
        const id = kind & 15
        const counts = jpeg.subarray(p + 1, p + 17)
        const total = counts.reduce((sum, n) => sum + n, 0)
        const symbols = jpeg.subarray(p + 17, p + 17 + total)
        const table: Huffman = Array.from({ length: 17 }, () => new Map<number, number>())
        let code = 0
        let sym = 0
        for (let n = 1; n <= 16; n++) {
          for (let k = 0; k < (counts[n - 1] ?? 0); k++) table[n]?.set(code++, symbols[sym++] ?? 0)
          code <<= 1
        }
        if (kind >> 4 === 0) dc[id] = table
        else ac[id] = table
        p += 17 + total
      }
    }
    at = end
  }
  if (entropy < 0) throw new Error('JPEG has no scan')
  let pos = entropy
  let byte = 0
  let bits = 0
  const bit = (): number => {
    if (bits === 0) {
      if (pos >= jpeg.length) throw new Error('truncated JPEG')
      byte = jpeg[pos++] ?? 0
      if (byte === 0xff) {
        if (jpeg[pos] === 0x00) pos++
        else throw new Error('unexpected marker in JPEG scan')
      }
      bits = 8
    }
    bits--
    return (byte >> bits) & 1
  }
  const symbol = (table: Huffman): number => {
    let code = 0
    for (let len = 1; len <= 16; len++) {
      code = (code << 1) | bit()
      const found = table[len]?.get(code)
      if (found !== undefined) return found
    }
    throw new Error('invalid JPEG Huffman code')
  }
  const receive = (size: number): number => {
    let value = 0
    for (let i = 0; i < size; i++) value = (value << 1) | bit()
    return value < 1 << (size - 1) ? value - ((1 << size) - 1) : value
  }
  const predicted = new Map<number, number>()
  const firstSample = new Map<number, number>()
  for (const sc of scan) {
    const comp = components.find((c) => c.id === sc.id)
    if (!comp) throw new Error('JPEG scan references unknown component')
    const dcTable = dc[sc.td]
    const acTable = ac[sc.ta]
    const qtable = quant[comp.tq]
    if (!dcTable || !acTable || !qtable) throw new Error('JPEG is missing tables')
    for (let block = 0; block < comp.h * comp.v; block++) {
      const coeff = new Float64Array(64)
      const diff = receive(symbol(dcTable))
      const dcValue = (predicted.get(sc.id) ?? 0) + diff
      predicted.set(sc.id, dcValue)
      coeff[0] = dcValue * (qtable[0] ?? 1)
      for (let k = 1; k < 64; ) {
        const rs = symbol(acTable)
        const run = rs >> 4
        const size = rs & 15
        if (size === 0) {
          if (run === 15) {
            k += 16
            continue
          }
          break
        }
        k += run
        if (k >= 64) break
        coeff[ZIGZAG[k] ?? 0] = receive(size) * (qtable[k] ?? 1)
        k++
      }
      if (block !== 0) continue
      let sample = 128
      for (let i = 0; i < 64; i++) sample += coeff[i]! * (IDCT_CORNER[i] ?? 0)
      firstSample.set(sc.id, Math.max(0, Math.min(255, Math.round(sample))))
    }
  }

  const y = firstSample.get(components[0]?.id ?? 0) ?? 0
  if (components.length < 3) return [y, y, y]
  const cb = firstSample.get(components[1]?.id ?? 0) ?? 128
  const cr = firstSample.get(components[2]?.id ?? 0) ?? 128
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return [
    clamp(y + 1.402 * (cr - 128)),
    clamp(y - 0.344136 * (cb - 128) - 0.714136 * (cr - 128)),
    clamp(y + 1.772 * (cb - 128)),
  ]
}

function firstPixelGif(gif: Buffer): [number, number, number] {
  const screen = gif[10] ?? 0
  let at = 13
  let table = screen & 0x80 ? gif.subarray(at, at + 3 * (1 << ((screen & 7) + 1))) : undefined
  if (table) at += table.length
  while ((gif[at] ?? 0) !== 0x2c) {
    if (gif[at] !== 0x21) throw new Error('GIF has no image')
    at += 2
    while ((gif[at] ?? 0) !== 0) at += (gif[at] ?? 0) + 1
    at++
  }
  const local = gif[at + 9] ?? 0
  at += 10
  if (local & 0x80) {
    table = gif.subarray(at, at + 3 * (1 << ((local & 7) + 1)))
    at += table.length
  }
  const size = (gif[at++] ?? 0) + 1
  const clear = 1 << (size - 1)
  let left = 0
  const nextByte = (): number => {
    while (left === 0) {
      left = gif[at++] ?? 0
      if (left === 0) throw new Error('truncated GIF')
    }
    left--
    return gif[at++] ?? 0
  }
  let acc = 0
  let have = 0
  for (;;) {
    while (have < size) {
      acc |= nextByte() << have
      have += 8
    }
    const code = acc & ((1 << size) - 1)
    acc >>= size
    have -= size
    if (code === clear) continue
    if (code > clear || !table) throw new Error('unsupported GIF')
    const p = code * 3
    return [table[p] ?? 0, table[p + 1] ?? 0, table[p + 2] ?? 0]
  }
}

function colourName([r, g, b]: [number, number, number]): string {
  if (r > 150 && g > 150) return 'Yellow'
  if (r > g && r > b) return 'Red'
  return g > b ? 'Green' : 'Blue'
}

function firstPixelDataUrl(body: string): [number, number, number] | null {
  const match = body.match(/data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=]+)/)
  if (!match?.[2] || match[1] === 'webp') return null
  const decoded = Buffer.from(match[2], 'base64')
  if (match[1] === 'png') return firstPixelPng(decoded)
  return match[1] === 'gif' ? firstPixelGif(decoded) : firstPixelJpeg(decoded)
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
      const pixel = firstPixelDataUrl(raw)
      const content = state.sees && pixel ? colourName(pixel) : 'I cannot see images.'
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
