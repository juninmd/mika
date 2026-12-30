import { type Bot, createBot } from 'mineflayer'
import { pathfinder } from 'mineflayer-pathfinder'
import { chatLines, isForHer, leaveCode, PlayerError, type PlayerEvent, textArg } from '../protocol'
import { carefulMovements } from './actions/move'
import { note } from './note'
import { describe } from './status'
import { type TaskAnswer, Tasks } from './tasks'
import { otherPlayers } from './world'

const JOIN_LIMIT_MS = 40_000
const HELP: Record<string, string> = {
  no_server: 'nothing answers at that address: the world has to be open, and the port has to match',
  online_mode:
    'the server only takes paid Microsoft accounts (online-mode=true): she joins servers with online-mode=false in server.properties',
  version_unsupported: 'she does not know this version of Minecraft',
  whitelist: 'the server has a whitelist and her nickname is not on it',
  name_taken: 'somebody with her nickname is already in the world',
}

export interface JoinSettings {
  host: string
  port: number
  name: string
  ownerName: string
  defends: boolean
}

export function joinSettings(args: Record<string, unknown>): JoinSettings {
  return {
    host: textArg(args, 'host') ?? '127.0.0.1',
    port: Number(args.port) || 25565,
    name: textArg(args, 'name') ?? 'Mika',
    ownerName: textArg(args, 'ownerName') ?? '',
    defends: args.defends !== false,
  }
}

function reasonText(reason: unknown): string {
  return typeof reason === 'string' ? reason : (JSON.stringify(reason) ?? '')
}

/** Her stay in one world, from joining to leaving. */
export class Session {
  private left = false

  private constructor(
    readonly bot: Bot,
    private readonly settings: JoinSettings,
    private readonly tasks: Tasks,
    private readonly tell: (event: PlayerEvent) => void,
  ) {}

  static async join(settings: JoinSettings, tell: (event: PlayerEvent) => void): Promise<Session> {
    const bot = createBot({
      host: settings.host,
      port: settings.port,
      username: settings.name,
      auth: 'offline',
      hideErrors: true,
    })
    bot.loadPlugin(pathfinder)
    await Session.spawned(bot)
    bot.pathfinder.setMovements(carefulMovements(bot))
    const tasks = new Tasks(bot, settings, tell)
    const session = new Session(bot, settings, tasks, tell)
    session.listen()
    return session
  }

  private static spawned(bot: Bot): Promise<void> {
    return new Promise((resolve, reject) => {
      let why = ''
      const timer = setTimeout(() => fail('the server took too long to answer: etimedout'), JOIN_LIMIT_MS)
      const done = () => {
        clearTimeout(timer)
        bot.off('kicked', kicked)
        bot.off('error', failed)
        bot.off('end', ended)
        bot.off('spawn', spawned)
        // Whatever else the connection says on its way out has nobody waiting for it.
        bot.on('error', (error) => note('connection', error))
      }
      const fail = (reason: string) => {
        done()
        bot.end()
        const code = leaveCode(reason)
        // Only a reason nobody foresaw is worth the words of the server.
        reject(new PlayerError(code, HELP[code] ?? `the server turned her away: ${reason.slice(0, 300)}`))
      }
      const spawned = () => {
        done()
        resolve()
      }
      const kicked = (reason: unknown) => {
        why = reasonText(reason)
      }
      // The libraries also call "error" what they survive, such as one packet they could not read.
      const failed = (error: Error & { code?: string }) => {
        const reason = `${error.code ?? ''} ${error.message}`
        if (error.code || leaveCode(reason) !== 'kicked') fail(reason)
        else note('joining', error)
      }
      const ended = (reason: string) => fail(why || reason || 'closed')
      bot.on('spawn', spawned)
      bot.on('kicked', kicked)
      bot.on('error', failed)
      bot.on('end', ended)
    })
  }

  private listen(): void {
    const { bot } = this
    let kickReason = ''
    bot.on('kicked', (reason) => {
      kickReason = reasonText(reason)
    })
    bot.on('chat', (from, text, translate) => {
      // "[Steve: Set the time to 1000]", what the server tells operators, looks like a line Steve wrote.
      if (translate?.startsWith('chat.type.admin')) return
      const others = otherPlayers(bot).length - 1
      if (isForHer({ from, text }, this.settings.ownerName, bot.username, others)) {
        this.tell({ event: 'chat', text: text.slice(0, 500) })
      }
    })
    bot.on('death', () => {
      const task = this.tasks.current
      void this.tasks.stop('she died')
      this.tell({ event: 'died', detail: task ? `she was busy with: ${task}` : 'she was doing nothing in particular' })
    })
    bot.once('end', () => {
      this.tasks.close()
      if (this.left) return
      const code = leaveCode(kickReason || 'ECONNRESET')
      const known = kickReason && code === 'kicked' ? kickReason.slice(0, 300) : ''
      this.left = true
      this.tell({ event: 'left', code: kickReason ? code : 'left', detail: known || 'the world closed' })
    })
  }

  get inWorld(): boolean {
    return !this.left
  }

  status() {
    return describe(this.bot, this.tasks.current, this.settings.ownerName)
  }

  act(action: string, args: Record<string, unknown>): Promise<TaskAnswer> {
    return this.tasks.start(action, args)
  }

  stop(): Promise<string | null> {
    return this.tasks.stop('the user asked her to stop')
  }

  say(text: string): number {
    const lines = chatLines(text)
    for (const line of lines) this.bot.chat(line)
    return lines.length
  }

  leave(): void {
    this.left = true
    this.tasks.close()
    this.bot.quit()
  }
}
