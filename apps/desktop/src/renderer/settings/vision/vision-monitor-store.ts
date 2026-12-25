import { create } from 'zustand'
import {
  mergeObservation,
  type Observation,
  type ObservationPayload,
  observationFromPayload,
} from './vision-monitor-model'

type VisionMonitorState = {
  observations: Observation[]
  totalCount: number
  /** When the last event arrived, which a refined observation does not show in its own `at`. */
  lastAt: number
  record: (payload: ObservationPayload) => void
}

/** Outside the component so leaving the Vision tab does not wipe what Mika already saw. */
export const useVisionMonitorStore = create<VisionMonitorState>((set) => ({
  observations: [],
  totalCount: 0,
  lastAt: 0,
  record: (payload) =>
    set((state) => {
      const now = Date.now()
      const next = observationFromPayload(payload)
      const observations = mergeObservation(state.observations, next, now)
      const added = observations[0] === next
      return { observations, lastAt: now, totalCount: state.totalCount + (added ? 1 : 0) }
    }),
}))
