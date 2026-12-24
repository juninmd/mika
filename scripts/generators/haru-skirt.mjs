/** Gathered two-tier skirt: soft uneven folds that open toward the hem, on eight jointed chains. */
import { SKIRT_WAIST, skirtPoint } from './haru-garments.mjs'
import { chainMix, strongest } from './haru-springs.mjs'

export const SKIRT = { length: 0.36, tier: 0.19 }
const JOINTS = [0.05, 0.15, 0.25, 0.37]
const SECTORS = 8

/** Unequal waves: an even count of equal pleats is what made the old skirt read as machined. */
const folds = (angle, t) =>
  Math.sin(angle * 9 + t * 1.6) * 0.5 + Math.sin(angle * 14 + 1.1 - t) * 0.32 + Math.sin(angle * 5 + 2.4) * 0.3

/** Point on the skirt `drop` metres below the waist; `lift` pushes outward along the radius. */
export function drapePoint(angle, drop, lift = 0) {
  const [x, y, z] = skirtPoint(angle, drop)
  const t = Math.max(0, drop) / SKIRT.length
  const radius = Math.hypot(x, z)
  const scale = 1 + 0.05 * t + (folds(angle, t) * (0.0015 + 0.0165 * t ** 1.2) + lift) / radius
  return [x * scale, y, z * scale]
}

function tier(T, from, to, surface) {
  const geometry = new T.CylinderGeometry(1, 1, 1, 256, 40, true)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getZ(i), p.getX(i))
    const v = 0.5 - p.getY(i)
    p.setXYZ(i, ...surface(angle, from + (to - from) * v, v))
  }
  geometry.computeVertexNormals()
  return geometry
}

const frill = (angle, v) => Math.sin(angle * 34 + Math.sin(angle * 3)) * 0.0045 * v ** 2

export function addSkirt({ T, add, m, skirtWeights }) {
  const upper = tier(T, 0, SKIRT.tier + 0.012, (angle, drop, v) =>
    drapePoint(angle, drop, 0.013 * v ** 3 + frill(angle, v)),
  )
  add('Haru_Skirt', upper, m.skirt, 'hips', skirtWeights)
  // Gathered again at the tier seam: it starts tucked in and springs out fuller than the tier above.
  const lower = tier(T, SKIRT.tier - 0.02, SKIRT.length, (angle, drop, v) => {
    const [x, y, z] = drapePoint(angle, drop, -0.005 + 0.013 * Math.sin(Math.min(1, v * 1.6) * 1.57) + frill(angle, v))
    return [x, y + Math.sin(angle * 6 + 0.8) * 0.006 * v, z]
  })
  add('Haru_Skirt', lower, m.skirt, 'hips', skirtWeights)
  const lace = tier(T, SKIRT.length - 0.035, SKIRT.length + 0.02, (angle, drop, v) => {
    const scallop = Math.abs(Math.sin(angle * 26)) * 0.006 * v
    const [x, y, z] = drapePoint(angle, drop, -0.006 + 0.008 * v + frill(angle, 1))
    return [x, y + Math.sin(angle * 6 + 0.8) * 0.006 - scallop, z]
  })
  add('Haru_Petticoat', lace, m.cream, 'hips', skirtWeights)
}

/**
 * Eight chains of three moving links. The cloth hangs only from the hips and the thigh colliders push
 * it: tied to the leg bones it moved in one piece with them, like a shell.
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
