/** Brazilian street food. Origin of each model: where the hand holds it; its front faces +Z. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { cylinder, group, paint, part, stretch, toon, turned, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

type Bites = readonly [first: number, second: number]

/** Shows the version of the snack with as many bites as she has taken so far. */
const eaten =
  (bites: Bites) =>
  (root: THREE.Object3D, { progress }: PropClock): void => {
    const taken = bites.filter((at) => progress >= at).length
    let version = 0
    for (const child of root.children) if (child.name === 'version') child.visible = version++ === taken
  }

const version = (...parts: THREE.Object3D[]): THREE.Group => {
  const root = group(...parts)
  root.name = 'version'
  return root
}

/** Fried in breadcrumbs: darker and lighter specks over the crust. */
function crumbed(base: string): THREE.MeshToonMaterial {
  const map = paint(128, (g, size) => {
    g.fillStyle = base
    g.fillRect(0, 0, size, size)
    for (let i = 0; i < 420; i++) {
      g.fillStyle = [FX.wood, FX.seed, FX.goldDeep][i % 3]
      g.globalAlpha = 0.5
      g.fillRect((i * 47.3) % size, (i * 91.7) % size, 2 + (i % 2), 2)
    }
  })
  return new THREE.MeshToonMaterial({ map, side: THREE.DoubleSide })
}

const COXINHA = [
  [0.0001, -0.03],
  [0.026, -0.027],
  [0.038, -0.006],
  [0.036, 0.018],
  [0.024, 0.044],
  [0.011, 0.066],
  [0.0001, 0.082],
] as const
const radiusAt = (height: number): number => {
  const above = COXINHA.findIndex(([, y]) => y >= height)
  const [[r0, y0], [r1, y1]] = [COXINHA[above - 1], COXINHA[above]]
  return r0 + ((r1 - r0) * (height - y0)) / (y1 - y0)
}

/** What a bite leaves: a pale ring of dough around shredded chicken and requeijão. */
function coxinhaCut(height: number): THREE.Object3D[] {
  const radius = radiusAt(height)
  const chicken = Array.from({ length: 9 }, (_, i) => {
    const reach = radius * 0.5 * Math.sqrt((i % 5) / 5)
    const shred = new THREE.CapsuleGeometry(radius * 0.13, radius * 0.4, 4, 8)
    return part(
      shred,
      toon(i % 3 ? FX.orange : FX.cream),
      [Math.cos(i * 2.4) * reach, height + 0.001 + (i % 2) * 0.002, Math.sin(i * 2.4) * reach],
      [Math.PI / 2, 0, i * 1.3],
    )
  })
  return [part(cylinder(radius * 0.97, radius, 0.004, 28), toon(FX.creamShade), [0, height - 0.002, 0]), ...chicken]
}

/** The point is up: coxinhas are eaten from the tip. A paper napkin wraps the base. */
export function buildCoxinha(): THREE.Group {
  const whole = version(part(turnedSmooth(COXINHA), crumbed(FX.crust)))
  const bitten = [0.05, 0.022].map((height) => {
    const body = turned([...COXINHA.filter(([, y]) => y < height - 0.002), [radiusAt(height), height]], 36)
    return version(part(body, crumbed(FX.crust)), ...coxinhaCut(height))
  })
  const folds = new THREE.CylinderGeometry(0.05, 0.035, 0.04, 9, 1, true).toNonIndexed()
  folds.computeVertexNormals()
  const napkin = part(
    folds,
    new THREE.MeshToonMaterial({ color: new THREE.Color(FX.white), side: THREE.DoubleSide }),
    [0, -0.014, 0],
  )
  const snack = group(napkin, whole, ...bitten)
  snack.scale.setScalar(1.22)
  return group(snack)
}
export const COXINHA_BITES: Bites = [0.35, 0.67]
const biteCoxinhaInside = eaten(COXINHA_BITES)
export const biteCoxinha = (root: THREE.Object3D, clock: PropClock): void => biteCoxinhaInside(root.children[0], clock)

const PASTEL = { halfWidth: 0.078, halfHeight: 0.05 }
/** The pastel with a corner bitten off, the one nearest to her lips; `inset` shrinks it, `spill` leaves filling hanging out. */
function pastelShape(bites: number, inset = 0, spill = 0): THREE.Shape {
  const [w, h] = [PASTEL.halfWidth - inset, PASTEL.halfHeight - inset]
  const shape = new THREE.Shape()
  shape.moveTo(-w, -h)
  shape.lineTo(w, -h)
  if (bites === 0) shape.lineTo(w, h)
  else {
    const reach = (bites === 1 ? 0.034 : 0.058) - inset - spill
    shape.lineTo(w, h - reach)
    // Two tooth marks across the corner instead of one clean cut.
    const middle = [w - reach * 0.62, h - reach * 0.62] as const
    shape.quadraticCurveTo(w - reach * 0.75, h - reach * 1.05, ...middle)
    shape.quadraticCurveTo(w - reach * 1.05, h - reach * 0.75, w - reach, h)
  }
  shape.lineTo(-w, h)
  shape.closePath()
  return shape
}

