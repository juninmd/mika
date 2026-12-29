/** Puts a game scene together: things in her hands, things around her, how they move and what floats in the air. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { type GamePixels, INKS, pixelSize } from '../../../lib/game-pixels'
import type { EmoteMove } from '../emotes/emote-track'
import type { SpriteId } from '../props/particle-sprites'
import type { ActionFx, EmitterSpec, PropSpec, Vec } from '../props/prop-types'
import { hudProp, type PaintHud } from './game-hud'
import { entering, falling, felled, hopping, type Motion, orbit, passing, roll, together, twirl } from './game-motions'
import { type World, worldProp } from './game-world'

type Build = () => THREE.Object3D

export interface GameScene {
  move: EmoteMove
  fx: ActionFx
}

/** Air above her head: the camera steps back until the whole card is in the picture. */
const CARD_ROOM = 0.42

/** Every scene has a world behind her and a screen on top of it. */
export function game(
  move: EmoteMove,
  world: World,
  hud: PaintHud,
  props: readonly PropSpec[],
  extra: Pick<ActionFx, 'emitters' | 'throws' | 'headroom'> = {},
): GameScene {
  return { move, fx: { headroom: CARD_ROOM, props: [worldProp(world), hudProp(hud), ...props], ...extra } }
}

const vertices = (color: THREE.Color): number[] => Array.from({ length: 24 }, () => color.toArray()).flat()

/** The picture of a game in solid blocks, `size` metres across, standing on its middle. */
export function voxel(art: GamePixels, size: number, thick = 2): Build {
  return () => {
    const dot = size / pixelSize(art)
    const depth = dot * thick
    const [positions, normals, colors, index]: number[][] = [[], [], [], []]
    art.forEach((row, y) => {
      ;[...row].forEach((ink, x) => {
        if (!INKS[ink]) return
        const cube = new THREE.BoxGeometry(dot, dot, depth)
        cube.translate((x - row.length / 2 + 0.5) * dot, (art.length / 2 - y - 0.5) * dot, 0)
        const first = positions.length / 3
        positions.push(...cube.attributes.position.array)
        normals.push(...cube.attributes.normal.array)
        colors.push(...vertices(new THREE.Color(INKS[ink])))
        index.push(...Array.from(cube.index?.array ?? [], (i) => i + first))
        cube.dispose()
      })
    })
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.setIndex(index)
    return new THREE.Mesh(geometry, new THREE.MeshToonMaterial({ vertexColors: true }))
  }
}

type Placed = Partial<Pick<PropSpec, 'anchor' | 'offset' | 'tilt' | 'from' | 'to' | 'hold'>>

/** In one hand: `stick` runs through the fist up along the thumb. */
export const held = (
  build: Build,
  side: 'right' | 'left' = 'right',
  animate?: Motion,
  placed: Placed = {},
): PropSpec => ({
  build,
  anchor: side,
  hold: 'stick',
  from: 0.06,
  to: 0.94,
  animate,
  ...placed,
})

/** From her right fist to her left one, with its top (+Z) turned to the sky. */
export const inBoth = (build: Build, animate?: Motion, placed: Placed = {}): PropSpec => ({
  build,
  anchor: 'right',
  hold: 'across',
  from: 0.06,
  to: 0.94,
  animate: (root, clock) => {
    topUp(root)
    animate?.(root, clock)
  },
  ...placed,
})

/** Fist to fist too, with its face (+Z) toward the viewer: a guitar, a keyboard. */
export const strapped = (build: Build, animate?: Motion, placed: Placed = {}): PropSpec =>
  inBoth(
    build,
    together((root) => root.rotateY(Math.PI / 2), animate ?? (() => {})),
    placed,
  )

/** Somewhere in the scene; metres from the spot she stands on. */
export const thing = (build: Build, offset: Vec, animate?: Motion, placed: Placed = {}): PropSpec => ({
  build,
  anchor: 'floor',
  hold: 'upright',
  offset,
  from: 0.08,
  to: 0.93,
  animate,
  ...placed,
})

const along = new THREE.Vector3()
const top = new THREE.Vector3()
const sky = new THREE.Vector3()

function topUp(root: THREE.Object3D): void {
  along.set(0, 1, 0).applyQuaternion(root.quaternion)
  top.set(0, 0, 1).applyQuaternion(root.quaternion)
  sky.set(0, 1, 0).addScaledVector(along, -along.y).normalize()
  root.rotateY(Math.atan2(along.dot(top.clone().cross(sky)), top.dot(sky)))
}

