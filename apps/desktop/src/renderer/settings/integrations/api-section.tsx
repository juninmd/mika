import type { IntegrationsView } from '@mika/sdk/contracts'
import { AuroraField, GlassCard, GlassToggle, StatusPill } from '@mika/sdk-ui/settings'
import { Copy, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { BTN, MONO_CHIP } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import { getElectronApi } from '../../src/lib/shell-api'
import type { useIntegrations } from './use-integrations'

type Props = { view: IntegrationsView; run: ReturnType<typeof useIntegrations>['run']; busy: boolean }

/** Exemplo pronto para colar no terminal; o token fica de fora até o usuário pedir para copiar. */
export function curlExample(port: number): string {
  return `curl -s http://127.0.0.1:${port}/v1/chat -H "Authorization: Bearer $MIKA_TOKEN" -d '{"message":"oi Mika"}'`
}

export function ApiSection({ view, run, busy }: Props) {
  const { t } = useI18n()
  const [port, setPort] = useState(String(view.api.port))
  const [copied, setCopied] = useState(false)
  const save = (enabled: boolean) => void run({ action: 'save-api', enabled, port: Number(port) || view.api.port })
  const copyToken = async () => {
    await navigator.clipboard.writeText(await getElectronApi().runtime.revealApiToken())
    setCopied(true)
  }
  return (
    <GlassCard hover={false}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="flex-1 text-sm font-bold uppercase tracking-[0.12em] text-text-main">
          {t('settings.integrations.api.title')}
        </h4>
        <StatusPill
          variant={view.api.enabled ? 'ok' : 'inactive'}
          dot
          label={t(view.api.enabled ? 'settings.integrations.on' : 'settings.integrations.off')}
        />
      </div>
      <p className="mt-1 text-caption text-text-muted">{t('settings.integrations.api.description')}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <GlassToggle
          label={t('settings.integrations.api.enable')}
          value={view.api.enabled}
          disabled={busy}
          onChange={save}
        />
        <AuroraField
          label={t('settings.integrations.api.port')}
          type="number"
          value={port}
          onChange={setPort}
          onCommit={() => save(view.api.enabled)}
        />
      </div>
      {view.api.tokenSet && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={BTN.ghost} onClick={() => void copyToken()}>
            <Copy size={13} aria-hidden="true" />
            {t(copied ? 'settings.integrations.api.copied' : 'settings.integrations.api.copyToken')}
          </button>
          <button
            type="button"
            className={BTN.ghost}
            disabled={busy}
            onClick={() => void run({ action: 'rotate-api-token' }).then(() => setCopied(false))}
          >
            <RefreshCw size={13} aria-hidden="true" />
            {t('settings.integrations.api.rotate')}
          </button>
        </div>
      )}
      <p className="mt-3 text-caption text-text-muted">{t('settings.integrations.api.cli')}</p>
      <code className={`mt-1 block break-all ${MONO_CHIP}`} data-testid="api-curl">
        {curlExample(view.api.port)}
      </code>
    </GlassCard>
  )
}
