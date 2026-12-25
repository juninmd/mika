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
