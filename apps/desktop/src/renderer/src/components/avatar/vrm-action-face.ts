/** Eyelids and jaw of the emotes that eat, savour or pray: what the face presets alone cannot act. */
import type { VrmBodyAction } from '@mika/sdk/contracts'
import type { VrmActionClock } from './vrm-action-clock'
import { bell, hop, type Keyframes, sampleKeys, swell } from './vrm-keyframes'

interface ActedFace {
  /** 1 closes her eyes. */
  lids?: Keyframes
  /** Moments her mouth opens wide for a bite. */
  bites?: readonly number[]
  /** `[from, to]` she chews. */
  chews?: readonly (readonly [number, number])[]
}

const shut = (from: number, to: number, how = 1): Keyframes => [
  [from, 0],
  [from + 0.04, how],
  [to - 0.04, how],
  [to, 0],
]

const FACES: Partial<Record<VrmBodyAction, ActedFace>> = {
  coxinha: {
    bites: [0.35, 0.67],
    chews: [
      [0.4, 0.62],
      [0.72, 0.92],
    ],
  },
  pastel: { bites: [0.3, 0.48, 0.76], chews: [[0.8, 0.94]] },
  pamonha: {
    bites: [0.51, 0.73],
    chews: [
      [0.55, 0.69],
      [0.77, 0.94],
    ],
    lids: shut(0.78, 0.92, 0.9),
  },
  brigadeiro: {
    bites: [0.45, 0.76],
    chews: [
      [0.49, 0.6],
      [0.8, 0.94],
    ],
    lids: shut(0.49, 0.62, 0.95),
  },
  'cheese-bread': { bites: [0.7], chews: [[0.74, 0.94]] },
  'sugarcane-juice': { lids: shut(0.3, 0.48, 0.55), bites: [0.79] },
  chimarrao: { lids: shut(0.34, 0.56, 0.6) },
  cafezinho: { lids: shut(0.58, 0.8, 1), bites: [0.82] },
  pray: { lids: shut(0.18, 0.74) },
}

/** How long (progress) her mouth takes to open and close on a bite. */
const BITE = 0.09
const CHEWS_PER_SEC = 2.6

const biteAt = (progress: number, at: number): number => bell((progress - at) / BITE + 0.5) * 0.7

/** `null` for the actions whose face is only an expression. */
export function actionFace(action: VrmActionClock): { lids: number; mouth: number } | null {
  const face = action.remaining > 0 ? FACES[action.name as VrmBodyAction] : undefined
  if (!face) return null
  const { progress, elapsed } = action
  let mouth = 0
  for (const at of face.bites ?? []) mouth = Math.max(mouth, biteAt(progress, at))
  for (const [from, to] of face.chews ?? []) {
    const eating = swell(progress, from, 0.02) * (1 - swell(progress, to - 0.02, 0.02))
    mouth = Math.max(mouth, hop(elapsed * Math.PI * CHEWS_PER_SEC) * 0.3 * eating)
  }
  return { lids: face.lids ? sampleKeys(face.lids, progress) : 0, mouth }
}
