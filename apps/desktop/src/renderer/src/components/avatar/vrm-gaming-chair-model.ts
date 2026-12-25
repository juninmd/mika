/** The gaming chair's geometry: a racing seat on a five-star base, drawn in the avatar's cel style. */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Thickness (m) of the drawn contour, the same weight the avatar's own outline has on screen. */
const INK = 0.0035
/** Lean of the backrest (rad) and where it meets the seat, behind the hips. */
const BACK_LEAN = 0.12
const BACK_FOOT = new THREE.Vector3(0, -0.03, -0.19)

const PAINT = {
  shell: '#262a3a',
  padding: '#3a4058',
  accent: '#ff7fae',
  trim: '#f4f1fb',
  metal: '#7d86a3',
  ink: '#12131f',
}
type Paint = Exclude<keyof typeof PAINT, 'ink'>

/** Parts of one paint, merged into a single mesh when the furniture is built (chair and desk share the paints). */
export class Parts {
  private readonly byPaint = new Map<Paint, THREE.BufferGeometry[]>()

  add(paint: Paint, geometry: THREE.BufferGeometry, x = 0, y = 0, z = 0, turn?: THREE.Euler): this {
    const part = geometry.index ? geometry.toNonIndexed() : geometry
    if (part !== geometry) geometry.dispose()
    if (turn) part.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(turn))
    const list = this.byPaint.get(paint) ?? []
    list.push(part.translate(x, y, z))
    this.byPaint.set(paint, list)
    return this
  }

  build(name: string): THREE.Group {
    const group = new THREE.Group()
    group.name = name
    const outlines: THREE.BufferGeometry[] = []
    for (const [paint, parts] of this.byPaint) {
      const geometry = mergeGeometries(parts)
      for (const part of parts) {
        outlines.push(contour(part))
        part.dispose()
      }
      group.add(new THREE.Mesh(geometry, new THREE.MeshToonMaterial({ color: PAINT[paint] })))
    }
    const ink = new THREE.MeshBasicMaterial({ color: PAINT.ink, side: THREE.BackSide })
    group.add(new THREE.Mesh(mergeGeometries(outlines), ink))
    for (const outline of outlines) outline.dispose()
    return group
  }
}

/** The part puffed up along its smooth normals; drawn inside out, only its rim shows. */
function contour(part: THREE.BufferGeometry): THREE.BufferGeometry {
  const bare = new THREE.BufferGeometry().setAttribute('position', part.attributes.position.clone())
  const hull = mergeVertices(bare, 1e-4)
  bare.dispose()
  hull.computeVertexNormals()
  const { position, normal } = hull.attributes
  for (let i = 0; i < position.count; i++) {
    position.setXYZ(
      i,
      position.getX(i) + normal.getX(i) * INK,
      position.getY(i) + normal.getY(i) * INK,
      position.getZ(i) + normal.getZ(i) * INK,
    )
  }
  const loose = hull.toNonIndexed()
  hull.dispose()
  return loose
}

export const box = (width: number, height: number, depth: number, radius: number) =>
  new RoundedBoxGeometry(width, height, depth, 4, radius)
const tube = (top: number, bottom: number, height: number) => new THREE.CylinderGeometry(top, bottom, height, 20)

/** Half outline of the racing backrest, bottom to top: waist, shoulder wing, neck, headrest. */
const BACK_SIDE: readonly (readonly [number, number])[] = [
  [0.165, 0],
  [0.19, 0.12],
  [0.18, 0.26],
  [0.225, 0.4],
  [0.225, 0.5],
  [0.15, 0.6],
  [0.14, 0.72],
  [0.1, 0.79],
]

function panel(side: readonly (readonly [number, number])[], depth: number, holes: THREE.Path[] = []) {
  const right = side.map(([x, y]) => new THREE.Vector2(x, y))
  const left = side.map(([x, y]) => new THREE.Vector2(-x, y)).reverse()
  const shape = new THREE.Shape()
  shape.moveTo(-side[0][0], side[0][1])
  shape.lineTo(right[0].x, right[0].y)
  shape.splineThru(right.slice(1))
  shape.lineTo(left[0].x, left[0].y)
  shape.splineThru(left.slice(1))
  shape.holes.push(...holes)
  const bevel = depth * 0.35
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 4,
    curveSegments: 8,
  })
  return geometry.translate(0, 0, -depth / 2 + bevel)
}

/** The two slots a racing harness would pass through: they make the silhouette read as a gaming chair. */
function harnessSlot(x: number): THREE.Path {
  return new THREE.Path().absellipse(x, 0.545, 0.044, 0.021, 0, Math.PI * 2, true, x * -4)
}

