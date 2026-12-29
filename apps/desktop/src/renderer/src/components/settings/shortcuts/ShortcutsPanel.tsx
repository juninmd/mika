import { ConfirmButton, GlassCard, PageHero, SectionHeader } from '@mika/sdk-ui/settings'
import { RotateCcw } from 'lucide-react'
import { useI18n } from '../../../hooks/useI18n'
import { GLOBAL_SHORTCUTS, WINDOW_SHORTCUTS } from '../../../lib/app-shortcuts'
import { displayKey, useGlobalShortcutStates } from '../../../lib/shortcut-state'
import { GlobalShortcutRow } from './GlobalShortcutRow'
import { Keys } from './Keys'
import { useShortcutEditor } from './use-shortcut-editor'

function GlobalShortcuts() {
  const { t } = useI18n()
  const states = useGlobalShortcutStates()
  const editor = useShortcutEditor()
  const changed = GLOBAL_SHORTCUTS.some(({ id, accelerator }) => {
    const state = states.find((s) => s.id === id)
    return state && (!state.enabled || state.accelerator !== accelerator)
  })
  return (
    <GlassCard hover={false}>
      <SectionHeader
        title={t('settings.shortcuts.global')}
        actions={
          changed && (
            <ConfirmButton
              label={t('settings.shortcuts.reset')}
              ariaLabel={t('settings.shortcuts.reset')}
              icon={RotateCcw}
              disabled={editor.recording !== null}
              onConfirm={() => void editor.reset()}
            />
          )
        }
      />
      <p role="status" className="sr-only">
        {editor.recording ? t('settings.shortcuts.recording') : editor.saved}
      </p>
      <ul className="mm-stagger divide-y divide-border-subtle">
        {GLOBAL_SHORTCUTS.map((shortcut) => {
          const state = states.find((s) => s.id === shortcut.id)
          if (!state) return null
          return (
            <GlobalShortcutRow
              key={shortcut.id}
              shortcut={shortcut}
              state={state}
              recording={editor.recording === shortcut.id}
              problem={editor.problem?.id === shortcut.id ? editor.problem.text : undefined}
              onRecord={() => void editor.record(shortcut.id)}
              onCancel={editor.cancel}
              onToggle={(enabled) => void editor.toggle(shortcut.id, state.accelerator, enabled)}
            />
          )
        })}
      </ul>
    </GlassCard>
  )
}

function WindowShortcuts() {
  const { t } = useI18n()
  return (
    <GlassCard hover={false}>
      <SectionHeader title={t('settings.shortcuts.window')} description={t('settings.shortcuts.windowFixed')} />
      <ul className="mm-stagger divide-y divide-border-subtle">
        {WINDOW_SHORTCUTS.map((item) => (
          <li key={item.id} className="flex items-center gap-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-text-main">{t(item.label)}</p>
              <p className="text-caption leading-snug text-text-muted">{t(item.description)}</p>
            </div>
            <Keys combination={displayKey(item.accelerator)} />
          </li>
        ))}
      </ul>
    </GlassCard>
  )
}

/** Settings > Sistema > Atalhos: every key Mika answers to; the global ones can be changed or turned off. */
export function ShortcutsPanel() {
  const { t } = useI18n()
  return (
    <div className="space-y-6">
      <PageHero title={t('settings.shortcuts.title')} description={t('settings.shortcuts.description')} />
      <GlobalShortcuts />
      <WindowShortcuts />
    </div>
  )
}
