import { choiceOption } from '@mika/sdk-ui/settings'
import { Feather, Gem, Venus } from 'lucide-react'
import type { Translate } from '../../src/hooks/useI18n'

// Lista FECHADA: espelha `modules/voice/tts/providers/pocket/catalog.rs` (um teste Rust lê este arquivo).
const POCKET_MODELS = [
  { value: 'portuguese', labelKey: 'settings.voiceTts.field.pocketModel.option.light', icon: Feather },
  { value: 'portuguese_24l', labelKey: 'settings.voiceTts.field.pocketModel.option.full', icon: Gem },
] as const

const POCKET_VOICES = [
  { value: 'vera', name: 'Vera' },
  { value: 'anna', name: 'Anna' },
  { value: 'eve', name: 'Eve' },
] as const

export function pocketModels(t: Translate) {
  return POCKET_MODELS.map((model) => choiceOption(t(model.labelKey), model.value, undefined, model.icon))
}

export function pocketVoices(t: Translate) {
  return POCKET_VOICES.map((voice) =>
    choiceOption(voice.name, voice.value, t('settings.voiceTts.voiceTag.female'), Venus),
  )
}
