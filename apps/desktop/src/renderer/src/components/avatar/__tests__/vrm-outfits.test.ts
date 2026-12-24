import { describe, expect, it } from 'vitest'
import { VRM_MODELS } from '../../live2d/model-path'
import {
  HARU_OUTFITS,
  meshVisibleInLook,
  ORIGINAL_LOOK,
  parseVrmModelPath,
  SUAVE_OUTFITS,
  tintFor,
  vrmModelPath,
} from '../vrm-look'

// The outfits ship as hidden meshes inside haru.vrm: a skin that forgot to hide the blazer would
// render two garments through each other, and the plain Haru skin must never show any of them.
describe('trajes da Haru', () => {
  const byId = (id: string) => HARU_OUTFITS.find((look) => look.id === id)
  const outfitIds = ['maid']

  it('o traje maid existe e carrega o haru.vrm pelo fragmento', () => {
    expect(HARU_OUTFITS.map((look) => look.id)).toEqual(outfitIds)
    for (const id of outfitIds) {
      const path = vrmModelPath('vrm/mika/mika.vrm', id)
      expect(path).toBe(`vrm/mika/haru.vrm#look=${id}`)
      expect(parseVrmModelPath(path)).toEqual({ url: 'vrm/mika/haru.vrm', look: byId(id) })
    }
  })

  it('a Haru original não mostra peça de traje nenhum e mantém o blazer', () => {
    const { look } = parseVrmModelPath('vrm/mika/haru.vrm')
    expect(look).toBe(ORIGINAL_LOOK)
    expect(meshVisibleInLook('Outfit_Maid_HeadFrill', look)).toBe(false)
    expect(meshVisibleInLook('Haru_Skirt', look)).toBe(true)
    expect(meshVisibleInLook('Haru_Lapel', look)).toBe(true)
  })

  it('cada traje mostra só as próprias peças e troca a saia lápis pela dele', () => {
    for (const id of outfitIds) {
      const look = byId(id)
      if (!look) throw new Error(id)
      const own = `Outfit_${id[0]?.toUpperCase()}${id.slice(1)}_Skirt`
      expect(meshVisibleInLook(own, look), own).toBe(true)
      expect(meshVisibleInLook('Outfit_Other_Skirt', look), `${id}: peça de outro traje`).toBe(false)
      expect(meshVisibleInLook('Haru_Skirt', look), `${id}: saia lápis`).toBe(false)
      expect(meshVisibleInLook('Haru_SkirtHem', look), `${id}: barra da saia lápis`).toBe(false)
      expect(meshVisibleInLook('Haru_ScarfTail_1', look), `${id}: lenço`).toBe(false)
      // Sleeves and torso carry the arm and chest the body mesh no longer has: never hidden.
      expect(meshVisibleInLook('Haru_Blazer', look), `${id}: tronco`).toBe(true)
      expect(meshVisibleInLook('Haru_leftTailoredSleeve', look), `${id}: manga`).toBe(true)
      expect(tintFor('Haru_Blazer', look), `${id}: cor do tronco`).not.toBeNull()
    }
  })

  it('o painel lista os trajes com miniatura própria', () => {
    for (const id of outfitIds) {
      const model = VRM_MODELS.find((m) => m.id === `vrm-${id}`)
      expect(model?.path, id).toBe(`vrm/mika/haru.vrm#look=${id}`)
      expect(model?.preview, id).toBe(`vrm/mika/preview-${id}.png`)
    }
  })
})

describe('trajes da Mika Suave', () => {
  it('o haikara abre o mika-suave.vrm pelo fragmento e aparece no painel', () => {
    const path = vrmModelPath('vrm/mika/mika.vrm', 'haikara')
    expect(path).toBe('vrm/mika/mika-suave.vrm#look=haikara')
    expect(parseVrmModelPath(path)).toEqual({ url: 'vrm/mika/mika-suave.vrm', look: SUAVE_OUTFITS[0] })
    expect(VRM_MODELS.find((m) => m.id === 'vrm-haikara')?.path).toBe(path)
  })
})
