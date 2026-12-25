import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pierces, skinnedPositions, surfaceOf } from './vrm-in-node'
import { onStage, rehearsed } from './vrm-on-stage'

/** Part of the bow on her belt was inside it, so one loop had no top and looked cut. Leaning forward folded the belt over it. */
type Stage = Awaited<ReturnType<typeof onStage>>

/** Share of a loop of the bow that the belt hides from someone in front of her. */
function hidden(stage: Stage, loop: RegExp): number {
  const belt = stage.wearing(/^Outfit_Haikara_(Belt|Obi)$/).map(surfaceOf)
  const points = skinnedPositions(stage.wearing(loop)[0])
  let covered = 0
  for (let i = 0; i < points.length; i += 3) {
    const at = new THREE.Vector3().fromArray(points, i)
    if (pierces(at, at.clone().setZ(at.z + 0.05), belt)) covered++
  }
  return covered / (points.length / 3)
}

describe('laço do obi da Haikara', () => {
  let restore = () => {}
  beforeAll(() => {
    restore = rehearsed()
  })
  afterAll(() => restore())

  it.each(['idle:none', 'wave', 'stretch', 'sigh', 'bow', 'sitting'])(
    'em %s as duas alças ficam por cima da faixa',
    { timeout: 40_000 },
    async (action) => {
      const stage = await onStage('haikara')
      const worst = { Left: 0, Right: 0 }
      stage.play(action, 200, (frame) => {
        if (frame % 15 > 0) return
        for (const side of ['Left', 'Right'] as const)
          worst[side] = Math.max(worst[side], hidden(stage, new RegExp(`^Outfit_Haikara_WaistLoop${side}$`)))
      })
      expect(worst.Left).toBeLessThan(0.02)
      expect(worst.Right).toBeLessThan(0.02)
    },
  )
})
