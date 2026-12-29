import { toDisplayError } from '@mika/sdk-ui'
import { GlassSection } from '@mika/sdk-ui/settings'
import { Palette } from 'lucide-react'
import { useCallback, useState } from 'react'
import { configStr } from '../../../renderer/src/components/settings/settings-utils'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { applyThemeById } from '../../../renderer/src/lib/apply-theme'
import { useUIStore } from '../../../renderer/src/store/useUIStore'
import { getTheme, THEMES } from '../../../renderer/src/themes'
import { ThemeCard } from './theme-card'
import { UserThemesSection } from './user-themes-section'

type ThemePickerPanelProps = {
  config?: Record<string, unknown>
  theme?: string
  onSave: (path: string, value: unknown) => Promise<void>
}

export function ThemePickerPanel(props: ThemePickerPanelProps) {
  const { t } = useI18n()
  const { onSave } = props
  const theme = props.theme ?? configStr(props.config ?? {}, 'character.theme', THEMES[0].id)
  const [saving, setSaving] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  // Legacy ids (cyberpunk, synthwave...) resolve to the theme actually painted.
  const displayTheme = getTheme(preview ?? theme).id

  const doSave = useCallback(
    async (path: string, value: unknown, previousValue?: unknown) => {
      setSaving(path)
      if (path === 'character.theme') applyThemeById(value as string)
      try {
        await onSave(path, value)
      } catch (err) {
        if (path === 'character.theme' && typeof previousValue === 'string') applyThemeById(previousValue)
        useUIStore
          .getState()
          .addNotification('error', toDisplayError(err, t('settings.character.themePanel.saveError')))
      } finally {
        setSaving(null)
        if (path === 'character.theme') setPreview(null)
      }
    },
    [onSave, t],
  )

  const pick = (id: string) => {
    const previousTheme = displayTheme
    setPreview(id)
    applyThemeById(id)
    void doSave('character.theme', id, previousTheme)
  }

  return (
    <GlassSection
      title={t('settings.character.field.theme.label')}
      icon={Palette}
      badge={t('settings.character.themePanel.badge')}
    >
      <div className="mm-stagger grid gap-3 sm:grid-cols-5">
        {THEMES.map((theme) => (
          <ThemeCard
            key={theme.id}
            theme={theme}
            active={displayTheme === theme.id}
            saving={saving === 'character.theme' && preview === theme.id}
            disabled={saving !== null}
            onPick={() => pick(theme.id)}
          />
        ))}
      </div>
      <UserThemesSection
        activeId={displayTheme}
        savingId={saving === 'character.theme' ? preview : null}
        busy={saving !== null}
        onPick={pick}
      />
    </GlassSection>
  )
}
