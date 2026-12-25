import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { PropRig } from '../props/prop-rig'
import { load, skinnedPositions } from './vrm-in-node'

/** The box around the vertices that opening her mouth moves, in the rest pose. */
function mouthOf(scene: THREE.Object3D): THREE.Box3 {
  const [mouth, v, move] = [new THREE.Box3(), new THREE.Vector3(), new THREE.Vector3()]
  scene.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    const open = Object.entries(mesh.morphTargetDictionary ?? {}).find(([name]) => /(_A|^aa?)$/i.test(name))
    if (!open) return
    const [posed, moved] = [skinnedPositions(mesh), mesh.geometry.morphAttributes.position?.[open[1]]]
    if (!moved) return
    for (let i = 0; i < moved.count; i++) {
      if (move.fromBufferAttribute(moved, i).length() < 0.002) continue
      mouth.expandByPoint(v.fromArray(posed, i * 3))
    }
  })
  return mouth
}

describe('boca dos avatares', () => {
  // The point sat six centimetres too high: the bottle, the straw and the noodles went up her nose.
  it.each(['mika', 'mika-suave', 'mika-mel'])('o que ela bebe e come vai à boca da %s, não ao nariz', async (file) => {
    const { vrm } = await load(`mika/${file}.vrm`)
    if (!vrm) throw new Error(`no VRM in ${file}`)
    vrm.scene.updateMatrixWorld(true)
    const mouth = mouthOf(vrm.scene)
    const lips = PropRig.from(vrm)?.anchorInto(new THREE.Vector3(), 'mouth')
    expect(mouth.isEmpty()).toBe(false)
    expect(lips?.y).toBeGreaterThan(mouth.min.y)
    expect(lips?.y).toBeLessThan(mouth.max.y)
  })
})
