export type IframeResultPayload = { game: 'jokenpo' | 'tictactoe'; result: 'win' | 'lose' | 'draw' }

export type MiniGameRpc = { call: (method: string, args: IframeResultPayload) => Promise<unknown> }

// Envia o resultado de uma partida ao backend; a falha vai para `onError`, nunca é engolida.
export async function submitMiniGameResult(
  rpc: MiniGameRpc,
  payload: IframeResultPayload,
  onError: (err: unknown) => void,
): Promise<void> {
  try {
    await rpc.call('mini-game:result', payload)
  } catch (err) {
    onError(err)
  }
}
