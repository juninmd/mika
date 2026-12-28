import type { IntegrationsView } from '@mika/sdk/contracts'
import { AuroraField, GlassCard, GlassToggle, StatusPill } from '@mika/sdk-ui/settings'
import { Save } from 'lucide-react'
import { useState } from 'react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import type { useIntegrations } from './use-integrations'

type Kind = 'telegram' | 'discord'
type Props = { kind: Kind; view: IntegrationsView; run: ReturnType<typeof useIntegrations>['run']; busy: boolean }

/** Lista de IDs separados por vírgula, espaço ou linha. */
export function parseIds(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((id) => id.trim())
    .filter(Boolean)
}

export function BridgeSection({ kind, view, run, busy }: Props) {
  const { t } = useI18n()
  const bridge = view[kind]
  const [token, setToken] = useState('')
  const [allowed, setAllowed] = useState(bridge.allowed.join(', '))
  const save = (enabled: boolean, approvals = bridge.approvals) =>
    void run({
      action: 'save-bridge',
      kind,
      enabled,
      token: token.trim() || null,
      allowed: parseIds(allowed),
      approvals,
    }).then(() => setToken(''))
  const telegram = kind === 'telegram'
  return (
    <GlassCard hover={false} data-testid={`bridge-${kind}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="flex-1 text-sm font-bold uppercase tracking-[0.12em] text-text-main">
          {telegram ? t('settings.integrations.telegram.title') : t('settings.integrations.discord.title')}
        </h4>
        <StatusPill
          variant={bridge.enabled ? 'ok' : 'inactive'}
          dot
          label={t(bridge.enabled ? 'settings.integrations.on' : 'settings.integrations.off')}
        />
      </div>
      <p className="mt-1 text-caption text-text-muted">
        {telegram ? t('settings.integrations.telegram.description') : t('settings.integrations.discord.description')}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <AuroraField
          label={t('settings.integrations.bridge.token')}
          type="password"
          value={token}
          onChange={setToken}
          placeholder={bridge.tokenSet ? t('settings.integrations.bridge.tokenKept') : ''}
        />
        <AuroraField
          label={telegram ? t('settings.integrations.telegram.allowed') : t('settings.integrations.discord.allowed')}
          value={allowed}
          onChange={setAllowed}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <GlassToggle
          label={t('settings.integrations.bridge.enable')}
          value={bridge.enabled}
          disabled={busy || (!bridge.tokenSet && !token.trim())}
          onChange={(enabled) => save(enabled)}
        />
        {telegram && (
          <GlassToggle
            label={t('settings.integrations.telegram.approvals')}
            description={t('settings.integrations.telegram.approvalsHint')}
            value={bridge.approvals}
            disabled={busy || !bridge.enabled}
            onChange={(approvals) => save(bridge.enabled, approvals)}
          />
        )}
        <button type="button" className={BTN.ghost} disabled={busy} onClick={() => save(bridge.enabled)}>
          <Save size={13} aria-hidden="true" />
          {t('settings.integrations.save')}
        </button>
      </div>
    </GlassCard>
  )
}
