import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { request, type ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import type { ChatBody } from './scripted-turn'

/** One round of a real model: the exact lines it streamed. */
type Round = { lines: string[] }
/** `right` is whether the app ran what the model wrote for this, when it was recorded. */
export type Take = { asked: string; right: boolean; rounds: Round[] }
/** The reply that ends the turn after `rounds` rounds of the model, or `null` to let it go on. */
type Close = (body: ChatBody, rounds: number) => string | null
type Cassette = { model: string; recordedAt: string; takes: Take[] }

const LOCAL_MODEL = 'http://127.0.0.1:11434/api/chat'
const FILE = join(__dirname, '..', 'cassettes', 'tool-choice.json')

/** The model that records (`MIKA_EVAL_MODEL=qwen3.5:4b`); without it the recorded answers are played back. */
export const RECORDING_MODEL = process.env.MIKA_EVAL_MODEL

/** `fetch` gives up after five minutes without a header; a model without a GPU takes longer to read the prompt. */
function askLocalModel(body: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const sent = request(LOCAL_MODEL, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => {
        text += chunk
      })
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text }))
      res.on('error', reject)
    })
    sent.on('error', reject)
    sent.end(body)
  })
}

const sameTurn = (body: ChatBody, asked: string) =>
  !!body.tools?.length && body.messages.some((message) => message.role === 'user' && JSON.stringify(message.content).includes(asked))

/**
 * Real answers of a local model, recorded once and played back without it. Only what the model wrote is
 * stored: the request carries the whole prompt, and headers may carry a key.
 */
export class ModelCassette {
  private readonly tape: Cassette
  private readonly takes: Take[]
  private running: Promise<void> | null = null
  private active: { take: Take; played: number; close: Close } | null = null

  constructor() {
    if (!RECORDING_MODEL && !existsSync(FILE)) throw new Error(`no recording at ${FILE}: run once with MIKA_EVAL_MODEL set`)
    this.tape = RECORDING_MODEL
      ? { model: RECORDING_MODEL, recordedAt: new Date().toISOString().slice(0, 10), takes: [] }
      : (JSON.parse(readFileSync(FILE, 'utf8')) as Cassette)
    this.takes = this.tape.takes
  }

  get model(): string {
    return this.tape.model
  }

  /** The next turn that asks this is answered by the model, or by its recording. */
  start(asked: string): Take {
    let take = this.takes.find((known) => known.asked === asked)
    if (take && RECORDING_MODEL) take.rounds = []
    if (!take) {
      if (!RECORDING_MODEL) throw new Error(`"${asked}" was never recorded: run once with MIKA_EVAL_MODEL set`)
      take = { asked, right: false, rounds: [] }
      this.takes.push(take)
    }
    this.active = { take, played: 0, close: () => null }
    return take
  }

  /** The turn is over; what comes next is not part of it. */
  async stop(): Promise<{ appGaveUp: boolean }> {
    this.active = null
    const appGaveUp = this.running !== null
    await this.running
    return { appGaveUp }
  }

  closeWith(close: Close): void {
    if (this.active) this.active.close = close
  }

  save(): void {
    if (!RECORDING_MODEL) return
    mkdirSync(dirname(FILE), { recursive: true })
    writeFileSync(FILE, `${JSON.stringify(this.tape, null, 2)}\n`)
  }

  /** `true` when this request belongs to the turn being recorded or played. */
  answer(raw: Record<string, unknown>, res: ServerResponse): boolean {
    const active = this.active
    if (!active || !sameTurn(raw as unknown as ChatBody, active.take.asked)) return false
    const reply = active.close(raw as unknown as ChatBody, active.played)
    if (reply !== null) {
      this.active = null
      const last = { model: this.tape.model, created_at: new Date(0).toISOString(), message: { role: 'assistant', content: reply }, done: true, done_reason: 'stop' }
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
      res.end(`${JSON.stringify(last)}\n`)
      return true
    }
    active.played += 1
    if (RECORDING_MODEL) {
      this.running = this.record(raw, active.take, res)
        .catch((error: unknown) => void res.destroy(error instanceof Error ? error : undefined))
        .finally(() => {
          this.running = null
        })
      return true
    }
    const round = active.take.rounds[active.played - 1]
    if (!round) return false
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
    res.end(round.lines.map((line) => `${line}\n`).join(''))
    return true
  }

  private async record(raw: Record<string, unknown>, take: Take, res: ServerResponse): Promise<void> {
    const { status, text } = await askLocalModel(JSON.stringify({ ...raw, model: this.tape.model }))
    if (status !== 200) throw new Error(`the model answered HTTP ${status}: ${text.slice(0, 200)}`)
    take.rounds.push({ lines: text.split('\n').filter(Boolean) })
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
    res.end(text)
  }
}

/** Every tool the model called in these rounds, in order. */
export function callsOf(rounds: Round[]): { name: string; args: Record<string, unknown> }[] {
  return rounds.flatMap((round) =>
    round.lines.flatMap((line) => {
      const { message } = JSON.parse(line) as { message?: { tool_calls?: { function: { name: string; arguments: Record<string, unknown> } }[] } }
      return (message?.tool_calls ?? []).map((call) => ({ name: call.function.name, args: call.function.arguments }))
    }),
  )
}
