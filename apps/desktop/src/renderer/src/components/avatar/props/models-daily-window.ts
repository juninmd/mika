/** Cleaning a window: the spray, the glass and the cloth. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { bell } from '../vrm-keyframes'
import { named, rod, softBox } from './models-daily-kit'
import { box, cylinder, glow, group, part, stretch, toon } from './prop-kit'
import type { PropClock } from './prop-types'

/** Trigger bottle; it sprays out along the fingers (+X in the left hand). */
export const SPRAY_TIP = [0.06, 0.075, 0] as const
export const SPRAYS = [0.31, 0.37] as const
export function buildSprayBottle(): THREE.Group {
  const nozzle = softBox(0.085, 0.026, 0.024, 0.008, FX.white, [0.012, 0.075, 0])
  return group(
    part(cylinder(0.018, 0.034, 0.05, 26), toon(FX.water, 0.85), [0, -0.005, 0]),
    part(cylinder(0.034, 0.036, 0.085, 26), toon(FX.water, 0.85), [0, -0.072, 0]),
    part(cylinder(0.0145, 0.0145, 0.04, 20), toon(FX.white), [0, 0.04, 0]),
    nozzle,
    part(cylinder(0.007, 0.007, 0.012, 14), toon(FX.rose), [0.058, 0.075, 0], [0, 0, Math.PI / 2]),
    named('trigger', rod([0.022, 0.066, 0], [0.034, 0.02, 0], 0.0055, FX.rose)),
  )
}
export function pullTrigger(root: THREE.Object3D, { progress }: PropClock): void {
  const trigger = root.getObjectByName('trigger')
  if (trigger)
    trigger.rotation.z = 0.24 - 0.35 * SPRAYS.reduce((sum, at) => sum + bell((progress - at + 0.025) / 0.05), 0)
}

const PANE = { width: 0.86, height: 0.8, y: 1.38, z: 0.47 } as const
/** Suds on the glass: where, how big, and when the cloth passes. */
const SUDS: readonly (readonly [number, number, number, number])[] = [
  [-0.24, 0.12, 0.05, 0.46],
  [-0.17, 0.06, 0.04, 0.49],
  [-0.2, 0.19, 0.035, 0.47],
  [-0.13, -0.1, 0.04, 0.53],
  [-0.06, -0.19, 0.045, 0.57],
  [0.01, -0.23, 0.035, 0.58],
  [-0.3, 0.04, 0.03, 0.64],
  [-0.27, 0.2, 0.03, 0.66],
  [-0.02, -0.14, 0.028, 0.75],
]
/** A window between her and the viewer. */
export function buildWindow(): THREE.Group {
  const { width, height, y, z } = PANE
  const side = (x: number) => softBox(0.04, height + 0.04, 0.035, 0.01, FX.white, [x, 0, 0])
  const shine = [-0.2, -0.13].map((x, i) =>
    part(box(0.035 - i * 0.018, 0.95, 0.001), glow(FX.waterLight, 0.13), [x + 0.38, 0, 0.004], [0, 0, -0.62]),
  )
  const suds = SUDS.map(([x, top, radius]) =>
    named('suds', part(new THREE.CircleGeometry(radius, 20), toon(FX.snow, 0.82), [x, top, 0.006])),
  )
  const pane = group(
    part(new THREE.PlaneGeometry(width, height), toon(FX.sky, 0.1)),
    side(-width / 2),
    side(width / 2),
    softBox(width, 0.04, 0.035, 0.01, FX.white, [0, height / 2, 0]),
    softBox(width + 0.12, 0.045, 0.07, 0.012, FX.white, [0, -height / 2, 0.01]),
    ...shine,
    ...suds,
  )
  pane.position.set(0, y, z)
  return group(pane)
}
/** Foam appears where she sprays and goes where she wipes. */
export function wipeWindow(root: THREE.Object3D, { progress }: PropClock): void {
  const suds = root.children[0].children.filter(({ name }) => name === 'suds')
  suds.forEach((spot, i) => {
    const wiped = SUDS[i][3]
    const there =
      stretch(progress, SPRAYS[0] + i * 0.008, SPRAYS[0] + 0.03 + i * 0.008) *
      (1 - stretch(progress, wiped, wiped + 0.04))
    spot.scale.setScalar(Math.max(0.001, there))
  })
}

export function buildCloth(): THREE.Group {
  return group(
    softBox(0.12, 0.13, 0.012, 0.005, FX.lemon, [0, 0.03, 0.022]),
    softBox(0.1, 0.02, 0.0135, 0.005, FX.orange, [0, -0.012, 0.022]),
  )
}
