/** Midi skirt below the knee: soft uneven folds that open toward the hem, on eight jointed chains. */
import { SKIRT_WAIST, skirtPoint } from './haru-garments.mjs'
import { chainMix, strongest } from './haru-springs.mjs'

const LENGTH = 0.545
const JOINTS = [0.05, 0.18, 0.31, 0.43, 0.56]
const SECTORS = 12

/** Unequal waves: an even count of equal pleats is what made the old skirt read as machined. */
const folds = (angle, t) =>
  Math.sin(angle * 9 + t * 1.6) * 0.5 + Math.sin(angle * 14 + 1.1 - t) * 0.32 + Math.sin(angle * 5 + 2.4) * 0.3

/** Point on the skirt `drop` metres below the waist; `lift` pushes outward along the radius. */
export function drapePoint(angle, drop, lift = 0) {
  const [x, y, z] = skirtPoint(angle, drop)
  const t = Math.max(0, drop) / LENGTH
  const radius = Math.hypot(x, z)
  const scale = 1 + 0.05 * t + (folds(angle, t) * (0.0015 + 0.017 * t ** 1.2) + lift) / radius
  return [x * scale, y, z * scale]
}

export function addSkirt({ T, add, m, skirtWeights }) {
  const geometry = new T.CylinderGeometry(1, 1, 1, 256, 72, true)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getZ(i), p.getX(i))
    const v = 0.5 - p.getY(i)
    const [x, y, z] = drapePoint(angle, LENGTH * v)
    p.setXYZ(i, x, y + Math.sin(angle * 6 + 0.8) * 0.005 * v ** 3, z)
  }
  geometry.computeVertexNormals()
  add('Haru_Skirt', geometry, m.skirt, 'hips', skirtWeights)
}

/**
 * Twelve chains of four moving links, two of them right over the thighs. The cloth hangs only from the
 * hips and the thigh colliders push it: tied to the leg bones it moved in one piece with them, like a shell.
 */
export function rigSkirt(springChain) {
  const chains = Array.from({ length: SECTORS }, (_, i) =>
    springChain(
      `Haru_SkirtSpring${i}`,
      'hips',
      JOINTS.map((drop) => skirtPoint((i * 2 * Math.PI) / SECTORS, drop)),
    ),
  )
  return (p, i) => {
    const drop = SKIRT_WAIST - p.getY(i)
    const turn = ((Math.atan2(p.getZ(i), p.getX(i)) / (2 * Math.PI) + 1) % 1) * SECTORS
    const sector = Math.floor(turn) % SECTORS
    const share = turn - Math.floor(turn)
    const next = share * share * (3 - 2 * share)
    const mix = (index, weight) =>
      chainMix('hips', chains[index % SECTORS], JOINTS, drop, 0.045).map(([bone, w]) => [bone, w * weight])
    const all = [...mix(sector, 1 - next), ...mix(sector + 1, next)]
    const hips = all.filter(([bone]) => bone === 'hips').reduce((sum, [, w]) => sum + w, 0)
    return strongest([['hips', hips], ...all.filter(([bone]) => bone !== 'hips')])
  }
}
