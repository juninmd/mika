import { ConfigKey } from '@mika/sdk/contracts'
import { memo, useEffect, useRef, useState } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { useStageFree } from '../../hooks/useStage'
import { layerStyle } from '../../lib/layer-styles'
import { rendererLog } from '../../lib/renderer-logger'
import { getElectronApi } from '../../lib/shell-api'
import { followPointer, setStageResizing, stageSize, toStage } from '../../lib/stage'

/** One press of an arrow key. */
const KEY_STEP = 20
/** Without the pointer near her, the corner fades after this. */
const LINGER_MS = 1200

const ARROWS: Record<string, readonly [number, number]> = {
  ArrowRight: [KEY_STEP, 0],
  ArrowLeft: [-KEY_STEP, 0],
  ArrowDown: [0, KEY_STEP],
  ArrowUp: [0, -KEY_STEP],
}

interface Size {
  width: number
  height: number
}

function saveSize({ width, height }: Size): void {
  const { runtime } = getElectronApi()
  void Promise.all([
    runtime.saveSetting(ConfigKey.AppStageWidth, Math.round(width)),
    runtime.saveSetting(ConfigKey.AppStageHeight, Math.round(height)),
  ]).catch((err: unknown) => rendererLog.warn('stage: could not save the size', err))
}

/**
 * Sends one size at a time: the window answers slower than the mouse moves, and only the last one matters.
 * Resolves with the size the backend settled on; the page may still be catching up with it.
 */
function createResizer(): (width: number, height: number) => Promise<Size> {
  let next: [number, number] | null = null
  let settled = stageSize()
  let running: Promise<Size> | null = null
  const drain = async () => {
    try {
      while (next) {
        const [width, height] = next
        next = null
        settled = (await getElectronApi().shell.window?.setStageSize?.(width, height)) ?? settled
      }
    } catch (err) {
      rendererLog.warn('stage: could not resize', err)
    } finally {
      running = null
    }
    return settled
  }
  return (width, height) => {
    next = [width, height]
    running ??= drain()
    return running
  }
}

/** True while the pointer is over her area, and a moment after. */
function usePointerOnStage(enabled: boolean): boolean {
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = followPointer(({ clientX, clientY }) => {
      const { x, y } = toStage(clientX, clientY)
      const { width, height } = stageSize()
      if (x < 0 || y < 0 || x > width || y > height) return
      setNear(true)
      clearTimeout(timer)
      timer = setTimeout(() => setNear(false), LINGER_MS)
    })
    return () => {
      off()
      clearTimeout(timer)
      setNear(false)
    }
  }, [enabled])
  return near
}

/** The corner her area is resized by when the stage is free: the real edge of the window is out of sight. */
export const StageGrip = memo(function StageGrip() {
  const { t } = useI18n()
  const free = useStageFree()
  const near = usePointerOnStage(free)
  const [dragging, setDragging] = useState(false)
  const [focused, setFocused] = useState(false)
  // A pointer resting on the corner keeps it there: it must not vanish under the hand that is about to press.
  const [hovered, setHovered] = useState(false)
  const [resize] = useState(createResizer)
  const from = useRef<(Size & { x: number; y: number }) | null>(null)
  const asked = useRef<Promise<Size> | null>(null)

  // The margin can go away mid-drag (mini mode, fullscreen), and the button with it.
  useEffect(() => {
    if (free || !from.current) return
    from.current = null
    setDragging(false)
    setStageResizing(false)
  }, [free])

  if (!free) return null
  const shown = near || hovered || dragging || focused

  const finish = () => {
    if (!from.current) return
    from.current = null
    setDragging(false)
    setStageResizing(false)
    void asked.current?.then(saveSize)
    asked.current = null
  }

  return (
    <>
      {(dragging || focused) && (
        <div
          aria-hidden="true"
          data-testid="stage-outline"
          className="pointer-events-none absolute inset-0 rounded-3xl border-2 border-dashed border-accent-rim"
          style={layerStyle('dock')}
        />
      )}
      <button
        type="button"
        data-testid="stage-grip"
        aria-label={t('shell.stage.resize')}
        title={t('shell.stage.resize')}
        className={`electron-no-drag absolute bottom-0 right-0 flex size-8 cursor-nwse-resize touch-none items-end justify-end rounded-full border border-border-subtle bg-bg-surface/85 p-2 text-text-main transition-opacity duration-200 focus-visible:ring-2 focus-visible:ring-accent ${shown ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        style={layerStyle('dock')}
        onFocus={(e) => setFocused(e.target.matches(':focus-visible'))}
        onBlur={() => setFocused(false)}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onKeyDown={(e) => {
          const step = ARROWS[e.key]
          if (!step) return
          e.preventDefault()
          e.stopPropagation()
          const { width, height } = stageSize()
          void resize(width + step[0], height + step[1]).then(saveSize)
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.stopPropagation()
          e.currentTarget.setPointerCapture(e.pointerId)
          from.current = { x: e.screenX, y: e.screenY, ...stageSize() }
          setStageResizing(true)
          setDragging(true)
        }}
        onPointerMove={(e) => {
          const start = from.current
          if (start) asked.current = resize(start.width + e.screenX - start.x, start.height + e.screenY - start.y)
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
      >
        <svg aria-hidden="true" viewBox="0 0 12 12" className="size-3" stroke="currentColor" strokeWidth="1.6">
          <path d="M11 1 1 11M11 6 6 11" strokeLinecap="round" />
        </svg>
      </button>
    </>
  )
})
