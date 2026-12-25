import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ActivityObject, activityObjectFor } from '../../../lib/activity-object'
import { NO_BEAT } from '../../../lib/music-beat'
import { ACTIVITY_SPECS } from '../activity/activity-specs'
import { MusicCheer } from '../activity/music-cheer'
import { VrmActivityHand } from '../activity/vrm-activity-hand'
import { ARM_REST } from '../vrm-body-rig'
import { writeArmPose } from '../vrm-pose'
import { load } from './vrm-in-node'

const FRAME = 1 / 60
/** Wrist to fingertips, with room for an object between both hands. */
const HAND_LENGTH = 0.23
const JOINTS = ['leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand'] as const
const OBJECTS = Object.keys(ACTIVITY_SPECS) as ActivityObject[]
const { vrm } = (await load('mika/mika.vrm')) as { vrm: VRM }

describe('objeto na mão enquanto ela trabalha', () => {
  let scene: THREE.Scene
  let hand: VrmActivityHand

  /** The body rewrites the resting pose every frame, as `VrmBodyDriver` does, and the hold goes on top. */
  function run(seconds: number, look: () => void = () => {}, gesturing = false): void {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) {
      writeArmPose(vrm, ARM_REST)
      for (const bone of ['head', 'chest', 'spine'] as const)
        vrm.humanoid.getNormalizedBoneNode(bone)?.rotation.set(0, 0, 0)
      hand.hold(FRAME, gesturing)
      vrm.scene.updateMatrixWorld(true)
      hand.update()
      look()
    }
  }
  const onScreen = () => scene.children.filter(({ visible }) => visible)
  const place = (bone: 'leftHand' | 'rightHand') =>
    vrm.humanoid.getNormalizedBoneNode(bone)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3()

  // Painted labels need a canvas; what is drawn on them is not what these tests look at.
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  afterAll(() => vi.unstubAllGlobals())

  beforeEach(() => {
    scene = new THREE.Scene()
    hand = new VrmActivityHand(scene)
    hand.attach(vrm)
  })

  it.each(OBJECTS)('%s: sobe e desce sem tranco, fica junto da mão e some no fim', (object) => {
    const last = JOINTS.map(() => new THREE.Quaternion())
    let started = false
    let fastest = 0
    const watch = () => {
      JOINTS.forEach((joint, i) => {
        const now = vrm.humanoid.getNormalizedBoneNode(joint)?.quaternion ?? last[i]
        if (started) fastest = Math.max(fastest, last[i].angleTo(now))
        last[i].copy(now)
      })
      started = true
      for (const prop of onScreen()) {
        const reach = Math.min(
          prop.position.distanceTo(place('leftHand')),
          prop.position.distanceTo(place('rightHand')),
        )
        expect(reach).toBeLessThan(HAND_LENGTH)
      }
    }
    run(FRAME)
    const hanging = place('rightHand').y
    hand.want(object)
    run(6, watch)
    expect(place('rightHand').y - hanging).toBeGreaterThan(0.05)
    expect(onScreen()).toHaveLength(ACTIVITY_SPECS[object].held.length)
    hand.want(null)
    run(3, watch)
    expect(scene.children).toHaveLength(0)
    expect(hand.holding).toBe(false)
    expect(fastest).toBeLessThan(0.12)
  })

  it('uma ferramenta que responde num instante ainda mostra o objeto por mais de um segundo', () => {
    hand.want('magnifier')
    hand.want(null)
    let seen = 0
    run(8, () => {
      if (onScreen().length) seen += FRAME
    })
    expect(seen).toBeGreaterThan(1)
    expect(scene.children).toHaveLength(0)
  })

  it('uma ferramenta atrás da outra troca o objeto, nunca os dois ao mesmo tempo', () => {
    hand.want('magnifier')
    run(0.2)
    hand.want('mug')
    let most = 0
    run(5, () => {
      most = Math.max(most, scene.children.length)
    })
    expect(most).toBe(1)
    expect(onScreen()).toHaveLength(1)
  })

  it('uma animação da roda fica com as mãos livres; o objeto volta só se o trabalho continua', () => {
    hand.want('album')
    run(2)
    run(3, undefined, true)
    expect(onScreen()).toHaveLength(0)
    run(2)
    expect(onScreen()).toHaveLength(1)
    run(1, undefined, true)
    hand.want(null)
    run(2, undefined, true)
    run(2)
    expect(scene.children).toHaveLength(0)
  })
})

describe('o que põe o objeto na mão', () => {
  it('nome de ferramenta que ninguém mapeou não vira objeto', () => {
    expect(activityObjectFor('web')).toBe('magnifier')
    for (const name of [undefined, '', 'some_mcp_tool', 'constructor']) expect(activityObjectFor(name)).toBeNull()
  })

  it('bastão de luz: aparece com a batida, descansa no meio da música e some quando ela para', () => {
    const cheer = new MusicCheer()
    const listen = (seconds: number, pulse: number) => {
      const frames = Array.from({ length: seconds * 60 }, () => cheer.advance(FRAME, { ...NO_BEAT, pulse }))
      return frames.filter(Boolean).length / 60
    }
    expect(listen(5, 0)).toBe(0)
    const cheering = listen(60, 0.6)
    expect(cheering).toBeGreaterThan(20)
    expect(cheering).toBeLessThan(45)
    listen(5, 0)
    expect(cheer.advance(FRAME, NO_BEAT)).toBe(false)
  })
})
