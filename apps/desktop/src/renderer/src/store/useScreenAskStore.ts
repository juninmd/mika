import type { NormalizedRect, ScreenAskCapture } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { create } from 'zustand'
import { getElectronApi } from '../lib/shell-api'

type Phase = 'closed' | 'capturing' | 'editing' | 'asking' | 'answered'

type ScreenAskState = {
  phase: Phase
  capture: ScreenAskCapture | null
  crop: NormalizedRect | null
  redactions: NormalizedRect[]
  answer: string | null
  error: string | null
  /** Botão ou `/tela`: a janela some no instante da captura. */
  start: () => Promise<void>
  /** Atalho global: a captura já chegou pronta do backend. */
  openWith: (payload: ScreenAskCapture | { error: string }) => void
  setCrop: (rect: NormalizedRect | null) => void
  addRedaction: (rect: NormalizedRect) => void
  clearRedactions: () => void
  ask: (question: string) => Promise<void>
  close: () => void
}

const runtime = () => getElectronApi().runtime
const fresh = { crop: null, redactions: [], answer: null, error: null }

export const useScreenAskStore = create<ScreenAskState>((set, get) => ({
  phase: 'closed',
  capture: null,
  ...fresh,
  start: async () => {
    set({ phase: 'capturing', capture: null, ...fresh })
    try {
      set({ phase: 'editing', capture: await runtime().captureScreenForAsk() })
    } catch (error) {
      set({ phase: 'editing', error: toErrorMessage(error) })
    }
  },
  openWith: (payload) =>
    'error' in payload
      ? set({ phase: 'editing', capture: null, ...fresh, error: payload.error })
      : set({ phase: 'editing', capture: payload, ...fresh }),
  setCrop: (crop) => set({ crop }),
  addRedaction: (rect) => set((s) => ({ redactions: [...s.redactions, rect].slice(0, 24) })),
  clearRedactions: () => set({ redactions: [] }),
  ask: async (question) => {
    const { crop, redactions } = get()
    set({ phase: 'asking', error: null })
    try {
      set({ phase: 'answered', answer: await runtime().askAboutScreen({ question, crop, redactions }) })
    } catch (error) {
      set({ phase: 'editing', error: toErrorMessage(error) })
    }
  },
  close: () => {
    if (get().phase !== 'answered')
      void runtime()
        .cancelScreenAsk()
        .catch(() => undefined)
    set({ phase: 'closed', capture: null, ...fresh })
  },
}))
