import { StatusPill } from '@mika/sdk-ui/settings'
import { FolderOpen } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'
import { useUserThemeStore } from '../../../renderer/src/user-themes'
import { ThemeCard } from './theme-card'

type UserThemesSectionProps = {
  activeId: string
  savingId: string | null
  busy: boolean
  onPick: (id: string) => void
}

/** Temas que o usuário (ou outro programa) escreveu em `<app_data>/themes/*.json`. */
export function UserThemesSection({ activeId, savingId, busy, onPick }: UserThemesSectionProps) {
  const { t } = useI18n()
  const { dir, entries, themes } = useUserThemeStore()
  const [openError, setOpenError] = useState<string | null>(null)
  const broken = entries.filter((entry) => entry.error)

  const openDir = () => {
    setOpenError(null)
    getElectronApi()
      .runtime.openUserThemesDir()
      .catch(() => setOpenError(t('settings.character.userThemes.openFailed')))
  }

  return (
    <div className="mt-5 space-y-3" data-testid="user-themes">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-caption font-bold uppercase tracking-[0.12em] text-text-muted">
          {t('settings.character.userThemes.title')}
        </h4>
        <button
          type="button"
          onClick={openDir}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle px-2.5 py-1 text-caption text-text-muted hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <FolderOpen size={13} aria-hidden="true" />
          {t('settings.character.userThemes.openDir')}
        </button>
      </div>
      <p className="break-all text-caption text-text-muted">
        {t('settings.character.userThemes.hint', { dir: dir ?? '<app_data>/themes' })}
      </p>
      {openError && (
        <p role="alert" className="text-caption text-danger">
          {openError}
        </p>
      )}
      {themes.length > 0 && (
        <div className="mm-stagger grid gap-3 sm:grid-cols-5">
          {themes.map((theme) => (
            <ThemeCard
              key={theme.id}
              theme={theme}
              active={activeId === theme.id}
              saving={savingId === theme.id}
              disabled={busy}
              onPick={() => onPick(theme.id)}
            />
          ))}
        </div>
      )}
      {broken.length > 0 && (
        <ul className="space-y-1.5" aria-label={t('settings.character.userThemes.invalidTitle')}>
          {broken.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center gap-2 text-caption text-text-muted">
              <StatusPill variant="error" dot label={`${entry.id}.json`} />
              <span className="break-words">{entry.error}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
