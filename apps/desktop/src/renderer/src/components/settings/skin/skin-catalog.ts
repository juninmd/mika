import type { TranslationDict } from '@mika/sdk/i18n'
import type { Translate } from '../../../hooks/useI18n'
import { isSpriteModelPath, SPRITE_ACTIONS } from '../../avatar/sprite-engine'
import { VRM_BODY_ACTIONS } from '../../avatar/vrm-body-rig'
import { EXPRESSION_PRESET, VRM_PRESETS } from '../../avatar/vrm-look'
import { EXPRESSION_ACTION_MAP } from '../../live2d/live2d-animator-config'
import type { Live2DModelOption } from '../../live2d/model-path'

export type SkinKind = 'vrm' | 'live2d' | 'sprite'

/** Where a skin's asset came from — mirrors LICENSE-ASSETS.md, which is the source of truth. */
export type SkinSource = 'pixiv' | 'haru' | 'live2d' | 'mika-art'

export interface SkinFacts {
  kind: SkinKind
  source: SkinSource
  /** Named expressions the `avatar` tool can show on this backend. */
  expressions: number
  /** Body actions (wave, bow, peace…) the backend can play. */
  actions: number
  /** Face presets driven directly by blend shapes (VRM only; Live2D maps via motions). */
  facePresets: readonly string[]
}

const LIVE2D_ACTIONS = new Set(Object.values(EXPRESSION_ACTION_MAP).flat()).size

export function skinFacts(model: Live2DModelOption): SkinFacts {
  if (isSpriteModelPath(model.path)) {
    // Imagem única animada por transform: reage a todo o vocabulário, sem rig de corpo nem blend shapes.
    return {
      kind: 'sprite',
      source: 'mika-art',
      expressions: Object.keys(EXPRESSION_PRESET).length,
      actions: SPRITE_ACTIONS.length,
      facePresets: [],
    }
  }
  if (!model.path.toLowerCase().includes('.vrm')) {
    const expressions = Object.keys(EXPRESSION_ACTION_MAP).length
    return { kind: 'live2d', source: 'live2d', expressions, actions: LIVE2D_ACTIONS, facePresets: [] }
  }
  return {
    kind: 'vrm',
    source: model.path.includes('mika-mel.vrm') ? 'haru' : 'pixiv',
    expressions: Object.keys(EXPRESSION_PRESET).length,
    actions: VRM_BODY_ACTIONS.length,
    facePresets: VRM_PRESETS,
  }
}

/** Nome exibido da skin: chave i18n quando existe, senão o nome próprio do catálogo. */
export function resolveSkinLabel(model: Live2DModelOption, t: Translate): string {
  if (model.id === 'vrm-original') return `${t('settings.skin.modelStation.originalLook')} (VRM)`
  return model.labelKey ? t(model.labelKey as keyof TranslationDict) : model.label
}

export const SOURCE_KEYS: Record<SkinSource, { origin: keyof TranslationDict; license: keyof TranslationDict }> = {
  pixiv: { origin: 'settings.skin.details.source.pixiv', license: 'settings.skin.details.license.pixiv' },
  haru: { origin: 'settings.skin.details.source.haru', license: 'settings.skin.details.license.haru' },
  live2d: { origin: 'settings.skin.details.source.live2d', license: 'settings.skin.details.license.live2d' },
  'mika-art': { origin: 'settings.skin.details.source.mikaArt', license: 'settings.skin.details.license.mikaArt' },
}
