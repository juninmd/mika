import type { VRM } from '@pixiv/three-vrm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConversationPhase } from '../../../lib/conversation'
import { VrmActionClock } from '../vrm-action-clock'
import { VrmBodyDriver } from '../vrm-body-driver'
import { ARM_REST, type ArmPose, VrmArmDriver } from '../vrm-body-rig'
import { VrmConversationLayer } from '../vrm-conversation'

const FRAME = 1 / 60
const KEYS = Object.keys(ARM_REST) as (keyof ArmPose)[]

function hold(layer: VrmConversationLayer, phase: ConversationPhase, seconds: number, hands = false): ArmPose[] {
  layer.set(phase)
  const poses: ArmPose[] = []
  for (let t = 0; t < seconds; t += FRAME) poses.push({ ...layer.advance(FRAME, false, hands) })
  return poses
}

const worstStep = (poses: ArmPose[]) =>
  Math.max(...poses.slice(1).flatMap((pose, i) => KEYS.map((key) => Math.abs(pose[key] - poses[i][key]))))

describe('posture of a conversation', () => {
  it('goes from listening to thinking to speaking without a jerk, and gives the arms back', () => {
    const layer = new VrmConversationLayer(() => 0.5)
    const poses = [
      ...hold(layer, 'listening', 8),
      ...hold(layer, 'thinking', 6),
      ...hold(layer, 'speaking', 3),
      ...hold(layer, 'idle', 1),
    ]
    expect(worstStep(poses)).toBeLessThan(0.08)
    expect(poses[7 * 60].rightLowerArmX).toBeGreaterThan(0.5)
    expect(poses[13 * 60].rightLowerArm).toBeGreaterThan(2)
    expect(layer.active).toBe(false)
  })

  it('nods while the person talks and once more when they finish', () => {
    const layer = new VrmConversationLayer(() => 0)
    const listening = hold(layer, 'listening', 10).map((pose) => pose.headX)
    const nods = listening.filter((x, i) => i > 60 && x > 0.08 && listening[i - 1] <= 0.08)
    expect(nods.length).toBeGreaterThanOrEqual(2)
    expect(Math.max(...hold(layer, 'thinking', 1).map((pose) => pose.headX))).toBeGreaterThan(0.1)
  })

  it('leaves the arms to what she is holding, but keeps the head in the conversation', () => {
    const layer = new VrmConversationLayer(() => 0.5)
    const last = hold(layer, 'listening', 3, true).at(-1)
    expect(last?.rightLowerArmX).toBe(0)
    expect(last?.headZ).not.toBe(0)
    expect(layer.active).toBe(false)
  })
})

describe('a whim of hers gives way to the person', () => {
  afterEach(() => vi.restoreAllMocks())

  function body() {
    const bones = new Map<string, THREE.Object3D>()
    const scene = new THREE.Object3D()
    const getNormalizedBoneNode = (name: string) => {
      const bone = bones.get(name) ?? new THREE.Object3D()
      if (!bones.has(name)) scene.add(bone)
      bones.set(name, bone)
      return bone
    }
    const vrm = { scene, humanoid: { getNormalizedBoneNode } } as unknown as VRM
    const driver = new VrmBodyDriver(new THREE.Scene())
    const clock = new VrmActionClock()
    let t = 0
    const run = (seconds: number, until = () => false) => {
      for (const end = t + seconds; t < end && !until(); t += FRAME) driver.update(vrm, FRAME, t, clock)
    }
    return { driver, run }
  }

  it('drops the idle pose when they start talking and starts no other while they do', () => {
    // Draws `sigh`: a whim with an object in her hands (the cocoa) stays on purpose.
    vi.spyOn(Math, 'random').mockReturnValue(0.35)
    const { driver, run } = body()
    run(120, () => driver.gesturing)
    expect(driver.gesturing).toBe(true)
    driver.setConversation('listening')
    run(1)
    expect(driver.gesturing).toBe(false)
    run(30, () => driver.gesturing)
    expect(driver.gesturing).toBe(false)
  })

  it('never cuts a move the person asked for', () => {
    const { driver, run } = body()
    driver.play('dab')
    run(0.5)
    driver.setConversation('listening')
    run(1)
    expect(driver.gesturing).toBe(true)
  })

  it('an arm sent down early comes down without a jerk', () => {
    const arms = new VrmArmDriver()
    arms.play('stretch')
    const poses: ArmPose[] = []
    for (let i = 0; i < 180; i++) {
      if (i === 90) arms.release()
      const pose = arms.advance(FRAME)
      if (pose) poses.push({ ...pose })
    }
    expect(worstStep(poses)).toBeLessThan(0.12)
    expect(arms.playing).toBe(false)
  })
})

describe('the pose of the next sentence', () => {
  it('replaces the previous sentence’s once it was read, never one the person or a tool asked for', () => {
    const clock = new VrmActionClock()
    clock.start('dab')
    clock.tick(1.5)
    expect(clock.yieldsTo(true)).toBe(false)
    clock.start('wave')
    clock.cued = true
    clock.tick(0.3)
    expect(clock.yieldsTo(true)).toBe(false)
    clock.tick(0.7)
    expect(clock.yieldsTo(true)).toBe(true)
    expect(clock.yieldsTo(false)).toBe(false)
  })
})
