import { useEffect, useRef } from 'react'
import { type SoundId, soundVolumeFromConfig, subscribeEmoteSound } from '../lib/emote-sounds'
import { rendererLog } from '../lib/renderer-logger'
import { isScreenHit, subscribeScreenBurst } from '../lib/screen-burst'
import { getElectronApi } from '../lib/shell-api'
import { SoundPlayer } from '../lib/sound-player'

/** Under her voice the effects step back: the line matters more than the splash. */
const DUCK_WHILE_SPEAKING = 0.35

interface SoundConfig {
  enabled?: unknown
  volume?: unknown
}

function useSoundConfig(): { current: SoundConfig } {
  const ref = useRef<SoundConfig>({})
  useEffect(() => {
    let eAPI: ReturnType<typeof getElectronApi>
    try {
      eAPI = getElectronApi()
    } catch {
      return
    }
    eAPI.runtime
      .getSettingsConfig()
      .then(({ config }) => {
        const character = config.character as Record<string, unknown> | undefined
        ref.current = { enabled: character?.soundEnabled, volume: character?.soundVolume, ...ref.current }
      })
      .catch((error: unknown) => rendererLog.debug('[useEmoteSounds] config indisponível, volume padrão', { error }))
    return eAPI.runtime.onConfigChanged((change) => {
      if (change.path === 'character.soundEnabled') ref.current = { ...ref.current, enabled: change.value }
      if (change.path === 'character.soundVolume') ref.current = { ...ref.current, volume: change.value }
    })
  }, [])
  return ref
}

/** Sound of every emote and of everything that lands on the screen. */
export function useEmoteSounds(isSpeaking: boolean): void {
  const config = useSoundConfig()
  const speakingRef = useRef(isSpeaking)
  speakingRef.current = isSpeaking

  useEffect(() => {
    const player = new SoundPlayer()
    const play = (id: SoundId) => {
      const { enabled, volume } = config.current
      const level = soundVolumeFromConfig(enabled, volume) * (speakingRef.current ? DUCK_WHILE_SPEAKING : 1)
      void player.play(id, level)
    }
    const offBurst = subscribeScreenBurst(({ id, silent }) => {
      if (!silent && isScreenHit(id)) play(id)
    })
    const offSound = subscribeEmoteSound(play)
    return () => {
      offBurst()
      offSound()
      player.dispose()
    }
  }, [config])
}
