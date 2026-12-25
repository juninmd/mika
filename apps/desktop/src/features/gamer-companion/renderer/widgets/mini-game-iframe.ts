import type { MiniGameId, MiniGameScore } from './mini-game-lines'

const BEATS = {
  jokenpo: ['mikaWins', 'userWins', 'tie', 'userStreak', 'userSlow'],
  tictactoe: ['mikaBlocks', 'mikaThreatens', 'tie', 'userSlow'],
  pong: ['mikaScores', 'userScores', 'longRally', 'matchPoint'],
} as const satisfies Partial<Record<MiniGameId, readonly string[]>>

const SIGNS = ['rock', 'paper', 'scissors'] as const

export type IframeMessage = {
  game: keyof typeof BEATS
  result?: 'win' | 'lose' | 'draw'
  beat?: string
  /** Mika just played: she wrote her mark or hit the ball. */
  moved?: true
  /** What Mika is about to show at rock-paper-scissors. */
  sign?: (typeof SIGNS)[number]
  score: MiniGameScore
}

function points(value: unknown): number {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : 0
}

/** Validates what a sandboxed game posted: only known games, results and beats get through. */
export function readIframeMessage(data: unknown): IframeMessage | null {
  if (!data || typeof data !== 'object') return null
  const { game, result, beat, moved, sign, score } = data as Record<string, unknown>
  if (typeof game !== 'string' || !Object.hasOwn(BEATS, game)) return null
  const known = game as keyof typeof BEATS
  const { user, mika } = (score ?? {}) as Record<string, unknown>
  const message: IframeMessage = { game: known, score: { user: points(user), mika: points(mika) } }
  if (result === 'win' || result === 'lose' || result === 'draw') message.result = result
  if ((BEATS[known] as readonly unknown[]).includes(beat)) message.beat = beat as string
  if (moved === true) message.moved = true
  if (game === 'jokenpo') message.sign = SIGNS.find((known) => known === sign)
  return message.result || message.beat || message.moved || message.sign ? message : null
}
