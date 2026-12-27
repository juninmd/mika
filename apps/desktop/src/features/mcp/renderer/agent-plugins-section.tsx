import type { InstalledAgentPlugin } from '@mika/sdk/contracts'
import { AuroraField, ConfirmButton, EmptyState, GlassCard, GlassSection, GlassToggle } from '@mika/sdk-ui/settings'
import { Blocks, Download, FolderOpen, PackageOpen, Search, Trash2 } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { AgentPluginAbout, AgentPluginContents, AgentPluginHeading } from './agent-plugin-contents'
import { BTN } from './mcp-ui'
import { type InspectedAgentPlugin, useAgentPlugins } from './use-agent-plugins'

const originLabel = (source: string, sha: string | null) => (sha ? `${source}@${sha.slice(0, 7)}` : source)

const TONES = {
  danger: 'border-danger-rim bg-danger-soft text-danger',
  warn: 'border-warn-rim bg-warn-soft text-warn',
  ok: 'border-ok-rim bg-ok-soft text-text-main',
} as const

function Notice({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <p
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`break-words rounded-xl border px-4 py-2.5 text-caption ${TONES[tone]}`}
    >
      {children}
    </p>
  )
}

function Preview({ data, busy, onInstall }: { data: InspectedAgentPlugin; busy: boolean; onInstall: () => void }) {
  const { t } = useI18n()
  return (
    <GlassCard hover={false} data-testid="agent-plugin-preview">
      <AgentPluginHeading plugin={data.plugin} />
      <AgentPluginAbout plugin={data.plugin} source={originLabel(data.source, data.sha)} />
      <AgentPluginContents plugin={data.plugin} />
      <p className="mt-3 text-caption text-text-muted">{t('settings.agentPlugins.installsOff')}</p>
      <button type="button" className={`mt-3 ${BTN.primary}`} disabled={busy} onClick={onInstall}>
        <Download size={13} aria-hidden="true" />
        {data.installed ? t('settings.agentPlugins.update') : t('settings.agentPlugins.install')}
      </button>
    </GlassCard>
  )
}

type InstalledProps = {
  item: InstalledAgentPlugin
  busy: boolean
  onToggle: (enabled: boolean) => void
  onRemove: () => void
}

function Installed({ item, busy, onToggle, onRemove }: InstalledProps) {
  const { t } = useI18n()
  const { plugin, failure } = item
  const title = plugin?.title ?? item.name
  return (
    <li>
      <GlassCard hover={false} data-testid={`agent-plugin-${item.name}`}>
        {plugin && <AgentPluginHeading plugin={plugin} />}
        {plugin && <AgentPluginAbout plugin={plugin} source={originLabel(item.source, item.sha)} />}
        <div className="mt-2">
          <GlassToggle
            label={t('settings.agentPlugins.enable', { name: title })}
            value={item.enabled}
            // Um pacote que não abre mais ainda pode ser desligado, só não ligado.
            disabled={busy || (!plugin && !item.enabled)}
            onChange={onToggle}
          />
        </div>
        {item.error && <p className="mt-1.5 break-words text-caption text-danger">{item.error}</p>}
        {failure && (
          <p className="mt-1.5 break-words text-caption text-danger">
            {t('settings.agentPlugins.lastFailure', { event: failure.event, error: failure.error })}
          </p>
        )}
        {plugin && <AgentPluginContents plugin={plugin} on={item.enabled} />}
        <div className="mt-3 flex justify-end">
          <ConfirmButton
            icon={Trash2}
            label={t('settings.agentPlugins.remove')}
            ariaLabel={t('settings.agentPlugins.removeAria', { name: title })}
            disabled={busy}
            onConfirm={onRemove}
            className={BTN.ghost}
          />
        </div>
      </GlassCard>
    </li>
  )
}

function InstalledList({ plugins }: { plugins: ReturnType<typeof useAgentPlugins> }) {
  const { t } = useI18n()
  const { listing, busy, inspected } = plugins
  if (!listing) return null
  if (listing.plugins.length === 0) {
    if (inspected) return null
    return (
      <EmptyState
        icon={PackageOpen}
        title={t('settings.agentPlugins.emptyTitle')}
        hint={t('settings.agentPlugins.emptyHint')}
      />
    )
  }
  const running = listing.plugins.filter((item) => item.enabled && item.plugin)
  const waitsForMcp = !listing.mcpEnabled && running.some((item) => item.plugin?.servers.length)
  const waitsForNetwork = listing.offlineMode && running.some((item) => item.plugin?.hooks.length)
  return (
    <>
      {waitsForMcp && <Notice tone="warn">{t('settings.agentPlugins.mcpOff')}</Notice>}
      {waitsForNetwork && <Notice tone="warn">{t('settings.agentPlugins.offline')}</Notice>}
      <ul className="space-y-3" aria-label={t('settings.agentPlugins.installedList')}>
        {listing.plugins.map((item) => (
          <Installed
            key={item.name}
            item={item}
            busy={busy !== 'idle'}
            onToggle={(enabled) => void plugins.toggle(item.name, enabled)}
            onRemove={() => void plugins.remove(item.name)}
          />
        ))}
      </ul>
    </>
  )
}

/** Agent Plugins (padrão aberto, 1.0 e 1.1): ver o que o pacote faz, instalar e ligar. */
export function AgentPluginsSection() {
  const { t } = useI18n()
  const plugins = useAgentPlugins()
  const [source, setSource] = useState('')
  const idle = plugins.busy === 'idle'
  const inspect = () => idle && source.trim() && void plugins.inspect(source)
  return (
    <GlassSection
      title={t('settings.agentPlugins.title')}
      icon={Blocks}
      badge={plugins.listing ? String(plugins.listing.plugins.length) : undefined}
      description={t('settings.agentPlugins.description')}
    >
      <div className="space-y-3" data-testid="agent-plugins-section">
        <AuroraField
          label={t('settings.agentPlugins.sourceLabel')}
          description={t('settings.agentPlugins.sourceHelp')}
          placeholder="github:owner/repo//plugin"
          value={source}
          onChange={setSource}
          onSubmit={inspect}
          trailing={
            <span className="flex gap-1.5">
              <button
                type="button"
                className={BTN.ghost}
                disabled={!idle}
                onClick={() => void plugins.pickFolder(setSource)}
              >
                <FolderOpen size={13} aria-hidden="true" />
                {t('settings.agentPlugins.pickFolder')}
              </button>
              <button type="button" className={BTN.ghost} disabled={!idle || !source.trim()} onClick={inspect}>
                <Search size={13} aria-hidden="true" />
                {plugins.busy === 'inspecting' ? t('settings.agentPlugins.reading') : t('settings.agentPlugins.read')}
              </button>
            </span>
          }
        />
        {plugins.error && <Notice tone="danger">{plugins.error}</Notice>}
        {plugins.installedTitle && (
          <Notice tone="ok">{t('settings.agentPlugins.installed', { name: plugins.installedTitle })}</Notice>
        )}
        {plugins.inspected && (
          <Preview data={plugins.inspected} busy={!idle} onInstall={() => void plugins.install()} />
        )}
        <InstalledList plugins={plugins} />
      </div>
    </GlassSection>
  )
}
