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

// The outfits ship as hidden meshes inside mika-mel.vrm: a skin that forgot to hide the skirt would
// render two garments through each other, and the plain Mel skin must never show any of them.
describe('trajes da Mika Mel', () => {
  const byId = (id: string) => HARU_OUTFITS.find((look) => look.id === id)
  const outfitIds = ['maid']

  it('o traje maid existe e carrega o mika-mel.vrm pelo fragmento', () => {
    expect(HARU_OUTFITS.map((look) => look.id)).toEqual(outfitIds)
    for (const id of outfitIds) {
      const path = vrmModelPath('vrm/mika/mika.vrm', id)
      expect(path).toBe(`vrm/mika/mika-mel.vrm#look=${id}`)
      expect(parseVrmModelPath(path)).toEqual({ url: 'vrm/mika/mika-mel.vrm', look: byId(id) })
    }
  })

  it('a Mika Mel do dia a dia não mostra peça de traje nenhum e mantém a roupa dela', () => {
    const { look } = parseVrmModelPath('vrm/mika/mika-mel.vrm')
    expect(look).toBe(ORIGINAL_LOOK)
    expect(meshVisibleInLook('Outfit_Maid_HeadFrill', look)).toBe(false)
    expect(meshVisibleInLook('Haru_Skirt', look)).toBe(true)
    expect(meshVisibleInLook('Haru_CardiganSleeve', look)).toBe(true)
  })

  it('cada traje mostra só as próprias peças e troca saia e cardigã pelos dele', () => {
    for (const id of outfitIds) {
      const look = byId(id)
      if (!look) throw new Error(id)
      const own = `Outfit_${id[0]?.toUpperCase()}${id.slice(1)}_Skirt`
      expect(meshVisibleInLook(own, look), own).toBe(true)
      expect(meshVisibleInLook('Outfit_Other_Skirt', look), `${id}: peça de outro traje`).toBe(false)
      expect(meshVisibleInLook('Haru_Skirt', look), `${id}: saia do dia a dia`).toBe(false)
      expect(meshVisibleInLook('Haru_CardiganSleeve', look), `${id}: cardigã`).toBe(false)
      expect(meshVisibleInLook('Haru_PlacketFrill', look), `${id}: babado furaria o avental`).toBe(false)
      // Shared by every look: hiding the tights would leave the skirt with no legs under it.
      expect(meshVisibleInLook('Haru_Stockings', look), `${id}: meia-calça`).toBe(true)
      // The blouse carries the chest the body mesh no longer has: never hidden.
      expect(meshVisibleInLook('Haru_Blouse', look), `${id}: tronco`).toBe(true)
      expect(tintFor('Haru_Blouse', look), `${id}: cor do tronco`).not.toBeNull()
    }
  })

  it('o painel lista os trajes com miniatura própria', () => {
    for (const id of outfitIds) {
      const model = VRM_MODELS.find((m) => m.id === `vrm-${id}`)
      expect(model?.path, id).toBe(`vrm/mika/mika-mel.vrm#look=${id}`)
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
