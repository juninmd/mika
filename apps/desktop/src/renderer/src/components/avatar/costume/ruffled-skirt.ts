/** A chita skirt in three ruffles. The cloth is solved every frame from what her hips and her legs do. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { easePose } from '../vrm-keyframes'
import { chitaTexture } from './junina-prints'
import { type Oval, type SkirtLegs, WAIST } from './skirt-body'

const TAU = Math.PI * 2
const ROUND = 108
const ROWS = 7
/** `[from, to]` of the skirt's length: each ruffle starts under the hem of the one above. */
const RUFFLES = [
  [0, 0.4],
  [0.34, 0.71],
  [0.65, 1],
] as const
const FOLDS = 18

/** How the skirt hangs right now; `SkirtSwing` moves it. */
export interface Hang {
  /** 0 at rest … 1 lifted by a pirouette. */
  flare: number
  /** The hem lags behind her turn (rad) … */
  twist: number
  /** … and behind her steps (m at the hem). */
  leanX: number
  leanZ: number
  /** Seconds, for the ripple. */
  time: number
}

/** Fullest lift of the hem (share of the length): any more would show there is no body under the skirt. */
const MAX_LIFT = 0.3
const HEM_OUT = 0.205
const FLARE_OUT = 0.17
/** Seated: how much longer it has to be to come down over her knees, and how high (m) it lies between her thighs. */
const OVER_KNEE = 0.24
const LAP = 0.092
const X_AXIS = new THREE.Vector3(1, 0, 0)

interface Ruffle {
  mesh: THREE.Mesh
  from: number
  to: number
}

const PRINTS = [
  [FX.cherry, [FX.pink, FX.white, FX.lemon], FX.lemon],
  [FX.waterDeep, [FX.lemon, FX.pink, FX.white], FX.pink],
  [FX.cherry, [FX.lemon, FX.pink, FX.white], FX.lemon],
] as const

function buildRuffle(index: number): Ruffle {
  const [from, to] = RUFFLES[index]
  const plane = new THREE.PlaneGeometry(1, 1, ROUND, ROWS)
  const [ground, petals, ribbon] = PRINTS[index]
  const map = chitaTexture(ground, petals, ribbon)
  map.repeat.set(3 + index, 1)
  const cloth = new THREE.MeshToonMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.5 })
  const mesh = new THREE.Mesh(plane, cloth)
  mesh.frustumCulled = false
  return { mesh, from, to }
}

export class RuffledSkirt {
  readonly root = new THREE.Group()
  private readonly ruffles = RUFFLES.map((_, i) => buildRuffle(i))
  private readonly hip = new THREE.Vector3()
  private readonly knee = new THREE.Vector3()
  private readonly point = new THREE.Vector3()

  /** `length` (m) from the waistband to the hem. */
  constructor(
    private readonly waist: Oval,
    readonly length: number,
  ) {
    this.root.add(...this.ruffles.map(({ mesh }) => mesh))
  }

  /** `legs` are already in the space of `root` (the hip bone). */
  drape(hang: Hang, legs: SkirtLegs): void {
    const lap = legs.lap
    const seated = easePose((lap - 0.45) / 0.6)
    const fold = lap * seated
    legs.unfold(X_AXIS, fold)
    legs.kneeInto(this.knee)
    for (const ruffle of this.ruffles) this.drapeRuffle(ruffle, hang, legs, fold, seated)
  }

  private drapeRuffle({ mesh, from, to }: Ruffle, hang: Hang, legs: SkirtLegs, fold: number, seated: number): void {
    const { position } = mesh.geometry.attributes
    let i = 0
    for (let row = 0; row <= ROWS; row++) {
      const down = row / ROWS
      for (let col = 0; col <= ROUND; col++) {
        // The seam is at her back, and both of its edges land on the same points.
        const angle = ((col % ROUND) / ROUND) * TAU + Math.PI
        this.place(angle, from + (to - from) * down, down, hang, legs, seated)
        if (fold) this.overLap(fold)
        position.setXYZ(i++, this.point.x, this.point.y, this.point.z)
      }
    }
    position.needsUpdate = true
    this.smooth(mesh.geometry)
  }

  private place(angle: number, depth: number, down: number, hang: Hang, legs: SkirtLegs, seated: number): void {
    const { waist, length, point } = this
    const turned = angle + hang.twist * depth ** 1.5
    const [dx, dz] = [Math.sin(turned), Math.cos(turned)]
    const lift = hang.flare * MAX_LIFT * depth ** 1.6
    const y = WAIST - length * depth * (1 - lift) * (1 + OVER_KNEE * seated)
    const cut = Math.hypot(waist.x * dx, waist.z * dz)
    const open = (HEM_OUT + FLARE_OUT * hang.flare) * depth ** 0.72
    const gathers = Math.sin(angle * FOLDS + down * 0.8) * 0.0085 * easePose(down * 1.6) * (0.5 + depth)
    const ripple = Math.sin(angle * 3 - hang.time * 2.3 + depth * 2) * 0.006 * depth
    const wind = (hang.leanX * dx + hang.leanZ * dz) * depth ** 1.5
    // Seated, the cloth lies on her thighs instead of standing out.
    const lying = seated * easePose(depth / 0.3)
    const skirt = (cut + open + wind) * (1 - lying) + LAP * lying + down * 0.012
    const body = depth > 0.12 ? legs.edge(dx, dz, y, waist.middle) + 0.006 * (1 + down) : 0
    const radius = softMax(skirt, body) + gathers + ripple
    point.set(dx * radius, y, dz * radius + waist.middle)
  }

  /** Bends the hanging cloth forward at the hips, and down again past the knees. */
  private overLap(fold: number): void {
    const { point, knee, hip } = this
    point
      .sub(knee)
      .applyAxisAngle(X_AXIS, fold * easePose((0.1 - point.y) / 0.21))
      .add(knee)
    point
      .sub(hip)
      .applyAxisAngle(X_AXIS, -fold * easePose((0.07 - point.y) / 0.13))
      .add(hip)
  }

  /** The first and the last column are the same line of cloth: they share a normal, or the seam shows. */
  private smooth(geometry: THREE.BufferGeometry): void {
    geometry.computeVertexNormals()
    const { normal } = geometry.attributes
    for (let row = 0; row <= ROWS; row++) {
      const [first, last] = [row * (ROUND + 1), row * (ROUND + 1) + ROUND]
      this.point.fromBufferAttribute(normal, first)
      this.point.x += normal.getX(last)
      this.point.y += normal.getY(last)
      this.point.z += normal.getZ(last)
      this.point.normalize()
      for (const column of [first, last]) normal.setXYZ(column, this.point.x, this.point.y, this.point.z)
    }
  }
}

/** The larger of the two, with a rounded corner (m) where one takes over from the other. */
const BLEND = 0.018
function softMax(a: number, b: number): number {
  const gap = Math.max(0, BLEND - Math.abs(a - b)) / BLEND
  return Math.max(a, b) + (gap * gap * BLEND) / 4
}
