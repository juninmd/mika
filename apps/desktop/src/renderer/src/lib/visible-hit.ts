import { isAvatarSolid, isPictureSolid } from './avatar-solid'

/** Fainter than this, nobody sees it. */
const SEEN = 0.05
const CONTROL = 'button, a, input, select, textarea, label, svg, img, video, canvas, [role="button"], [role="slider"]'

/** Alpha of a computed colour: `transparent`, `rgba(…, a)`, `oklab(… / a)`. */
export function colorAlpha(color: string): number {
  if (!color || color === 'transparent') return 0
  const alpha = /\/\s*([\d.]+%?)\s*\)$/.exec(color)?.[1] ?? /^rgba\([^)]*,\s*([\d.]+)\)$/.exec(color)?.[1]
  if (alpha === undefined) return 1
  return alpha.endsWith('%') ? Number.parseFloat(alpha) / 100 : Number.parseFloat(alpha)
}

function hasOwnText(el: Element): boolean {
  for (const node of el.childNodes) if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) return true
  return false
}

function paints(el: Element, style: CSSStyleDeclaration): boolean {
  return (
    el.matches(CONTROL) ||
    hasOwnText(el) ||
    colorAlpha(style.backgroundColor) > SEEN ||
    (style.backgroundImage !== 'none' && style.backgroundImage !== '') ||
    (Number.parseFloat(style.borderTopWidth) > 0 && colorAlpha(style.borderTopColor) > SEEN)
  )
}

/** Something of `el`, or of what it sits on, can be seen: a padding around a hidden dock cannot. */
export function isSeen(el: Element, stage: Element | null): boolean {
  let painted = false
  for (let node: Element | null = el; node && node !== stage && node !== document.body; node = node.parentElement) {
    const style = window.getComputedStyle(node)
    if (Number.parseFloat(style.opacity || '1') < SEEN || style.visibility === 'hidden') return false
    painted ||= paints(node, style)
  }
  return painted
}

function onSolidBackdrop(x: number, y: number): boolean {
  const box = document.querySelector('[data-stage-solid]')?.getBoundingClientRect()
  return Boolean(box && x >= box.left && x < box.right && y >= box.top && y < box.bottom)
}

function takesClick(el: Element, x: number, y: number): boolean {
  if (el.closest('[data-avatar-surface]')) {
    return (el instanceof HTMLImageElement ? isPictureSolid(el, x, y) : isAvatarSolid()) || onSolidBackdrop(x, y)
  }
  return isSeen(el, el.closest('.stage'))
}

/** Free stage: does the window have something to see at this point? Only then it keeps the click. */
export function isVisibleAt(x: number, y: number): boolean {
  return document.elementsFromPoint(x, y).some((el) => takesClick(el, x, y))
}
