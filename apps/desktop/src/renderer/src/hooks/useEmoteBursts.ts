import { useEffect, useRef } from 'react'
import type { AvatarCanvasProps } from '../components/avatar/avatar-canvas.types'
import { scheduleEmoteBursts } from '../lib/emote-bursts'

/** Screen bursts of a wheel emote on an avatar that cannot throw anything itself. */
export function useEmoteBursts(action: AvatarCanvasProps['action']): void {
  // A skin switch remounts the canvas and must not replay the last emote.
  const seenRef = useRef(action)
  useEffect(() => {
    if (!action || action === seenRef.current) return
    seenRef.current = action
    if (!action.spontaneous) return scheduleEmoteBursts(action.name)
  }, [action])
}