const slab = (shape: THREE.Shape, depth: number, bevel: number) =>
  new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.6,
    bevelOffset: -bevel * 0.6,
    bevelSegments: 3,
    curveSegments: 12,
  }).translate(0, 0, -depth / 2)

/** Blistered dough, fork marks round the edge and a filling that shows once she bites. */
export function buildPastel(): THREE.Group {
  const dough = new THREE.MeshToonMaterial({ color: new THREE.Color(FX.dough), side: THREE.DoubleSide })
  const versions = [0, 1, 2].map((bites) =>
    version(
      part(slab(pastelShape(bites), 0.004, 0), dough),
      part(slab(pastelShape(bites, 0.011), 0.012, 0.011), dough),
      part(slab(pastelShape(bites, 0.0095, 0.006), 0.013, 0), toon(FX.seed)),
    ),
  )
  const { halfWidth: w, halfHeight: h } = PASTEL
  const marks = Array.from({ length: 30 }, (_, i) => {
    const along = i < 18
    const at = along ? -w + 0.005 + (i % 9) * 0.0142 : -h + 0.012 + (i % 6) * 0.0125
    const side = i % 18 < 9 ? -1 : 1
    if (along) return [at, side * (h - 0.0045), 0] as const
    return [(i < 24 ? -1 : 1) * (w - 0.0045), at, Math.PI / 2] as const
  }).filter(([x, y]) => x < w - 0.066 || y < h - 0.066)
  const fork = marks.map(([x, y, turn]) =>
    part(new THREE.CapsuleGeometry(0.0011, 0.006, 4, 6), toon(FX.crust), [x, y, 0.0026], [0, 0, turn]),
  )
  const blisters = Array.from({ length: 13 }, (_, i) => {
    // Golden-ratio steps: spread out, with no rows to the eye.
    const [x, y] = [-0.058 + ((i * 0.618) % 1) * 0.08, -0.033 + ((i * 0.755) % 1) * 0.056]
    const size = 0.003 + ((i * 0.37) % 1) * 0.006
    const bubble = part(new THREE.SphereGeometry(size, 14, 10), toon(i % 3 ? FX.dough : FX.crust), [x, y, 0.0165])
    bubble.scale.set(1.2, 0.9, 0.42)
    return bubble
  })
  const paper = part(
    new THREE.BoxGeometry(0.1, 0.05, 0.034),
    new THREE.MeshToonMaterial({ color: new THREE.Color(FX.white), side: THREE.DoubleSide }),
    [-0.03, -0.035, 0],
  )
  const snack = group(...versions, ...fork, ...blisters, paper)
  snack.position.set(0.012, 0.022, 0)
  return group(snack)
}
export const PASTEL_BITES: Bites = [0.3, 0.76]
const bitePastelInside = eaten(PASTEL_BITES)
export const bitePastel = (root: THREE.Object3D, clock: PropClock): void => bitePastelInside(root.children[0], clock)

const HUSK_LEAVES = 5
/** Sweet corn paste steamed in its own husk: the leaves fold down and the string stays at the waist. */
export function buildPamonha(): THREE.Group {
  const corn = [0.094, 0.066, 0.04].map((top) => {
    const block = part(new THREE.CapsuleGeometry(0.029, Math.max(0.004, top - 0.03), 8, 24), toon(FX.seed))
    block.position.y = top / 2 - 0.026
    block.scale.z = 0.82
    const grains = Array.from({ length: 12 }, (_, i) =>
      part(new THREE.SphereGeometry(0.0034, 8, 6), toon(FX.gold), [
        Math.cos(i * 2.4) * 0.0245,
        top - 0.024 - (i % 4) * 0.0085,
        Math.sin(i * 2.4) * 0.02,
      ]),
    )
    return version(block, ...grains)
  })
  const husk = (color: string) => new THREE.MeshToonMaterial({ color: new THREE.Color(color), side: THREE.DoubleSide })
  const cup = part(
    turned([
      [0.0001, -0.066],
      [0.02, -0.062],
      [0.034, -0.042],
      [0.0365, -0.01],
    ]),
    husk(FX.husk),
  )
  const string = part(new THREE.TorusGeometry(0.0362, 0.0022, 8, 30), toon(FX.wood), [0, -0.024, 0])
  string.rotation.x = Math.PI / 2
  const bow = [-1, 1].map((side) =>
    part(new THREE.TorusGeometry(0.0085, 0.0017, 6, 16), toon(FX.wood), [side * 0.009, -0.024, 0.0385], [0, 0.3, 0]),
  )
  const leaves = Array.from({ length: HUSK_LEAVES }, (_, i) => {
    const turn = (i / HUSK_LEAVES) * Math.PI * 2 + 0.3
    const width = (Math.PI * 2 * 1.25) / HUSK_LEAVES
    const shell = new THREE.LatheGeometry(
      [
        [0.0365, 0],
        [0.0385, 0.025],
        [0.034, 0.06],
        [0.02, 0.092],
        [0.006, 0.112],
      ].map(([radius, y]) => new THREE.Vector2(radius, y)),
      7,
      -width / 2,
      width,
    ).translate(0, 0, -0.0365)
    const blade = part(shell, husk(i % 2 ? FX.husk : FX.huskShade))
    blade.name = 'leaf'
    const hinge = group(blade)
    hinge.rotation.y = turn
    blade.position.z = 0.0365
    blade.position.y = -0.011
    return hinge
  })
  return group(...corn, cup, string, ...bow, ...leaves)
}
export const PAMONHA_BITES: Bites = [0.51, 0.73]
const bitePamonha = eaten(PAMONHA_BITES)

