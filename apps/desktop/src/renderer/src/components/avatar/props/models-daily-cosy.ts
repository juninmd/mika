/** Painting, the cat and the knitting. Origin of each model: where the hand holds it, or the floor. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell, easePose } from '../vrm-keyframes'
import { ball, named, rod, softBox, tube } from './models-daily-kit'
import { cylinder, group, heartShape, part, presence, stretch, toon } from './prop-kit'
import type { PropClock } from './prop-types'

export function buildBrush(): THREE.Group {
  return group(
    rod([0, -0.07, 0], [0, 0.1, 0], 0.0055, FX.wood),
    rod([0, 0.095, 0], [0, 0.12, 0], 0.0075, FX.steel),
    part(new THREE.ConeGeometry(0.0105, 0.042, 16), toon(FX.rose), [0, 0.139, 0]),
  )
}
export function buildPalette(): THREE.Group {
  const paints = [FX.rose, FX.orange, FX.lemon, FX.mint, FX.water, FX.violet]
  const board = part(cylinder(0.1, 0.1, 0.011, 40), toon(FX.dough), [0, 0.018, 0])
  board.scale.set(1.12, 1, 0.8)
  return group(
    board,
    ...paints.map((color, i) =>
      ball(0.0165, color, [Math.cos(0.5 + i * 0.85) * 0.078, 0.027, Math.sin(0.5 + i * 0.85) * 0.052], [1, 0.5, 1]),
    ),
  )
}

/** Each layer of the picture is on the canvas at its own moment. */
const LAYER_AT = [0.26, 0.33, 0.39, 0.45, 0.51, 0.57] as const
const disc = (radius: number, color: string, x: number, y: number, squash = 1) => {
  const mesh = part(new THREE.CircleGeometry(radius, 36), toon(color), [x, y, 0])
  mesh.scale.y = squash
  return mesh
}
/** A picture of the sea at sunset, with a heart in the sky, on a wooden easel beside her. */
export function buildEasel(): THREE.Group {
  const [w, h, middle] = [0.3, 0.4, 1.3]
  const wash = (height: number, y: number, color: string) =>
    part(new THREE.PlaneGeometry(w - 0.03, height), toon(color), [0, y, 0])
  const layers = [
    group(wash(0.22, 0.085, FX.orange), wash(0.08, 0.155, FX.pink)),
    group(disc(0.062, FX.flameCore, 0, 0.0)),
    group(wash(0.17, -0.11, FX.waterDeep)),
    group(wash(0.012, -0.055, FX.lemon), wash(0.01, -0.085, FX.sky), wash(0.01, -0.12, FX.sky)),
    group(disc(0.07, FX.leaf, -0.095, -0.17, 0.5), disc(0.06, FX.leafDeep, 0.105, -0.175, 0.5)),
    group(part(new THREE.ShapeGeometry(heartShape(0.075)), toon(FX.rose), [0.09, 0.125, 0])),
  ]
  layers.forEach((layer, i) => {
    layer.position.z = 0.014 + i * 0.0015
    named('layer', layer)
  })
  const picture = group(softBox(w, h, 0.022, 0.006, FX.white), ...layers)
  picture.position.set(0, middle, 0.02)
  picture.rotation.x = -0.05
  const leg = (x: number, z: number) => rod([0, 1.56, -0.02], [x, 0, z], 0.013, FX.wood)
  const easel = group(
    picture,
    leg(-0.16, 0.06),
    leg(0.16, 0.06),
    leg(0, -0.34),
    softBox(0.34, 0.024, 0.055, 0.006, FX.wood, [0, middle - h / 2 - 0.01, 0.035]),
    softBox(0.06, 0.03, 0.045, 0.006, FX.wood, [0, middle + h / 2 + 0.008, 0.02]),
  )
  easel.position.set(-0.4, 0, 0.22)
  easel.rotation.y = 0.2
  return group(easel)
}
export function paintPicture(root: THREE.Object3D, { progress }: PropClock): void {
  let i = 0
  root.traverse((node) => {
    if (node.name !== 'layer') return
    // Spreads from the side her brush is on.
    const spread = easePose((progress - LAYER_AT[i++]) / 0.07)
    node.visible = spread > 0
    node.scale.x = Math.max(0.001, spread)
    node.position.x = (1 - spread) * 0.16
  })
}

