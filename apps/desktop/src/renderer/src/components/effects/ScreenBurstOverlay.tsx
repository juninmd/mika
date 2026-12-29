import { memo, useEffect, useRef } from 'react'
import { useEffectQuality } from '../../hooks/useEffectQuality'
import { prefersReducedMotion } from '../../lib/effect-quality'
import { layerStyle } from '../../lib/layer-styles'
import { currentRenderPixelRatio } from '../../lib/render-pixel-ratio'
import { subscribeScreenBurst } from '../../lib/screen-burst'
import { followPointer, stageMargin, stageSize } from '../../lib/stage'
import type { Burst } from './bursts/burst-kit'
import { createBurst } from './bursts/bursts'
import { WetGlass } from './bursts/wet-glass'
import { PARTICLE_SCALE } from './scene-kit'

/** A stalled tab must not turn into one giant step. */
const MAX_STEP = 0.05
/** Reduced motion: the hit still shows, without the light and with little flying around. */
const LIGHT_BURSTS = new Set(['energy', 'lightning', 'flash', 'slash', 'fireworks', 'finale'])

function densityOf(id: string, scale: number): number {
  if (!prefersReducedMotion()) return scale
  return LIGHT_BURSTS.has(id) ? 0 : scale * 0.2
}

/** Shorter side of the stage (px): the hits and the hand that wipes them are sized from it. */
function unit(): number {
  const { width, height } = stageSize()
  return Math.min(width, height)
}

/**
 * The glass between her and the viewer: tomatoes, cracks and kisses land here, over the whole window.
 * With `behind`, the sky at her back: the numbers of a countdown and the fireworks that must not cover her.
 */
export const ScreenBurstOverlay = memo(function ScreenBurstOverlay({ behind = false }: { behind?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const quality = useEffectQuality()
  const qualityRef = useRef(quality)
  qualityRef.current = quality

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const glass = new WetGlass()
    let live: Burst[] = []
    let raf = 0
    let last = 0

    // Sized when something lands, and again if the window changes meanwhile: idle, it costs one pixel.
    const fit = () => {
      const ratio = currentRenderPixelRatio()
      const [width, height] = [Math.round(window.innerWidth * ratio), Math.round(window.innerHeight * ratio)]
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    const frame = (now: number) => {
      const dt = Math.min(MAX_STEP, (now - last) / 1000)
      last = now
      fit()
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
      // Stains first: wiping them must not rub out a flash or confetti passing in front.
      glass.step(ctx, dt, window.innerWidth, window.innerHeight, unit())
      live = live.filter((burst) => burst.step(ctx, dt, window.innerWidth, window.innerHeight))
      if (live.length > 0 || !glass.isClean) raf = requestAnimationFrame(frame)
      else {
        raf = 0
        canvas.width = canvas.height = 1
      }
    }
    const unsubscribe = subscribeScreenBurst(({ id, x, y, text, behind: back = false }) => {
      if (back !== behind) return
      const tier = qualityRef.current
      if (tier === 'paused') return
      const density = densityOf(id, PARTICLE_SCALE[tier])
      if (density === 0) return
      // It lands on the stage and is sized by it; what flies off has the whole window to do it in.
      const { width, height } = stageSize()
      const { bleedX, bleedY } = stageMargin()
      const burst = createBurst(id, { x: bleedX + x * width, y: bleedY + y * height, unit: unit(), density, text })
      if (burst.wet) glass.hit(burst)
      else live.push(burst)
      if (raf) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    })
    const stopFollowing = followPointer(({ clientX, clientY }) => glass.wipe(clientX, clientY))
    const lift = () => glass.lift()
    document.documentElement.addEventListener('pointerleave', lift)
    return () => {
      unsubscribe()
      stopFollowing()
      document.documentElement.removeEventListener('pointerleave', lift)
      cancelAnimationFrame(raf)
    }
  }, [behind])

  return (
    <div
      aria-hidden="true"
      className="stage-spill stage-fade pointer-events-none"
      style={layerStyle(behind ? 'backstage' : 'effects')}
    >
      <canvas
        ref={canvasRef}
        width={1}
        height={1}
        data-testid={behind ? 'backstage-burst' : 'screen-burst'}
        className="h-full w-full"
      />
    </div>
  )
})
