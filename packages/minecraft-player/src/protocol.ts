/** Lines exchanged with `features/minecraft/player.rs`: one JSON object per line. */
export interface Request {
  id: number
  command: string
  args: Record<string, unknown>
}

export type PlayerEvent =
  | { event: 'chat'; text: string }
  | { event: 'task_done'; task: string; ok: boolean; detail: string }
  | { event: 'died'; detail: string }
  | { event: 'left'; code: LeaveCode; detail: string }

export type LeaveCode =
  | 'no_server'
  | 'online_mode'
  | 'version_unsupported'
  | 'whitelist'
  | 'name_taken'
  | 'kicked'
  | 'left'

/** An answer the model can act on: what went wrong and what to do about it. */
export class PlayerError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'PlayerError'
  }
}

export function parseRequest(line: string): Request | null {
  try {
    const value = JSON.parse(line) as Partial<Request> | null
    if (typeof value?.id !== 'number' || typeof value.command !== 'string') return null
    return { id: value.id, command: value.command, args: value.args ?? {} }
  } catch {
    return null
  }
}

export function textArg(args: Record<string, unknown>, key: string): string | null {
  const value = args[key]
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function countArg(args: Record<string, unknown>, fallback: number, max: number): number {
  const value = Number(args.count ?? fallback)
  return Number.isFinite(value) ? Math.min(max, Math.max(1, Math.round(value))) : fallback
}

const MAX_CHAT = 240

/**
 * What she says, cut to the size of the game's chat. A line that starts with "/" is a command to the server, and
 * the owner may have made her an operator: the text of a model never becomes one.
 */
export function chatLines(text: string, max = 3): string[] {
  const clean = text
    .replace(/[\u0000-\u001f\u007f§]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[/\s]+/, '')
  const lines: string[] = []
  let rest = clean
  while (rest && lines.length < max) {
    if (rest.length <= MAX_CHAT) {
      lines.push(rest)
      break
    }
    const space = rest.lastIndexOf(' ', MAX_CHAT)
    const cut = space > 0 ? space : MAX_CHAT
    lines.push(rest.slice(0, cut))
    rest = rest
      .slice(cut)
      .trim()
      .replace(/^[/\s]+/, '')
  }
  return lines
}

/** Whether a line of the game's chat is for her: only the owner's, and by name when other people are around. */
export function isForHer(line: { from: string; text: string }, owner: string, her: string, others: number): boolean {
  if (!owner || line.from.toLowerCase() !== owner.toLowerCase()) return false
  return others === 0 || line.text.toLowerCase().includes(her.toLowerCase())
}

/** The server's reason, which comes as text, JSON or a tree of components. */
export function leaveCode(reason: string): LeaveCode {
  const text = reason.toLowerCase()
  if (/econnrefused|enotfound|ehostunreach|etimedout|econnreset|eai_again/.test(text)) return 'no_server'
  if (/unverified_username|not_authenticated|failed to verify|invalid session|authservers|authenticat/.test(text))
    return 'online_mode'
  if (/unsupported protocol|outdated|incompatible|not supported|no data available/.test(text))
    return 'version_unsupported'
  if (/whitelist/.test(text)) return 'whitelist'
  if (/duplicate_login|name_taken|already (playing|connected)/.test(text)) return 'name_taken'
  return 'kicked'
}
