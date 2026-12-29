import React, { useEffect, useRef, useState } from 'react'
import { useAvatarWind } from '../hooks/useAvatarWind'
import { useEmoteBursts } from '../hooks/useEmoteBursts'
import { useI18n } from '../hooks/useI18n'
import { prefersReducedMotion } from '../lib/effect-quality'
import type { AvatarCanvasProps } from './avatar/avatar-canvas.types'
import { isHeadHitArea } from './avatar/avatar-hit-area'
import { attachHeadPatHover } from './avatar/head-pat-hover'
import { SpriteEngine } from './avatar/sprite-engine'

/**
 * Canvas do backend sprite (pixel/anime): a imagem inteira respira, balança, pisca por achatamento
 * e faz bounce com o volume do TTS. Mesmas props dos outros canvases; clique na cabeça é head-pat.
 */
export const SpriteCanvas = React.memo(function SpriteCanvas({
  expression,
  intensity = 1.0,
  modelPath,
  cue = 0,
  phase = 'idle',
  tone = 'statement',
  mood = 'neutral',
  action = null,
  volumeRef,
  mouseRef,
  isSpeaking = false,
  onAvatarInteract,
  headOnly = false,
}: AvatarCanvasProps) {
  const imgRef = useRef<HTMLImageElement>(null)
  const engineRef = useRef<SpriteEngine | null>(null)
  // Starts at the current request: a skin switch remounts the canvas and must not replay the last emote.
  const prevActionRef = useRef(action)
  // Keyed by path so a skin swap resets both flags without re-creating the engine.
  const [loadedPath, setLoadedPath] = useState<string | null>(null)
  const [failedPath, setFailedPath] = useState<string | null>(null)
  const loaded = loadedPath === modelPath
  const loadError = failedPath === modelPath
  const { t } = useI18n()
  const wind = useAvatarWind()
  useEmoteBursts(action)

  const stateRef = useRef({ expression, intensity, isSpeaking, volumeRef, mouseRef, wind })
  stateRef.current = { expression, intensity, isSpeaking, volumeRef, mouseRef, wind }
  const interactRef = useRef(onAvatarInteract)
  interactRef.current = onAvatarInteract

  useEffect(() => {
    const engine = new SpriteEngine()
    engineRef.current = engine
    let raf = 0
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const img = imgRef.current
      if (!img || document.hidden) return
      const s = stateRef.current
      engine.setExpression(s.expression, s.intensity)
      engine.setSpeaking(s.isSpeaking)
      engine.setLipSyncSources(s.volumeRef)
      engine.setWind(prefersReducedMotion() && !s.isSpeaking ? 0 : s.wind)
      const cursor = s.mouseRef?.current
      if (cursor) engine.setCursorTarget(cursor.x, cursor.y)
      const f =
        prefersReducedMotion() && !s.isSpeaking ? { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1 } : engine.frame(now)
      img.style.transform = `translate(${f.x.toFixed(2)}px, ${f.y.toFixed(2)}px) rotate(${f.rotate.toFixed(3)}deg) scale(${f.scaleX.toFixed(4)}, ${f.scaleY.toFixed(4)})`
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  const headOnlyRef = useRef(headOnly)
  headOnlyRef.current = headOnly
  useEffect(() => {
    const img = imgRef.current
    if (!img) return
    return attachHeadPatHover(
      img,
      (xFrac, yFrac) => headOnlyRef.current || isHeadHitArea({ xFrac, yFrac }),
      (e) => {
        engineRef.current?.reactToHeadPat()
        interactRef.current?.(e.clientX, e.clientY)
      },
    )
  }, [])

  useEffect(() => {
    if (action !== null && action !== prevActionRef.current) {
      prevActionRef.current = action
      engineRef.current?.playAction(action.name)
    }
  }, [action])

  const prevCueRef = useRef(cue)
  useEffect(() => {
    if (cue === prevCueRef.current) return
    prevCueRef.current = cue
    engineRef.current?.setExpression(expression, intensity, true)
  }, [cue, expression, intensity])
  useEffect(() => {
    engineRef.current?.setConversation(phase, tone)
  }, [phase, tone])
  useEffect(() => {
    engineRef.current?.setMood(mood)
  }, [mood])

  const pixelated = modelPath.includes('pixel')
  return (
    <>
      <div
        className={`electron-no-drag absolute inset-0 flex cursor-pointer items-end justify-center ${headOnly ? 'overflow-hidden' : ''}`}
        data-avatar-surface
      >
        <img
          ref={imgRef}
          src={modelPath}
          alt=""
          draggable={false}
          onLoad={() => setLoadedPath(modelPath)}
          onError={() => setFailedPath(modelPath)}
          onPointerDown={(e) => {
            const bounds = e.currentTarget.getBoundingClientRect()
            if (!bounds.width || !bounds.height) return
            const xFrac = (e.clientX - bounds.left) / bounds.width
            const yFrac = (e.clientY - bounds.top) / bounds.height
            if (headOnly || isHeadHitArea({ xFrac, yFrac })) engineRef.current?.reactToHeadPat()
            else engineRef.current?.reactToPoke()
            interactRef.current?.(e.clientX, e.clientY)
          }}
          className={`max-w-full object-contain will-change-transform ${loaded ? 'avatar-enter' : 'opacity-0'} ${headOnly ? 'h-[190%] max-h-none object-top' : 'max-h-full object-bottom'}`}
          style={pixelated ? { imageRendering: 'pixelated' } : undefined}
        />
      </div>
      {loadError && (
        <div className="pointer-events-none absolute left-1/2 top-11 z-3 max-w-[420px] -translate-x-1/2 rounded-2xl border border-danger-rim bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger">
          {t('shell.avatar.errorSprite')}
        </div>
      )}
    </>
  )
})