/** Origin where the backrest meets the seat. */
function buildBack(): THREE.Group {
  const inset = BACK_SIDE.map(([x, y]) => [x - 0.055, 0.03 + y * 0.6] as const).slice(0, 5)
  const wing = (side: 1 | -1) => new THREE.Euler(0, side * -0.35, side * -0.06)
  return new Parts()
    .add('shell', panel(BACK_SIDE, 0.07, [harnessSlot(0.075), harnessSlot(-0.075)]))
    .add('padding', panel(inset, 0.03), 0, 0, 0.032)
    .add('accent', box(0.035, 0.3, 0.06, 0.016), 0.185, 0.37, 0.03, wing(1))
    .add('accent', box(0.035, 0.3, 0.06, 0.016), -0.185, 0.37, 0.03, wing(-1))
    .add('accent', box(0.2, 0.095, 0.05, 0.024), 0, 0.675, 0.045)
    .add('trim', box(0.06, 0.022, 0.012, 0.005), 0, 0.675, 0.071)
    .add('accent', box(0.24, 0.12, 0.06, 0.028), 0, 0.14, 0.055)
    .build('GamingChair_Back')
}

/** Origin on top of the cushion, under the hips. */
function buildSeat(width: number): THREE.Group {
  // The slim seat also stops short at the back, where a skirt hangs closest to the legs.
  const short = width < 0.4 ? 0.08 : 0
  const parts = new Parts()
    .add('shell', box(width, 0.07, 0.41 - short, 0.03), 0, -0.065, 0.025 + short / 2)
    .add('padding', box(width - 0.1, 0.05, 0.39 - short, 0.024), 0, -0.027, 0.035 + short / 2)
    .add('metal', box(0.2, 0.03, 0.2, 0.01), 0, -0.112, 0)
  for (const side of [1, -1]) {
    parts
      .add('accent', box(0.06, 0.06, 0.37 - short, 0.026), side * (width / 2 - 0.022), -0.043, 0.025 + short / 2)
      .add('shell', box(0.03, 0.25, 0.05, 0.012), side * 0.262, 0.02, -0.02)
      .add('shell', box(0.17, 0.025, 0.05, 0.01), side * 0.19, -0.1, -0.02)
      .add('shell', box(0.065, 0.028, 0.23, 0.013), side * 0.262, 0.155, 0.02)
      .add('trim', box(0.045, 0.008, 0.2, 0.003), side * 0.262, 0.17, 0.02)
  }
  return parts.build('GamingChair_Seat')
}

/** Origin on the floor. */
function buildBase(seatHeight: number): THREE.Group {
  const post = Math.max(0.04, seatHeight - 0.17)
  const parts = new Parts()
    .add('metal', tube(0.02, 0.02, post), 0, 0.075 + post / 2, 0)
    .add('shell', tube(0.032, 0.036, post * 0.55), 0, 0.075 + post * 0.275, 0)
    .add('shell', tube(0.045, 0.055, 0.045), 0, 0.075, 0)
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + Math.PI / 5
    const turn = new THREE.Euler(0, angle, 0)
    const [x, z] = [Math.sin(angle), Math.cos(angle)]
    parts
      .add('shell', box(0.042, 0.03, 0.23, 0.013), x * 0.13, 0.068, z * 0.13, turn)
      .add('accent', box(0.016, 0.008, 0.16, 0.003), x * 0.14, 0.085, z * 0.14, turn)
      .add('metal', tube(0.025, 0.025, 0.034).rotateZ(Math.PI / 2), x * 0.235, 0.026, z * 0.235, turn)
  }
  return parts.build('GamingChair_Base')
}

export interface GamingChairModel {
  root: THREE.Group
  /** Seat and backrest: what the gas lift carries. */
  carried: THREE.Group
  seatHeight: number
}

/** Origin on the floor under the hips. `seatHeight` is the top of the cushion, `seatWidth` its full width. */
export function buildGamingChair(seatHeight: number, seatWidth: number): GamingChairModel {
  const root = new THREE.Group()
  root.name = 'GamingChair'
  const back = buildBack()
  back.position.copy(BACK_FOOT)
  back.rotation.x = -BACK_LEAN
  const carried = new THREE.Group()
  carried.position.y = seatHeight
  carried.add(buildSeat(seatWidth), back)
  root.add(buildBase(seatHeight), carried)
  return { root, carried, seatHeight }
}

export function disposeGamingChair({ root }: GamingChairModel): void {
  root.parent?.remove(root)
  root.traverse((child) => {
    const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
    if (!mesh.isMesh) return
    mesh.geometry.dispose()
    mesh.material.dispose()
  })
}
