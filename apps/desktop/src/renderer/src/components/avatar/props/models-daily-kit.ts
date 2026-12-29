/** Shapes the everyday things share. */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { cylinder, part, toon } from './prop-kit'
import type { Vec } from './prop-types'

const UP = new THREE.Vector3(0, 1, 0)

/** A bar from one point to another. */
export function rod(from: Vec, to: Vec, radius: number, color: string, tip = radius): THREE.Mesh {
  const start = new THREE.Vector3(...from)
  const way = new THREE.Vector3(...to).sub(start)
  const bar = part(cylinder(tip, radius, way.length(), 14), toon(color))
  bar.position.copy(start).addScaledVector(way, 0.5)
  bar.quaternion.setFromUnitVectors(UP, way.normalize())
  return bar
}

/** A bent bar: a hose, a handle, a wire. */
export function tube(points: readonly Vec[], radius: number, color: string, segments = 32): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)))
  return part(new THREE.TubeGeometry(curve, segments, radius, 10), toon(color))
}

export function ball(radius: number, color: string, at: Vec = [0, 0, 0], squash: Vec = [1, 1, 1]): THREE.Mesh {
  const sphere = part(new THREE.SphereGeometry(radius, 24, 18), toon(color), at)
  sphere.scale.set(...squash)
  return sphere
}

/** A slab with the outline of `points` (x, y) and soft edges, `depth` thick around z = 0. */
export function slab(
  points: readonly (readonly [number, number])[],
  depth: number,
  material: THREE.Material,
  bevel = 0.01,
): THREE.Mesh {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - bevel * 2),
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
  })
  return part(geometry.translate(0, 0, bevel - depth / 2), material)
}

/** Rectangle with round corners, centred. */
export function roundRect(width: number, height: number, radius: number): [number, number][] {
  const corners: readonly (readonly [number, number])[] = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ]
  const steps = radius > 0.1 ? 12 : 5
  return corners.flatMap(([sx, sy], corner) =>
    Array.from({ length: steps + 1 }, (_, i): [number, number] => {
      const angle = (corner + i / steps) * (Math.PI / 2)
      return [
        sx * (width / 2 - radius) + Math.cos(angle) * radius,
        sy * (height / 2 - radius) + Math.sin(angle) * radius,
      ]
    }),
  )
}

/** A box with soft edges. */
export const softBox = (x: number, y: number, z: number, radius: number, color: string, at: Vec = [0, 0, 0]) =>
  part(new RoundedBoxGeometry(x, y, z, 4, radius), toon(color), at)

/** Named pieces an animation looks for. */
export function named<T extends THREE.Object3D>(name: string, object: T): T {
  object.name = name
  return object
}
