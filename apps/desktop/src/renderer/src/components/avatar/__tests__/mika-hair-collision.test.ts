import { createVRMAnimationClip } from '@pixiv/three-vrm-animation'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { crossings, type Json, load } from './vrm-in-node'

/**
 * Os colisores do cabelo vieram do corpo VRoid; a jaqueta, a camisa e as mangas ficam 1 a 4 cm por fora
 * deles. Num gesto que inclina o tronco, as mechas compridas entravam na roupa ("cabelo atravessando o
 * corpo"). Aqui a física roda de verdade sobre um clipe capturado e conta mechas que cruzam a roupa.
 */
const GARMENT = /Jacket|Sleeves|Cuff|Inner|Crewneck|Skirt|Hem/

async function crossingsDuring(clipName: string): Promise<number> {
  const { vrm } = await load('mika/mika.vrm')
  const { vrmAnimations } = await load(`animations/${clipName}.vrma`)
  if (!vrm || !vrmAnimations?.[0]) throw new Error('asset sem VRM')
  const garments: THREE.SkinnedMesh[] = []
  vrm.scene.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    const material = mesh.isSkinnedMesh ? ([mesh.material].flat()[0] as THREE.Material).name : ''
    if (GARMENT.test(material)) garments.push(mesh)
  })
  const mixer = new THREE.AnimationMixer(vrm.scene)
  mixer.clipAction(createVRMAnimationClip(vrmAnimations[0], vrm)).play()
  let total = 0
  for (let frame = 1; frame <= 240; frame++) {
    mixer.update(1 / 60)
    vrm.update(1 / 60)
    if (frame > 30 && frame % 12 === 0) total += crossings(vrm, /Hair/, garments)
  }
  return total
}

describe('cabelo da Mika contra a roupa', () => {
  // Antes do ajuste: 66 cruzamentos em Blush e 51 em Thinking (até 8 mechas na roupa no mesmo quadro).
  it.each(['Blush', 'Thinking'])('mechas não atravessam a roupa durante %s', { timeout: 20_000 }, async (clip) => {
    expect(await crossingsDuring(clip)).toBeLessThanOrEqual(6)
  })
})

/** Puts `limit` on every hair joint, as VRMC_springBone_limit writes it. */
function limitHair(limit: Record<string, unknown>): (gltf: Json) => void {
  return (gltf) => {
    for (const spring of gltf.extensions.VRMC_springBone.springs)
      for (const joint of spring.joints)
        if (/Hair/.test(gltf.nodes[joint.node].name))
          joint.extensions = { VRMC_springBone_limit: { specVersion: '1.0-draft', limit } }
  }
}

/** Rest direction and the limit space's x axis (the hinge normal, spherical yaw axis), in the bone's parent space. */
function restFrame(bone: THREE.Object3D, child: THREE.Object3D): { rest: THREE.Vector3; side: THREE.Vector3 } {
  const axis = child.position.clone().normalize()
  const turn = new THREE.Quaternion(axis.z, 0, -axis.x, axis.y + 1).normalize()
  return {
    rest: axis.clone().applyQuaternion(bone.quaternion),
    side: new THREE.Vector3(1, 0, 0).applyQuaternion(turn).applyQuaternion(bone.quaternion),
  }
}

type Swing = { total: number; side: number }

/** Widest swing of any hair joint during the clip, in radians: off its rest direction, and out of the limit's y-z plane. */
async function widestHairSwing(edit?: (gltf: Json) => void): Promise<Swing> {
  const { vrm } = await load('mika/mika.vrm', edit)
  const { vrmAnimations } = await load('animations/Thinking.vrma')
  if (!vrm || !vrmAnimations?.[0]) throw new Error('asset sem VRM')
  const hair = [...(vrm.springBoneManager?.joints ?? [])].flatMap(({ bone, child }) =>
    child && /Hair/.test(bone.name) ? [{ bone, child, ...restFrame(bone, child) }] : [],
  )
  const mixer = new THREE.AnimationMixer(vrm.scene)
  mixer.clipAction(createVRMAnimationClip(vrmAnimations[0], vrm)).play()
  const widest = { total: 0, side: 0 }
  const now = new THREE.Vector3()
  for (let frame = 1; frame <= 180; frame++) {
    mixer.update(1 / 60)
    vrm.update(1 / 60)
    for (const { bone, child, rest, side } of hair) {
      now.copy(child.position).normalize().applyQuaternion(bone.quaternion)
      widest.total = Math.max(widest.total, now.angleTo(rest))
      widest.side = Math.max(widest.side, Math.asin(Math.min(1, Math.abs(now.dot(side)))))
    }
  }
  return widest
}

describe('VRMC_springBone_limit', () => {
  const CONE = 0.15
  const TOL = 1e-3
  it('sem limite o clipe balança o cabelo além do cone e fora do plano (controle)', { timeout: 20_000 }, async () => {
    const swing = await widestHairSwing()
    expect(swing.total).toBeGreaterThan(CONE * 1.5)
    expect(swing.side).toBeGreaterThan(0.05)
  })
  it('um cone segura cada junta dentro do ângulo', { timeout: 20_000 }, async () => {
    expect((await widestHairSwing(limitHair({ cone: { angle: CONE } }))).total).toBeLessThanOrEqual(CONE + TOL)
  })
  it('uma dobradiça segura a junta no plano e dentro do ângulo', { timeout: 20_000 }, async () => {
    const swing = await widestHairSwing(limitHair({ hinge: { angle: CONE } }))
    expect(swing.total).toBeLessThanOrEqual(CONE + TOL)
    expect(swing.side).toBeLessThanOrEqual(TOL)
  })
  it('um esférico segura yaw e pitch cada um no seu eixo', { timeout: 20_000 }, async () => {
    const [pitch, yaw] = [0.3, 0.05]
    const swing = await widestHairSwing(limitHair({ spherical: { pitch, yaw } }))
    expect(swing.side).toBeLessThanOrEqual(yaw + TOL)
    expect(swing.total).toBeLessThanOrEqual(Math.acos(Math.cos(pitch) * Math.cos(yaw)) + TOL)
    expect(swing.total).toBeGreaterThan(yaw * 2)
  })
})
