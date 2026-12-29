/** Blades and tools, each built around the fist that holds it (origin) and pointing up (+Y). */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { box, cylinder, glow, group, heartShape, part, starShape, toon } from '../props/prop-kit'

type Build = () => THREE.Object3D

export interface BladeSpec {
  length?: number
  width?: number
  blade?: string
  guard?: string
  grip?: string
  /** Gem on the guard. */
  gem?: string
  /** Light around the blade. */
  aura?: string
  /** Metres its tip leans to one side: a katana, a scimitar. */
  curve?: number
}

export const sword =
  ({
    length = 0.72,
    width = 0.05,
    blade = FX.steel,
    guard = FX.gold,
    grip = FX.coffee,
    gem,
    aura,
    curve = 0,
  }: BladeSpec = {}): Build =>
  () => {
    const edge = (grow: number) => {
      const [w, tip] = [width / 2 + grow, length + grow * 2]
      const outline = new THREE.Shape()
      outline.moveTo(-w, 0)
      outline.quadraticCurveTo(-w + curve * 0.3, tip * 0.5, -w + curve, tip * 0.86)
      outline.lineTo(curve * 1.25 + w * (curve ? 0.8 : 0), tip)
      outline.lineTo(w + curve, tip * 0.86)
      outline.quadraticCurveTo(w + curve * 0.3, tip * 0.5, w, 0)
      return outline
    }
    const steel = new THREE.ExtrudeGeometry(edge(0), {
      depth: 0.006,
      bevelEnabled: true,
      bevelSize: 0.004,
      bevelThickness: 0.005,
      bevelSegments: 1,
    })
    const root = group(
      part(steel, toon(blade), [0, 0.08, -0.003]),
      part(box(width * 0.22, length * 0.72, 0.022), toon(FX.white), [curve * 0.25, 0.08 + length * 0.38, 0]),
      part(box(Math.max(0.13, width * 2.1), 0.026, 0.04), toon(guard), [0, 0.072, 0]),
      part(cylinder(0.016, 0.016, 0.16, 12), toon(grip), [0, -0.012, 0]),
      part(new THREE.SphereGeometry(0.024, 14, 10), toon(guard), [0, -0.1, 0]),
    )
    if (gem) root.add(part(new THREE.OctahedronGeometry(0.022), glow(gem, 0.95), [0, 0.074, 0.02]))
    if (aura) {
      const light = part(new THREE.ShapeGeometry(edge(0.022)), glow(aura, 0.4), [0, 0.06, 0])
      light.name = 'aura'
      root.add(light)
    }
    return root
  }

/** Handle with a head on top. `both`: a blade on each side. */
export const axe =
  (blade: string = FX.steel, handle: string = FX.wood, both = false, long = 0.5): Build =>
  () => {
    const cheek = new THREE.Shape()
    cheek.moveTo(0, -0.035)
    cheek.quadraticCurveTo(0.08, -0.05, 0.13, -0.13)
    cheek.quadraticCurveTo(0.19, 0, 0.13, 0.11)
    cheek.quadraticCurveTo(0.08, 0.04, 0, 0.035)
    const steel = () =>
      new THREE.ExtrudeGeometry(cheek, { depth: 0.014, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.005 })
    const head = long - 0.07
    const root = group(
      part(cylinder(0.014, 0.017, long + 0.12, 12), toon(handle), [0, long / 2 - 0.06, 0]),
      part(box(0.04, 0.09, 0.036), toon(FX.steelDeep), [0, head, 0]),
      part(steel(), toon(blade), [0.015, head, -0.007]),
    )
    if (both) root.add(part(steel(), toon(blade), [-0.015, head, 0.007], [0, Math.PI, 0]))
    return root
  }

export const hammer =
  (head: string = FX.steelDeep, trim: string = FX.gold, size = 1): Build =>
  () =>
    group(
      part(cylinder(0.016, 0.018, 0.52, 12), toon(FX.wood), [0, 0.18, 0]),
      part(box(0.26 * size, 0.13 * size, 0.13 * size), toon(head), [0, 0.45, 0]),
      part(box(0.03, 0.145 * size, 0.145 * size), toon(trim), [0.12 * size, 0.45, 0]),
      part(box(0.03, 0.145 * size, 0.145 * size), toon(trim), [-0.12 * size, 0.45, 0]),
    )

/** Square like everything else in a world of blocks. */
export const blockPick =
  (metal: string = FX.sky, handle: string = FX.wood): Build =>
  () => {
    const [head, shaft] = [toon(metal), toon(handle)]
    const root = group(part(box(0.035, 0.46, 0.035), shaft, [0, 0.15, 0]))
    for (const [x, y] of [
      [0, 0.38],
      [0.05, 0.375],
      [-0.05, 0.375],
      [0.1, 0.35],
      [-0.1, 0.35],
      [0.14, 0.31],
      [-0.14, 0.31],
    ] as const)
      root.add(part(box(0.052, 0.052, 0.05), head, [x, y, 0]))
    return root
  }

