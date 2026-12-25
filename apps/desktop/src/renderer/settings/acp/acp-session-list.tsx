import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import { Folder, RotateCcw, Sparkles, SquarePen, X } from 'lucide-react'
import { HarnessIcon } from '../../src/components/acp/HarnessIcon'
import { useI18n } from '../../src/hooks/useI18n'
import { isDelegatedSession, neverOpened } from '../../src/lib/acp-session-helpers'
import { ICON_BUTTON } from './acp-styles'
import { groupByProject } from './acp-transcript'
import { basename, shortAge, statusDotClass, statusLabelKey } from './acp-view'
import type { AcpScreen } from './use-acp-screen'

function RowAction({ screen, session }: { screen: AcpScreen; session: AcpSessionMetadata }) {
  const { t } = useI18n()
  if (neverOpened(session)) return null
  const live = screen.isLive(session)
  const Icon = live ? X : RotateCcw
  const label = t(live ? 'settings.acp.sessions.close' : 'settings.acp.sessions.resume')
  return (
    <button
      type="button"
      className={`${ICON_BUTTON} absolute right-1 top-1/2 -translate-y-1/2 bg-popover opacity-0 focus-visible:opacity-100 group-hover:opacity-100`}
      disabled={screen.busy}
      title={label}
      aria-label={`${label} ${screen.titleOf(session)}`}
      onClick={() => void (live ? screen.closeSession(session) : screen.resumeSession(session))}
    >
      <Icon size={14} aria-hidden="true" />
    </button>
  )
}

function SessionRow({ screen, session }: { screen: AcpScreen; session: AcpSessionMetadata }) {
  const { t, locale } = useI18n()
  const active = screen.activeSession?.id === session.id
  const title = screen.titleOf(session)
  const agent = session.agentName || session.agentId
  const icon = <HarnessIcon id={session.agentId} name={session.agentName} size={12} />
  return (
    <li data-testid={`acp-session-${session.id}`} className="group relative">
      <button
        type="button"
        aria-current={active ? 'true' : undefined}
        onClick={() => screen.selectSession(session.id)}
        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
          active
            ? 'bg-surface-raise-strong text-text-main'
            : 'text-text-muted hover:bg-surface-raise hover:text-text-main'
        }`}
      >
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${statusDotClass(session.status)}`} />
        <span className="sr-only">{t(statusLabelKey(session.status))}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-caption">
            {agent === title && icon}
            <span className="truncate">{title}</span>
          </span>
          {agent !== title && (
            <span className="flex items-center gap-1.5 text-caption text-text-subtle">
              {icon}
              <span className="truncate">{agent}</span>
            </span>
          )}
        </span>
        <span className="shrink-0 text-caption tabular-nums text-text-subtle">
          {shortAge(Number(session.updatedAt), locale)}
        </span>
      </button>
      <RowAction screen={screen} session={session} />
    </li>
  )
}

function ProjectGroup({ screen, cwd, sessions }: { screen: AcpScreen; cwd: string; sessions: AcpSessionMetadata[] }) {
  const { t } = useI18n()
  const delegated = sessions.every(isDelegatedSession)
  const Icon = delegated ? Sparkles : Folder
  const label = delegated ? t('settings.acp.sessions.delegated') : t('settings.acp.sessions.noCwd')
  return (
    <section>
      <h4
        title={cwd || undefined}
        className="flex items-center gap-1.5 px-2.5 pb-1 font-sans text-caption font-medium text-text-subtle"
      >
        <Icon size={12} aria-hidden="true" />
        <span className="truncate">{cwd ? basename(cwd) : label}</span>
      </h4>
      <ul className="space-y-0.5">
        {sessions.map((session) => (
          <SessionRow key={session.id} screen={screen} session={session} />
        ))}
      </ul>
    </section>
  )
}

export function AcpSessionList({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  return (
    <nav
      data-testid="acp-session-list"
      aria-label={t('settings.acp.sessions.title')}
      className="flex w-60 shrink-0 flex-col border-r border-border-subtle"
    >
      <div className="p-2">
        <button
          type="button"
          data-testid="acp-new-session"
          disabled={screen.busy}
          aria-current={screen.activeSession ? undefined : 'true'}
          onClick={() => screen.selectSession(null)}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-caption font-medium text-text-main transition hover:bg-surface-raise focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50 aria-[current]:bg-surface-raise-strong"
        >
          <SquarePen size={15} aria-hidden="true" />
          {t('settings.acp.sessions.new')}
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2 pb-3 pt-1 [scrollbar-width:thin]">
        {screen.sessions.length === 0 && (
          <p className="px-2.5 text-caption text-text-subtle">{t('settings.acp.sessions.empty')}</p>
        )}
        {groupByProject(screen.sessions).map((group) => (
          <ProjectGroup key={group.cwd} screen={screen} {...group} />
        ))}
      </div>
    </nav>
  )
}
