/** The bed, seen from above: she stands, and the picture lies down. Origin on the floor. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { ball, named, roundRect, slab, softBox } from './models-daily-kit'
import { group, paint, part, starShape, stretch, toon } from './prop-kit'
import type { PropClock } from './prop-types'

export function buildBed(): THREE.Group {
  const headboard = slab(roundRect(1, 0.5, 0.16), 0.07, toon(FX.wood), 0.015)
  headboard.position.set(0, 1.62, -0.27)
  const panel = slab(roundRect(0.84, 0.36, 0.11), 0.03, toon(FX.crust), 0.01)
  panel.position.set(0, 1.63, -0.225)
  return group(
    headboard,
    panel,
    softBox(0.92, 1.56, 0.12, 0.05, FX.white, [0, 0.82, -0.23]),
    softBox(0.62, 0.3, 0.12, 0.055, FX.snowShade, [0, 1.52, -0.165]),
    softBox(0.58, 0.27, 0.12, 0.055, FX.white, [0, 1.525, -0.15]),
  )
}

/** What closes the bed at her feet; it stands in front of the blanket. */
export function buildFootboard(): THREE.Group {
  const board = slab(roundRect(1, 0.17, 0.06), 0.06, toon(FX.wood), 0.014)
  board.position.set(0, 0.09, 0.36)
  return group(board, ...[1, -1].map((side) => ball(0.04, FX.crust, [side * 0.47, 0.19, 0.36])))
}

const CELLS = 8
function quilt(g: CanvasRenderingContext2D, size: number): void {
  g.fillStyle = FX.violet
  g.fillRect(0, 0, size, size)
  g.fillStyle = FX.lemon
  const cell = size / CELLS
  for (let i = 0; i < CELLS * CELLS; i++) {
    const [column, row] = [i % CELLS, Math.floor(i / CELLS)]
    const at = [(column + (row % 2 ? 0.75 : 0.25)) * cell, (row + 0.5) * cell] as const
    paintStar(g, at, size * ((row + column) % 3 ? 0.012 : 0.026))
  }
}
function paintStar(g: CanvasRenderingContext2D, [x, y]: readonly [number, number], radius: number): void {
  g.beginPath()
  for (let i = 0; i < 10; i++) {
    const [angle, reach] = [(i / 10) * Math.PI * 2 - Math.PI / 2, i % 2 ? radius * 0.45 : radius]
    g.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach)
  }
  g.fill()
}

const TOP = 1
/** Wraps her front, one metre tall; `cover` pulls it up and down. */
const drape = (width: number, depth: number, height: number, material: THREE.Material): THREE.Mesh => {
  material.side = THREE.DoubleSide
  const sheet = new THREE.CylinderGeometry(1, 1, height, 48, 1, true, -Math.PI / 2, Math.PI)
  const points = sheet.attributes.position
  for (let i = 0; i < points.count; i++) {
    const [x, z] = [points.getX(i), points.getZ(i)]
    // Square with round corners, so her hands fit under it.
    const reach = (x ** 4 + z ** 4) ** -0.25
    points.setXYZ(i, x * reach, points.getY(i), z * reach)
  }
  sheet.computeVertexNormals()
  const cloth = part(sheet, material)
  cloth.scale.set(width, 1, depth)
  return cloth
}
export function buildBlanket(): THREE.Group {
  const cloth = new THREE.MeshToonMaterial({ map: paint(512, quilt) })
  const body = named('body', drape(0.42, 0.49, TOP, cloth))
  body.position.set(0, TOP / 2, -0.18)
  const fold = named('fold', drape(0.43, 0.505, 0.12, toon(FX.cream)))
  fold.position.set(0, TOP, -0.18)
  return group(body, fold)
}
const cover = (root: THREE.Object3D, height: number): void => {
  const body = root.getObjectByName('body')
  const fold = root.getObjectByName('fold')
  if (!body || !fold) return
  body.scale.y = Math.max(0.01, height)
  body.position.y = 0.04 + height / 2
  fold.position.y = height + 0.02
}
const breath = (time: number): number => Math.sin(time * 2.1) * 0.006
/** Up only once her hands are out of its way, and down before they are back at her sides. */
export function tuckIn(root: THREE.Object3D, { progress, time }: PropClock): void {
  const up = stretch(progress, 0.3, 0.44) - 0.6 * stretch(progress, 0.78, 0.87)
  cover(root, 0.2 + 0.86 * up + breath(time) * stretch(progress, 0.42, 0.5))
}
export function throwOff(root: THREE.Object3D, { progress, time }: PropClock): void {
  const up = stretch(progress, 0.19, 0.3) - 0.48 * stretch(progress, 0.56, 0.66)
  cover(root, 0.2 + 0.84 * up + breath(time) * (1 - stretch(progress, 0.36, 0.44)))
}

/** A crescent and its stars on strings, like a mobile over a cot for grown-ups. */
export function buildMoon(): THREE.Group {
  const crescent = new THREE.Shape()
  crescent.absarc(0, 0, 0.1, Math.PI * 0.35, Math.PI * 1.65, false)
  crescent.absarc(0.062, 0, 0.092, Math.PI * 1.55, Math.PI * 0.45, true)
  const moon = part(
    new THREE.ExtrudeGeometry(crescent, { depth: 0.02, bevelSize: 0.005, bevelThickness: 0.005 }),
    toon(FX.lemon),
  )
  const stars = [
    [-0.17, 0.05, 0.03],
    [0.06, -0.14, 0.022],
    [-0.1, -0.15, 0.018],
    [0.12, 0.06, 0.026],
  ].map(([x, y, size]) =>
    named('star', part(new THREE.ShapeGeometry(starShape(size, size * 0.45)), toon(FX.gold), [x, y, 0.01])),
  )
  return group(moon, ...stars)
}
export function twinkle(root: THREE.Object3D, { time }: PropClock): void {
  root.rotation.z = Math.sin(time * 1.3) * 0.08
  root.children.forEach((star, i) => {
    if (star.name === 'star') star.scale.setScalar(0.85 + 0.25 * Math.sin(time * 3 + i * 1.7))
  })
}
/** The sun of the morning comes up beside the bed. */
export function rise(root: THREE.Object3D, { progress, time }: PropClock): void {
  root.position.y += -0.42 * (1 - stretch(progress, 0.26, 0.5))
  const rays = root.getObjectByName('rays')
  if (rays) rays.rotation.z = time * 0.5
}
