/** Odds and ends of many games: pans, sacks, parachutes, walls, buildings, plants. */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { FX } from '../../../lib/fx-palette'
import { box, cylinder, glow, group, part, toon, turnedSmooth } from '../props/prop-kit'

type Build = () => THREE.Object3D
const ball = (r: number): THREE.SphereGeometry => new THREE.SphereGeometry(r, 24, 16)

export const fryingPan: Build = () =>
  group(
    part(cylinder(0.014, 0.018, 0.24, 12), toon(FX.ink), [0, 0.06, 0]),
    part(cylinder(0.13, 0.11, 0.035, 32), toon(FX.ink), [0, 0.3, 0], [Math.PI / 2, 0, 0]),
    part(cylinder(0.112, 0.112, 0.004, 32), toon(FX.steelDeep), [0, 0.3, 0.018], [Math.PI / 2, 0, 0]),
  )

/** Over whatever hangs from it, `drop` metres below. */
export const parachute =
  (color: string, stripe: string = FX.white, wide = 0.3, drop = 0.4): Build =>
  () => {
    const root = group()
    for (let i = 0; i < 8; i++)
      root.add(
        part(
          new THREE.SphereGeometry(wide, 8, 10, (i * Math.PI) / 4, Math.PI / 4, 0, Math.PI * 0.42),
          toon(i % 2 ? color : stripe),
          [0, drop - wide * 0.25, 0],
        ),
      )
    for (const side of [-1, 1])
      root.add(
        part(cylinder(0.003, 0.003, drop, 6), toon(FX.ink), [side * wide * 0.42, drop / 2, 0], [0, 0, -side * 0.55]),
      )
    for (const mesh of root.children) ((mesh as THREE.Mesh).material as THREE.Material).side = THREE.DoubleSide
    return root
  }

export const sack =
  (color: string = FX.dough, mark: string = FX.leafDeep, size = 1): Build =>
  () => {
    const root = group(
      part(
        turnedSmooth([
          [0.001, 0],
          [0.12, 0.01],
          [0.14, 0.1],
          [0.09, 0.2],
          [0.035, 0.24],
          [0.07, 0.29],
          [0.001, 0.28],
        ]),
        toon(color),
      ),
      part(cylinder(0.05, 0.05, 0.01, 20), toon(mark), [0, 0.11, 0.134], [Math.PI / 2, 0, 0]),
      part(cylinder(0.042, 0.042, 0.022, 16), toon(mark), [0, 0.24, 0]),
    )
    root.scale.setScalar(size)
    return group(root)
  }

/** A wall, a door, a card: standing on its base. */
export const slab =
  (color: string, edge: string, w = 0.4, h = 0.5, d = 0.05): Build =>
  () => {
    const t = Math.min(w, h) * 0.09
    return group(
      part(box(w, h, d), toon(color), [0, h / 2, 0]),
      part(box(w * 1.02, t, d * 1.3), toon(edge), [0, t / 2, 0]),
      part(box(w * 1.02, t, d * 1.3), toon(edge), [0, h - t / 2, 0]),
      part(box(t, h, d * 1.3), toon(edge), [-(w - t) / 2, h / 2, 0]),
      part(box(t, h, d * 1.3), toon(edge), [(w - t) / 2, h / 2, 0]),
    )
  }

/** A soft block of any size, standing on its base: a jelly, a cushion, a loaf of ice. */
export const block =
  (color: string, w = 0.2, h = 0.2, d = 0.2, round = 0.02): Build =>
  () =>
    group(part(new RoundedBoxGeometry(w, h, d, 4, round), toon(color), [0, h / 2, 0]))

export const cone =
  (color: string, radius = 0.08, tall = 0.24, sides = 24): Build =>
  () =>
    group(part(new THREE.ConeGeometry(radius, tall, sides), toon(color), [0, tall / 2, 0]))

export const house =
  (wall: string, roof: string, size = 0.3): Build =>
  () => {
    const s = size
    return group(
      part(box(s, s * 0.62, s * 0.8), toon(wall), [0, s * 0.31, 0]),
      part(new THREE.ConeGeometry(s * 0.86, s * 0.5, 4), toon(roof), [0, s * 0.87, 0], [0, Math.PI / 4, 0]),
      part(box(s * 0.2, s * 0.34, 0.01), toon(FX.wood), [0, s * 0.17, s * 0.405]),
      part(box(s * 0.16, s * 0.15, 0.01), glow(FX.seed, 0.9), [-s * 0.3, s * 0.38, s * 0.405]),
      part(box(s * 0.16, s * 0.15, 0.01), glow(FX.seed, 0.9), [s * 0.3, s * 0.38, s * 0.405]),
    )
  }

export const tower =
  (stone: string = FX.steel, trim: string = FX.waterDeep, tall = 0.6): Build =>
  () => {
    const w = tall * 0.3
    const root = group(
      part(cylinder(w * 0.8, w, tall * 0.8, 8), toon(stone), [0, tall * 0.4, 0]),
      part(cylinder(w * 1.1, w * 0.9, tall * 0.12, 8), toon(trim), [0, tall * 0.86, 0]),
    )
    for (let i = 0; i < 6; i++) {
      const turn = (i / 6) * Math.PI * 2
      root.add(
        part(
          box(w * 0.36, tall * 0.1, w * 0.36),
          toon(stone),
          [Math.sin(turn) * w * 0.85, tall * 0.96, Math.cos(turn) * w * 0.85],
          [0, turn, 0],
        ),
      )
    }
    return root
  }

export const tree =
  (leaves: string = FX.leaf, bark: string = FX.wood, tall = 0.7): Build =>
  () =>
    group(
      part(cylinder(tall * 0.05, tall * 0.08, tall * 0.55, 10), toon(bark), [0, tall * 0.27, 0]),
      part(ball(tall * 0.24), toon(leaves), [0, tall * 0.76, 0]),
      part(ball(tall * 0.17), toon(leaves), [-tall * 0.2, tall * 0.6, 0.03]),
      part(ball(tall * 0.17), toon(leaves), [tall * 0.2, tall * 0.62, 0]),
    )

/** Leaves of a crop with what it gives in the middle. */
export const crop =
  (fruit: string, leaves: string = FX.leaf): Build =>
  () => {
    const root = group(part(ball(0.055), toon(fruit), [0, 0.045, 0]))
    for (let i = 0; i < 5; i++) {
      const turn = (i / 5) * Math.PI * 2
      root.add(
        part(
          new THREE.ConeGeometry(0.02, 0.14, 8),
          toon(leaves),
          [Math.sin(turn) * 0.035, 0.14, Math.cos(turn) * 0.035],
          [Math.cos(turn) * 0.45, 0, -Math.sin(turn) * 0.45],
        ),
      )
    }
    return root
  }

export const campfire: Build = () => {
  const root = group()
  for (let i = 0; i < 4; i++)
    root.add(part(cylinder(0.022, 0.022, 0.26, 10), toon(FX.wood), [0, 0.03, 0], [Math.PI / 2, 0, (i * Math.PI) / 4]))
  return group(
    root,
    part(new THREE.ConeGeometry(0.085, 0.26, 14), toon(FX.flame), [0, 0.17, 0]),
    part(new THREE.ConeGeometry(0.05, 0.17, 14), glow(FX.seed, 0.95), [0, 0.14, 0.03]),
  )
}
