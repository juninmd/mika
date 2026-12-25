import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lapOf, lookById } from '../vrm-look'
import { onStage, rehearsed, type Skin } from './vrm-on-stage'

/**
 * While a coding agent works, she sits in the same gaming chair and types at a desk. The desk is measured
 * on the body and clothes: with fixed numbers a hand typed beside the laptop and full skirts went through the board.
 */
const ARRIVED = 330
const TYPING = 240
const LEFT = 330

const turn = new THREE.Quaternion()
type Stage = Awaited<ReturnType<typeof onStage>>
const HANDS = ['leftHand', 'rightHand'] as const
const KNUCKLES = ['leftMiddleProximal', 'rightMiddleProximal'] as const

/** The point as the desk sees it: origin on the surface at the keyboard's centre, y up. */
function fromKeys(point: THREE.Vector3, desk: THREE.Object3D): THREE.Vector3 {
  const top = desk.getObjectByName('CodingDesk_Top')
  if (!top) throw new Error('desk without a top')
  return top.worldToLocal(point.clone())
}

/** Hand joints inside the board (92 x 42 cm, 3 cm thick) this frame. */
function insideBoard(stage: Stage): number {
  const desk = stage.deskOnScreen()
  if (!desk) return 0
  return [...HANDS, ...KNUCKLES].filter((bone) => {
    const { x, y, z } = fromKeys(stage.at(bone), desk)
    return Math.abs(x) < 0.46 && z > -0.135 && z < 0.285 && y > -0.04 && y < 0.01
  }).length
}

describe('mesa de programação', () => {
  let restore = () => {}
  beforeAll(() => {
    restore = rehearsed()
  })
  afterAll(() => restore())

  it.each<Skin>(['original', 'suave', 'haikara', 'mel', 'maid'])(
    '%s: senta na cadeira gamer, digita no notebook e guarda tudo ao terminar',
    { timeout: 40_000 },
    async (skin) => {
      const stage = await onStage(skin)
      expect(stage.deskOnScreen()).toBeUndefined()
      let through = 0
      stage.code('working', ARRIVED, () => {
        through += insideBoard(stage)
      })
      const desk = stage.deskOnScreen()
      if (!desk) throw new Error('no desk')
      expect(stage.chairOnScreen()).toBeDefined()

      const reach = { side: 0, depth: 0, lowest: 1, highest: 0 }
      stage.code('working', TYPING, () => {
        through += insideBoard(stage)
        for (const bone of KNUCKLES) {
          const { x, y, z } = fromKeys(stage.at(bone), desk)
          reach.side = Math.max(reach.side, Math.abs(x))
          reach.depth = Math.max(reach.depth, Math.abs(z))
          reach.lowest = Math.min(reach.lowest, y)
          reach.highest = Math.max(reach.highest, y)
        }
      })
      // The laptop is 34 cm wide and its keys 10 cm deep: the knuckles stay just behind and over them.
      expect(reach.side).toBeLessThan(0.15)
      expect(reach.depth).toBeLessThan(0.08)
      expect(reach.lowest).toBeGreaterThan(0.02)
      expect(reach.highest).toBeLessThan(0.1)

      const lap = Math.max(...(lapOf(lookById(skin), `${skin === 'mel' ? 'mika-mel' : skin}.vrm`) ?? [0.066]))
      const board = (desk.getObjectByName('CodingDesk_Top')?.position.y ?? 0) - 0.03
      expect(board).toBeGreaterThan(stage.at('leftUpperLeg').y + lap)
      // Her face shows over the open screen.
      const lid = new THREE.Box3().setFromObject(desk.getObjectByName('CodingDesk_Lid') as THREE.Object3D)
      expect(stage.at('head').y).toBeGreaterThan(lid.max.y)

      stage.code('off', LEFT, () => {
        through += insideBoard(stage)
      })
      expect(through).toBe(0)
      expect(stage.deskOnScreen()).toBeUndefined()
      expect(stage.chairOnScreen()).toBeUndefined()
    },
  )

  it('para de digitar e olha para o dono enquanto o agente espera uma permissão', { timeout: 40_000 }, async () => {
    const stage = await onStage('original')
    const head = stage.vrm.humanoid.getNormalizedBoneNode('head')
    const facing = () => new THREE.Vector3(0, 0, 1).applyQuaternion(head?.getWorldQuaternion(turn) ?? turn).y
    const watch = (state: 'working' | 'waiting') => {
      const seen = { travel: 0, lowest: 1 }
      let last = stage.at('leftHand')
      stage.code(state, TYPING, () => {
        const at = stage.at('leftHand')
        seen.travel += at.distanceTo(last)
        seen.lowest = Math.min(seen.lowest, facing())
        last = at
      })
      return seen
    }
    stage.code('working', ARRIVED, () => {})
    const working = watch('working')
    stage.code('waiting', 60, () => {})
    const waiting = watch('waiting')
    expect(waiting.travel).toBeLessThan(working.travel * 0.4)
    expect(waiting.lowest).toBeGreaterThan(working.lowest + 0.1)
  })

  it('acompanha a tela sem digitar enquanto o agente lê ou pensa', { timeout: 40_000 }, async () => {
    const stage = await onStage('original')
    const head = stage.vrm.humanoid.getNormalizedBoneNode('head')
    const watch = (state: 'working' | 'studying') => {
      const seen = { travel: 0, highest: -1 }
      let last = stage.at('leftHand')
      stage.code(state, TYPING * 2, () => {
        const at = stage.at('leftHand')
        seen.travel += at.distanceTo(last)
        const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(head?.getWorldQuaternion(turn) ?? turn)
        seen.highest = Math.max(seen.highest, facing.y)
        last = at
      })
      return seen
    }
    stage.code('working', ARRIVED, () => {})
    const working = watch('working')
    stage.code('studying', 60, () => {})
    const studying = watch('studying')
    expect(studying.travel).toBeLessThan(working.travel * 0.5)
    // Typing has pauses to look up at the owner; studying has none.
    expect(studying.highest).toBeLessThan(working.highest - 0.05)
  })
})
