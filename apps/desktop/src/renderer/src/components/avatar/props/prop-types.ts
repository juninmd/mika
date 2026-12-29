import type * as THREE from 'three'
import type { ParticleSpec } from './particle-field'

export type Vec = readonly [number, number, number]

/**
 * Where a prop lives: a hand, halfway between both, her lips, her head (it turns with it, whatever the hold),
 * or the floor she stands on. `stage` goes with her when she walks; `floor` is the spot she started from.
 */
export type Anchor = 'right' | 'left' | 'mid' | 'mouth' | 'head' | 'stage' | 'floor'

/**
 * How a prop is turned. `stick`: through the fist, up along the thumb. `palm`: standing on the open palm.
 * `upright`: always toward the sky, whatever the wrist does. `across`: from the right hand to the left one.
 */
export type Hold = 'stick' | 'palm' | 'upright' | 'across'

/** What a prop needs to know to move by itself. */
export interface PropClock {
  progress: number
  /** Seconds since the emote started. */
  time: number
  /** `across` only: metres between her fists. */
  span?: number
}

export interface PropSpec {
  build: () => THREE.Object3D
  anchor: Anchor
  hold: Hold
  /** Metres from the anchor, in the prop's own axes. */
  offset?: Vec
  /** Extra turn (radians) on top of the hold. */
  tilt?: Vec
  /** Metres from the grip to the end she drinks from: near her face it finds her lips. */
  straw?: number
  /** Progress at which it pops in and is gone again. */
  from: number
  to: number
  animate?: (root: THREE.Object3D, clock: PropClock) => void
}

export interface ThrowSpec extends Omit<PropSpec, 'to'> {
  /** Progress at which it leaves; it reaches the lens on the emote's first screen burst. */
  release: number
  /** Its size on the lens, as a share of the window height. */
  arrives: number
  arc?: number
  spin?: Vec
  /** Keeps the attitude it left her hand with (an arrow, a plane): `spin` turns it from there. */
  steady?: boolean
  /** Radius (m) of a loop flown on the way. */
  loop?: number
}

export interface EmitterSpec extends ParticleSpec {
  /** Born at an anchor, or at a point of the emote's nth prop. */
  origin: Anchor | number
  at?: Vec
  from: number
  to: number
}

export interface ActionFx {
  props?: readonly PropSpec[]
  throws?: ThrowSpec
  emitters?: readonly EmitterSpec[]
  /** Metres of air she needs above her head: the camera steps back for them. */
  headroom?: number
  /** Brings its own seat: the gaming chair stays away. */
  seat?: boolean
  /** Wind in her hair and clothes while the action lasts, on top of the day's breeze (gravity units). */
  wind?: { push: Vec; from: number; to: number }
}
