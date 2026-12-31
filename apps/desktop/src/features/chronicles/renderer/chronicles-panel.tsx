import { EmptyState, GlassCard, GlassSection, GlassSelect, SectionHeader, StatusPill } from '@mika/sdk-ui/settings'
import { BookOpen, Feather, Library, MessagesSquare } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { configBool } from '../../../renderer/src/components/settings/settings-utils'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { requestChatSessionSync } from '../../../renderer/src/lib/chat-session-sync'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'
import { useUIStore } from '../../../renderer/src/store/useUIStore'
import type { ChatSessionSummary } from '../../../shared/electron-api-chat-types'
import { type ChronicleChapter, chroniclesApi, chroniclesErrorKey } from './chronicles-api'
import { ChroniclesChapter } from './chronicles-chapter'

type Props = {
  config: Record<string, unknown>
  onSave: (path: string, value: unknown) => Promise<void>
}

const PRIMARY =
  'mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-accent-rim bg-accent-soft px-4 py-2.5 text-xs font-bold text-accent-text transition hover:bg-accent/20 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'
const CHAIN_ITEM =
  'flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

export function ChroniclesPanel({ config }: Props) {
  const { t } = useI18n()
  const enabled = configBool(config, 'chronicles.enabled', true)
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([])
  const [selectedSessionId, setSelectedSessionId] = useState('')
  const [chapters, setChapters] = useState<ChronicleChapter[]>([])
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadChapters = useCallback(async () => {
    if (!enabled) {
      setChapters([])
      setActiveChapterId(null)
      setLoading(false)
      return
    }
    try {
      const data = await chroniclesApi.list()
      setChapters(data.chapters)
      setActiveChapterId((current) =>
        current && data.chapters.some((chapter) => chapter.id === current)
          ? current
          : (data.chapters.at(-1)?.id ?? null),
      )
      setError(null)
    } catch (err) {
      setError(t(chroniclesErrorKey(err)))
    } finally {
      setLoading(false)
    }
  }, [enabled, t])

  const loadSessions = useCallback(async () => {
    try {
      const data = await getElectronApi().runtime.listChatSessions()
      setSessions(data.sessions)
      setSelectedSessionId((current) =>
        current && data.sessions.some((session) => session.id === current)
          ? current
          : data.activeSessionId || data.sessions[0]?.id || '',
      )
    } catch (err) {
      setError(t(chroniclesErrorKey(err)))
    }
  }, [t])

  useEffect(() => {
    void loadChapters()
    const refresh = () => void loadChapters()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [loadChapters])

  useEffect(() => {
    void loadSessions()
    const refresh = () => void loadSessions()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [loadSessions])

  const sessionOptions = useMemo(
    () =>
      sessions.map((session) => ({
        value: session.id,
        label: session.title,
        description: t('settings.chronicles.sessions.messages', { count: session.messageCount }),
      })),
    [sessions, t],
  )

  const activeChapter = chapters.find((chapter) => chapter.id === activeChapterId) ?? null
  const parentTitle = activeChapter?.parentId
    ? (chapters.find((chapter) => chapter.id === activeChapter.parentId)?.title ?? null)
    : null

  const notify = (message: string, kind: 'success' | 'info' = 'success') => {
    useUIStore.getState().addNotification(kind, message)
  }

  const writeChapter = async () => {
    if (!selectedSessionId) return
    setBusy('write')
    setError(null)
    try {
      const chapter = await chroniclesApi.create(selectedSessionId)
      await loadChapters()
      setActiveChapterId(chapter.id)
      notify(t('settings.chronicles.notice.created'))
    } catch (err) {
      setError(t(chroniclesErrorKey(err)))
    } finally {
      setBusy(null)
    }
  }

  const choose = async (chapter: ChronicleChapter, index: number) => {
    setBusy(`choose:${chapter.id}`)
    setError(null)
    try {
      const child = await chroniclesApi.choose(chapter.id, index)
      await loadChapters()
      setActiveChapterId(child.id)
      notify(t('settings.chronicles.notice.continued'))
    } catch (err) {
      setError(t(chroniclesErrorKey(err)))
    } finally {
      setBusy(null)
    }
  }

  const listen = async (chapter: ChronicleChapter) => {
    setBusy('speak')
    setError(null)
    try {
      await chroniclesApi.speak(chapter.id)
      notify(t('settings.chronicles.notice.speaking'), 'info')
    } catch (err) {
      setError(t(chroniclesErrorKey(err)))
    } finally {
      setBusy(null)
    }
  }

  const backToChat = async (chapter: ChronicleChapter) => {
    setError(null)
    try {
      await getElectronApi().runtime.switchChatSession(chapter.sourceSessionId)
      setSelectedSessionId(chapter.sourceSessionId)
      requestChatSessionSync(chapter.sourceSessionId)
      notify(t('settings.chronicles.notice.switched'))
    } catch (err) {
      setError(t(chroniclesErrorKey(err)))
    }
  }

  return (
    <div className="space-y-6" data-testid="chronicles-panel">
      {!enabled && (
        <div
          role="status"
          className="rounded-xl border border-warn-rim bg-warn-soft p-3 text-xs leading-relaxed text-warn"
        >
          {t('settings.chronicles.panel.disabledNotice')}
        </div>
      )}
      {error && (
        <div
          role="alert"
          data-testid="chronicles-error"
          className="rounded-xl border border-warn-rim bg-warn-soft p-3 text-xs leading-relaxed text-warn"
        >
          {error}
        </div>
      )}

      <GlassSection
        title={t('settings.chronicles.sessions.title')}
        icon={MessagesSquare}
        description={t('settings.chronicles.panel.description')}
      >
        <div className="grid gap-3 md:grid-cols-[minmax(260px,320px)_minmax(0,1fr)]">
          <GlassCard data-testid="chronicles-sessions" hover={false}>
            <SectionHeader title={t('settings.chronicles.sessions.title')} className="mb-3" />
            {sessions.length === 0 ? (
              <EmptyState
                icon={MessagesSquare}
                title={t('settings.chronicles.sessions.empty')}
                hint={t('settings.chronicles.sessions.emptyHint')}
              />
            ) : (
              <GlassSelect
                label={t('settings.chronicles.sessions.label')}
                value={selectedSessionId}
                options={sessionOptions}
                onChange={setSelectedSessionId}
                disabled={busy !== null || !enabled}
              />
            )}
            <button
              type="button"
              data-testid="chronicles-write"
              className={PRIMARY}
              onClick={() => void writeChapter()}
              disabled={!selectedSessionId || busy !== null || !enabled || loading}
            >
              <Feather size={14} aria-hidden="true" />
              {t(busy === 'write' ? 'settings.chronicles.action.writing' : 'settings.chronicles.action.write')}
            </button>
          </GlassCard>

          <GlassCard data-testid="chronicles-chapter" hover={false}>
            {activeChapter ? (
              <ChroniclesChapter
                chapter={activeChapter}
                parentTitle={parentTitle}
                busy={!enabled ? 'disabled' : busy}
                onChoose={(index) => void choose(activeChapter, index)}
                onListen={() => void listen(activeChapter)}
                onBack={() => void backToChat(activeChapter)}
              />
            ) : (
              <EmptyState
                size="block"
                icon={BookOpen}
                title={t('settings.chronicles.empty.title')}
                hint={t('settings.chronicles.empty.hint')}
              />
            )}
          </GlassCard>
        </div>
      </GlassSection>

      <GlassSection
        title={t('settings.chronicles.chapters.title')}
        icon={Library}
        description={t('settings.chronicles.chapter.placeholder')}
      >
        <GlassCard span="full" hover={false} data-testid="chronicles-chain">
          {chapters.length === 0 ? (
            <EmptyState
              icon={Library}
              title={t('settings.chronicles.chapters.empty')}
              hint={t('settings.chronicles.chapters.emptyHint')}
            />
          ) : (
            <ol className="flex flex-col gap-2">
              {chapters.map((chapter, index) => {
                const active = chapter.id === activeChapterId
                return (
                  <li key={chapter.id}>
                    <button
                      type="button"
                      data-testid="chronicles-chain-item"
                      aria-current={active ? 'true' : undefined}
                      onClick={() => setActiveChapterId(chapter.id)}
                      className={`${CHAIN_ITEM} ${
                        active
                          ? 'border-accent-rim bg-accent-soft text-accent-text'
                          : 'border-border-subtle bg-surface-raise text-text-main hover:border-border-strong'
                      }`}
                    >
                      <span className="w-6 shrink-0 text-caption tabular-nums text-text-muted">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-semibold">{chapter.title}</span>
                      <StatusPill
                        variant={chapter.parentId ? 'neutral' : 'info'}
                        label={t(
                          chapter.parentId
                            ? 'settings.chronicles.chapters.continuation'
                            : 'settings.chronicles.chapters.root',
                        )}
                      />
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
        </GlassCard>
      </GlassSection>
    </div>
  )
}
