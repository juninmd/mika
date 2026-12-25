import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { FESTIVE_DATES } from '../../../lib/festive-calendar'
import { VrmHeadwear } from '../headwear/vrm-headwear'
import { onStage, rehearsed, type Skin } from './vrm-on-stage'

let restore: () => void
beforeAll(() => {
  restore = rehearsed()
  // Painted textures: node has no canvas, and only the shape matters here.
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
})
afterAll(() => {
  restore()
  vi.unstubAllGlobals()
})

async function dressed(skin: Skin) {
  const { vrm } = await onStage(skin)
  vrm.scene.updateMatrixWorld(true)
  const headwear = new VrmHeadwear(new THREE.Scene())
  headwear.attach(vrm)
  const head = vrm.humanoid.getRawBoneNode('head')?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3()
  const ownPieces = () => {
    const names: string[] = []
    vrm.scene.traverseVisible(({ name }) => names.push(name))
    return names.sort()
  }
  return { vrm, headwear, head, ownPieces }
}

describe('acessório da data na cabeça', () => {
  it.each(['original', 'suave', 'mel'] as const)('em %s, o de cada data fica sobre a cabeça dela', async (skin) => {
    const { headwear, head } = await dressed(skin)
    for (const date of FESTIVE_DATES) {
      headwear.dress(date)
      const box = new THREE.Box3().setFromObject(headwear.object as THREE.Object3D)
      expect(box.max.y - head.y, date).toBeGreaterThan(0.15)
      expect(box.max.y - head.y, date).toBeLessThan(0.65)
      expect(Math.abs(box.getCenter(new THREE.Vector3()).x - head.x), date).toBeLessThan(0.12)
    }
  })

  it('a animação de outra data troca o acessório só enquanto dura', async () => {
    const { headwear } = await dressed('original')
    const run = (cue: 'halloween' | null) => {
      for (let i = 0; i < 60; i++) headwear.update(1 / 60, cue)
    }
    headwear.dress('christmas')
    const santa = headwear.object
    run('halloween')
    const witch = headwear.object
    expect(witch).not.toBe(santa)
    run(null)
    expect(headwear.object).not.toBe(witch)
    headwear.dress(null)
    expect(headwear.object).toBeNull()
  })

  it('o arranjo da roupa de maid some debaixo do gorro e volta quando ele sai', async () => {
    const { headwear, ownPieces } = await dressed('maid')
    const before = ownPieces()
    headwear.dress('christmas')
    expect(ownPieces().length).toBeLessThan(before.length)
    headwear.dress(null)
    expect(ownPieces()).toEqual(before)
  })
})
