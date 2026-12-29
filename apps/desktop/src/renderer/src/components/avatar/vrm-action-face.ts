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
  // Dozes until it rings, and squints until it is quiet.
  'alarm-clock': {
    lids: [
      [0.08, 0],
      [0.12, 1],
      [0.27, 1],
      [0.29, 0.1],
      [0.36, 0.45],
      [0.55, 0.45],
      [0.62, 1],
      [0.76, 1],
      [0.82, 0],
    ],
    bites: [0.7],
  },
  shower: { lids: shut(0.26, 0.82) },
  'feel-cold': { lids: shut(0.52, 0.72, 0.8) },
  'feel-hot': { lids: shut(0.62, 0.92), bites: [0.6] },
  'wake-up': {
    lids: [
      [0.06, 0],
      [0.12, 1],
      [0.37, 1],
      [0.41, 0.45],
      [0.44, 1],
      [0.54, 1],
      [0.57, 0.1],
      [0.62, 1],
      [0.76, 1],
      [0.82, 0],
    ],
    bites: [0.66],
  },
  nap: {
    lids: [
      [0.16, 0],
      [0.26, 0.6],
      [0.3, 0.45],
      [0.38, 1],
      [0.44, 1],
      [0.46, 0],
      [0.54, 0],
      [0.62, 0.8],
      [0.66, 1],
      [0.84, 1],
      [0.88, 0],
    ],
  },
  bedtime: {
    lids: [
      [0.16, 0],
      [0.21, 1],
      [0.32, 1],
      [0.36, 0.5],
      [0.42, 0.55],
      [0.48, 1],
      [0.9, 1],
      [0.97, 0],
    ],
    bites: [0.24, 0.28],
  },
  'water-glass': { lids: shut(0.55, 0.7, 0.9), bites: [0.76] },
  'open-fridge': { bites: [0.64] },
  'brush-teeth': { lids: shut(0.3, 0.66, 0.35) },
  lipstick: { lids: shut(0.3, 0.6, 0.3) },
  perfume: { lids: shut(0.56, 0.84) },
  toaster: { bites: [0.67], chews: [[0.71, 0.94]] },
  'order-delivery': { lids: shut(0.68, 0.86) },
  'tummy-ache': {
    lids: [
      [0.24, 0],
      [0.31, 0.75],
      [0.4, 0.75],
      [0.46, 0.25],
      [0.53, 0.85],
      [0.62, 0.85],
      [0.7, 0],
    ],
  },
  sneeze: {
    lids: [
      [0.24, 0],
      [0.38, 0.6],
      [0.44, 0.7],
      [0.48, 1],
      [0.58, 1],
      [0.68, 0.35],
      [0.8, 0],
    ],
    bites: [0.43],
  },
  'drink-water': { lids: shut(0.4, 0.58, 0.9), bites: [0.68] },
  'pet-cat': { lids: shut(0.66, 0.9) },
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
