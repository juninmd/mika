import { create } from 'zustand'
import { fallbackSignature, type VoiceFallbackNotice, type VoiceInterruptionNotice } from '../components/hud/voice-turn'

interface VoiceTurnState {
  fallback: VoiceFallbackNotice | null
  interruption: VoiceInterruptionNotice | null
  dismissedFallbackKey: string | null
  /** Returns true only for a newly surfaced fallback, so the caller emits one toast per cause. */
  showFallback: (notice: VoiceFallbackNotice) => boolean
  dismissFallback: () => void
  showInterruption: (notice: VoiceInterruptionNotice) => boolean
  dismissInterruption: () => void
  reset: () => void
}

export const useVoiceTurnStore = create<VoiceTurnState>((set, get) => ({
  fallback: null,
  interruption: null,
  dismissedFallbackKey: null,

  showFallback: (notice) => {
    const state = get()
    const key = fallbackSignature(notice)
    if (state.dismissedFallbackKey === key) return false
    if (state.fallback && fallbackSignature(state.fallback) === key) return false
    set({ fallback: notice })
    return true
  },

  dismissFallback: () => {
    const current = get().fallback
    if (!current) return
    set({ fallback: null, dismissedFallbackKey: fallbackSignature(current) })
  },

  showInterruption: (notice) => {
    const current = get().interruption
    if (current && current.transcript === notice.transcript && current.at === notice.at) return false
    set({ interruption: notice })
    return true
  },

  dismissInterruption: () => set({ interruption: null }),

  reset: () => set({ fallback: null, interruption: null, dismissedFallbackKey: null }),
}))
