import * as THREE from 'three'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { buildRope, JUMP, turnRope } from '../props/models-daily-body'
import { PropRig } from '../props/prop-rig'
import { onStage, rehearsed } from './vrm-on-stage'

let restore = () => {}
beforeEach(() => {
  restore = rehearsed()
})
afterEach(() => restore())

/** The rope sweeps a quarter of a metre per frame: looks between frames too. */
const SLICES = 4

/** Heights of the rope over the ground this shoe covers. */
function ropeAt(rope: THREE.Mesh, toes: THREE.Vector3, heel: THREE.Vector3): number[] {
  const vertices = rope.geometry.getAttribute('position')
  return Array.from({ length: Math.floor(vertices.count / 5) }, (_, i) =>
    rope.localToWorld(new THREE.Vector3().fromBufferAttribute(vertices, i * 5)),
  )
    .filter(({ x, y, z }) => Math.abs(x - toes.x) < 0.04 && y < 0.6 && z > heel.z - 0.03 && z < toes.z + 0.05)
    .map(({ y }) => y)
}

// Rope and jump run on different clocks (a spring lifts the body): out of step, it cuts through her ankles.
it('pular corda: a corda passa por baixo dos dois pés, sem cortar os tornozelos', async () => {
  const stage = await onStage('original')
  const rig = PropRig.from(stage.vrm)
  const held = buildRope()
  const rope = held.children[0] as THREE.Mesh
  const standing = stage.at('leftToes').y
  const frames = Math.round(JUMP.seconds * 60)
  const cuts: string[] = []
  const passes: number[] = []
  const watch = (progress: number, side: 'left' | 'right') => {
    const [toes, heel] = [stage.at(`${side}Toes`), stage.at(`${side}Foot`)]
    const heights = ropeAt(rope, toes, heel)
    if (!heights.length) return
    const over = Math.max(...heights) - (toes.y - standing)
    if (over > 0.01) cuts.push(`${progress.toFixed(3)}: corda ${over.toFixed(3)} m acima da sola`)
    else if (progress - (passes.at(-1) ?? 0) > 0.03) passes.push(progress)
  }
  stage.play('jump-rope', frames, (frame) => {
    rig?.place(held, 'right', 'across')
    for (let slice = 0; slice < SLICES; slice++) {
      const progress = (frame + slice / SLICES) / frames
      if (JUMP.going(progress) === 0) continue
      turnRope(held, { progress, time: frame / 60, span: rig?.span })
      held.updateMatrixWorld(true)
      watch(progress, 'left')
      watch(progress, 'right')
    }
  })
  expect(cuts).toEqual([])
  expect(passes).toHaveLength(5)
}, 30_000)