export const crowbar: Build = () => {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.04, -0.2, 0),
    new THREE.Vector3(0, -0.14, 0),
    new THREE.Vector3(0, 0.34, 0),
    new THREE.Vector3(-0.02, 0.43, 0),
    new THREE.Vector3(-0.08, 0.45, 0),
    new THREE.Vector3(-0.12, 0.39, 0),
  ])
  return group(
    part(new THREE.TubeGeometry(curve, 48, 0.013, 10), toon(FX.tomato)),
    part(box(0.03, 0.05, 0.012), toon(FX.steelDeep), [-0.125, 0.37, 0], [0, 0, -0.3]),
  )
}

export const staff =
  (light: string, wood: string = FX.wood, long = 1.05): Build =>
  () => {
    const orb = part(new THREE.IcosahedronGeometry(0.055, 1), glow(light, 0.95), [0, long * 0.62 + 0.09, 0])
    orb.name = 'orb'
    return group(
      part(cylinder(0.014, 0.017, long, 12), toon(wood), [0, long * 0.12, 0]),
      part(
        new THREE.TorusGeometry(0.062, 0.011, 8, 24, Math.PI * 1.5),
        toon(FX.gold),
        [0, long * 0.62 + 0.09, 0],
        [0, 0, -Math.PI / 4],
      ),
      orb,
      part(new THREE.SphereGeometry(0.11, 16, 12), glow(light, 0.22), [0, long * 0.62 + 0.09, 0]),
    )
  }

export const wand =
  (light: string = FX.sky): Build =>
  () => {
    const tip = part(new THREE.SphereGeometry(0.05, 16, 12), glow(light, 0.5), [0, 0.33, 0])
    tip.name = 'orb'
    return group(
      part(cylinder(0.005, 0.01, 0.34, 10), toon(FX.coffee), [0, 0.15, 0]),
      part(new THREE.SphereGeometry(0.014, 10, 8), toon(FX.wood), [0, -0.02, 0]),
      part(new THREE.SphereGeometry(0.014, 12, 8), glow(FX.white, 1), [0, 0.33, 0]),
      tip,
    )
  }

/** Stands along the fist; the string bends back toward her (+Z is the palm). */
export const bow =
  (wood: string = FX.wood, trim: string = FX.gold): Build =>
  () => {
    const limb = new THREE.CatmullRomCurve3(
      [
        [0.02, -0.42],
        [-0.05, -0.33],
        [-0.075, -0.12],
        [-0.05, 0],
        [-0.075, 0.12],
        [-0.05, 0.33],
        [0.02, 0.42],
      ].map(([x, y]) => new THREE.Vector3(-x, y, 0)),
    )
    return group(
      part(new THREE.TubeGeometry(limb, 60, 0.013, 8), toon(wood), [-0.05, 0, 0]),
      part(cylinder(0.019, 0.019, 0.1, 12), toon(trim), [0, 0, 0]),
      part(cylinder(0.002, 0.002, 0.42, 6), toon(FX.white), [-0.135, 0.2, 0], [0, 0, 0.32]),
      part(cylinder(0.002, 0.002, 0.42, 6), toon(FX.white), [-0.135, -0.2, 0], [0, 0, -0.32]),
    )
  }

export type Crest = 'cross' | 'star' | 'heart' | 'none'

/** Strapped to the left fist, its face away from the palm (-Z). */
export const shield =
  (face: string, edge: string = FX.gold, crest: Crest = 'cross', round = false): Build =>
  () => {
    const outline = new THREE.Shape()
    if (round) outline.absarc(0, 0, 0.21, 0, Math.PI * 2)
    else {
      outline.moveTo(-0.17, 0.2)
      outline.quadraticCurveTo(0, 0.25, 0.17, 0.2)
      outline.quadraticCurveTo(0.18, -0.08, 0, -0.26)
      outline.quadraticCurveTo(-0.18, -0.08, -0.17, 0.2)
    }
    const plate = (depth: number) =>
      new THREE.ExtrudeGeometry(outline, { depth, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008 })
    const inner = part(plate(0.012), toon(face), [0, 0, -0.092])
    inner.scale.set(0.86, 0.86, 1)
    const root = group(part(plate(0.018), toon(edge), [0, 0, -0.08]), inner)
    const mark = toon(edge)
    if (crest === 'cross')
      root.add(
        part(box(0.035, 0.28, 0.01), mark, [0, 0, -0.106]),
        part(box(0.22, 0.035, 0.01), mark, [0, 0.05, -0.106]),
      )
    if (crest === 'star')
      root.add(part(new THREE.ShapeGeometry(starShape(0.1, 0.045)), mark, [0, 0, -0.106], [0, Math.PI, 0]))
    if (crest === 'heart')
      root.add(part(new THREE.ShapeGeometry(heartShape(0.08)), mark, [0, 0, -0.106], [0, Math.PI, 0]))
    return root
  }

export const arrow =
  (tip: string = FX.steel): Build =>
  () =>
    group(
      part(cylinder(0.006, 0.006, 0.5, 8), toon(FX.wood)),
      part(new THREE.ConeGeometry(0.018, 0.05, 8), toon(tip), [0, 0.27, 0]),
      part(box(0.05, 0.07, 0.003), toon(FX.white), [0, -0.21, 0]),
      part(box(0.003, 0.07, 0.05), toon(FX.white), [0, -0.21, 0]),
    )
