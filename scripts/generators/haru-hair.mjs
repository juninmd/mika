/** Cabelo da Mika Mel: penteado preso a partir das mechas VRoid; o rabo fica em haru-tails.mjs. */

import { smooth } from './haru-warp.mjs'

const STYLE = { eyes: 1.47, longest: 1.03, brow: 1.452, jaw: 1.272, nape: 1.39, center: -0.034, hugRadius: 0.118 }
// The single strand between the two halves of the fringe: where it hangs once styled, and how much wider it gets.
const STRAND = { x: [-0.037, -0.024], z: 0.07, top: 1.526, full: 1.49, tip: 1.464, widen: 4 }

/** At 6 mm it was thinner than the two ink lines around it, and read as a dark scratch on her forehead. */
export function broadenStrand([x, y, z]) {
  if (y > STRAND.top || z < STRAND.z || x < STRAND.x[0] || x > STRAND.x[1]) return [x, y, z]
  const middle = -0.0312 + 0.005 * (1 - smooth(y, STRAND.tip, 1.5))
  const wide = 1 + (STRAND.widen - 1) * (1 - smooth(y, STRAND.full, STRAND.top))
  return [middle + (x - middle) * wide, y, z]
}

/**
 * Penteado da Haru Live2D a partir das mechas longas VRoid, sem cortar triângulos (as pontas
 * afiladas continuam sendo o fim de cada mecha): franja até a sobrancelha, mechas laterais até
 * abaixo do queixo na frente das orelhas, e a nuca presa rente ao crânio, puxada para o rabo baixo.
 */
export function haruStylePoint([x, y, z]) {
  if (y >= STYLE.eyes) return [x, y, z]
  const depth = (STYLE.eyes - y) / (STYLE.eyes - STYLE.longest)
  const around = Math.abs(Math.atan2(x, z - STYLE.center))
  const front = 1 - smooth(around, 0.85, 1.35)
  const fringe = 1 - smooth(Math.abs(x), 0.04, 0.075)
  const end = (STYLE.brow * fringe + STYLE.jaw * (1 - fringe)) * front + STYLE.nape * (1 - front)
  const ny = STYLE.eyes - depth * (STYLE.eyes - end)
  // Mechas que caíam nos ombros encostam no crânio e no rosto; sem isso abriam em asa na mandíbula.
  const radius = Math.hypot(x, z - STYLE.center)
  const pull = smooth(depth, 0.06, 0.6)
  const hug = 1 + (Math.min(1, STYLE.hugRadius / Math.max(radius, 1e-6)) - 1) * pull
  // Presa: a nuca converge para o rabo de cavalo baixo.
  const gather = (1 - front) * smooth(depth, 0.3, 1) * 0.4
  const cx = x * hug * (1 - gather)
  const cz = STYLE.center + (z - STYLE.center) * hug
  // Mechas laterais encostam no rosto em vez de abrir como leque.
  const lock = front * (1 - fringe) * smooth(depth, 0, 0.8)
  // Past the collar they come forward and lie on the cardigan; straight down, their tips sank into the knit.
  const drape = 0.062 * smooth(depth, 0.6, 1)
  return [cx * (1 - lock * 0.06), ny, cz + lock * (0.004 + drape)]
}
