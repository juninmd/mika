import type { MiniGameId, MiniGameScore } from './mini-game-lines'

export type MiniGameResultPayload = {
  game: MiniGameId
  result: 'win' | 'lose' | 'draw'
  score?: MiniGameScore
  ending?: 'mikaFolds' | 'userFolds'
  matchOver?: boolean
  /** Mika already reacted out loud to this very moment; the backend must not comment it again. */
  spoken?: boolean
}

export type MiniGameRpc = { call: (method: string, args: MiniGameResultPayload) => Promise<unknown> }

// Envia o resultado de uma partida ao backend; a falha vai para `onError`, nunca é engolida.
export async function submitMiniGameResult(
  rpc: MiniGameRpc,
  payload: MiniGameResultPayload,
  onError: (err: unknown) => void,
): Promise<void> {
  try {
    await rpc.call('mini-game:result', payload)
  } catch (err) {
    onError(err)
  }
}
