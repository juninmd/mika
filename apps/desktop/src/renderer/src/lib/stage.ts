import type { StageMargin } from '../../../shared/electron-api-types'
import { getElectronApi } from './shell-api'

/**
 * The stage is the area Mika and her interface live in. With `app.freeStage` on, the window is larger than
 * it by a transparent margin (`free_stage.rs`), where only effects and the avatar's own picture may spill.
 * Everything laid out inside the `.stage` element works in stage pixels.
 */
let margin: StageMargin = { bleedX: 0, bleedY: 0 }

export const stageMargin = (): StageMargin => margin
export const isStageFree = (): boolean => margin.bleedX > 0

export function stageSize(): { width: number; height: number } {
  return {
    width: Math.max(1, window.innerWidth - 2 * margin.bleedX),
    height: Math.max(1, window.innerHeight - 2 * margin.bleedY),
  }
}

/** Window (`clientX`/`clientY`) to stage pixels. */
export function toStage(clientX: number, clientY: number): { x: number; y: number } {
  return { x: clientX - margin.bleedX, y: clientY - margin.bleedY }
}

/** Fractions of a canvas that covers the whole window to fractions of the stage. */
export function toStageFraction(xFrac: number, yFrac: number): { xFrac: number; yFrac: number } {
  const { width, height } = stageSize()
  return {
    xFrac: (xFrac * (width + 2 * margin.bleedX) - margin.bleedX) / width,
    yFrac: (yFrac * (height + 2 * margin.bleedY) - margin.bleedY) / height,
  }
}

export function setStageMargin(next: StageMargin): void {
  if (next.bleedX === margin.bleedX && next.bleedY === margin.bleedY) return
  margin = next
  const root = document.documentElement
  root.style.setProperty('--bleed-x', `${next.bleedX}px`)
  root.style.setProperty('--bleed-y', `${next.bleedY}px`)
  root.toggleAttribute('data-free-stage', isStageFree())
  // The stage changed size inside the same window: whoever measures it listens to `resize`.
  window.dispatchEvent(new Event('resize'))
}

/** Follows the margin of the real window. A change that arrives before the first answer is newer than it. */
export function followStageMargin(): () => void {
  const api = getElectronApi().shell.window
  let pushed = false
  const off = api?.onStageChange?.((next) => {
    pushed = true
    setStageMargin(next)
  })
  void api
    ?.getStage?.()
    .then((next) => {
      if (!pushed) setStageMargin(next)
    })
    .catch(() => {})
  return () => off?.()
}

export const isStageResizing = (): boolean => document.body.dataset.resizing === 'true'

/**
 * While her corner is dragged the avatar canvas keeps its buffer and only stretches (`object-fit`): a new
 * buffer starts blank, and one per step of the drag makes her blink out until the hand lets go.
 */
export function setStageResizing(on: boolean): void {
  if (on) {
    document.body.dataset.resizing = 'true'
    return
  }
  delete document.body.dataset.resizing
  window.dispatchEvent(new Event('resize'))
}

export type PointerAt = { clientX: number; clientY: number }

/**
 * Where the pointer is, also while the window lets the mouse through: the webview gets no DOM moves then,
 * only the cursor poll of the backend.
 */
export function followPointer(onMove: (at: PointerAt) => void): () => void {
  const api = getElectronApi()?.shell?.window
  const offPoll = api?.onMouseMove?.((at) => {
    if (isStageFree() && at.isInside) onMove({ clientX: at.insideX, clientY: at.insideY })
  })
  window.addEventListener('pointermove', onMove, { passive: true })
  return () => {
    offPoll?.()
    window.removeEventListener('pointermove', onMove)
  }
}
