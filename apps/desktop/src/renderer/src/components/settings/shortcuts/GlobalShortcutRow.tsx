import type { GlobalShortcutState } from '@mika/sdk/contracts'
import { GlassToggle, StatusPill } from '@mika/sdk-ui/settings'
import { useI18n } from '../../../hooks/useI18n'
import type { AppShortcut } from '../../../lib/app-shortcuts'
import { displayKey } from '../../../lib/shortcut-state'
import { Keys } from './Keys'

const BUTTON =
  'rounded-lg border border-border-strong bg-surface-raise px-3 py-1.5 text-caption font-bold text-text-main transition hover:border-accent-rim hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50'

interface Props {
  shortcut: AppShortcut
  state: GlobalShortcutState
  recording: boolean
  /** Why the last change was refused; stays until the next try. */
  problem: string | undefined
  onRecord: () => void
  onCancel: () => void
  onToggle: (enabled: boolean) => void
}

function ShortcutText({ shortcut, problem }: Pick<Props, 'shortcut' | 'problem'>) {
  const { t } = useI18n()
  return (
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-text-main">
        {t(shortcut.label)}
        {shortcut.hold && <StatusPill variant="accent" label={t('settings.shortcuts.holdBadge')} />}
      </p>
      <p className="text-caption leading-snug text-text-muted">{t(shortcut.description)}</p>
      {problem && (
        <p role="alert" className="mt-1 text-caption leading-snug text-warn">
          {problem}
        </p>
      )}
    </div>
  )
}

export function GlobalShortcutRow({ shortcut, state, recording, problem, onRecord, onCancel, onToggle }: Props) {
  const { t } = useI18n()
  const label = t(shortcut.label)
  const busy = state.enabled && !state.active ? t('settings.shortcuts.notActive') : undefined
  return (
    <li data-shortcut={shortcut.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <ShortcutText shortcut={shortcut} problem={problem ?? busy} />
      <div className="flex shrink-0 items-center gap-3">
        {recording ? (
          <span className="animate-pulse whitespace-nowrap text-caption font-semibold text-accent-text motion-reduce:animate-none">
            {t('settings.shortcuts.recording')}
          </span>
        ) : (
          <Keys combination={displayKey(state.accelerator)} off={!state.enabled} />
        )}
        <button
          type="button"
          aria-label={`${t(recording ? 'button.cancel' : 'settings.shortcuts.change')}: ${label}`}
          onClick={recording ? onCancel : onRecord}
          className={BUTTON}
        >
          {t(recording ? 'button.cancel' : 'settings.shortcuts.change')}
        </button>
        <div className="shrink-0">
          <GlassToggle hideLabel label={label} value={state.enabled} disabled={recording} onChange={onToggle} />
        </div>
      </div>
    </li>
  )
}