/** Every `step` seconds between two moments. */
export const every = (from: number, to: number, step: number): number[] =>
  Array.from({ length: Math.max(0, Math.floor((to - from) / step) + 1) }, (_, i) => from + i * step)

/** Rivals: she (or it) comes in from the side, hops about, and goes down at `hit`. */
export const foe = (build: Build, x: number, z: number, from: number, hit = 99, hop = 0): PropSpec =>
  thing(build, [x, 0, z], together(entering(from, Math.sign(x) * 0.12), hopping(hop, 1.7, x), felled(hit)))

/** `count` of the same, circling her. */
export const around = (
  build: Build,
  count: number,
  radius: number,
  y: number,
  rate = 0.3,
  placed: Placed = {},
): PropSpec[] =>
  Array.from({ length: count }, (_, i) =>
    thing(build, [0, y, 0], together(orbit(radius, rate, i / count), twirl(0.8)), placed),
  )

/** Coming down at these spots, `[x, z]`, one after the other. */
export const raining = (
  builds: readonly Build[],
  spots: readonly (readonly [number, number])[],
  seconds = 2.2,
): PropSpec[] =>
  spots.map(([x, z], i) =>
    thing(builds[i % builds.length], [x, 0.05, z], together(falling(1.75, seconds, (i * 0.37) % 1), roll(0.12))),
  )

/** On its way past her, from one side to the other, `count` in a row. */
export const stream = (
  build: Build,
  count: number,
  y: number,
  z: number,
  seconds: number,
  motion: Motion = twirl(0.8),
): PropSpec[] =>
  Array.from({ length: count }, (_, i) =>
    thing(build, [0, y, z], together(passing(0.62, -0.62, seconds, i / count), motion)),
  )

export const world = (
  sky: World['sky'],
  floor: string,
  rim: string,
  layers: NonNullable<World['layers']>,
  scroll = 0,
  moving?: World['moving'],
): World => ({ sky, floor, rim, layers, scroll, moving })

/** Drifts all around her for the whole scene: snow, sparks, leaves, dust. */
export const air = (
  sprite: SpriteId,
  colors: readonly string[],
  rise = 0.1,
  rate = 9,
  size: readonly [number, number] = [0.012, 0.03],
  glow = false,
): EmitterSpec => ({
  sprite,
  colors,
  origin: 'floor',
  at: [0, rise < 0 ? 1.7 : 0.5, -0.1],
  from: 0.1,
  to: 0.84,
  rate,
  spread: [0.55, rise < 0 ? 0.15 : 0.45, 0.25],
  velocity: [0, rise, 0],
  jitter: [0.08, 0.05, 0.05],
  sway: 0.15,
  life: [1.4, 2.8],
  size,
  spin: sprite === 'paper' || sprite === 'petal' ? 3 : 0,
  glow,
})

/** All at once at one moment (progress). */
export const pop = (
  sprite: SpriteId,
  colors: readonly string[],
  at: Vec,
  when: number,
  count = 26,
  size: readonly [number, number] = [0.02, 0.05],
  glow = true,
): EmitterSpec => ({
  sprite,
  colors,
  origin: 'floor',
  at,
  from: when,
  to: when + 0.02,
  burst: count,
  spread: [0.05, 0.05, 0.05],
  velocity: [0, 0.35, 0.1],
  jitter: [0.9, 0.7, 0.4],
  gravity: 1.1,
  drag: 1.2,
  life: [0.45, 1],
  size,
  spin: 3,
  glow,
})

/** Kicked up behind running feet and spinning wheels. */
export const dust = (from: number, to: number, color: string = FX.creamShade): EmitterSpec => ({
  sprite: 'puff',
  colors: [color],
  origin: 'floor',
  at: [0, 0.04, 0],
  from,
  to,
  rate: 14,
  spread: [0.16, 0.01, 0.08],
  velocity: [-0.45, 0.12, 0],
  jitter: [0.15, 0.08, 0.1],
  drag: 1.5,
  life: [0.4, 0.9],
  size: [0.05, 0.12],
})

/** She won: stars out of nowhere around her head. */
export const win = (when: number, colors: readonly string[] = [FX.gold, FX.white, FX.lemon]): EmitterSpec =>
  pop('star', colors, [0, 1.45, 0.05], when, 40, [0.03, 0.07])
