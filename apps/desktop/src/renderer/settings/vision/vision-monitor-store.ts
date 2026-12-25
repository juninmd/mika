import { createUiLogger, toDisplayError } from '@mika/sdk-ui'
import { create } from 'zustand'
import { getElectronApi } from '../../src/lib/shell-api'
import {
  mergeObservation,
  type Observation,
  type ObservationPayload,
  observationFromPayload,
} from './vision-monitor-model'

const log = createUiLogger('vision:live-monitor')

type VisionMonitorState = {
  observations: Observation[]
  /** When the last event arrived, which a refined observation does not show in its own `at`. */
  lastAt: number
  record: (payload: ObservationPayload) => void
  /** Reloads what the app kept in memory: this window may have been closed since. */
  restore: () => Promise<void>
  clear: () => Promise<void>
}

const EMPTY = { observations: [], lastAt: 0 }

export const useVisionMonitorStore = create<VisionMonitorState>((set, get) => ({
  ...EMPTY,
  record: (payload) =>
    set((state) => ({
      observations: mergeObservation(state.observations, observationFromPayload(payload)),
      lastAt: Date.now(),
    })),
  restore: async () => {
    const before = get().lastAt
    try {
      const kept = await getElectronApi().runtime.getVisionHistory()
      // A reading arrived meanwhile: the reply may predate it, and replacing would drop it.
      if (get().lastAt !== before) return await get().restore()
      const observations = kept.map(observationFromPayload).reduce<Observation[]>(mergeObservation, [])
      set({ observations, lastAt: kept.at(-1)?.at ?? 0 })
    } catch (error) {
      log.warn('live monitor history unavailable', { error: toDisplayError(error, 'unknown') })
    }
  },
  clear: async () => {
    await getElectronApi().runtime.clearVisionHistory()
    set(EMPTY)
  },
}))
