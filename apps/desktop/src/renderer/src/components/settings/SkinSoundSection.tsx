import { Volume2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { soundVolumeFromConfig } from '../../lib/emote-sounds'
import { SoundPlayer } from '../../lib/sound-player'
import { GlassSection, GlassSlider, GlassToggle } from './ds'
import { configBool, configNum } from './settings-utils'

type Props = {
  config: Record<string, unknown>
  save: (path: string, value: unknown) => Promise<void>
}

/** Sound of the emotes (`useEmoteSounds` reads it in the main window), with a sample at the chosen volume. */
export function SkinSoundSection({ config, save }: Props) {
  const { t } = useI18n()
  const playerRef = useRef<SoundPlayer | null>(null)
  useEffect(() => () => playerRef.current?.dispose(), [])
  const enabled = configBool(config, 'character.soundEnabled', true)
  const volume = configNum(config, 'character.soundVolume', 50)
  const playSample = () => {
    playerRef.current ??= new SoundPlayer()
    void playerRef.current.play('tomato', soundVolumeFromConfig(enabled, volume))
  }
  return (
    <GlassSection
      title={t('settings.skin.sound.title')}
      icon={Volume2}
      description={t('settings.skin.sound.description')}
      actions={
        <button
          type="button"
          onClick={playSample}
          disabled={!enabled || volume === 0}
          className="rounded-lg border border-border-subtle bg-surface-raise px-2.5 py-1 text-caption font-semibold text-text-main transition hover:border-border-strong hover:bg-surface-raise-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus active:scale-95 disabled:opacity-60"
        >
          {t('settings.skin.sound.sample')}
        </button>
      }
    >
      <div className="grid gap-4 md:grid-cols-2">
        <GlassToggle
          label={t('settings.character.field.soundEnabled.label')}
          description={t('settings.character.field.soundEnabled.description')}
          configPath="character.soundEnabled"
          value={enabled}
          onSave={save}
        />
        <GlassSlider
          label={t('settings.character.field.soundVolume.label')}
          description={t('settings.character.field.soundVolume.description')}
          configPath="character.soundVolume"
          config={config}
          value={volume}
          min={0}
          max={100}
          step={5}
          minLabel={t('settings.skin.sound.quiet')}
          maxLabel={t('settings.skin.sound.loud')}
          disabled={!enabled}
          onSave={save}
        />
      </div>
    </GlassSection>
  )
}
