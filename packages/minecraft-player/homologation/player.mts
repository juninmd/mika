import { type ChildProcess, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

type Answer = {
  id?: number
  ok?: boolean
  code?: string
  error?: string
  // biome-ignore lint/suspicious/noExplicitAny: the script reads whatever each command answers
  data?: any
  event?: string
  [key: string]: unknown
}

/** The packaged `player.cjs`, driven the way the Rust backend does it. */
export class Player {
  readonly events: Answer[] = []
  private readonly waiting = new Map<number, (answer: Answer) => void>()
  private readonly child: ChildProcess
  private lastId = 0

  constructor(script: string) {
    this.child = spawn(process.execPath, [script], { stdio: ['pipe', 'pipe', 'inherit'] })
    createInterface({ input: this.child.stdout as NodeJS.ReadableStream }).on('line', (line) => {
      const answer = JSON.parse(line) as Answer
      if (answer.id === undefined) this.events.push(answer)
      else this.waiting.get(answer.id)?.(answer)
    })
  }

  ask(command: string, args: object = {}): Promise<Answer> {
    const id = ++this.lastId
    return new Promise((done) => {
      this.waiting.set(id, done)
      this.child.stdin?.write(`${JSON.stringify({ id, command, args })}\n`)
    })
  }

  /** An action to its end, also when it answers "working" and tells the result later. */
  async act(action: string, args: object = {}, limitMs = 90_000): Promise<{ ok: boolean; detail: string }> {
    const seen = this.events.length
    const answer = await this.ask('act', { action, ...args })
    if (!answer.ok) return { ok: false, detail: `${answer.code}: ${answer.error}` }
    if (answer.data.state === 'done') return { ok: true, detail: answer.data.detail }
    const end = await this.event('task_done', seen, limitMs)
    return { ok: end?.ok === true, detail: String(end?.detail ?? 'no answer in time') }
  }

  async event(name: string, from: number, limitMs: number): Promise<Answer | undefined> {
    const until = Date.now() + limitMs
    for (;;) {
      const found = this.events.slice(from).find((event) => event.event === name)
      if (found || Date.now() > until) return found
      await new Promise((done) => setTimeout(done, 100))
    }
  }

  close(): Promise<unknown> {
    const over = new Promise((done) => this.child.once('exit', done))
    this.child.stdin?.end()
    return over
  }
}
