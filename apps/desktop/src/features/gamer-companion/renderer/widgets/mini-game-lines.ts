export type MiniGameId = 'jokenpo' | 'tictactoe' | 'pong' | 'truco' | 'checkers'
export type MiniGameScore = { user: number; mika: number }

/** What Mika can say in this match, by beat (`mikaScores` → lines). */
export type MiniGameLines = Record<string, string[]>

function toLines(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0) : []
}

/** Pools from `mini-game:lines`; null when the model had no usable line for the match. */
export function readMiniGameLines(data: unknown): MiniGameLines | null {
  const raw = (data as { lines?: unknown } | null | undefined)?.lines
  if (!raw || typeof raw !== 'object') return null
  const pools = Object.entries(raw).map(([beat, value]) => [beat, toLines(value)] as const)
  const usable = pools.filter(([, lines]) => lines.length > 0)
  return usable.length > 0 ? Object.fromEntries(usable) : null
}

/** Hands out the lines of one batch in order, so none repeats before its pool ran dry. */
export class LineDeck {
  private readonly dealt = new Map<string, number>()

  constructor(private readonly lines: MiniGameLines) {}

  /** `isLast` asks for a fresh batch: the next pick of this beat would repeat. */
  draw(beat: string): { line: string; isLast: boolean } | null {
    const pool = this.lines[beat]
    if (!pool?.length) return null
    const index = this.dealt.get(beat) ?? 0
    this.dealt.set(beat, index + 1)
    return { line: pool[index % pool.length] as string, isLast: index + 1 >= pool.length }
  }
}
