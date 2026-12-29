import { useCallback, useEffect, useRef, useState } from 'react'
import type { AvatarActionRequest } from '../components/avatar/avatar-canvas.types'
import { acpDeskState } from '../lib/acp-avatar-cue'
import { currentCelebration } from '../lib/festive-stage'
import { SONG_FORGOTTEN_MS, setSongBeat } from '../lib/music-beat'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { danceToSong } from '../lib/song-dance'
import { useAcpStore } from '../store/useAcpStore'
import { useAvatarHeldCards } from './useAvatarHeldCards'
import { useAvatarMood } from './useAvatarMood'
import { useMusicSway } from './useMusicSway'

/** Whether a song plays on the computer; every report also keeps the beat of `music-beat.ts` in step. */
function useSongPlaying(): boolean {
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    let forgotten: ReturnType<typeof setTimeout> | undefined
    let unsubscribe: (() => void) | undefined
    try {
      unsubscribe = getElectronApi().runtime.onSongBeat((song) => {
        clearTimeout(forgotten)
        setSongBeat(song)
        setPlaying(song.playing)
        if (song.playing) forgotten = setTimeout(() => setPlaying(false), SONG_FORGOTTEN_MS)
      })
    } catch (error) {
      rendererLog.debug('[useSongDance] runtime indisponível, sem dança', { error })
    }
    return () => {
      clearTimeout(forgotten)
      unsubscribe?.()
    }
  }, [])
  return playing
}

/** The longest emote of the wheel: what the owner picked plays to its end. */
const PICKED_MS = 9_000

/** Whether the owner picked an emote a moment ago. */
function useJustPicked(request: AvatarActionRequest | null): () => boolean {
  const until = useRef(0)
  useEffect(() => {
    if (request && !request.spontaneous) until.current = performance.now() + PICKED_MS
  }, [request])
  return useCallback(() => performance.now() < until.current, [])
}

/** Nothing else has her body: her work at the desk, cards in her hand, a party, or a sad day. */
function useBodyFree(): boolean {
  const atDesk = useAcpStore((state) => acpDeskState(state.sessions, state.timelines) !== 'off')
  const cards = useAvatarHeldCards()
  const mood = useAvatarMood()
  return !atDesk && cards === 0 && mood !== 'sad'
}

type SongDance = {
  request: AvatarActionRequest | null
  perform: (request: AvatarActionRequest) => void
  /** Nobody is talking to her and her whole body is on stage. */
  idle: boolean
}

/** She dances while a song plays on the computer (`character.musicSway`), whenever there is room for it. */
export function useSongDance({ request, perform, idle }: SongDance): void {
  const enabled = useMusicSway()
  const playing = useSongPlaying()
  const justPicked = useJustPicked(request)
  const bodyFree = useBodyFree()
  const freeRef = useRef(false)
  freeRef.current = idle && bodyFree

  useEffect(() => {
    if (!enabled || !playing) return
    return danceToSong({
      isFree: () => freeRef.current && !document.hidden && !justPicked() && !currentCelebration(),
      perform: (name) => perform({ name, spontaneous: true }),
    })
  }, [enabled, playing, perform, justPicked])
}
