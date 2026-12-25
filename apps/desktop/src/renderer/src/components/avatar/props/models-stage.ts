/** Gentle things: paper, wings, plush and petals. Origin of each model: where the hand holds it; its front faces +Z. */
import * as THREE from 'three'
import { FX, withAlpha } from '../../../lib/fx-palette'
import { bell } from '../vrm-keyframes'
import { cylinder, glow, group, heartShape, paint, part, stretch, toon, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

const RIBS = 13
const SPREAD = 2.5
export function buildFoldingFan(): THREE.Group {
  const fan = group()
  const leaf = paint(256, (g, s) => {
    const wash = g.createLinearGradient(0, s, 0, 0)
    wash.addColorStop(0, FX.cream)
    wash.addColorStop(0.45, FX.label)
    wash.addColorStop(1, FX.rose)
    g.fillStyle = wash
    g.fillRect(0, 0, s, s)
  })
  const slice = SPREAD / (RIBS - 1)
  for (let i = 0; i < RIBS; i++) {
    const shape = new THREE.Shape()
    shape.absarc(0, 0, 0.21, Math.PI / 2 + slice * 0.56, Math.PI / 2 - slice * 0.56, true)
    shape.absarc(0, 0, 0.085, Math.PI / 2 - slice * 0.56, Math.PI / 2 + slice * 0.56, false)
    const geometry = new THREE.ShapeGeometry(shape, 6)
    // One wash of colour from the ribs to the rim, whatever the slice.
    const [at, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')]
    for (let v = 0; v < at.count; v++) uv.setXY(v, 0.5, (Math.hypot(at.getX(v), at.getY(v)) - 0.085) / 0.125)
    const material = new THREE.MeshToonMaterial({ map: i ? leaf.clone() : leaf, side: THREE.DoubleSide })
    // A pleat catches the light on one side and not on the other.
    if (i % 2) material.color.setScalar(0.88)
    const rib = group(
      part(geometry, material),
      part(cylinder(0.0016, 0.0032, 0.205, 6), toon(FX.wood), [0, 0.1, -0.0015]),
    )
    rib.position.z = i * 0.0006
    fan.add(rib)
  }
  fan.add(part(new THREE.SphereGeometry(0.0055, 12, 8), toon(FX.gold), [0, 0, 0.008]))
  return fan
}

/** Snaps open in the hand, breathes while she waves it, folds before it goes. */
export function openFan(root: THREE.Object3D, { progress }: PropClock): void {
  const open = stretch(progress, 0.2, 0.3) * (1 - stretch(progress, 0.84, 0.92))
  root.children.forEach((rib, i) => {
    if (i < RIBS) rib.rotation.z = (0.5 - i / (RIBS - 1)) * SPREAD * (0.03 + 0.97 * open)
  })
}

export function buildSkyLantern(): THREE.Group {
  const paper = paint(128, (g, s) => {
    const light = g.createLinearGradient(0, s, 0, 0)
    light.addColorStop(0, FX.flameCore)
    light.addColorStop(0.5, FX.gold)
    light.addColorStop(1, FX.orange)
    g.fillStyle = light
    g.fillRect(0, 0, s, s)
  })
  const body = turnedSmooth([
    [0.062, 0],
    [0.082, 0.07],
    [0.09, 0.15],
    [0.07, 0.205],
    [0, 0.225],
  ])
  const skin = new THREE.MeshBasicMaterial({ map: paper, transparent: true, opacity: 0.94, side: THREE.DoubleSide })
  const halo = paint(128, (g, s) => {
    const light = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
    light.addColorStop(0, withAlpha(FX.white, 0.6))
    light.addColorStop(1, withAlpha(FX.white, 0))
    g.fillStyle = light
    g.fillRect(0, 0, s, s)
  })
  const glowing = part(new THREE.PlaneGeometry(0.62, 0.62), glow(FX.orange, 0.5, halo), [0, 0.1, -0.095])
  return group(
    glowing,
    part(body, skin),
    part(new THREE.TorusGeometry(0.062, 0.0026, 8, 36), toon(FX.wood), [0, 0, 0], [Math.PI / 2, 0, 0]),
    part(new THREE.ShapeGeometry(heartShape(0.026)), toon(FX.rose), [0, 0.112, 0.0885]),
  )
}

export const RELEASE = 0.46
/** Weightless once she opens her hands: it leaves slowly and never stops rising. */
export function riseLantern(root: THREE.Object3D, { progress, time }: PropClock): void {
  const gone = Math.max(0, progress - RELEASE)
  root.position.y += gone * gone * 7.5
  root.position.x += Math.sin(time * 1.1) * 0.12 * gone * 2
  root.rotation.z = Math.sin(time * 1.6) * 0.05
}

const FAR = [
  [-0.62, 0.7, -0.5, 0.62],
  [0.58, 0.45, -0.4, 0.7],
  [-0.4, 0.15, -0.8, 0.45],
  [0.42, 1.0, -0.9, 0.42],
  [0.72, -0.1, -0.7, 0.5],
] as const
/** Other people's lanterns, already up in the night behind her. */
export function buildFarLanterns(): THREE.Group {
  const sky = group()
  for (const [x, y, z, size] of FAR) {
    const lantern = buildSkyLantern()
    lantern.position.set(x, y, z)
    lantern.scale.setScalar(size)
    sky.add(lantern)
  }
  return sky
}

export function driftLanterns(root: THREE.Object3D, { progress, time }: PropClock): void {
  root.children.forEach((lantern, i) => {
    const [x, y, , size] = FAR[i]
    lantern.position.y = y + time * (0.13 + size * 0.1)
    lantern.position.x = x + Math.sin(time * 0.7 + i * 2) * 0.03
    lantern.scale.setScalar(size * Math.max(0.001, stretch(progress, 0.3 + i * 0.03, 0.42 + i * 0.03)))
  })
}

export function buildButterfly(): THREE.Group {
  const wing = (side: number) => {
    const upper = new THREE.Shape()
    upper.moveTo(0, 0)
    upper.bezierCurveTo(0.012, 0.05, 0.062, 0.062, 0.06, 0.028)
    upper.bezierCurveTo(0.058, 0.006, 0.024, -0.004, 0, 0)
    const lower = new THREE.Shape()
    lower.moveTo(0, 0)
    lower.bezierCurveTo(0.03, 0, 0.048, -0.016, 0.036, -0.036)
    lower.bezierCurveTo(0.026, -0.048, 0.008, -0.03, 0, 0)
    const skin = (shape: THREE.Shape, color: string, size: number, lift: number) => {
      const material = toon(color)
      material.side = THREE.DoubleSide
      const mesh = part(new THREE.ShapeGeometry(shape, 14), material, [0.002, 0, lift])
      mesh.scale.setScalar(size)
      return mesh
    }
    const pair = group(
      skin(upper, FX.violetDeep, 1, 0),
      skin(lower, FX.violetDeep, 1, 0),
      skin(upper, FX.violet, 0.82, 0.0006),
      skin(lower, FX.pink, 0.78, 0.0006),
      skin(upper, FX.sky, 0.5, 0.0012),
    )
    // Turned, not mirrored: a negative scale would turn the light inside out.
    if (side < 0) pair.rotation.y = Math.PI
    const hinge = group(pair)
    hinge.name = side > 0 ? 'left' : 'right'
    return hinge
  }
  const body = part(new THREE.CapsuleGeometry(0.0032, 0.03, 6, 10), toon(FX.ink), [0, 0.002, 0])
  const feelers = [1, -1].map((side) =>
    part(cylinder(0.0006, 0.0006, 0.022, 5), toon(FX.ink), [side * 0.005, 0.028, 0], [0, 0, side * -0.45]),
  )
  return group(wing(1), wing(-1), body, ...feelers)
}

/** In from the side, a rest on her finger, and away over her shoulder. */
export function flutter(root: THREE.Object3D, { progress, time }: PropClock): void {
  const far = 1 - stretch(progress, 0.06, 0.34)
  const away = stretch(progress, 0.56, 0.92)
  const air = Math.max(bell(far * 0.5 + (far > 0 ? 0.02 : 0)), stretch(progress, 0.54, 0.6))
  root.position.x += -0.55 * far + Math.sin(far * 7) * 0.1 + 0.62 * away
  root.position.y += 0.4 * far + Math.sin(far * 11) * 0.06 + 0.62 * away + Math.sin(time * 9) * 0.012 * air
  root.position.z += 0.1 * bell(away)
  root.rotation.set(-0.35, 0.45 - away * 0.9, 0.25 * far - 0.35 * away)
  const beat = Math.sin(time * (air > 0.05 ? 26 : 3.4))
  const fold = 0.7 + beat * 0.62
  const [left, right] = [root.getObjectByName('left'), root.getObjectByName('right')]
  if (left) left.rotation.y = -fold
  if (right) right.rotation.y = fold
}

export function buildTeddy(): THREE.Group {
  const ball = (radius: number, color: string, at: readonly [number, number, number], squash = 1) => {
    const mesh = part(new THREE.SphereGeometry(radius, 24, 18), toon(color), at)
    mesh.scale.z = squash
    return mesh
  }
  const teddy = group(
    ball(0.057, FX.crust, [0, 0, 0], 0.85),
    ball(0.038, FX.cream, [0, -0.002, 0.018], 0.82),
    ball(0.052, FX.crust, [0, 0.092, 0.004], 0.9),
    ball(0.021, FX.cream, [0, 0.08, 0.042], 0.75),
    ball(0.0065, FX.ink, [0, 0.087, 0.0575], 0.7),
    part(new THREE.TorusGeometry(0.036, 0.0075, 10, 30), toon(FX.rose), [0, 0.048, 0.004], [Math.PI / 2, 0, 0]),
    part(new THREE.ShapeGeometry(heartShape(0.012)), toon(FX.rose), [0, 0.002, 0.0495]),
  )
  for (const side of [1, -1]) {
    const arm = part(new THREE.CapsuleGeometry(0.0165, 0.034, 8, 14), toon(FX.crust), [side * 0.056, 0.016, 0.014])
    arm.rotation.set(-0.5, 0, side * 0.85)
    teddy.add(
      arm,
      ball(0.0052, FX.ink, [side * 0.019, 0.1, 0.046]),
      ball(0.0195, FX.crust, [side * 0.038, 0.135, 0], 0.6),
      ball(0.012, FX.label, [side * 0.038, 0.135, 0.0085], 0.4),
      ball(0.023, FX.crust, [side * 0.034, -0.05, 0.026]),
      ball(0.0145, FX.cream, [side * 0.036, -0.05, 0.041], 0.6),
    )
  }
  return teddy
}

/** Held out for the viewer first, then drawn in against her chest. */
export function hugTeddy(root: THREE.Object3D, { progress, time }: PropClock): void {
  const near = stretch(progress, 0.28, 0.42) * (1 - stretch(progress, 0.74, 0.84))
  root.position.z -= 0.075 * near
  root.position.y += 0.035 * near
  root.rotation.set(0, 0, Math.sin(time * 2.4) * 0.05 + 0.12 * near)
}

const BLOOM_PETALS = 8
export function buildFlowerPot(): THREE.Group {
  const stem = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.008, 0.05, 0),
    new THREE.Vector3(-0.005, 0.1, 0),
    new THREE.Vector3(0, 0.145, 0.006),
  ])
  const leaf = (side: number, y: number) => {
    const mesh = part(new THREE.SphereGeometry(0.02, 14, 10), toon(FX.leaf), [side * 0.02, y, 0], [0, 0, side * -1])
    mesh.scale.set(0.42, 1, 0.16)
    return mesh
  }
  const bloom = group(part(new THREE.SphereGeometry(0.0155, 18, 12), toon(FX.gold), [0, 0, 0.008]))
  for (let i = 0; i < BLOOM_PETALS; i++) {
    const turn = (i / BLOOM_PETALS) * Math.PI * 2
    const petal = part(new THREE.SphereGeometry(0.02, 14, 10), toon(i % 2 ? FX.pink : FX.label))
    petal.position.set(Math.cos(turn) * 0.027, Math.sin(turn) * 0.027, 0)
    petal.rotation.z = turn - Math.PI / 2
    petal.scale.set(0.62, 1, 0.26)
    bloom.add(petal)
  }
  bloom.position.set(0, 0.15, 0.008)
  bloom.rotation.x = -0.18
  bloom.name = 'bloom'
  const plant = group(
    part(new THREE.TubeGeometry(stem, 20, 0.0036, 8), toon(FX.leafDeep)),
    leaf(1, 0.05),
    leaf(-1, 0.078),
    bloom,
  )
  plant.position.y = 0.062
  plant.name = 'plant'
  return group(
    part(cylinder(0.041, 0.029, 0.056, 30), toon(FX.crust), [0, 0.028, 0]),
    part(cylinder(0.046, 0.046, 0.014, 30), toon(FX.crust), [0, 0.057, 0]),
    part(new THREE.CircleGeometry(0.041, 28), toon(FX.soot), [0, 0.0645, 0], [-Math.PI / 2, 0, 0]),
    plant,
  )
}

/** Sprouts under the water, then the bud opens with a spring. */
export function growPlant(root: THREE.Object3D, { progress, time }: PropClock): void {
  const grown = stretch(progress, 0.3, 0.52)
  const open = stretch(progress, 0.5, 0.62)
  const plant = root.getObjectByName('plant')
  plant?.scale.set(0.35 + 0.65 * grown, Math.max(0.02, grown), 0.35 + 0.65 * grown)
  if (plant) plant.rotation.z = Math.sin(time * 2.1) * 0.05 * grown
  root.getObjectByName('bloom')?.scale.setScalar(Math.max(0.02, open + bell(open) * 0.3))
}
