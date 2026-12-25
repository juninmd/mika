/** Spring chains: where each strand of cloth or hair hangs from, and how its vertices follow it. */
import { smooth } from './haru-warp.mjs'

/** A vertex holds four influences: a fifth would spill into the next vertex. */
export function strongest(influences) {
  const kept = influences
    .filter(([, weight]) => weight > 0)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 4)
  const total = kept.reduce((sum, [, weight]) => sum + weight, 0)
  return kept.map(([joint, weight]) => [joint, weight / total])
}

/**
 * Weights along one chain. `at` is the distance down the chain and `stops` the joints' distances: each
 * joint turns the cloth below it, so neighbours blend around the joint and the strand bends as a curve.
 * The last joint is only the tip the simulation aims at; no vertex belongs to it.
 */
export function chainMix(root, chain, stops, at, blend) {
  const bones = [root, ...chain.slice(0, -1)]
  let k = 0
  while (k < bones.length - 1 && at > stops[k] + blend) k++
  const next = k < bones.length - 1 ? smooth(at, stops[k] - blend, stops[k] + blend) : 0
  return next > 0
    ? [
        [bones[k], 1 - next],
        [bones[k + 1], next],
      ]
    : [[bones[k], 1]]
}

export const LIMIT = 'VRMC_springBone_limit'

/** Per-piece feel. Soft cloth trails and settles late; `wind` in the app adds to `gravityPower`. */
const FEEL = [
  [/^Haru_Skirt/, { stiffness: 0.7, dragForce: 0.32, gravityPower: 0.3, hitRadius: 0.024, groups: ['legs'] }],
  [/^Haru_Tail/, { stiffness: 0.85, dragForce: 0.34, gravityPower: 0.09, hitRadius: 0.024, groups: ['back', 'head'] }],
  [/^Haru_Ribbon/, { stiffness: 0.8, dragForce: 0.36, gravityPower: 0.08, hitRadius: 0.008, groups: ['torso'] }],
  [
    /^Haru_Lock/,
    { stiffness: 1.3, dragForce: 0.36, gravityPower: 0.04, hitRadius: 0.014, groups: ['head', 'collar'], cone: 0.5 },
  ],
  [/^Haru_Fringe/, { stiffness: 2.6, dragForce: 0.4, gravityPower: 0.02, hitRadius: 0.004, groups: ['head'] }],
]

export function tuneSprings(springs, groups) {
  for (const spring of springs) {
    const feel = FEEL.find(([name]) => name.test(spring.name))?.[1]
    if (!feel) continue
    const { groups: names, stiffness, cone, ...joint } = feel
    spring.colliderGroups = names.flatMap((name) => groups[name])
    for (const [i, entry] of spring.joints.entries()) {
      // Looser toward the tip, so motion travels down the strand instead of swinging it like a stick.
      Object.assign(entry, joint, { stiffness: stiffness * (1 - (0.45 * i) / spring.joints.length) })
      // Squeezed between jaw and shoulder a free chain folds in two and shows its inside.
      if (cone) entry.extensions = { [LIMIT]: { specVersion: '1.0-draft', limit: { cone: { angle: cone } } } }
    }
  }
}
