export type TrucoTaunts = {
  trucoShouts: string[]
  taunts: string[]
  winTaunts: string[]
  loseTaunts: string[]
  foldLines: string[]
  acceptLines: string[]
  raiseLines: string[]
}

export const EMPTY_TAUNTS: TrucoTaunts = {
  trucoShouts: [],
  taunts: [],
  winTaunts: [],
  loseTaunts: [],
  foldLines: [],
  acceptLines: [],
  raiseLines: [],
}

export function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0) : []
}

/** Pools from `mini-game:truco-taunts`; null when the model had no usable line for the match. */
export function readTrucoTaunts(data: unknown): TrucoTaunts | null {
  const raw = (data as { taunts?: unknown } | null | undefined)?.taunts
  if (!raw || typeof raw !== 'object') return null
  const pools = raw as Record<string, unknown>
  const taunts: TrucoTaunts = {
    ...EMPTY_TAUNTS,
    taunts: toStringArray(pools.taunts),
    winTaunts: toStringArray(pools.winTaunts),
    loseTaunts: toStringArray(pools.loseTaunts),
  }
  return taunts.taunts.length + taunts.winTaunts.length + taunts.loseTaunts.length > 0 ? taunts : null
}
