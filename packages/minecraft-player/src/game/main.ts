import { createInterface } from 'node:readline'
import { PlayerError, type PlayerEvent, parseRequest, type Request, textArg } from '../protocol'
import { joinSettings, Session } from './session'

// The game's libraries write to stdout, which here belongs to the protocol.
console.log = console.error
console.info = console.error
console.debug = console.error

let session: Session | null = null

function write(line: object): void {
  process.stdout.write(`${JSON.stringify(line)}\n`)
}

function tell(event: PlayerEvent): void {
  if (event.event === 'left') session = null
  write(event)
}

function inWorld(): Session {
  if (session?.inWorld) return session
  throw new PlayerError('not_joined', 'she is not in a Minecraft world: join first')
}

async function answer({ command, args }: Request): Promise<unknown> {
  switch (command) {
    case 'join':
      if (!session?.inWorld) session = await Session.join(joinSettings(args), tell)
      return session.status()
    case 'status':
      return inWorld().status()
    case 'act':
      return inWorld().act(textArg(args, 'action') ?? '', args)
    case 'stop':
      return { stopped: await inWorld().stop() }
    case 'say':
      return { lines: inWorld().say(textArg(args, 'text') ?? '') }
    case 'leave':
      inWorld().leave()
      session = null
      return {}
    default:
      throw new PlayerError('invalid_args', `unknown command "${command}"`)
  }
}

const input = createInterface({ input: process.stdin })
input.on('line', (line) => {
  const request = parseRequest(line)
  if (!request) return
  answer(request).then(
    (data) => write({ id: request.id, ok: true, data }),
    (error: Error) => {
      const code = error instanceof PlayerError ? error.code : 'internal'
      write({ id: request.id, ok: false, code, error: error.message })
    },
  )
})
// Mika closed: nobody is left to play for.
input.on('close', () => {
  session?.leave()
  setTimeout(() => process.exit(0), 200)
})
