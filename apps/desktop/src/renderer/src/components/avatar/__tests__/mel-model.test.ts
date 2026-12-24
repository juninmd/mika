import { describe, expect, it } from 'vitest'
import { resolveLive2DModelPath } from '../../live2d/model-path'
import { ORIGINAL_LOOK, parseVrmModelPath, vrmModelPath } from '../vrm-look'

describe('Mika Mel (ex-Haru)', () => {
  it('config antiga carrega a nova geometria sem tingir novamente o uniforme', () => {
    expect(parseVrmModelPath('vrm/mika/mika.vrm#look=haru')).toEqual({
      url: 'vrm/mika/mika-mel.vrm',
      look: ORIGINAL_LOOK,
    })
    expect(vrmModelPath('vrm/mika/mika.vrm', 'mel')).toBe('vrm/mika/mika-mel.vrm')
  })

  // The panel marks the active skin by comparing paths: an old name left as is would show "custom".
  it('skin salva com o nome de arquivo antigo carrega e aparece como ativa', () => {
    expect(resolveLive2DModelPath({ modelPath: 'vrm/mika/haru.vrm' })).toBe('vrm/mika/mika-mel.vrm')
    expect(resolveLive2DModelPath({ modelPath: 'vrm/mika/haru.vrm#look=maid' })).toBe('vrm/mika/mika-mel.vrm#look=maid')
    expect(parseVrmModelPath('vrm/mika/haru.vrm#look=maid')).toMatchObject({
      url: 'vrm/mika/mika-mel.vrm',
      look: { id: 'maid' },
    })
    expect(resolveLive2DModelPath({ modelPath: 'live2d/haru/haru.vrm' })).toBe('live2d/haru/haru.vrm')
  })

  it('não redireciona um modelo importado ou outra skin', () => {
    expect(parseVrmModelPath('custom.vrm#look=haru').url).toBe('custom.vrm')
    expect(vrmModelPath('vrm/mika/mika.vrm', 'mao')).toBe('vrm/mika/mika.vrm#look=mao')
  })
})
