import { GlassCard, GlassToggle, SectionLabel } from '@mika/sdk-ui/settings'
import { Brain, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { configBool } from '../../src/components/settings/settings-utils'
import { useI18n } from '../../src/hooks/useI18n'
import { rendererLog } from '../../src/lib/renderer-logger'
import { getElectronApi } from '../../src/lib/shell-api'
import { ErrorNote } from './memory-panel-cards'
import type { MemoryPanelProps, SnapshotData } from './memory-panel-sections'

type Thought = { at: number; userContent: string; text: string }

/** Reloads with the panel's own refresh and when the user comes back from talking to her in the main window. */
function useThoughts(snapshot: SnapshotData | null) {
  const [thoughts, setThoughts] = useState<Thought[]>([])
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      const args = { action: 'thoughts' }
      const result = await getElectronApi().runtime.executeTool<{ thoughts?: Thought[] }>('memory_console', args)
      setFailed(!result.success)
      if (result.success) setThoughts(result.data?.thoughts ?? [])
    } catch (err) {
      rendererLog.error('thoughts load failed', err)
      setFailed(true)
    }
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new snapshot means the panel was refreshed
  useEffect(() => {
    void load()
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [load, snapshot])

  return { thoughts, failed }
}

function ThoughtItem({ thought }: { thought: Thought }) {
  const { locale } = useI18n()
  const time = new Date(thought.at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  return (
    <details className="group rounded-lg border border-border-subtle bg-surface-raise" data-testid="memory-thought">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-sm text-text-main transition hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
        <ChevronRight
          size={14}
          aria-hidden="true"
          className="shrink-0 text-text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none"
        />
        <span className="min-w-0 flex-1 truncate">{thought.userContent}</span>
        <span className="shrink-0 text-caption tabular-nums text-text-muted">{time}</span>
      </summary>
      <p className="max-h-72 overflow-auto whitespace-pre-wrap break-words border-t border-border-subtle px-3 py-2 text-caption leading-relaxed text-text-muted">
        {thought.text}
      </p>
    </details>
  )
}

/** What she thought before each of the latest replies, one accordion row per reply. */
export function MemoryThoughtsCard({ config, onSave, snapshot }: MemoryPanelProps & { snapshot: SnapshotData | null }) {
  const { t } = useI18n()
  const { thoughts, failed } = useThoughts(snapshot)

  return (
    <GlassCard hover={false} span="full">
      <SectionLabel icon={Brain} count={thoughts.length}>
        {t('settings.memory.thoughts.title')}
      </SectionLabel>
      <p className="text-caption text-text-muted">{t('settings.memory.thoughts.description')}</p>
      <div className="mt-3 space-y-1.5" data-testid="memory-thoughts">
        {failed && <ErrorNote message={t('settings.memoryConsole.error.load')} />}
        {!failed && thoughts.length === 0 && (
          <p className="text-xs text-text-muted">{t('settings.memory.thoughts.empty')}</p>
        )}
        {thoughts.map((thought) => (
          <ThoughtItem key={thought.at} thought={thought} />
        ))}
      </div>
      <div className="mt-4">
        <GlassToggle
          label={t('settings.llm.field.enableThinking.label')}
          description={t('settings.memory.thoughts.toggleHint')}
          configPath="llm.enableThinking"
          value={configBool(config, 'llm.enableThinking')}
          onSave={onSave}
        />
      </div>
    </GlassCard>
  )
}
