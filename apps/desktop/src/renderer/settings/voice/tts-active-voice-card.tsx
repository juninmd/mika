import { getLocale } from '@mika/sdk/i18n'
import { GlassCard, StatusPill } from '@mika/sdk-ui/settings'
import { AudioLines } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Translate } from '../../src/hooks/useI18n'
import { getElectronApi } from '../../src/lib/shell-api'
import type { ElevenVoice } from './eleven-labs-voice'
import { pocketVoices } from './tts-pocket-options'
import {
  azureVoices,
  googleVoices,
  phononVoices,
  piperVoices,
  providerOptions,
  supertonicVoices,
} from './tts-provider-constants'
import type { resolveTtsFields } from './tts-provider-fields'

type Fields = ReturnType<typeof resolveTtsFields>

/** Name of the voice the active provider will speak with (what the user picked, not the raw id when known). */
export function activeVoiceName(t: Translate, f: Fields): string {
  const named = (options: { label: string; value: string }[], value: string) =>
    options.find((option) => option.value === value)?.label ?? value
  switch (f.ttsProvider) {
    case 'piper':
      return named(piperVoices(t, f.piperVoice), f.piperVoice)
    case 'supertonic':
      return named(supertonicVoices(t), f.supertonicVoice)
    case 'phonon':
      return named(phononVoices(t), f.phononVoice)
    case 'pocket':
      return named(pocketVoices(t), f.pocketVoice)
    case 'kokoro':
      return 'Dora'
    case 'azure-tts':
      return named(azureVoices(t, getLocale(), f.azureTtsVoice), f.azureTtsVoice)
    case 'google-tts':
      return named(googleVoices(t, getLocale(), f.googleTtsVoice), f.googleTtsVoice)
    case 'elevenlabs':
      return f.elevenLabsVoiceId
    case 'openai-tts':
      return f.openaiTtsVoice
    default:
      return ''
  }
}

/** ElevenLabs only stores the voice id; the catalog the picker below reads has its name. */
function useElevenLabsVoiceName(fields: Fields): string | null {
  const [name, setName] = useState<string | null>(null)
  const { ttsProvider, elevenLabsApiKey: apiKey, elevenLabsVoiceId: voiceId } = fields
  useEffect(() => {
    setName(null)
    if (ttsProvider !== 'elevenlabs' || !apiKey) return
    let current = true
    getElectronApi()
      .runtime.getElevenLabsVoices({ apiKey })
      .then((res) => {
        const voices = (res.ok ? (res.voices ?? []) : []) as ElevenVoice[]
        if (current) setName(voices.find((v) => v.voice_id === voiceId)?.name ?? null)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [ttsProvider, apiKey, voiceId])
  return name
}

/** Always-visible "which voice is speaking now", so the choice below never has to be hunted for. */
export function TtsActiveVoiceCard({ t, fields }: { t: Translate; fields: Fields }) {
  const provider = providerOptions(t).find((p) => p.id === fields.ttsProvider)
  const elevenName = useElevenLabsVoiceName(fields)
  const voice = elevenName ?? activeVoiceName(t, fields)
  return (
    <GlassCard span="full" accent hover={false}>
      <div className="flex flex-wrap items-center gap-4" data-testid="tts-active-voice">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-accent-rim bg-accent-soft text-accent">
          <AudioLines size={22} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-caption font-semibold text-accent">{t('settings.voiceTts.activeVoice.kicker')}</p>
          <p className="truncate text-lg font-semibold text-text-main" title={voice}>
            {voice || provider?.label}
          </p>
          {voice && <p className="truncate text-caption text-text-muted">{provider?.label}</p>}
        </div>
        <StatusPill variant="ok" label={t('settings.voiceTts.activeVoice.badge')} dot />
      </div>
    </GlassCard>
  )
}
