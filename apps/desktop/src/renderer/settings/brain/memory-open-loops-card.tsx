import { GlassCard, SectionLabel } from '@mika/sdk-ui/settings'
import { MessageCircleQuestion, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import { rendererLog } from '../../src/lib/renderer-logger'
import { getElectronApi } from '../../src/lib/shell-api'

type OpenLoop = { id: string; text: string; createdAt: number }

const callConsole = <T,>(args: Record<string, unknown>) =>
  getElectronApi().runtime.executeTool<T>('memory_console', args)

/** What the user left pending: Mika may bring it up later, once, and each item can be deleted here. */
export function MemoryOpenLoopsCard() {
  const { t } = useI18n()
  const [items, setItems] = useState<OpenLoop[]>([])

  const load = useCallback(async () => {
    try {
      const result = await callConsole<{ openLoops?: OpenLoop[] }>({ action: 'open_loops' })
      setItems(result.success ? (result.data?.openLoops ?? []) : [])
    } catch (err) {
      rendererLog.error('open loops load failed', err)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const remove = async (id: string) => {
    try {
      await callConsole({ action: 'delete_open_loop', id })
    } catch (err) {
      rendererLog.error('open loop delete failed', err)
    }
    await load()
  }

  return (
    <GlassCard>
      <SectionLabel icon={MessageCircleQuestion} count={items.length}>
        {t('settings.memory.openLoops.title')}
      </SectionLabel>
      <p className="text-caption text-text-muted">{t('settings.memory.openLoops.description')}</p>
      <ul className="mm-stagger mt-3 space-y-1.5" data-testid="memory-open-loops">
        {items.length === 0 && <li className="text-xs text-text-muted">{t('settings.memory.openLoops.empty')}</li>}
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-raise px-3 py-2 text-sm text-text-main"
          >
            <span className="min-w-0 break-words">{item.text}</span>
            <button
              type="button"
              onClick={() => void remove(item.id)}
              aria-label={t('settings.memory.openLoops.delete', { text: item.text })}
              className="shrink-0 rounded-md p-1.5 text-text-muted hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </GlassCard>
  )
}
