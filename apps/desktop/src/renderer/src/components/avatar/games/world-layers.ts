/** Everything a world card can be painted with, by name. */
import type { G } from './layer-kit'
import { BUILT_LAYERS } from './layers-built'
import { NATURE_LAYERS } from './layers-nature'

const LAYERS = { ...NATURE_LAYERS, ...BUILT_LAYERS }

export type LayerKind = keyof typeof LAYERS

/** The floor of the card starts here (share of its height, from the top). */
const HORIZON = 0.94

export function paintLayer(g: G, size: number, [kind, color, high = 0.4]: readonly [LayerKind, string, number?]): void {
  g.fillStyle = color
  g.strokeStyle = color
  // The sky things hang from the top.
  const hangs = kind === 'stars' || kind === 'clouds'
  LAYERS[kind](g, size, size * (hangs ? Math.max(0.5, high) : HORIZON), size * high, color)
}
