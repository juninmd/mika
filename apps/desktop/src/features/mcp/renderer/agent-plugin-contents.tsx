import type { AgentPluginIssue, AgentPluginView } from '@mika/sdk/contracts'
import { StatusPill } from '@mika/sdk-ui/settings'
import { Puzzle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { openExternalLink } from '../../../renderer/src/lib/shell-links'
import { BTN, MONO_CHIP } from './mcp-ui'

type T = ReturnType<typeof useI18n>['t']

/** Os cinco momentos da 1.1.0 em palavras de quem usa, não no nome do evento. */
function eventLabel(event: string, t: T): string {
  const labels: Record<string, string> = {
    SessionStart: t('settings.agentPlugins.event.sessionStart'),
    UserPromptSubmit: t('settings.agentPlugins.event.userPromptSubmit'),
    PreToolUse: t('settings.agentPlugins.event.preToolUse'),
    PostToolUse: t('settings.agentPlugins.event.postToolUse'),
    Stop: t('settings.agentPlugins.event.stop'),
  }
  return labels[event] ?? event
}

export function AgentPluginHeading({ plugin, children }: { plugin: AgentPluginView; children?: ReactNode }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-wrap items-center gap-2">
      {plugin.icon ? (
        <img src={plugin.icon} alt="" className="h-8 w-8 rounded-lg object-contain" />
      ) : (
        <Puzzle size={18} className="text-text-muted" aria-hidden="true" />
      )}
      <span className="font-bold text-sm text-text-main">{plugin.title}</span>
      {plugin.version && <StatusPill variant="inactive" label={`v${plugin.version}`} />}
      <StatusPill variant="info" label={t('settings.agentPlugins.spec', { version: plugin.spec })} />
      {children}
    </div>
  )
}

export function AgentPluginAbout({ plugin, source }: { plugin: AgentPluginView; source: string }) {
  const { t } = useI18n()
  const links = [
    [plugin.homepage ?? plugin.repository, t('settings.agentPlugins.homepage')],
    [plugin.privacyPolicyUrl, t('settings.agentPlugins.privacy')],
    [plugin.termsOfServiceUrl, t('settings.agentPlugins.terms')],
  ].filter((link): link is [string, string] => Boolean(link[0]))
  return (
    <>
      <p className="mt-1 break-all text-caption text-text-muted">
        {[plugin.author, plugin.license, source].filter(Boolean).join(' · ')}
      </p>
      {plugin.description && <p className="mt-1.5 text-caption text-text-main">{plugin.description}</p>}
      {links.length > 0 && (
        <div className="-ml-2 mt-1 flex flex-wrap gap-1">
          {links.map(([url, label]) => (
            <button
              key={label}
              type="button"
              className={BTN.subtle}
              onClick={() => void openExternalLink(url, t('settings.providerCredentials.getKeyError'))}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-3">
      <p className="font-bold text-caption text-text-muted uppercase tracking-[0.12em]">{title}</p>
      <ul className="mt-1.5 space-y-1.5" aria-label={title}>
        {children}
      </ul>
    </div>
  )
}

function ServerRow({ server, on }: { server: AgentPluginView['servers'][number]; on: boolean }) {
  const { t } = useI18n()
  return (
    <li className="text-caption text-text-main">
      <span className="flex flex-wrap items-center gap-2">
        {server.name}
        {on && server.status === 'connected' && (
          <StatusPill variant="ok" dot label={t('settings.mcp.status.connected')} />
        )}
        {on && server.status === 'stopped' && (
          <StatusPill variant="inactive" label={t('settings.mcp.status.stopped')} />
        )}
        {on && server.status === 'error' && <StatusPill variant="error" dot label={t('settings.mcp.status.error')} />}
      </span>
      <code className={`mt-1 block break-all ${MONO_CHIP}`}>{server.runs}</code>
      {on && server.error && <p className="mt-1 break-words text-danger">{server.error}</p>}
    </li>
  )
}

function Issues({ issues }: { issues: AgentPluginIssue[] }) {
  const { t } = useI18n()
  return (
    <Part title={t('settings.agentPlugins.issues')}>
      {issues.map((issue) => (
        <li key={`${issue.component}/${issue.item}/${issue.message}`} className="break-words text-caption text-warn">
          {[issue.item, issue.message].filter(Boolean).join(': ')}
        </li>
      ))}
    </Part>
  )
}

/** Tudo o que o pacote traz, com o comando de cada processo: é o que a pessoa aprova ao instalar. */
export function AgentPluginContents({ plugin, on = false }: { plugin: AgentPluginView; on?: boolean }) {
  const { t } = useI18n()
  return (
    <>
      {plugin.skills.length > 0 && (
        <Part title={t('settings.agentPlugins.skills')}>
          {plugin.skills.map((skill) => (
            <li key={skill.name} className="break-words text-caption text-text-muted">
              <span className="text-text-main">{skill.name}</span> {skill.description}
            </li>
          ))}
        </Part>
      )}
      {plugin.servers.length > 0 && (
        <Part title={t('settings.agentPlugins.servers')}>
          {plugin.servers.map((server) => (
            <ServerRow key={server.name} server={server} on={on} />
          ))}
        </Part>
      )}
      {plugin.hooks.length > 0 && (
        <Part title={t('settings.agentPlugins.hooks')}>
          {plugin.hooks.map((hook) => (
            <li key={`${hook.event}/${hook.runs}`} className="text-caption text-text-main">
              {eventLabel(hook.event, t)}
              <code className={`mt-1 block break-all ${MONO_CHIP}`}>{hook.runs}</code>
            </li>
          ))}
        </Part>
      )}
      {plugin.issues.length > 0 && <Issues issues={plugin.issues} />}
    </>
  )
}
