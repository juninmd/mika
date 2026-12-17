export type Player = 'user' | 'mika'
export type HandMode = 'normal' | 'maoDeOnze' | 'maoDeFerro'
export type TrucoLevel = 0 | 1 | 2 | 3 | 4
export type TrucoCallLevel = 1 | 2 | 3 | 4
export type HandOutcome = Player | 'draw'

export interface PendingCall {
  by: Player
  level: TrucoCallLevel
}

export interface LastCall {
  by: Player
  level: TrucoCallLevel
  responder: Player
  outcome: 'accepted' | 'folded' | 'raised'
  points: number
}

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
