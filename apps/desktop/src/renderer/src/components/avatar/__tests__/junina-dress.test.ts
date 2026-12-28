import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { VrmCostume } from '../costume/vrm-costume'
import { onStage, rehearsed, type Skin } from './vrm-on-stage'

// The prints need a canvas; the cut of the dress does not.
vi.mock('../costume/junina-prints', () => ({
  chitaTexture: () => new THREE.Texture(),
  checkTexture: () => new THREE.Texture(),
}))

const FRAME = 1 / 60

/** Plays `action` in the dress and hands over every cloth point, in the hip bone's space, a few times a second. */
async function dressed(skin: Skin, action: string, frames: number, look: (cloth: THREE.Vector3[]) => void) {
  const stage = await onStage(skin)
  const scene = new THREE.Scene()
  const costume = new VrmCostume(scene)
  costume.attach(stage.vrm)
  costume.dress('festa-junina')
  const hips = stage.vrm.humanoid.getNormalizedBoneNode('hips')
  if (!hips) throw new Error('no hips')
  const inHips = (bone: 'leftLowerLeg' | 'rightLowerLeg') =>
    hips.worldToLocal(
      stage.vrm.humanoid.getNormalizedBoneNode(bone)?.getWorldPosition(new THREE.Vector3()) as THREE.Vector3,
    )
  stage.play(action, frames, (frame) => {
    costume.update(FRAME, null)
    if (frame % 12) return
    const cloth: THREE.Vector3[] = []
    scene.traverse((node) => {
      const { geometry } = node as THREE.Mesh
      if (!(geometry instanceof THREE.PlaneGeometry)) return
      const { position } = geometry.attributes
      for (let i = 0; i < position.count; i++) cloth.push(new THREE.Vector3().fromBufferAttribute(position, i))
    })
    look(cloth)
  })
  return { knees: [inHips('leftLowerLeg'), inHips('rightLowerLeg')] }
}

describe('vestido de festa junina', () => {
  let restore = () => {}
  beforeAll(() => {
    restore = rehearsed()
  })
  afterAll(() => restore())

  // The models have no body under their skirts: thighs only begin about 17 cm below the hip bone.
  it.each([
    ['original', 'quadrilha', 440],
    ['haikara', 'football', 370],
    ['mel', 'junina-dress', 360],
  ] as const)(
    '%s: em %s a barra nunca sobe acima de onde as coxas começam',
    { timeout: 30_000 },
    async (skin, action, frames) => {
      let highest = Number.NEGATIVE_INFINITY
      await dressed(skin, action, frames, (cloth) => {
        const hem = cloth.slice(-109)
        highest = Math.max(highest, ...hem.map(({ y }) => y))
      })
      expect(highest).toBeLessThan(-0.17)
    },
  )

  it.each(['original', 'mel'] as const)(
    '%s: sentada, o tecido passa por cima dos dois joelhos',
    { timeout: 30_000 },
    async (skin) => {
      let last: THREE.Vector3[] = []
      const { knees } = await dressed(skin, 'sitting', 240, (cloth) => {
        last = cloth
      })
      for (const knee of knees) {
        const over = last.filter(({ x, z }) => Math.abs(x - knee.x) < 0.03 && Math.abs(z - knee.z) < 0.05)
        expect(Math.max(...over.map(({ y }) => y)) - knee.y).toBeGreaterThan(0.05)
      }
    },
  )
})
