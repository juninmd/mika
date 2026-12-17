export type MiniGameResultPayload = {
  game: 'jokenpo' | 'tictactoe' | 'pong' | 'truco'
  result: 'win' | 'lose' | 'draw'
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