/** One leaf after the other, the last ones bouncing a little at the end. */
export function peelPamonha(root: THREE.Object3D, clock: PropClock): void {
  bitePamonha(root, clock)
  let i = 0
  root.traverse((child) => {
    if (child.name !== 'leaf') return
    const open = stretch(clock.progress, 0.24 + i * 0.025, 0.35 + i * 0.025)
    child.rotation.x = open * (2.45 + 0.12 * Math.sin(i * 2) + 0.05 * Math.sin(clock.time * 5 + i))
    i++
  })
}

/** Half a pão de queijo, the open side toward `side` (+1 is her left). */
function breadHalf(side: 1 | -1): THREE.Group {
  const dome = new THREE.SphereGeometry(0.042, 30, 18, 0, Math.PI * 2, 0, Math.PI / 2)
  const crust = part(dome, crumbed(FX.dough))
  const inside = part(new THREE.CircleGeometry(0.0405, 30), toon(FX.cream), [0, 0.0002, 0], [Math.PI / 2, 0, 0])
  const holes = Array.from({ length: 9 }, (_, i) =>
    part(
      new THREE.CircleGeometry(0.003 + (i % 3) * 0.0016, 12),
      toon(FX.creamShade),
      [Math.cos(i * 2.4) * 0.01 * Math.sqrt(i), -0.0004, Math.sin(i * 2.4) * 0.01 * Math.sqrt(i)],
      [Math.PI / 2, 0, 0],
    ),
  )
  const half = group(crust, inside, ...holes)
  half.rotation.z = (side * Math.PI) / 2
  half.position.set(side * 0.034, 0.006, 0.012)
  half.scale.y = 1.05
  return group(half)
}
export const buildBreadRight = (): THREE.Group => breadHalf(1)
export const buildBreadLeft = (): THREE.Group => breadHalf(-1)

const STRANDS = 6
/** One unit long: `Hold: 'across'` hands over the distance between her fists as `span`. */
export function buildCheeseStrands(): THREE.Group {
  return group(
    ...Array.from({ length: STRANDS }, (_, i) => {
      const [x, z] = [Math.cos(i * 1.7) * 0.016, Math.sin(i * 1.7) * 0.016 + 0.014]
      const sag = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, 0, z),
        new THREE.Vector3(x * 0.5, 0.35, z * 0.7),
        new THREE.Vector3(x * 0.5, 0.65, z * 0.7),
        new THREE.Vector3(x, 1, z),
      ])
      return part(new THREE.TubeGeometry(sag, 18, 0.0042, 8), toon(i % 2 ? FX.cream : FX.seed))
    }),
  )
}

/** They thin out as the halves part, and snap one by one. */
export function pullStrands(root: THREE.Object3D, { progress, span = 0 }: PropClock): void {
  // From one open face to the other: the fists themselves are 3.4 cm behind each.
  const gap = Math.max(0.001, span - 0.068)
  root.children.forEach((strand, i) => {
    const snapped = stretch(progress, 0.5 + i * 0.012, 0.525 + i * 0.012)
    const thin = Math.min(1, 0.05 / gap + 0.25) * (1 - snapped)
    strand.visible = progress > 0.24 && thin > 0.02
    strand.position.y = 0.034
    strand.scale.set(1, gap, 1)
    strand.scale.x = strand.scale.z = Math.max(0.05, thin)
  })
}
