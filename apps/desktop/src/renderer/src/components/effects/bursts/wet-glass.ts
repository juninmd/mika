import type { Burst } from './burst-kit'

/** The hit has to be seen before a hand already moving can clear it. */
const SETTLE_SECONDS = 0.45
/** Width of the hand on the glass, as a share of `unit`. */
const HAND = 0.13

interface WetHit {
  burst: Burst
  age: number
  /** Wiped since this hit and before the next one: clears it and everything under it. */
  wiped: Path2D
}

/** What is stuck to the glass, oldest first, and where the pointer already cleaned it. */
export class WetGlass {
  private hits: WetHit[] = []
  private hand: { x: number; y: number } | null = null

  get isClean(): boolean {
    return this.hits.length === 0
  }

  hit(burst: Burst): void {
    this.hits.push({ burst, age: 0, wiped: new Path2D() })
  }

  wipe(x: number, y: number): void {
    const newest = this.hits.at(-1)
    if (newest && this.hand && newest.age >= SETTLE_SECONDS) {
      newest.wiped.moveTo(this.hand.x, this.hand.y)
      newest.wiped.lineTo(x, y)
    }
    this.hand = { x, y }
  }

  /** The pointer left the window: coming back elsewhere is not a stroke across it. */
  lift(): void {
    this.hand = null
  }

  /** `unit`: shorter side of the stage, which may be smaller than the glass. */
  step(ctx: CanvasRenderingContext2D, dt: number, width: number, height: number, unit = Math.min(width, height)): void {
    const kept: WetHit[] = []
    for (const hit of this.hits) {
      hit.age += dt
      const alive = hit.burst.step(ctx, dt, width, height)
      this.clear(ctx, hit.wiped, unit * HAND)
      if (alive) kept.push(hit)
      // Older stains that outlive this one stay clean where it was wiped.
      else kept.at(-1)?.wiped.addPath(hit.wiped)
    }
    this.hits = kept
  }

  /** A clean middle with thinner edges, like fingers dragged through it. */
  private clear(ctx: CanvasRenderingContext2D, path: Path2D, hand: number): void {
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const [share, alpha] of [
      [1, 0.45],
      [0.82, 0.6],
      [0.64, 1],
    ]) {
      ctx.globalAlpha = alpha
      ctx.lineWidth = hand * share
      ctx.stroke(path)
    }
    ctx.restore()
  }
}
