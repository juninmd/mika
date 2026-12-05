export type GamesMap = Record<string, string>

export type GameListWriter = {
  /** Applies `mutate` to the latest list (in-flight or persisted) and saves it. Resolves false on failure. */
  write: (mutate: (base: GamesMap) => GamesMap) => Promise<boolean>
}

/**
 * Keeps the last value sent while a save is in flight, so a second edit builds on the first
 * instead of on the lagging `config` prop snapshot.
 */
export function createGameListWriter(opts: {
  readPersisted: () => GamesMap
  persist: (next: GamesMap) => Promise<void>
  onError: (err: unknown) => void
}): GameListWriter {
  let inFlight: GamesMap | null = null
  return {
    async write(mutate) {
      const next = mutate(inFlight ?? opts.readPersisted())
      inFlight = next
      try {
        await opts.persist(next)
        return true
      } catch (err) {
        opts.onError(err)
        return false
      } finally {
        if (inFlight === next) inFlight = null
      }
    },
  }
}
