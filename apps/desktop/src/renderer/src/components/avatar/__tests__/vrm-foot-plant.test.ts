import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ARM_REST } from '../vrm-body-rig'
import { FootPlant } from '../vrm-foot-plant'
import { closeKnees } from '../vrm-pose'
import { onStage, rehearsed } from './vrm-on-stage'

const FRAME = 1 / 60
const REST = { x: 0, y: 0, z: 0, turn: 0 }

function legs() {
  const scene = new THREE.Object3D()
  const bones: Record<string, THREE.Object3D> = {}
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number) => {
    const node = new THREE.Object3D()
    node.position.set(x, y, 0)
    parent.add(node)
    bones[name] = node
    return node
  }
  const hips = bone('hips', scene, 0, 0.9)
  for (const [side, x] of [
    ['left', 0.08],
    ['right', -0.08],
  ] as const) {
    bone(`${side}Foot`, bone(`${side}LowerLeg`, bone(`${side}UpperLeg`, hips, x, -0.05), 0, -0.4), 0, -0.4)
  }
  const vrm = { scene, humanoid: { getNormalizedBoneNode: (name: string) => bones[name] ?? null } } as unknown as VRM
  const feet = new FootPlant()
  feet.attach(vrm)
  const reset = () => {
    for (const node of Object.values(bones)) node.quaternion.identity()
    // A soft knee, as in any standing pose: a straight leg has no room to give.
    for (const side of ['left', 'right']) {
      bones[`${side}UpperLeg`].rotation.x = -0.15
      bones[`${side}LowerLeg`].rotation.x = 0.3
    }
  }
  const at = (name: string) => bones[name].getWorldPosition(new THREE.Vector3())
  return { scene, bones, feet, reset, at }
}

describe('pés no chão', () => {
  it('o quadril balança, gira e desce e o pé apoiado não escorrega', () => {
    const { scene, feet, reset, at } = legs()
    let start: THREE.Vector3 | undefined
    for (let i = 0; i < 240; i++) {
      reset()
      const t = i * FRAME
      scene.position.set(Math.sin(t * 2) * 0.02, -0.04 + Math.sin(t * 3) * 0.02, 0)
      scene.rotation.y = Math.sin(t) * 0.08
      feet.apply(scene, REST, 0, FRAME)
      start ??= at('leftFoot')
      expect(at('leftFoot').distanceTo(start)).toBeLessThan(2e-3)
    }
  })

  it('quando a pose muda a base ela dá um passo: um pé de cada vez, erguido do chão', () => {
    const { bones, scene, feet, reset, at } = legs()
    reset()
    feet.apply(scene, REST, 0, FRAME)
    const before = { left: at('leftFoot'), right: at('rightFoot') }
    let raised = 0
    for (let i = 0; i < 90; i++) {
      reset()
      bones.leftUpperLeg.rotation.z = 0.12
      bones.rightUpperLeg.rotation.z = -0.12
      feet.apply(scene, REST, 0, FRAME)
      const up = [at('leftFoot').y - before.left.y > 0.009, at('rightFoot').y - before.right.y > 0.009]
      expect(up[0] && up[1]).toBe(false)
      if (up[0] || up[1]) raised++
    }
    expect(raised).toBeGreaterThan(10)
    expect(at('leftFoot').x - before.left.x).toBeGreaterThan(0.06)
    expect(before.right.x - at('rightFoot').x).toBeGreaterThan(0.06)
  })

  // Sentar soltava os pés num quadro só: eles saltavam 23 cm.
  it('sentar leva os pés para a frente aos poucos e os deixa no chão', () => {
    const { bones, scene, feet, reset, at } = legs()
    let previous: THREE.Vector3 | undefined
    let start = 0
    for (let i = 0; i < 180; i++) {
      reset()
      const seated = Math.min(1, i / 60)
      scene.position.y = -0.4 * seated
      for (const side of ['left', 'right']) {
        bones[`${side}UpperLeg`].rotation.x = -0.15 - 1.3 * seated
        bones[`${side}LowerLeg`].rotation.x = 0.3 + 1.1 * seated
      }
      feet.apply(scene, REST, 0, FRAME)
      const now = at('leftFoot')
      if (previous) expect(now.distanceTo(previous)).toBeLessThan(0.06)
      else start = now.y
      previous = now
    }
    expect(previous?.z ?? 0).toBeGreaterThan(0.25)
    expect(Math.abs((previous?.y ?? 0) - start)).toBeLessThan(0.02)
  })

  it('sentada ela junta os joelhos; de pé a base do clipe fica como está', () => {
    const { bones, scene, reset, at } = legs()
    const humanoid = { getNormalizedBoneNode: (name: string) => bones[name] ?? null } as unknown as VRM['humanoid']
    const kneeGap = (hipsY: number) => {
      reset()
      bones.leftUpperLeg.rotation.z = 0.2
      bones.rightUpperLeg.rotation.z = -0.2
      const legX = { leftUpperLegX: -1.45, rightUpperLegX: -1.45, leftLowerLegX: 1.5, rightLowerLegX: 1.5 }
      closeKnees(humanoid, { ...ARM_REST, ...legX, hipsY })
      scene.updateMatrixWorld(true)
      return at('leftLowerLeg').x - at('rightLowerLeg').x
    }
    expect(kneeGap(0)).toBeGreaterThan(0.3)
    expect(kneeGap(-0.42)).toBeLessThan(0.17)
  })
})

// Owner's complaint (2026-12-25): the animations must be flawless. Every change of stance dragged the toes along
// the floor, because the foot travelled as soon as it began to rise.
describe('passos dos gestos', () => {
  let restore = () => {}
  beforeAll(() => {
    restore = rehearsed()
  })
  afterAll(() => restore())

  it.each([
    ['peace', 180],
    ['presenting', 290],
    ['surprised', 180],
    // These two take her off her spot (the quadrilha up to its pirouette): the floor stays, the feet step over it.
    ['quadrilha', 250],
    ['bonfire-dance', 450],
  ])('em %s os dedos do pé não arrastam no chão', { timeout: 30_000 }, async (action, frames) => {
    const stage = await onStage('original')
    const path: THREE.Vector3[][] = []
    stage.play(action, frames, () => path.push([stage.at('leftToes'), stage.at('rightToes')]))
    let dragged = 0
    for (const side of [0, 1]) {
      const floor = Math.min(...path.map((toes) => toes[side].y))
      for (let i = 1; i < path.length; i++) {
        const [from, to] = [path[i - 1][side], path[i][side]]
        const moved = Math.hypot(to.x - from.x, to.z - from.z)
        // Under 1 mm a frame it is the foot rolling, not travelling.
        if (Math.max(from.y, to.y) < floor + 0.006 && moved > 0.001) dragged += moved
      }
    }
    expect(dragged).toBeLessThan(0.002)
  })
})
