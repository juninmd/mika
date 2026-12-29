import { useEffect } from 'react'
import { aimAvatarProbe, onAvatarSolidChange } from '../lib/avatar-solid'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { isStageFree, isStageResizing } from '../lib/stage'
import { isVisibleAt } from '../lib/visible-hit'

function isInDragRegion(el: Element | null): boolean {
  let node: Element | null = el
  for (let i = 0; i < 6 && node && node !== document.body; i++, node = node.parentElement) {
    const inlineRegion = (node as HTMLElement & { style: { webkitAppRegion?: string } }).style?.webkitAppRegion
    const computedRegion = window.getComputedStyle(node as HTMLElement).getPropertyValue('-webkit-app-region')
    const region = inlineRegion || computedRegion
    if (region === 'no-drag') return false
    if (region === 'drag') return true
  }
  return false
}

export function shouldIgnoreAt(x: number, y: number): boolean {
  if (isStageFree()) return !isVisibleAt(x, y)
  const el = document.elementFromPoint(x, y)
  if (!el || el === document.body || el === document.documentElement) return true
  return window.getComputedStyle(el).pointerEvents === 'none' && !isInDragRegion(el)
}

interface PolledCursor {
  insideX: number
  insideY: number
  isInside: boolean
}

// While ignoring, the webview receives no DOM mousemove: the Rust cursor poll is the only way back.
// `null` leaves the current state alone (cursor outside the window or a drag in progress).
export function pollIgnoreDecision(
  pos: PolledCursor,
  innerHeight: number,
  dragging: boolean,
  hitTest: (x: number, y: number) => boolean,
  revealPx = DOCK_REVEAL_PX,
): boolean | null {
  if (!pos.isInside || dragging) return null
  return pos.insideY <= innerHeight - revealPx && hitTest(pos.insideX, pos.insideY)
}

const DOCK_REVEAL_PX = 80

/** The bottom strip takes clicks to bring the dock up. The edge dock has none, and a free stage only takes what is seen. */
function revealStripPx(): number {
  return document.body.dataset.edgeDock === 'true' || isStageFree() ? 0 : DOCK_REVEAL_PX
}

/** The pointer is moving the window or its corner: letting go of the mouse now would drop it halfway. */
function isHolding(): boolean {
  return document.body.dataset.dragging === 'true' || isStageResizing()
}

/** Unmount must never leave the window ignoring the mouse: nothing else would turn clicks back on. */
export function releaseClickThrough(windowApi: { setIgnoreMouseEvents: (ignore: boolean) => void }): void {
  try {
    windowApi.setIgnoreMouseEvents(false)
  } catch (err) {
    rendererLog.warn('useClickThrough: could not release click-through on cleanup', err)
  }
}

const PRESS_EVENTS = ['pointerdown', 'pointerup', 'pointercancel'] as const

export function useClickThrough(): void {
  useEffect(() => {
    const eAPI = getElectronApi()
    if (!eAPI.shell.window?.setIgnoreMouseEvents) {
      rendererLog.warn('useClickThrough: setIgnoreMouseEvents unavailable')
      return
    }
    const windowApi = eAPI.shell.window

    let lastIgnore = false
    let healthy = true
    let rafId: number | null = null
    let lastX = 0
    let lastY = 0
    // A press keeps the window until it ends, even if she moves away from under it.
    let pressed = false

    const setIgnore = (ignore: boolean) => {
      if (ignore !== lastIgnore) {
        lastIgnore = ignore
        try {
          windowApi.setIgnoreMouseEvents(ignore)
          document.body.dataset.clickThrough = String(ignore)
        } catch (err) {
          healthy = false
          rendererLog.error('useClickThrough: setIgnoreMouseEvents threw', err)
        }
      }
    }

    const onMouseMove = (e: MouseEvent) => {
      if (!healthy) return
      pressed = e.buttons !== 0
      if (isHolding()) {
        setIgnore(false)
        return
      }
      lastX = e.clientX
      lastY = e.clientY
      aimAvatarProbe(lastX, lastY)
      if (rafId !== null) return
      rafId = requestAnimationFrame(() => {
        rafId = null
        if (isHolding() || pressed) {
          setIgnore(false)
          return
        }
        setIgnore(shouldIgnoreAt(lastX, lastY))
      })
    }

    const onIpcMouseMove = (pos: { x: number; y: number; insideX: number; insideY: number; isInside: boolean }) => {
      if (!healthy) return
      if (pos.isInside) {
        lastX = pos.insideX
        lastY = pos.insideY
        aimAvatarProbe(lastX, lastY)
      }

      const ignore = pollIgnoreDecision(
        pos,
        window.innerHeight,
        isHolding() || pressed,
        shouldIgnoreAt,
        revealStripPx(),
      )
      if (ignore !== null) setIgnore(ignore)
    }

    const onBlur = () => {
      if (!healthy || isHolding()) return
      pressed = false
      setIgnore(true)
    }

    const onPress = (e: PointerEvent) => {
      pressed = e.type === 'pointerdown'
    }
    // She moved under a still pointer, or the pixels of the last move just arrived.
    const offSolid = onAvatarSolidChange(() => {
      if (!healthy || !isStageFree() || isHolding() || pressed) return
      setIgnore(shouldIgnoreAt(lastX, lastY))
    })

    const unbindIpcMouseMove = windowApi.onMouseMove?.(onIpcMouseMove)

    document.addEventListener('mousemove', onMouseMove, { passive: true })
    window.addEventListener('blur', onBlur)
    for (const type of PRESS_EVENTS) window.addEventListener(type, onPress, true)
    return () => {
      document.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('blur', onBlur)
      for (const type of PRESS_EVENTS) window.removeEventListener(type, onPress, true)
      offSolid()
      if (rafId !== null) cancelAnimationFrame(rafId)
      unbindIpcMouseMove?.()
      releaseClickThrough(windowApi)
      delete document.body.dataset.clickThrough
    }
  }, [])
}

useClickThrough.displayName = 'useClickThrough'
