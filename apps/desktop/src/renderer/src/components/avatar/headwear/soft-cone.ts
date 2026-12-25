import * as THREE from 'three'
import type { SwayJoint } from './head-sway'

interface SoftConeSpec {
  /** `[height, radius]` from the rim up, standing straight. */
  profile: readonly (readonly [number, number])[]
  /** Heights where it folds, and how much it leans there at rest: `[height, sideways, forward]`. */
  folds: readonly (readonly [number, number, number])[]
  material: THREE.Material
  /** Depth as a share of the width: 1 is round, an ear is flat. */
  flat?: number
  limp: number
  pace: number
}

interface SoftCone {
  mesh: THREE.SkinnedMesh
  tip: THREE.Object3D
  joints: SwayJoint[]
}

const RINGS = 36
const SIDES = 40

function coneGeometry({ profile, folds, flat = 1 }: SoftConeSpec): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(profile.map(([height, radius]) => new THREE.Vector2(radius, height)))
  const points = curve.getPoints(RINGS)
  for (const point of points) point.x = Math.max(0.0001, point.x)
  const geometry = new THREE.LatheGeometry(points, SIDES)
  geometry.scale(1, 1, flat)
  const { position } = geometry.attributes
  const [index, weight]: [number[], number[]] = [[], []]
  // Joint 0 is the rim; each fold takes over smoothly halfway to the next one.
  const starts = [profile[0][0], ...folds.map(([height]) => height)]
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i)
    const at = Math.max(
      0,
      starts.findLastIndex((start) => y >= start - 1e-6),
    )
    const next = Math.min(at + 1, starts.length - 1)
    const span = starts[next] - starts[at]
    const share = span > 0 ? THREE.MathUtils.smoothstep((y - starts[at]) / span, 0.2, 1) : 0
    index.push(at, next, 0, 0)
    weight.push(1 - share, share, 0, 0)
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4))
  return geometry
}

/** Cloth turned on a lathe and hung on a chain of joints: it folds, flops and swings instead of standing like cardboard. */
export function softCone(spec: SoftConeSpec): SoftCone {
  const mesh = new THREE.SkinnedMesh(coneGeometry(spec), spec.material)
  mesh.frustumCulled = false
  const base = new THREE.Bone()
  base.position.y = spec.profile[0][0]
  const bones = [base]
  for (const [height] of spec.folds) {
    const bone = new THREE.Bone()
    const below = bones[bones.length - 1]
    bone.position.y = height - bones.reduce((sum, { position }) => sum + position.y, 0)
    below.add(bone)
    bones.push(bone)
  }
  mesh.add(base)
  mesh.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones))
  spec.folds.forEach(([, sideways, forward], i) => {
    bones[i + 1].rotation.set(forward, 0, -sideways)
  })
  const top = spec.profile[spec.profile.length - 1][0]
  const tip = new THREE.Object3D()
  tip.position.y = top - spec.folds[spec.folds.length - 1][0]
  bones[bones.length - 1].add(tip)
  return { mesh, tip, joints: bones.slice(1).map((node) => ({ node, limp: spec.limp, pace: spec.pace })) }
}
