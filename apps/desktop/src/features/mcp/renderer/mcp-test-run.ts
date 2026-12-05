/**
 * Identifica cada teste de conexão pela edição que o disparou. Toda edição ou novo teste avança o
 * contador, então a resposta de uma rodada antiga é descartada mesmo que a config volte aos mesmos
 * valores (A → B → A).
 */
export type TestRunGate = {
  /** Inicia uma nova rodada (ou invalida a atual, numa edição) e devolve seu id. */
  bump: () => number
  isCurrent: (run: number) => boolean
}

export function createTestRunGate(): TestRunGate {
  let latest = 0
  return {
    bump: () => {
      latest += 1
      return latest
    },
    isCurrent: (run) => run === latest,
  }
}
