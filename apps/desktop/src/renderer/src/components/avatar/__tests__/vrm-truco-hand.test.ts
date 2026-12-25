import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { VrmTrucoHand } from '../vrm-truco-hand'
import { load } from './vrm-in-node'

const FRAME = 1 / 60
let vrm: VRM

beforeAll(async () => {
  // Card textures are painted on a canvas; the pose doesn't need the pixels.
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const model = await load('mika/mika.vrm')
  if (!model.vrm) throw new Error('mika.vrm did not load')
  vrm = model.vrm
})

function table() {
  const scene = new THREE.Scene()
  const hand = new VrmTrucoHand(scene)
  hand.attach(vrm)
  const play = (seconds: number, gesturing = false) => {
    for (let t = 0; t < seconds; t += FRAME) {
      vrm.humanoid.resetNormalizedPose()
      hand.hold(FRAME, gesturing)
      vrm.scene.updateMatrixWorld(true)
      hand.update()
    }
  }
  return { scene, hand, play }
}

const bone = (name: 'leftHand' | 'head' | 'chest') =>
  vrm.humanoid.getNormalizedBoneNode(name)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3()

describe('cartas do truco na mão da Mika', () => {
  it('sobe a mão para a frente do peito, abaixo do rosto, com uma carta por carta na mesa', () => {
    const { hand, play } = table()
    hand.setCount(3)
    play(3)
    expect(hand.shown).toBe(3)
    expect(bone('leftHand').z - bone('chest').z).toBeGreaterThan(0.1)
    expect(bone('leftHand').y).toBeLessThan(bone('head').y - 0.05)
    hand.setCount(2)
    play(1)
    expect(hand.shown).toBe(2)
  })

  it('guarda as cartas durante um gesto e volta a segurá-las depois, sem perder a conta', () => {
    const { hand, play } = table()
    hand.setCount(2)
    play(3)
    play(1.5, true)
    expect(hand.shown).toBe(0)
    play(3)
    expect(hand.shown).toBe(2)
  })

  it('fim da partida solta o braço por completo e não deixa malha na cena', () => {
    const { scene, hand, play } = table()
    hand.setCount(1)
    play(2)
    hand.setCount(0)
    play(4)
    expect(hand.shown).toBe(0)
    expect(vrm.humanoid.getNormalizedBoneNode('leftUpperArm')?.quaternion.w).toBeCloseTo(1, 4)
    hand.dispose()
    expect(scene.children).toHaveLength(0)
  })
})
