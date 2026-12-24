import { describe, expect, it } from 'vitest'
import type { ArmPose } from '../vrm-body-rig'
import { VrmSpeechGesture } from '../vrm-speech-gesture'

const FRAME = 1 / 60
const ARMS = ['leftLowerArmY', 'rightLowerArmY', 'leftUpperArmX', 'rightUpperArmX'] as const

/** Syllables at ~4 Hz in phrases of 2.4 s with a pause, the shape the lip-sync volume has. */
const voice = (t: number) => (t % 2.8 > 2.4 ? 0 : Math.max(0, Math.sin(t * 25)) * (0.5 + 0.3 * Math.sin(t * 3)))

function seeded(): () => number {
  let state = 7
  return () => {
    state = (state * 16807) % 2147483647
    return state / 2147483647
  }
}

function talk(seconds: number, layer = new VrmSpeechGesture(seeded())): { layer: VrmSpeechGesture; poses: ArmPose[] } {
  const poses: ArmPose[] = []
  for (let t = 0; t < seconds; t += FRAME) poses.push({ ...layer.advance(FRAME, true, voice(t), false) })
  return { layer, poses }
}

// Ela falava com as mãos paradas: o gesto da fala era de ~2° e o clipe de repouso o apagava.
describe('mãos que falam', () => {
  it('levanta as mãos e troca de gesto ao longo da fala, sem salto de um quadro para o outro', () => {
    const { poses } = talk(20)
    const raised = poses.filter((p) => Math.max(-p.leftLowerArmY, p.rightLowerArmY) > 0.4)
    expect(raised.length / poses.length).toBeGreaterThan(0.6)
    const leading = new Set(raised.map((p) => (p.rightLowerArmY > -p.leftLowerArmY + 0.3 ? 'right' : 'shared')))
    expect(leading.size).toBe(2)
    let worst = 0
    for (let i = 1; i < poses.length; i++) {
      for (const key of ARMS) worst = Math.max(worst, Math.abs(poses[i][key] - poses[i - 1][key]))
    }
    expect(worst).toBeLessThan(0.1)
  })

  it('devolve os braços quando ela se cala', () => {
    const { layer } = talk(6)
    expect(layer.active).toBe(true)
    for (let t = 0; t < 4; t += FRAME) layer.advance(FRAME, false, 0, false)
    expect(layer.active).toBe(false)
  })

  it('cede os braços ao gesto que começa no meio da fala', () => {
    const { layer } = talk(6)
    for (let t = 0; t < 1.5; t += FRAME) layer.advance(FRAME, true, voice(t), true)
    for (const key of ARMS) expect(Math.abs(layer.offsets[key]), key).toBeLessThan(0.05)
  })
})
