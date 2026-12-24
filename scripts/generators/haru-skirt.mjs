/** Midi skirt below the knee: soft uneven folds that open toward the ruffled hem, on jointed chains. */
import { SKIRT_WAIST, skirtPoint } from './haru-garments.mjs'
import { trimSkirt } from './haru-skirt-trim.mjs'
import { chainMix, strongest } from './haru-springs.mjs'
import { smooth } from './haru-warp.mjs'

const LENGTH = 0.545
/** Where the hem ruffle is sewn on. */
export const SEAM = 0.44
const JOINTS = [0.02, 0.14, 0.27, 0.4, 0.56]
/** Close enough that a knee cannot come up between two chains, with one at the exact front. */
const SECTORS = 20
const FOLLOW = 0.92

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

/** Dark lining stretched across the inside of the skirt: from any angle, all there is to see is cloth. */
function lining(T) {
  const geometry = new T.CylinderGeometry(1, 1, 1, 96, 8, true)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getZ(i), p.getX(i))
    const t = 0.5 - p.getY(i)
    const [x, y, z] = drapePoint(angle, 0.05 + 0.13 * t, -0.006)
    // Never quite closed to a point: the chains are picked by angle, which has no meaning on the axis.
    p.setXYZ(i, x * Math.max(0.02, t), y, z * Math.max(0.02, t))
  }
  geometry.computeVertexNormals()
  return geometry
}

export function addSkirt({ T, add, m, skirtWeights }) {
  const geometry = new T.CylinderGeometry(1, 1, 1, 256, 60, true)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getZ(i), p.getX(i))
    const v = 0.5 - p.getY(i)
    p.setXYZ(i, ...drapePoint(angle, SEAM * v))
  }
  geometry.computeVertexNormals()
  add('Haru_Skirt', geometry, m.skirt, 'hips', skirtWeights)
  add('Haru_StockingsLining', lining(T), m.stockings, 'hips', skirtWeights)
  trimSkirt({ T, add, m, skirtWeights, surface: drapePoint, seam: SEAM, hem: LENGTH })
}

/** How much of each thigh's turn a chain follows: nearly all in front of that thigh, none behind. */
function thighShare(angle) {
  const front = FOLLOW * smooth(Math.sin(angle), -0.3, 0.45)
  const left = smooth(Math.cos(angle), -0.5, 0.5)
  return [
    ['leftUpperLeg', front * left],
    ['rightUpperLeg', front * (1 - left)],
  ]
}

/**
 * Chains of four moving links all the way round. Each hangs from a bone at the
 * waist that turns with the thighs in front of it, so a lap lifts the cloth before the colliders have to; below
 * that it is all spring. Weighted to the leg bones themselves it moved in one piece with them, like a shell.
 */
export function rigSkirt(springChain, follower) {
  const chains = Array.from({ length: SECTORS }, (_, i) => {
    const angle = (i * 2 * Math.PI) / SECTORS
    const points = JOINTS.map((drop) => skirtPoint(angle, drop))
    return springChain(`Haru_SkirtSpring${i}`, follower(`Haru_SkirtRoot${i}`, points[0], thighShare(angle)), points)
  })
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
