/** Treasure, crates and set pieces, standing on their base (y = 0) unless said otherwise. */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { FX } from '../../../lib/fx-palette'
import { box, cylinder, glow, group, paint, part, starShape, toon, turnedSmooth } from '../props/prop-kit'

type Build = () => THREE.Object3D
const soft = (x: number, y: number, z: number, r: number): RoundedBoxGeometry => new RoundedBoxGeometry(x, y, z, 4, r)
const ball = (r: number, detail = 24): THREE.SphereGeometry =>
  new THREE.SphereGeometry(r, detail, Math.round(detail * 0.7))

/** Centred: spins well. */
export const coin =
  (color: string = FX.gold, radius = 0.06): Build =>
  () =>
    group(
      part(cylinder(radius, radius, 0.016, 28), toon(color), [0, 0, 0], [Math.PI / 2, 0, 0]),
      part(cylinder(radius * 0.76, radius * 0.76, 0.02, 28), toon(FX.seed), [0, 0, 0], [Math.PI / 2, 0, 0]),
    )

export const gem =
  (color: string, size = 0.06): Build =>
  () => {
    const stone = part(new THREE.OctahedronGeometry(size), toon(color))
    stone.scale.y = 1.35
    const shine = part(new THREE.OctahedronGeometry(size * 1.2), glow(color, 0.3))
    shine.scale.y = 1.35
    return group(stone, shine)
  }

export const ring =
  (color: string = FX.gold, radius = 0.075, tube = 0.016): Build =>
  () =>
    group(part(new THREE.TorusGeometry(radius, tube, 12, 32), toon(color)))

/** Opens on the seconds `lid` is told to by `openLid`. */
export const chest =
  (wood: string = FX.wood, metal: string = FX.gold, light: string = FX.seed): Build =>
  () => {
    const lid = group(
      part(cylinder(0.12, 0.12, 0.34, 20), toon(wood), [0, 0, 0.12], [0, 0, Math.PI / 2]),
      part(cylinder(0.124, 0.124, 0.03, 20), toon(metal), [0.1, 0, 0.12], [0, 0, Math.PI / 2]),
      part(cylinder(0.124, 0.124, 0.03, 20), toon(metal), [-0.1, 0, 0.12], [0, 0, Math.PI / 2]),
    )
    lid.name = 'lid'
    lid.position.set(0, 0.17, -0.12)
    return group(
      part(soft(0.35, 0.18, 0.25, 0.015), toon(wood), [0, 0.09, 0]),
      part(box(0.03, 0.185, 0.255), toon(metal), [0.1, 0.09, 0]),
      part(box(0.03, 0.185, 0.255), toon(metal), [-0.1, 0.09, 0]),
      part(box(0.28, 0.01, 0.18), glow(light, 0.9), [0, 0.182, 0]),
      part(box(0.05, 0.06, 0.02), toon(metal), [0, 0.15, 0.13]),
      lid,
    )
  }

export const openLid =
  (at: number) =>
  (root: THREE.Object3D, { time }: { time: number }): void => {
    const lid = root.getObjectByName('lid')
    if (lid) lid.rotation.x = -THREE.MathUtils.smoothstep(time, at, at + 0.45) * 1.7
  }

export const crate =
  (color: string = FX.dough, edge: string = FX.wood, size = 0.24): Build =>
  () => {
    const [s, w] = [size, size * 0.13]
    const root = group(part(box(s, s, s), toon(color), [0, s / 2, 0]))
    for (const y of [w / 2, s - w / 2]) root.add(part(box(s * 1.04, w, s * 1.04), toon(edge), [0, y, 0]))
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        root.add(part(box(w, s, w), toon(edge), [(x * (s - w * 0.7)) / 2, s / 2, (z * (s - w * 0.7)) / 2]))
    root.add(part(box(s * 1.15, w * 0.8, 0.012), toon(edge), [0, s / 2, s / 2 + 0.004], [0, 0, 0.75]))
    return root
  }

export const barrel =
  (color: string = FX.wood, hoop: string = FX.steelDeep, tall = 0.32): Build =>
  () => {
    const [r, h] = [tall * 0.36, tall]
    return group(
      part(
        turnedSmooth([
          [r * 0.8, 0],
          [r, h * 0.3],
          [r, h * 0.7],
          [r * 0.8, h],
        ]),
        toon(color),
      ),
      part(cylinder(r * 0.8, r * 0.8, 0.01, 24), toon(color), [0, h, 0]),
      ...[0.16, 0.84].map((y) =>
        part(new THREE.TorusGeometry(r * 0.95, 0.009, 8, 32), toon(hoop), [0, h * y, 0], [Math.PI / 2, 0, 0]),
      ),
    )
  }

/** A solid of cubes: `cells` in units of `size`, from the bottom left. */
export const cubes =
  (cells: readonly (readonly [number, number])[], color: string, size: number): Build =>
  () => {
    const root = group()
    for (const [x, y] of cells)
      root.add(part(soft(size * 0.97, size * 0.97, size * 0.97, size * 0.1), toon(color), [x * size, y * size, 0]))
    return root
  }

