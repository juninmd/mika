import type { ExtensionContribution, InstalledExtension } from '@mika/sdk/contracts'
import {
  AuroraField,
  ConfirmButton,
  EmptyState,
  GlassCard,
  GlassSection,
  GlassToggle,
  StatusPill,
} from '@mika/sdk-ui/settings'
import { Download, PackageOpen, Puzzle, Search, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { BTN, MONO_CHIP } from './mcp-ui'
import { type InspectedExtension, useExtensions } from './use-extensions'

function ContributionRow({
  item,
  checked,
  onToggle,
}: {
  item: ExtensionContribution
  checked: boolean
  onToggle: (on: boolean) => void
}) {
  const { t } = useI18n()
  return (
    <li className="rounded-xl border border-border-subtle bg-surface-raise/40 p-3">
      <GlassToggle
        label={`${item.title} · ${item.type}`}
        description={item.description ?? undefined}
        value={checked && item.installable}
        disabled={!item.installable}
        onChange={onToggle}
      />
      {!item.installable && <StatusPill variant="inactive" label={t('settings.extensions.notSupported')} />}
      {item.commandLine && <code className={`mt-2 block break-all ${MONO_CHIP}`}>{item.commandLine}</code>}
      {item.secrets.length > 0 && (
        <p className="mt-1.5 text-caption text-warn">
          {t('settings.extensions.needsSecrets', { keys: item.secrets.join(', ') })}
        </p>
      )}
    </li>
  )
}

function ExtensionPreview({
  data,
  selected,
  onToggle,
  onInstall,
  installing,
}: {
  data: InspectedExtension
  selected: string[]
  onToggle: (id: string, on: boolean) => void
  onInstall: () => void
  installing: boolean
}) {
  const { t } = useI18n()
  const { manifest } = data
  return (
    <GlassCard hover={false} data-testid="extension-preview">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-sm text-text-main">{manifest.name}</span>
        <StatusPill variant="inactive" label={`v${manifest.version}`} />
        {manifest.verified && <StatusPill variant="ok" dot label={t('settings.extensions.verified')} />}
      </div>
      <p className="mt-1 text-caption text-text-muted">
        {t('settings.extensions.byline', { author: manifest.author, license: manifest.license })} ·{' '}
        <span className="tabular-nums">{`${data.source}@${data.sha.slice(0, 7)}`}</span>
      </p>
      {manifest.description && <p className="mt-1.5 text-caption text-text-main">{manifest.description}</p>}
      {manifest.permissions.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-caption text-text-muted">
          <ShieldCheck size={13} aria-hidden="true" />
          {t('settings.extensions.permissions')}
          {manifest.permissions.map((p) => (
            <span key={p} className={MONO_CHIP}>
              {p}
            </span>
          ))}
        </p>
      )}
      <ul className="mm-stagger mt-3 space-y-2" aria-label={t('settings.extensions.contributions')}>
        {manifest.contributions.map((item) => (
          <ContributionRow
            key={item.id}
            item={item}
            checked={selected.includes(item.id)}
            onToggle={(on) => onToggle(item.id, on)}
          />
        ))}
      </ul>
      <p className="mt-3 text-caption text-text-muted">{t('settings.extensions.installsOff')}</p>
      <button
        type="button"
        className={`mt-3 ${BTN.primary}`}
        disabled={installing || selected.length === 0}
        onClick={onInstall}
      >
        <Download size={13} aria-hidden="true" />
        {installing ? t('settings.extensions.installing') : t('settings.extensions.install')}
      </button>
    </GlassCard>
  )
}

function InstalledRow({ ext, onRemove, busy }: { ext: InstalledExtension; onRemove: () => void; busy: boolean }) {
  const { t } = useI18n()
  return (
    <li>
      <GlassCard hover={false}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-sm text-text-main">{ext.name}</span>
          <StatusPill variant="inactive" label={`v${ext.version}`} />
          <span className="ml-auto">
            <ConfirmButton
              icon={Trash2}
              label={t('settings.extensions.remove')}
              ariaLabel={t('settings.extensions.removeAria', { name: ext.name })}
              disabled={busy}
              onConfirm={onRemove}
              className={BTN.ghost}
            />
          </span>
        </div>
        <p className="mt-1 break-all text-caption text-text-muted tabular-nums">{`${ext.source}@${ext.sha.slice(0, 7)}`}</p>
        {ext.servers.length > 0 && (
          <p className="mt-1 text-caption text-text-muted">
            {t('settings.extensions.servers', { names: ext.servers.join(', ') })}
          </p>
        )}
      </GlassCard>
    </li>
  )
}

/** Extensões da comunidade (`mika-extension.json`): ler o repo, revisar o que pede e instalar. */
export function McpExtensionsSection() {
  const { t } = useI18n()
  const ext = useExtensions()
  const [source, setSource] = useState('')
  const inspect = () => source.trim() && void ext.inspect(source)
  return (
    <GlassSection
      title={t('settings.extensions.title')}
      icon={Puzzle}
      badge={ext.installed ? String(ext.installed.length) : undefined}
      description={t('settings.extensions.description')}
    >
      <div className="space-y-3" data-testid="extensions-section">
        <AuroraField
          label={t('settings.extensions.sourceLabel')}
          description={t('settings.extensions.sourceHelp')}
          placeholder="github:owner/repo//pasta"
          value={source}
          onChange={setSource}
          onSubmit={inspect}
          trailing={
            <button
              type="button"
              className={BTN.ghost}
              disabled={ext.busy !== 'idle' || !source.trim()}
              onClick={inspect}
            >
              <Search size={13} aria-hidden="true" />
              {ext.busy === 'inspecting' ? t('settings.extensions.reading') : t('settings.extensions.read')}
            </button>
          }
        />
        {ext.error && (
          <p
            role="alert"
            className="rounded-xl border border-danger-rim bg-danger-soft px-4 py-2.5 text-caption text-danger"
          >
            {ext.error}
          </p>
        )}
        {ext.notice && (
          <p
            role="status"
            className="rounded-xl border border-ok-rim bg-ok-soft px-4 py-2.5 text-caption text-text-main"
          >
            {t('settings.extensions.installed', { names: ext.notice.join(', ') })}
          </p>
        )}
        {ext.inspected && (
          <ExtensionPreview
            data={ext.inspected}
            selected={ext.selected}
            onToggle={ext.toggle}
            onInstall={() => void ext.install()}
            installing={ext.busy === 'installing'}
          />
        )}
        {ext.installed && ext.installed.length === 0 && !ext.inspected && (
          <EmptyState
            icon={PackageOpen}
            title={t('settings.extensions.emptyTitle')}
            hint={t('settings.extensions.emptyHint')}
          />
        )}
        {ext.installed && ext.installed.length > 0 && (
          <ul className="mm-stagger space-y-3" aria-label={t('settings.extensions.installedList')}>
            {ext.installed.map((item) => (
              <InstalledRow
                key={item.id}
                ext={item}
                busy={ext.busy !== 'idle'}
                onRemove={() => void ext.remove(item.id)}
              />
            ))}
          </ul>
        )}
      </div>
    </GlassSection>
  )
}