const FUR = { coat: FX.cream, patch: FX.orange, skin: FX.pink } as const
/** Curled up on her forearm, its face to the viewer. */
export function buildCat(): THREE.Group {
  const ears = [1, -1].map((side) => {
    const ear = group(
      part(new THREE.ConeGeometry(0.03, 0.05, 20), toon(side > 0 ? FUR.patch : FUR.coat)),
      part(new THREE.ConeGeometry(0.018, 0.034, 16), toon(FUR.skin), [0, -0.004, 0.0125]),
    )
    ear.position.set(side * 0.043, 0.064, 0)
    ear.rotation.z = -side * 0.35
    return named('ear', ear)
  })
  const closed = [1, -1].map((side) =>
    part(
      new THREE.TorusGeometry(0.0125, 0.0026, 8, 20, Math.PI),
      toon(FX.ink),
      [side * 0.028, 0.004, 0.0665],
      [-0.05, side * 0.35, 0],
    ),
  )
  const whiskers = [1, -1].flatMap((side) =>
    [-0.006, 0.006].map((y) =>
      rod([side * 0.036, -0.016 + y, 0.062], [side * 0.078, -0.016 + y * 2.4, 0.052], 0.0011, FX.steelDeep),
    ),
  )
  const mouth = [1, -1].map((side) =>
    part(
      new THREE.TorusGeometry(0.0062, 0.0018, 6, 14, Math.PI),
      toon(FX.ink),
      [side * 0.0062, -0.0225, 0.0715],
      [0, 0, Math.PI],
    ),
  )
  const head = named(
    'head',
    group(
      ball(0.068, FUR.coat, [0, 0, 0], [1.08, 0.94, 0.96]),
      ball(0.046, FUR.patch, [0.034, 0.034, 0.012], [0.95, 0.8, 1]),
      ...ears,
      ...closed,
      ...mouth,
      ...whiskers,
      ball(0.0058, FUR.skin, [0, -0.0135, 0.0705], [1.3, 0.9, 0.7]),
      ball(0.011, FX.label, [0.046, -0.016, 0.052], [1, 0.6, 0.4]),
      ball(0.011, FX.label, [-0.046, -0.016, 0.052], [1, 0.6, 0.4]),
    ),
  )
  head.position.set(-0.03, 0.125, 0.045)
  const tail = named(
    'tail',
    group(
      tube(
        [
          [0, 0, 0],
          [0.05, -0.02, 0.02],
          [0.075, -0.075, 0.03],
          [0.055, -0.13, 0.035],
          [0.075, -0.165, 0.035],
        ],
        0.0165,
        FUR.patch,
      ),
      ball(0.0175, FUR.coat, [0.075, -0.167, 0.035]),
    ),
  )
  tail.position.set(0.185, 0.055, 0)
  const body = named(
    'body',
    group(
      ball(0.085, FUR.coat, [0.085, 0.07, 0], [1.42, 0.86, 0.9]),
      ball(0.056, FUR.patch, [0.13, 0.1, 0.012], [1.2, 0.75, 1.05]),
    ),
  )
  const paws = [-0.045, 0.02].map((x) => ball(0.023, FUR.coat, [x, 0.03, 0.07], [1.1, 0.8, 1]))
  return group(body, head, tail, ...paws)
}
export function purr(root: THREE.Object3D, { time, progress }: PropClock): void {
  const [body, head, tail] = ['body', 'head', 'tail'].map((name) => root.getObjectByName(name))
  body?.scale.setScalar(1 + Math.sin(time * 3.4) * 0.018)
  if (head) {
    // Leans into the hand.
    head.rotation.set(-0.1, 0, Math.sin(time * 2.7) * 0.1 + bell((progress - 0.62) / 0.3) * 0.16)
    head.children
      .filter(({ name }) => name === 'ear')
      .forEach((ear, i) => {
        ear.rotation.x = -Math.max(0, Math.sin(time * 5.3 + i * 1.7) - 0.8) * 1.8
      })
  }
  if (tail) tail.rotation.set(Math.sin(time * 2.1) * 0.2, 0, Math.sin(time * 2.9) * 0.3)
}

