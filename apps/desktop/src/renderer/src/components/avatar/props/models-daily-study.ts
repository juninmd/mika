/** Places to sit: the armchair of the nap and the desk of the books. Origin on the floor, under the seat. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell } from '../vrm-keyframes'
import { ball, named, rod, roundRect, slab, softBox, tube } from './models-daily-kit'
import { box, cylinder, glow, group, paint, part, presence, stretch, toon, turned } from './prop-kit'
import type { PropClock, Vec } from './prop-types'

export function buildArmchair(): THREE.Group {
  const back = slab(roundRect(0.8, 0.86, 0.2), 0.16, toon(FX.mint), 0.04)
  back.position.set(0, 0.66, -0.3)
  back.rotation.x = -0.1
  const sides = [1, -1].flatMap((side) => [
    softBox(0.14, 0.4, 0.56, 0.055, FX.mint, [side * 0.35, 0.36, 0]),
    softBox(0.1, 0.3, 0.2, 0.05, FX.mint, [side * 0.37, 0.78, -0.2]),
    ...[0.2, -0.2].map((z) => rod([side * 0.32, 0.16, z], [side * 0.34, 0, z], 0.022, FX.wood, 0.015)),
  ])
  const tufts = [-0.18, 0, 0.18].map((x) => ball(0.013, FX.cream, [x, 0.92, -0.225]))
  return group(
    back,
    ...sides,
    softBox(0.6, 0.2, 0.56, 0.05, FX.mint, [0, 0.25, 0]),
    softBox(0.56, 0.09, 0.5, 0.035, FX.cream, [0, 0.335, 0.02]),
    ...tufts,
  )
}

function plaid(g: CanvasRenderingContext2D, size: number): void {
  g.fillStyle = FX.rose
  g.fillRect(0, 0, size, size)
  for (const [color, width, shift, alpha] of [
    [FX.pink, 0.09, 0.02, 0.5],
    [FX.cream, 0.025, 0.14, 0.9],
    [FX.lemon, 0.02, 0.2, 0.9],
  ] as const) {
    g.fillStyle = color
    g.globalAlpha = alpha
    for (let i = 0; i < 4; i++) {
      g.fillRect((i / 4 + shift) * size, 0, width * size, size)
      g.fillRect(0, (i / 4 + shift) * size, size, width * size)
    }
  }
  g.globalAlpha = 1
}
const LAP = { width: 0.46, y: 0.605, back: 0.1, knee: 0.5, bend: 0.06, hem: 0.24 } as const
/** Where the cloth is, `down` metres after it starts at her waist: over the thighs, round the knees, down. */
function onLap(down: number): [y: number, z: number] {
  const flat = LAP.knee - LAP.bend - LAP.back
  if (down < flat) return [LAP.y, LAP.back + down]
  const angle = Math.min(Math.PI / 2, (down - flat) / LAP.bend)
  const drop = Math.max(0, down - flat - (LAP.bend * Math.PI) / 2)
  return [LAP.y - LAP.bend * (1 - Math.cos(angle)) - drop, LAP.knee - LAP.bend * (1 - Math.sin(angle))]
}
const OVER_CLOTHES = 0.16
/** Drawn as if this much closer (metres): a long full skirt puffs up through any cloth laid on it. */
function layOver(material: THREE.Material): THREE.Material {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 closer = projectionMatrix * (mvPosition + vec4(0.0, 0.0, ${OVER_CLOTHES}, 0.0));
      gl_Position.z = closer.z / closer.w * gl_Position.w;`,
    )
  }
  material.customProgramCacheKey = () => 'lay-over'
  return material
}

/** Plaid over her knees, wavier toward the hem. */
export function buildLapBlanket(): THREE.Group {
  const length = LAP.knee - LAP.back + LAP.y - LAP.hem
  const cloth = new THREE.PlaneGeometry(LAP.width, length, 36, 30)
  const points = cloth.attributes.position
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i)
    const down = length / 2 - points.getY(i)
    const [y, z] = onLap(down)
    const loose = (down / length) ** 2
    const side = Math.abs(x / (LAP.width / 2)) ** 6
    points.setXYZ(i, x, y - side * 0.05 * (1 - loose), z + Math.sin(x * 46) * 0.013 * loose - side * 0.03 * loose)
  }
  cloth.computeVertexNormals()
  const wool = layOver(new THREE.MeshToonMaterial({ map: paint(256, plaid), side: THREE.DoubleSide }))
  const fringe = Array.from({ length: 16 }, (_, i) => {
    const x = (i / 15 - 0.5) * (LAP.width - 0.02)
    const z = LAP.knee + Math.sin(x * 46) * 0.013
    const tassel = rod([x, LAP.hem + 0.03, z], [x, LAP.hem - 0.012, z], 0.006, FX.cream)
    tassel.material = layOver(toon(FX.cream))
    return tassel
  })
  return group(part(cloth, wool), ...fringe)
}

export const BOOK_LANDS = 0.44
/** Left on the armrest: it slides off and wakes her. */
export function buildNovel(): THREE.Group {
  return group(named('novel', closedBook(0.15, 0.03, 0.2, FX.violet)))
}
export function slideOff(root: THREE.Object3D, { progress }: PropClock): void {
  const novel = root.children[0]
  const slide = stretch(progress, 0.34, BOOK_LANDS - 0.03)
  const fall = Math.min(1, Math.max(0, (progress - BOOK_LANDS + 0.03) / 0.03)) ** 2
  const bounce = bell((progress - BOOK_LANDS) / 0.03)
  novel.position.set(slide * 0.09 + fall * 0.04, 0.582 - fall * 0.562 + bounce * 0.04, 0.08 + fall * 0.12)
  novel.rotation.set(0, 0.3 + fall * 0.5, -slide * 0.35 * (1 - fall))
}

function closedBook(width: number, height: number, depth: number, cover: string, at: Vec = [0, 0, 0]): THREE.Group {
  const book = group(
    softBox(width - 0.008, height - 0.01, depth - 0.008, 0.002, FX.cream, [0.003, 0, 0]),
    ...[1, -1].map((side) => softBox(width, 0.005, depth, 0.002, cover, [0, side * (height / 2 - 0.0025), 0])),
    softBox(0.006, height, depth, 0.002, cover, [-width / 2 + 0.003, 0, 0]),
  )
  book.position.set(...at)
  return book
}

const DESK = 0.665
const LINES = 7
/** Desk, chair and everything on it; the front panel closes the view of her knees. */
export function buildStudyDesk(): THREE.Group {
  const chair = group(
    softBox(0.42, 0.04, 0.42, 0.018, FX.wood, [0, 0.35, 0]),
    softBox(0.4, 0.2, 0.03, 0.014, FX.wood, [0, 0.86, -0.23]),
    ...[1, -1].map((side) => rod([side * 0.18, 0.34, -0.2], [side * 0.18, 0.95, -0.24], 0.016, FX.wood)),
  )
  const table = group(
    softBox(1, 0.035, 0.46, 0.012, FX.dough, [0, DESK - 0.0175, 0.45]),
    softBox(0.9, 0.42, 0.025, 0.01, FX.crust, [0, 0.44, 0.63]),
    ...[1, -1].map((side) => softBox(0.04, 0.64, 0.38, 0.012, FX.crust, [side * 0.45, 0.32, 0.45])),
  )
  const paper = group(
    ...[1, -1].map((side) => softBox(0.15, 0.012, 0.2, 0.004, FX.white, [side * 0.076, 0.006, 0])),
    softBox(0.32, 0.006, 0.21, 0.002, FX.water, [0, 0, 0]),
    ...Array.from({ length: LINES }, (_, i) => {
      const ink = box(0.11, 0.001, 0.005).translate(0.055, 0, 0)
      return named('ink', part(ink, toon(FX.waterDeep), [-0.13, 0.0128, -0.075 + i * 0.024]))
    }),
  )
  paper.position.set(-0.005, DESK + 0.003, 0.5)
  const books = [FX.rose, FX.gold, FX.violet].map((cover, i) =>
    closedBook(0.2 - i * 0.012, 0.036, 0.15, cover, [0.36 + (i % 2) * 0.012, DESK + 0.018 + i * 0.036, 0.45]),
  )
  books.forEach((book, i) => {
    book.rotation.y = [0.12, -0.16, 0.05][i]
  })
  return group(chair, table, paper, ...books, buildApple([0.36, DESK + 0.135, 0.45]), buildLamp())
}
function buildApple(at: Vec): THREE.Group {
  const apple = group(
    ball(0.031, FX.tomato, [0, 0, 0], [1, 0.92, 1]),
    rod([0, 0.024, 0], [0.004, 0.044, 0], 0.003, FX.wood),
    ball(0.011, FX.leaf, [0.012, 0.04, 0], [1.2, 0.35, 0.7]),
  )
  apple.position.set(...at)
  return apple
}
/** Low on the side, so her face stays in view. */
function buildLamp(): THREE.Group {
  const shade = part(
    turned([
      [0.02, 0.05],
      [0.032, 0.045],
      [0.07, -0.03],
    ]),
    toon(FX.rose),
    [0.1, 0.27, 0],
    [0, 0, 0.55],
  )
  const inside = shade.material as THREE.MeshToonMaterial
  inside.side = THREE.DoubleSide
  const beam = part(new THREE.ConeGeometry(0.13, 0.24, 32, 1, true), glow(FX.lemon, 0.16), [0.15, 0.13, 0], [0, 0, 0.2])
  const lamp = group(
    part(cylinder(0.05, 0.056, 0.016, 28), toon(FX.rose), [0, 0.008, 0]),
    tube(
      [
        [0, 0.01, 0],
        [-0.02, 0.15, 0],
        [0.02, 0.28, 0],
        [0.085, 0.3, 0],
      ],
      0.007,
      FX.steel,
      28,
    ),
    shade,
    ball(0.024, FX.flameCore, [0.112, 0.245, 0]),
    named('beam', beam),
  )
  lamp.position.set(-0.41, DESK, 0.44)
  return lamp
}
export function takeNotes(root: THREE.Object3D, { progress }: PropClock): void {
  const written = stretch(progress, 0.24, 0.46) * 4 + stretch(progress, 0.76, 0.92) * 3
  let line = 0
  root.traverse((child) => {
    if (child.name === 'ink') child.scale.x = Math.min(1, Math.max(0.001, written - line++))
  })
}

/** Point down, held through the fist. */
export function buildPencil(): THREE.Group {
  return group(
    rod([0, -0.055, 0], [0, 0.07, 0], 0.0065, FX.gold),
    part(new THREE.ConeGeometry(0.0065, 0.02, 10), toon(FX.dough), [0, -0.065, 0], [Math.PI, 0, 0]),
    ball(0.0025, FX.ink, [0, -0.074, 0]),
    part(cylinder(0.0068, 0.0068, 0.012, 12), toon(FX.steel), [0, 0.074, 0]),
    ball(0.008, FX.pink, [0, 0.084, 0]),
  )
}

export const IDEA_AT = 0.63
export function buildBulb(): THREE.Group {
  return group(
    ball(0.055, FX.lemon, [0, 0.02, 0], [1, 1.05, 1]),
    part(cylinder(0.03, 0.026, 0.035, 20), toon(FX.steel), [0, -0.05, 0]),
    ball(0.016, FX.steelDeep, [0, -0.07, 0]),
    part(new THREE.CircleGeometry(0.13, 32), glow(FX.lemon, 0.2), [0, 0.02, -0.03]),
  )
}
export function lightUp(root: THREE.Object3D, { progress, time }: PropClock): void {
  root.position.y += Math.sin(time * 5) * 0.01
  root.rotation.z = Math.sin(time * 30) * 0.14 * (1 - presence(progress, IDEA_AT, 2, 1.2))
}
