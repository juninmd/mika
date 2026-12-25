import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { onStage, rehearsed, type Skin } from './vrm-on-stage'

/**
 * Owner's request (2026-12-25): when she sits, a gaming chair must appear so that it looks real. She used to
 * sit on nothing, straight down over her own heels. Real skins, pose, clips and physics run here.
 */
const FRAMES = 660
/** Between landing and getting up. */
const SEATED = [180, 330] as const

type Stage = Awaited<ReturnType<typeof onStage>>

/** Distance down from the thigh to the first thing below it: the cushion. */
function cushionGap(stage: Stage, chair: THREE.Object3D): number {
  const thigh = stage.at('leftUpperLeg').lerp(stage.at('leftLowerLeg'), 0.25)
  const [cushion] = new THREE.Raycaster(thigh, new THREE.Vector3(0, -1, 0)).intersectObject(chair)
  return cushion?.distance ?? Number.POSITIVE_INFINITY
}

/** Whether this point of the hair is behind the face of the backrest. */
function throughBack(tip: THREE.Vector3, chair: THREE.Object3D): boolean {
  const from = tip.clone().setZ(tip.z + 0.5)
  const [pad] = new THREE.Raycaster(from, new THREE.Vector3(0, 0, -1)).intersectObject(chair)
  return pad !== undefined && pad.point.z > tip.z
}

async function sit(skin: Skin) {
  const stage = await onStage(skin)
  const head = stage.vrm.humanoid.getRawBoneNode('head')
  const hair = [...(stage.vrm.springBoneManager?.joints ?? [])].flatMap(({ child }) =>
    child && head?.getObjectById(child.id) ? [child] : [],
  )
  const feet = { start: stage.at('leftFoot'), slid: 0, lifted: 0 }
  expect(hair.length).toBeGreaterThan(0)
  const seen = { before: stage.chairOnScreen() !== undefined, after: true }
  const seat = { gap: [] as number[], hidden: 0, throughBack: 0 }
  stage.play('sitting', FRAMES, (frame) => {
    const chair = stage.chairOnScreen()
    if (frame === 0) feet.start = stage.at('leftFoot')
    if (frame === FRAMES - 1) seen.after = chair !== undefined
    if (frame < SEATED[0] || frame > SEATED[1] || frame % 15 > 0) return
    if (!chair) {
      seat.hidden++
      return
    }
    seat.gap.push(cushionGap(stage, chair))
    seat.throughBack += hair.filter((tip) => throughBack(tip.getWorldPosition(new THREE.Vector3()), chair)).length
    const foot = stage.at('leftFoot')
    feet.slid = Math.max(feet.slid, foot.z - feet.start.z)
    feet.lifted = Math.max(feet.lifted, foot.y - feet.start.y)
  })
  return { seen, seat, feet }
}

describe('cadeira gamer ao sentar', () => {
  let restore = () => {}
  beforeAll(() => {
    restore = rehearsed()
  })
  afterAll(() => restore())

  it.each<Skin>(['original', 'suave', 'haikara', 'mel', 'maid'])(
    '%s: a cadeira chega, segura o corpo e vai embora quando ela levanta',
    { timeout: 40_000 },
    async (skin) => {
      const { seen, seat, feet } = await sit(skin)
      expect(seen).toEqual({ before: false, after: false })
      expect(seat.hidden).toBe(0)
      // The thigh is ~8 cm thick below its bone: farther she floats, nearer she sinks into the foam.
      expect(Math.min(...seat.gap)).toBeGreaterThan(0.05)
      expect(Math.max(...seat.gap)).toBeLessThan(0.13)
      expect(seat.throughBack).toBe(0)
      // The hips go back to the chair; the feet stay where she stood instead of sliding forward.
      expect(feet.slid).toBeLessThan(0.1)
      expect(feet.lifted).toBeLessThan(0.02)
    },
  )
})
