import type { Bot } from 'mineflayer'
import { countArg, PlayerError, type PlayerEvent, textArg } from '../protocol'
import { collect } from './actions/collect'
import { craft } from './actions/craft'
import { eat, eatIfNeeded } from './actions/eat'
import { hunt, reactToDanger } from './actions/fight'
import { give } from './actions/give'
import { come, follow, goTo } from './actions/move'
import { note } from './note'
import type { Body } from './world'

/** An action that ends sooner answers with its result; a longer one goes on while the conversation does. */
const ANSWER_WITHIN_MS = 8000
const IDLE_CHECK_MS = 1000

export interface TaskAnswer {
  state: 'done' | 'working'
  detail: string
}

interface Running {
  name: string
  abort: AbortController
  over: Promise<void>
}

type Action = (body: Body, args: Record<string, unknown>) => Promise<string>

function named(args: Record<string, unknown>, action: string): string {
  const name = textArg(args, 'target')
  if (name) return name
  throw new PlayerError('invalid_args', `${action} needs target, the Minecraft id in English, such as oak_log`)
}

const ACTIONS: Record<string, Action> = {
  come: (body) => come(body),
  goto: (body, args) => goTo(body, args),
  follow: (body) => follow(body, false),
  guard: (body) => follow(body, true),
  collect: (body, args) => collect(body, named(args, 'collect'), countArg(args, 1, 256)),
  craft: (body, args) => craft(body, named(args, 'craft'), countArg(args, 1, 64)),
  give: (body, args) => give(body, named(args, 'give'), args.count == null ? 0 : countArg(args, 1, 2304)),
  attack: (body, args) => hunt(body, textArg(args, 'target'), countArg(args, 1, 20)),
  eat: (body) => eat(body.bot),
}
const ENDLESS = new Set(['follow', 'guard'])

export const ACTION_NAMES = Object.keys(ACTIONS)

function describeTask(name: string, args: Record<string, unknown>): string {
  return [name, args.count, textArg(args, 'target')].filter((part) => part != null && part !== '').join(' ')
}

/** One thing at a time: a new request takes the place of the one before it. */
export class Tasks {
  private running: Running | null = null
  private readonly idle: NodeJS.Timeout
  private reacting = false

  constructor(
    private readonly bot: Bot,
    private readonly settings: { ownerName: string; defends: boolean },
    private readonly tell: (event: PlayerEvent) => void,
  ) {
    this.idle = setInterval(() => void this.lookAround(), IDLE_CHECK_MS)
  }

  get current(): string | null {
    return this.running?.name ?? null
  }

  async start(action: string, args: Record<string, unknown>): Promise<TaskAnswer> {
    const run = ACTIONS[action]
    if (!run) throw new PlayerError('invalid_args', `unknown action "${action}"`)
    // Two requests may wait for the same one to let go: whoever comes second also stops the first.
    while (this.running) await this.stop('a new request took its place')
    const abort = new AbortController()
    const name = describeTask(action, args)
    const work = run(this.body(abort.signal), args)
    const running: Running = { name, abort, over: Promise.resolve() }
    this.running = running
    running.over = work.then(
      () => this.finish(running),
      () => this.finish(running),
    )
    return this.answer(work, running, ENDLESS.has(action))
  }

  private async answer(work: Promise<string>, running: Running, endless: boolean): Promise<TaskAnswer> {
    const soon = endless ? 600 : ANSWER_WITHIN_MS
    const late = Symbol('late')
    let timer: NodeJS.Timeout | undefined
    const first = await Promise.race([
      work,
      new Promise<typeof late>((resolve) => {
        timer = setTimeout(() => resolve(late), soon)
      }),
    ]).finally(() => clearTimeout(timer))
    if (first !== late) return { state: 'done', detail: first }
    void work.then(
      (detail) => this.tell({ event: 'task_done', task: running.name, ok: true, detail }),
      (error: Error) => {
        // Whoever stopped it already knows.
        if (!running.abort.signal.aborted) {
          this.tell({ event: 'task_done', task: running.name, ok: false, detail: error.message })
        }
      },
    )
    return { state: 'working', detail: running.name }
  }

  /** What was running, once it really let go of the body. */
  async stop(reason: string): Promise<string | null> {
    const running = this.running
    if (!running) return null
    running.abort.abort(reason)
    this.bot.stopDigging()
    await running.over
    return running.name
  }

  close(): void {
    clearInterval(this.idle)
    this.running?.abort.abort('she left the world')
  }

  private finish(running: Running): void {
    if (this.running === running) this.running = null
  }

  private body(signal: AbortSignal): Body {
    return { bot: this.bot, signal, ...this.settings }
  }

  /** With nothing to do she still eats and still defends herself. */
  private async lookAround(): Promise<void> {
    if (this.running || this.reacting || !this.bot.entity) return
    this.reacting = true
    const abort = new AbortController()
    const running: Running = { name: 'defending herself', abort, over: Promise.resolve() }
    try {
      const work = this.reflexes(abort.signal)
      running.over = work.catch(() => undefined)
      this.running = running
      await work
    } catch (error) {
      note('idle', error)
    } finally {
      this.finish(running)
      this.reacting = false
    }
  }

  private async reflexes(signal: AbortSignal): Promise<void> {
    await reactToDanger(this.body(signal))
    await eatIfNeeded(this.bot)
  }
}
