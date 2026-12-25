import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { VrmTableHand } from '../vrm-table-hand'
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
  const hand = new VrmTableHand(scene)
  hand.attach(vrm)
  const play = (seconds: number, { gesturing = false, handsFull = false, each = () => {} } = {}) => {
    for (let t = 0; t < seconds; t += FRAME) {
      vrm.humanoid.resetNormalizedPose()
      hand.hold(FRAME, gesturing, handsFull)
      vrm.scene.updateMatrixWorld(true)
      hand.update(FRAME)
      scene.updateMatrixWorld(true)
      each()
    }
  }
  const find = (name: string) => scene.getObjectByName(name)
  const at = (name: string) => find(name)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3()
  return { scene, hand, play, find, at }
}

const bone = (name: 'rightHand' | 'head' | 'chest') =>
  vrm.humanoid.getNormalizedBoneNode(name)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3()

describe('objetos dos minijogos na mão da Mika', () => {
  it('fica com a caneta na mão entre as jogadas e a guarda quando o jogo fecha', () => {
    const { hand, play, find } = table()
    hand.keep('pen')
    play(2)
    expect(find('table-pen')?.visible).toBe(true)
    expect(bone('rightHand').z - bone('chest').z).toBeGreaterThan(0.1)
    expect(bone('rightHand').y).toBeLessThan(bone('head').y - 0.05)
    hand.keep(null)
    play(3)
    expect(find('table-pen')).toBeUndefined()
    expect(vrm.humanoid.getNormalizedBoneNode('rightUpperArm')?.quaternion.w).toBeCloseTo(1, 4)
  })

  it('a ponta da caneta anda em cima do traço e dá a volta inteira', () => {
    const { hand, play, find, at } = table()
    hand.keep('pen')
    play(2)
    hand.move('pen')
    const sides = new Set<string>()
    let farthest = 0
    play(1.9, {
      each: () => {
        const ink = find('ink') as THREE.Mesh<THREE.TubeGeometry> | undefined
        if (!ink || ink.geometry.drawRange.count >= (ink.geometry.index?.count ?? 0)) return
        const tip = ink.worldToLocal(at('pen-tip'))
        const { radius } = new THREE.Box3()
          .setFromBufferAttribute(ink.geometry.attributes.position as THREE.BufferAttribute)
          .getBoundingSphere(new THREE.Sphere())
        farthest = Math.max(farthest, Math.abs(Math.hypot(tip.x, tip.y) - radius / Math.SQRT2), Math.abs(tip.z))
        sides.add(`${tip.x > 0} ${tip.y > 0}`)
      },
    })
    expect(sides.size).toBe(4)
    expect(farthest).toBeLessThan(0.012)
  })

  it('leva a peça de uma casa para outra mais perto do jogador e a deixa lá quando tira a mão', () => {
    const { hand, play, find, at } = table()
    hand.move('checker')
    play(0.5)
    const from = at('table-checker')
    let highest = from.y
    play(0.95, { each: () => (highest = Math.max(highest, at('table-checker').y)) })
    const landed = at('table-checker')
    expect(landed.z - from.z).toBeGreaterThan(0.05)
    expect(highest - Math.max(from.y, landed.y)).toBeGreaterThan(0.03)
    play(0.3)
    expect(at('table-checker').distanceTo(landed)).toBeLessThan(1e-6)
    expect(bone('rightHand').y).toBeGreaterThan(landed.y + 0.05)
    play(3)
    expect(find('table-checker')).toBeUndefined()
  })

  it('o lance ganha de um gesto comum, mas nunca de uma ação que já tem objeto na mão', () => {
    const { hand, play, find } = table()
    hand.keep('racket')
    play(2, { gesturing: true })
    expect(find('table-racket')?.visible).toBe(false)
    hand.move('racket')
    play(0.35, { gesturing: true })
    expect(find('table-racket')?.visible).toBe(true)
    play(1, { handsFull: true })
    hand.move('racket')
    play(0.35, { handsFull: true })
    expect(find('table-racket')?.visible).toBe(false)
  })

  it('espera a vez do jogador sem congelar e sem dar tranco quando a jogada começa ou acaba', () => {
    const { hand, play } = table()
    hand.keep('racket')
    play(2.3)
    let last = bone('rightHand')
    let steps: number[] = []
    const each = () => {
      const now = bone('rightHand')
      steps.push(now.distanceTo(last))
      last = now
    }
    play(1, { each })
    expect(steps.reduce((sum, step) => sum + step, 0)).toBeGreaterThan(0.01)
    steps = []
    hand.move('racket')
    play(1.2, { each })
    // The change of speed between two frames: a jump cut shows up here, the swing itself stays near 10 mm.
    const jolts = steps.slice(1).map((step, i) => Math.abs(step - steps[i]))
    expect(Math.max(steps[0], ...jolts)).toBeLessThan(0.014)
  })

  it('não deixa malha nenhuma na cena', () => {
    const { scene, hand, play } = table()
    hand.keep('pen')
    hand.move('pen')
    play(1)
    hand.move('card')
    play(0.6)
    hand.dispose()
    expect(scene.children).toHaveLength(0)
  })
})