/** Ring of light standing on its edge: something may come out of it. */
export const gateway =
  (color: string, inner: string, tall = 0.95): Build =>
  () => {
    const hoop = part(new THREE.TorusGeometry(tall / 2, 0.026, 12, 56), glow(color, 1))
    const halo = part(new THREE.TorusGeometry(tall / 2, 0.06, 12, 56), glow(color, 0.3))
    const hole = part(new THREE.CircleGeometry(tall / 2 - 0.01, 48), toon(inner, 0.92))
    const root = group(hole, halo, hoop)
    root.scale.set(0.6, 1, 1)
    return group(root)
  }

export const flag =
  (cloth: string, mark: string = FX.white, tall = 0.9): Build =>
  () =>
    group(
      part(cylinder(0.01, 0.012, tall, 10), toon(FX.steel), [0, tall / 2, 0]),
      part(ball(0.02, 12), toon(FX.gold), [0, tall, 0]),
      part(box(0.26, 0.17, 0.008), toon(cloth), [0.135, tall - 0.11, 0]),
      part(new THREE.ShapeGeometry(starShape(0.055, 0.024)), toon(mark), [0.135, tall - 0.11, 0.006]),
    )

/** A wide green tube to come out of. */
export const pipe =
  (color: string = FX.leaf, tall = 0.36): Build =>
  () =>
    group(
      part(cylinder(0.12, 0.12, tall, 28), toon(color), [0, tall / 2, 0]),
      part(cylinder(0.145, 0.145, 0.1, 28), toon(color), [0, tall, 0]),
      part(cylinder(0.11, 0.11, 0.004, 28), toon(FX.ink), [0, tall + 0.052, 0]),
    )

export const bomb: Build = () => {
  const spark = part(ball(0.024, 10), glow(FX.flame, 0.95), [0.045, 0.255, 0])
  spark.name = 'flash'
  return group(
    part(ball(0.1), toon(FX.ink), [0, 0.1, 0]),
    part(ball(0.022, 10), toon(FX.white), [-0.04, 0.145, 0.075]),
    part(cylinder(0.03, 0.03, 0.035, 16), toon(FX.steelDeep), [0, 0.2, 0]),
    part(cylinder(0.005, 0.005, 0.06, 8), toon(FX.creamShade), [0.02, 0.235, 0], [0, 0, -0.6]),
    spark,
  )
}

export const trophy: Build = () =>
  group(
    part(
      turnedSmooth([
        [0.001, 0.12],
        [0.05, 0.14],
        [0.085, 0.22],
        [0.09, 0.3],
        [0.082, 0.3],
        [0.07, 0.22],
        [0.001, 0.16],
      ]),
      toon(FX.gold),
    ),
    part(cylinder(0.014, 0.022, 0.1, 14), toon(FX.goldDeep), [0, 0.09, 0]),
    part(cylinder(0.06, 0.068, 0.05, 20), toon(FX.wood), [0, 0.025, 0]),
    part(new THREE.TorusGeometry(0.045, 0.008, 8, 20), toon(FX.gold), [0.1, 0.24, 0]),
    part(new THREE.TorusGeometry(0.045, 0.008, 8, 20), toon(FX.gold), [-0.1, 0.24, 0]),
  )

/** Aiming marks on the glass between her and the viewer. */
export const reticle =
  (color: string, radius = 0.09): Build =>
  () => {
    const root = group(
      part(new THREE.TorusGeometry(radius, 0.005, 8, 40), glow(color, 0.95)),
      part(ball(0.007, 8), glow(color, 1)),
    )
    for (let i = 0; i < 4; i++) {
      const turn = (i * Math.PI) / 2
      root.add(
        part(
          box(0.045, 0.006, 0.004),
          glow(color, 0.95),
          [Math.cos(turn) * radius, Math.sin(turn) * radius, 0],
          [0, 0, turn],
        ),
      )
    }
    return root
  }

/** Seen from its ear side; a hard hat of the game, on something else than her head. */
export const sign =
  (board: string, draw: (g: CanvasRenderingContext2D, s: number) => void, size = 0.36): Build =>
  () =>
    group(
      part(soft(size, size, 0.02, 0.01), toon(board)),
      part(
        new THREE.PlaneGeometry(size * 0.92, size * 0.92),
        new THREE.MeshBasicMaterial({ map: paint(256, draw), transparent: true, toneMapped: false }),
        [0, 0, 0.012],
      ),
    )

/** Bills fanned out over the fist. */
export const cash: Build = () => {
  const root = group()
  for (let i = -3; i <= 3; i++) {
    const bill = group(
      part(box(0.062, 0.15, 0.002), toon(i % 2 ? FX.huskShade : FX.husk), [0, 0.1, 0]),
      part(cylinder(0.018, 0.018, 0.004, 16), toon(FX.leafDeep), [0, 0.1, 0], [Math.PI / 2, 0, 0]),
    )
    bill.rotation.z = -i * 0.2
    bill.position.z = i * 0.004
    root.add(bill)
  }
  return root
}

export const banana: Build = () =>
  group(part(new THREE.TorusGeometry(0.075, 0.021, 10, 20, Math.PI * 0.85), toon(FX.lemon), [0, 0, 0], [0, 0, Math.PI]))
