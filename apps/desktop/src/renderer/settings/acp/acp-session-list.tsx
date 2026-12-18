import { GlassCard, StatusPill } from '@mika/sdk-ui/settings'
import { MessageSquarePlus, RotateCcw, X } from 'lucide-react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import { sessionTitle } from '../../src/lib/acp-session-helpers'
import { statusLabelKey, statusVariant } from './acp-view'
import type { AcpScreen } from './use-acp-screen'

export function AcpSessionList({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const noAgents = !screen.view || screen.view.acpAgents.length === 0
  return (
    <GlassCard hover={false} className="flex min-h-[420px] flex-col gap-3 p-3" data-testid="acp-session-list">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold uppercase tracking-[0.12em] text-text-main">
          {t('settings.acp.sessions.title')}
        </h4>
        <button
          type="button"
          data-testid="acp-new-session"
          className={BTN.ghost}
          disabled={screen.busy || noAgents}
          onClick={() => screen.selectSession(null)}
        >
          <MessageSquarePlus size={13} aria-hidden="true" />
          {t('settings.acp.sessions.new')}
        </button>
      </div>

      {screen.sessions.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-subtle px-3 py-6 text-center text-caption text-text-muted">
          {t('settings.acp.sessions.empty')}
        </p>
      ) : (
        <ul className="space-y-2 overflow-y-auto">
          {screen.sessions.map((session) => {
            const active = screen.activeSession?.id === session.id
            const live = screen.isLive(session)
            return (
              <li
                key={session.id}
                data-testid={`acp-session-${session.id}`}
                className={`rounded-lg border p-2 transition ${
                  active ? 'border-accent-rim bg-accent-soft' : 'border-border-subtle bg-surface-raise/50'
                }`}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    onClick={() => screen.selectSession(session.id)}
                  >
                    <span className="block truncate text-sm font-semibold text-text-main">{sessionTitle(session)}</span>
                    <span className="mt-0.5 block truncate font-mono text-caption text-text-muted" title={session.cwd}>
                      {session.cwd || t('settings.acp.sessions.noCwd')}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                      <StatusPill
                        variant={statusVariant(session.status)}
                        dot
                        label={t(statusLabelKey(session.status))}
                      />
                      {session.model && <span className="truncate text-caption text-text-muted">{session.model}</span>}
                    </span>
                  </button>
                  <div className="flex shrink-0 flex-col gap-1">
                    {!live && (
                      <button
                        type="button"
                        className={BTN.icon}
                        disabled={screen.busy}
                        title={t('settings.acp.sessions.resume')}
                        aria-label={`${t('settings.acp.sessions.resume')} ${sessionTitle(session)}`}
                        onClick={() => void screen.resumeSession(session)}
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                      </button>
                    )}
                    {live && (
                      <button
                        type="button"
                        className={BTN.icon}
                        disabled={screen.busy}
                        title={t('settings.acp.sessions.close')}
                        aria-label={`${t('settings.acp.sessions.close')} ${sessionTitle(session)}`}
                        onClick={() => void screen.closeSession(session)}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </GlassCard>
  )
}
