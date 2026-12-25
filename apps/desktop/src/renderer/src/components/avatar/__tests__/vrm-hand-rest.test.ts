import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cornersAlong, type Surface, surfaceOf } from './vrm-in-node'
import { onStage, rehearsed, type Skin } from './vrm-on-stage'

/**
 * Owner's complaint (2026-12-25): the physics and animations of the VRM models must be flawless. The gestures
 * are shared by every skin, and beside a skirt wider than the one they were drawn for the hands sank up to
 * 15 cm into the cloth.
 */
const SKIRT: Record<Skin, RegExp> = {
  original: /PleatedSkirt/,
  suave: /PleatedSkirt/,
  haikara: /Hakama/,
  mel: /^Haru_Skirt$/,
  maid: /^Outfit_Maid_(Skirt|Apron)$/,
}
const FINGERS = ['Hand', 'MiddleProximal', 'LittleProximal', 'IndexDistal', 'MiddleDistal', 'ThumbDistal'] as const

/** No skirt is wider than this. */
const REACH = 1

/** How far the outside of the cloth is from the axis of the body, on the way to a point beside it. */
function clothToward(cloth: Surface[], axis: THREE.Vector3, point: THREE.Vector3): number {
  const [a, b, c, hit] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const ray = new THREE.Ray(axis, point.clone().sub(axis).normalize())
  let outside = 0
  const beyond = ray.at(REACH, new THREE.Vector3())
  for (const surface of cloth) {
    const { p } = surface
    const corners = cornersAlong(surface, axis, beyond)
    for (let t = 0; t < corners.length; t += 3) {
      const [i, j, k] = [corners[t], corners[t + 1], corners[t + 2]]
      if (ray.intersectTriangle(a.fromArray(p, i), b.fromArray(p, j), c.fromArray(p, k), false, hit))
        outside = Math.max(outside, hit.distanceTo(axis))
    }
  }
  return outside
}

type Stage = Awaited<ReturnType<typeof onStage>>

function deepestFinger(stage: Stage, skirt: RegExp): number {
  const cloth = stage.wearing(skirt).map(surfaceOf)
  const hips = stage.at('hips')
  const depths = (['left', 'right'] as const).flatMap((side) =>
    FINGERS.map((finger) => {
      const point = stage.at(`${side}${finger}`)
      const axis = hips.clone().setY(point.y)
      return clothToward(cloth, axis, point) - axis.distanceTo(point)
    }),
  )
  return Math.max(...depths)
}

describe('mãos e roupa', () => {
  let restore = () => {}
  beforeAll(() => {
    restore = rehearsed()
  })
  afterAll(() => restore())

  it.each<[Skin, string, number]>([
    ['mel', 'sigh', 190],
    ['maid', 'yawn', 290],
    ['original', 'disco', 340],
    ['haikara', 'smug', 240],
    // The arm drops back at the end of the gesture: the push has to be there when the hand arrives.
    ['haikara', 'wave', 180],
  ])('%s: em %s nenhum dedo entra na saia nem a mão dá tranco', { timeout: 40_000 }, async (skin, action, frames) => {
    const stage = await onStage(skin)
    let deepest = 0
    let jolt = 0
    let [last, speed] = [new THREE.Vector3(), new THREE.Vector3()]
    stage.play(action, frames, (frame) => {
      if (frame % 6 === 0) deepest = Math.max(deepest, deepestFinger(stage, SKIRT[skin]))
      const hand = stage.at('leftHand')
      const now = hand.clone().sub(last).multiplyScalar(60)
      if (frame > 1) jolt = Math.max(jolt, now.distanceTo(speed) * 60)
      last = hand
      speed = now
    })
    // A bone runs through the middle of the finger: up to 1 cm it still lies on the cloth.
    expect(deepest).toBeLessThan(0.012)
    // Faster than any arm: this is what a one-frame snap reads as (m/s²).
    expect(jolt).toBeLessThan(90)
  })
})