export function buildNeedle(): THREE.Group {
  return group(
    rod([0, -0.075, 0], [0, 0.155, 0], 0.0055, FX.lemon, 0.0045),
    part(new THREE.ConeGeometry(0.0045, 0.02, 12), toon(FX.lemon), [0, 0.165, 0]),
    ball(0.0135, FX.rose, [0, -0.078, 0]),
  )
}
const [ROWS, ROW] = [14, 0.026]
/** Hangs from the needles, one row of stitches after another. */
export function buildScarf(): THREE.Group {
  const stripes = [FX.rose, FX.rose, FX.white, FX.pink]
  const rows = Array.from({ length: ROWS }, (_, i) => {
    const color = stripes[i % stripes.length]
    return group(
      ...Array.from({ length: 9 }, (_, k) => ball(0.0135, color, [(k - 4) * 0.0185, 0, 0], [0.8, 1.15, 0.7])),
    )
  })
  const fringe = named(
    'fringe',
    group(
      ...Array.from({ length: 7 }, (_, k) =>
        rod([(k - 3) * 0.024, 0, 0], [(k - 3) * 0.025, -0.045, 0], 0.0035, FX.white),
      ),
    ),
  )
  return group(...rows, fringe)
}
export function growScarf(root: THREE.Object3D, { progress, time }: PropClock): void {
  // Real rows: the first one she knitted is the lowest.
  const made = 3 + stretch(progress, 0.14, 0.6) * (ROWS - 3)
  const swayAt = (depth: number) => Math.sin(time * 3 - depth * 5) * 0.05 * depth
  root.children.forEach((row, i) => {
    const depth = Math.max(0, made - (row.name === 'fringe' ? 0.4 : i + 1)) * ROW
    row.visible = i < made
    row.position.set(0, -depth, swayAt(depth))
  })
}

const YARN = new THREE.Vector3(0.36, 0.075, 0.3)
export function buildYarn(): THREE.Group {
  const loops = [0, 1, 2, 3, 4].map((i) =>
    part(
      new THREE.TorusGeometry(0.0735, 0.0055, 8, 34),
      toon(i % 2 ? FX.roseDeep : FX.pink),
      [0, 0, 0],
      [i * 0.62, i * 1.1, 0],
    ),
  )
  const yarn = named('yarn', group(ball(0.073, FX.rose), ...loops))
  yarn.position.copy(YARN)
  return group(yarn)
}
export function rollYarn(root: THREE.Object3D, { progress, time }: PropClock): void {
  const yarn = root.getObjectByName('yarn')
  if (!yarn) return
  const unwinding = 1 - stretch(progress, 0.6, 0.66)
  yarn.rotation.z = -Math.min(time, time * unwinding + 4 * (1 - unwinding)) * 2.4
  yarn.position.x = YARN.x + Math.sin(yarn.rotation.z * 0.5) * 0.02
}
const UP = new THREE.Vector3(0, 1, 0)
const toYarn = new THREE.Vector3()
/** From her left hand down to the ball. */
export function buildStrand(): THREE.Group {
  return group(part(cylinder(0.0032, 0.0032, 1, 8).translate(0, 0.5, 0), toon(FX.rose)))
}
export function pullStrand(root: THREE.Object3D, { progress }: PropClock): void {
  toYarn.copy(YARN).sub(root.position)
  const length = toYarn.length()
  root.quaternion.setFromUnitVectors(UP, toYarn.normalize())
  root.scale.setScalar(1)
  root.children[0].scale.y = Math.max(0.001, length * presence(progress, 0.06, 0.93))
}
