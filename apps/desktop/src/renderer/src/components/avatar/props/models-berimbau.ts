/** The capoeira bow and the stick that strikes it. */
import * as THREE from 'three'
import { FX } from '../../../lib/fx-palette'
import { clothOf } from './models-brazil-life'
import { cylinder, group, part, toon, turnedSmooth } from './prop-kit'
import type { PropClock } from './prop-types'

const BOW = { low: -0.3, high: 0.72, bend: 0.13 }
/** Berimbau: a bent stick, a steel string, and the gourd that gives it a voice. The string faces her right hand. */
export function buildBerimbau(): THREE.Group {
  const { low, high, bend } = BOW
  const wood = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, low, 0),
    new THREE.Vector3(bend * 2, (low + high) / 2, 0),
    new THREE.Vector3(0, high, 0),
  )
  const gourd = turnedSmooth([
    [0.0001, -0.052],
    [0.045, -0.044],
    [0.064, -0.006],
    [0.05, 0.034],
    [0.034, 0.046],
  ])
  const string = part(cylinder(0.0013, 0.0013, high - low - 0.02, 6), toon(FX.steel), [0.004, (low + high) / 2, 0])
  string.name = 'string'
  const instrument = group(
    part(new THREE.TubeGeometry(wood, 48, 0.0078, 12), toon(FX.wood)),
    string,
    // The open side of the gourd rests against her.
    part(gourd, toon(FX.orange), [0.118, -0.085, 0.004], [0, 0, -Math.PI / 2]),
    part(new THREE.TorusGeometry(0.0645, 0.004, 8, 36), toon(FX.leaf), [0.112, -0.085, 0.004], [0, Math.PI / 2, 0]),
    part(new THREE.TorusGeometry(0.058, 0.003, 8, 36), toon(FX.lemon), [0.128, -0.085, 0.004], [0, Math.PI / 2, 0]),
  )
  instrument.position.x = -bend
  return group(instrument)
}
/** Strokes per second, shared by the hand (`emote-brazil-life.ts`), the string and the sound. */
export const BERIMBAU_BEAT = 3
export function ringString(root: THREE.Object3D, { time }: PropClock): void {
  const ringing = Math.exp(-((time * BERIMBAU_BEAT) % 1) * 4)
  const string = root.getObjectByName('string')
  if (string) string.position.x = 0.004 + Math.sin(time * 190) * 0.0035 * ringing
}

/** The thin stick that strikes the string, and the caxixi that rattles with it. */
export function buildBaqueta(): THREE.Group {
  const basket = turnedSmooth([
    [0.027, -0.06],
    [0.028, -0.034],
    [0.02, -0.008],
    [0.004, 0.01],
  ])
  return group(
    part(cylinder(0.0032, 0.0042, 0.26, 10), toon(FX.crust), [0, 0.075, 0]),
    part(basket, clothOf(FX.seed), [0, -0.022, 0.018]),
    part(cylinder(0.0275, 0.0275, 0.004, 24), toon(FX.leaf), [0, -0.083, 0.018]),
  )
}
