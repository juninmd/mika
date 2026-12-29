import { useEffect, useRef } from 'react'
import { rendererLog } from '../lib/renderer-logger'
import { followPointer, type PointerAt, stageSize, toStage } from '../lib/stage'

export function useMouseTracking(enabled: boolean, onTrack: (x: number, y: number) => void) {
  const lastTimeRef = useRef(0)
  const droppedRef = useRef(0)
  const lastWarnAtRef = useRef(0)

  useEffect(() => {
    if (!enabled) return

    const handleMouseMove = (e: PointerAt) => {
      const now = performance.now()
      if (now - lastTimeRef.current < 66) {
        droppedRef.current++
        if (droppedRef.current >= 120 && now - lastWarnAtRef.current > 5000) {
          lastWarnAtRef.current = now

          rendererLog.debug('[Desktop Shell] mouse tracking rate clamped', {
            rateHz: 15,
            droppedSamples: droppedRef.current,
          })
          droppedRef.current = 0
        }
        return
      }
      lastTimeRef.current = now

      const { width, height } = stageSize()
      const { x, y } = toStage(e.clientX, e.clientY)
      const nx = (2 * x) / width - 1
      const ny = (2 * y) / height - 1

      const clampedX = Math.max(-1, Math.min(1, nx))
      const clampedY = Math.max(-1, Math.min(1, ny))

      onTrack(clampedX, clampedY)
    }

    return followPointer(handleMouseMove)
  }, [enabled, onTrack])
}
