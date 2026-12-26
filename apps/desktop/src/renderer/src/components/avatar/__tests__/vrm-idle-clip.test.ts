import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Euler, Quaternion } from 'three'
import { describe, expect, it } from 'vitest'

/** The shipped idle loop is the neutral pose on load, so its humanoid head track has to reach the head. */
interface Vrma {
  nodes: { name?: string }[]
  animations: {
    channels: { sampler: number; target: { node: number; path: string } }[]
    samplers: { output: number }[]
  }[]
  accessors: { bufferView: number; byteOffset?: number; count: number }[]
  bufferViews: { byteOffset?: number }[]
  extensions: { VRMC_vrm_animation: { humanoid: { humanBones: Record<string, { node: number }> } } }
}

const file = readFileSync(resolve('apps/desktop/src/renderer/public/vrm/animations/idle_loop.vrma'))
const jsonLength = file.readUInt32LE(12)
const json = JSON.parse(file.subarray(20, 20 + jsonLength).toString()) as Vrma
const bin = file.subarray(20 + jsonLength + 8)
const animation = json.animations[0]
const rotationChannel = (node: number) =>
  animation.channels.find((channel) => channel.target.node === node && channel.target.path === 'rotation')

describe('animação idle padrão', () => {
  it('mapeia o osso humanoide head para o nó head que tem a curva de rotação', () => {
    const head = json.extensions.VRMC_vrm_animation.humanoid.humanBones.head.node
    expect(json.nodes[head]?.name).toBe('head')
    expect(rotationChannel(head)).toBeDefined()
  })

  it('mantém a cabeça perto da pose neutra durante todo o laço', () => {
    const head = json.extensions.VRMC_vrm_animation.humanoid.humanBones.head.node
    const channel = rotationChannel(head)
    expect(channel).toBeDefined()
    const sampler = animation.samplers[channel?.sampler ?? -1]
    const accessor = json.accessors[sampler.output]
    const view = json.bufferViews[accessor.bufferView]
    const offset = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
    const quaternion = new Quaternion()
    const euler = new Euler()
    let worst = 0
    for (let i = 0; i < accessor.count; i++) {
      quaternion.fromArray([0, 1, 2, 3].map((k) => bin.readFloatLE(offset + (i * 4 + k) * 4)))
      euler.setFromQuaternion(quaternion, 'YXZ')
      worst = Math.max(worst, Math.abs(euler.x), Math.abs(euler.y), Math.abs(euler.z))
    }
    expect(worst).toBeLessThan(0.15)
  })
})
