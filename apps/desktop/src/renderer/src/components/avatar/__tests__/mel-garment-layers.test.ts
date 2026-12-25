import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pierces, skinnedPositions, surfaceOf } from './vrm-in-node'
import { onStage, rehearsed } from './vrm-on-stage'

/**
 * Owner's complaint (2026-12-25): everything about the VRM models must be flawless. With her arms down the
 * blouse came out through the front of the cardigan, and her bow left its own tails when she moved her head.
 */
type Stage = Awaited<ReturnType<typeof onStage>>

/** Less than this and the ink line of the knit still covers it. */
const INK = 0.002

/** Blouse vertices beside the opening that came out through the knit, with no sleeve over them either. */
function blouseShowing(stage: Stage): number {
  const knit = stage.wearing(/^Haru_Cardigan$/).map(surfaceOf)
  const over = [...knit, ...stage.wearing(/^Haru_CardiganSleeve/).map(surfaceOf)]
  const blouse = skinnedPositions(stage.wearing(/^Haru_Blouse$/)[0])
  const chest = stage.at('chest')
  let showing = 0
  for (let i = 0; i < blouse.length; i += 3) {
    const at = new THREE.Vector3().fromArray(blouse, i)
    if (at.y < chest.y || Math.abs(at.x - chest.x) < 0.085) continue
    const middle = new THREE.Vector3(chest.x, at.y, chest.z)
    const inside = at.clone().lerp(middle, INK / at.distanceTo(middle))
    if (!pierces(middle, inside, knit)) continue
    // A raised arm folds the knit over the shoulder, so what is above the blouse hides it as well.
    const covers = [at.clone().lerp(middle, -0.6), at.clone().setY(at.y + 0.06)]
    if (!covers.some((cover) => pierces(at, cover, over))) showing++
  }
  return showing
}

/** From the knot of the bow to the nearest point of its tails. */
function knotToTails(stage: Stage): number {
  const box = new THREE.Box3()
  for (const mesh of stage.wearing(/^Haru_RibbonBow/)) box.union(new THREE.Box3().setFromArray(skinnedPositions(mesh)))
  const knot = box.getCenter(new THREE.Vector3())
  const tails = stage.wearing(/^Haru_RibbonTail/).flatMap((mesh) => [...skinnedPositions(mesh)])
  let near = Number.POSITIVE_INFINITY
  for (let i = 0; i < tails.length; i += 3) near = Math.min(near, knot.distanceTo(at.fromArray(tails, i)))
  return near
}
const at = new THREE.Vector3()

describe('camadas da roupa da Mel', () => {
  let restore = () => {}
  beforeAll(() => {
    restore = rehearsed()
  })
  afterAll(() => restore())

  it.each([
    ['wave', 60],
    ['stretch', 200],
  ])(
    'em %s a blusa fica dentro do cardigã e o laço não solta das pontas',
    { timeout: 40_000 },
    async (action, frames) => {
      const stage = await onStage('mel')
      let showing = 0
      const gaps: number[] = []
      stage.play(action, frames, (frame) => {
        if (frame % 8 > 0) return
        showing = Math.max(showing, blouseShowing(stage))
        gaps.push(knotToTails(stage))
      })
      expect(showing).toBe(0)
      expect(Math.max(...gaps)).toBeLessThan(0.02)
    },
  )
})
