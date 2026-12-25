import { Wand2 } from 'lucide-react'
import { useI18n } from '../../../hooks/useI18n'
import { AVATAR_MODELS, resolveLive2DModelPath } from '../../live2d/model-path'
import { PageHero, StatusPill } from '../ds'
import { SkinDeskSection } from '../SkinDeskSection'
import { SkinFestiveSection } from '../SkinFestiveSection'
import { SkinMusicSection } from '../SkinMusicSection'
import { SkinRenderSection } from '../SkinRenderSection'
import { SkinSoundSection } from '../SkinSoundSection'
import { SkinWindSection } from '../SkinWindSection'
import { configStr } from '../settings-utils'
import { ModelStation } from './ModelStation'
import { StudioChangeBar } from './StudioChangeBar'
import { resolveSkinLabel } from './skin-catalog'
import { useChangeJournal } from './useChangeJournal'

type SkinPanelProps = {
  config: Record<string, unknown>
  saveSetting: (path: string, value: unknown) => Promise<void>
}

export function SkinPanel({ config, saveSetting }: SkinPanelProps) {
  const { t } = useI18n()
  const journal = useChangeJournal(config, saveSetting)

  const resolvedPath = resolveLive2DModelPath({
    modelName: configStr(config, 'character.modelName'),
    modelPath: configStr(config, 'character.modelPath'),
  })
  const activeModel = AVATAR_MODELS.find((m) => m.path === resolvedPath)
  const kind = resolvedPath.toLowerCase().endsWith('.vrm')
    ? 'vrm'
    : resolvedPath.startsWith('sprite/')
      ? 'sprite'
      : 'live2d'

  return (
    <section aria-label={t('settings.skin.panel.ariaLabel')} className="space-y-6">
      <PageHero
        icon={Wand2}
        title={t('settings.skin.panel.title')}
        description={t('settings.skin.panel.description')}
        pills={
          <>
            <StatusPill variant="accent" label={t(`settings.skin.kind.${kind}Short` as Parameters<typeof t>[0])} />
            <StatusPill
              variant={activeModel ? 'ok' : 'info'}
              label={activeModel ? resolveSkinLabel(activeModel, t) : t('settings.skin.panel.customModel')}
              dot
            />
            <StatusPill
              variant="neutral"
              label={t('settings.skin.panel.modelCount').replace('{{count}}', String(AVATAR_MODELS.length))}
            />
          </>
        }
        note={t('settings.skin.panel.heroNote')}
      />

      <ModelStation config={config} save={journal.trackedSave} />

      <SkinFestiveSection config={config} save={saveSetting} />

      <SkinWindSection config={config} save={saveSetting} />

      <SkinSoundSection config={config} save={saveSetting} />

      <SkinMusicSection config={config} save={saveSetting} />

      {kind === 'vrm' && <SkinDeskSection config={config} save={saveSetting} />}

      <SkinRenderSection config={config} save={saveSetting} />

      <StudioChangeBar journal={journal} />
    </section>
  )
}
