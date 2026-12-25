import { AuroraField } from '@mika/sdk-ui/settings'
import { Folder, FolderOpen, Play } from 'lucide-react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import { AgentProbeResultView } from '../integrations/agent-probe-result'
import { AcpComposer } from './acp-composer'
import { basename } from './acp-view'
import type { AcpScreen } from './use-acp-screen'

function FolderChips({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  if (screen.folders.length === 0) return null
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">{t('settings.acp.header.savedProjects')}</legend>
      {screen.folders.map((cwd) => {
        const chosen = cwd === screen.cwd
        return (
          <button
            key={cwd}
            type="button"
            title={cwd}
            aria-pressed={chosen}
            disabled={screen.busy}
            onClick={() => screen.setCwd(cwd)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-caption transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50 ${
              chosen
                ? 'border-accent-rim bg-accent-soft text-text-main'
                : 'border-border-subtle text-text-muted hover:border-border-strong hover:text-text-main'
            }`}
          >
            <Folder size={13} aria-hidden="true" />
            {basename(cwd)}
          </button>
        )
      })}
    </fieldset>
  )
}

function Probe({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  const { probe } = screen
  return (
    <>
      <button
        type="button"
        className={BTN.subtle}
        disabled={screen.busy || probe.status === 'loading' || !screen.agentId}
        onClick={() => void screen.probeAgent()}
      >
        <Play size={13} aria-hidden="true" />
        {t(probe.status === 'loading' ? 'settings.integrations.agents.probe.testing' : 'settings.acp.create.probe')}
      </button>
      {probe.status === 'ok' && <AgentProbeResultView result={probe.result} />}
      {probe.status === 'error' && (
        <p
          role="alert"
          className="rounded-xl border border-danger-rim bg-danger-soft px-4 py-2.5 text-caption text-danger"
        >
          {probe.error || t('settings.integrations.agents.probe.failed')}
        </p>
      )}
    </>
  )
}

/** Start screen: the first request creates the session, so there is no form to fill before talking. */
export function AcpNewSession({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  return (
    <div data-testid="acp-new-session-screen" className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center gap-5 px-6 py-8">
        <div className="text-center">
          <h3 className="text-2xl font-semibold text-text-main">{t('settings.acp.create.headline')}</h3>
          <p className="mt-2 text-caption text-text-muted">{t('settings.acp.create.hint')}</p>
        </div>
        <FolderChips screen={screen} />
        <AuroraField
          label={t('settings.acp.header.cwd')}
          value={screen.cwd}
          onChange={screen.setCwd}
          disabled={screen.busy}
          placeholder={t('settings.acp.header.cwdPlaceholder')}
          trailing={
            <button
              type="button"
              className={BTN.ghost}
              disabled={screen.busy || screen.folderPicker.picking}
              onClick={() => void screen.folderPicker.pick()}
            >
              <FolderOpen size={14} aria-hidden="true" />
              {t('settings.acp.create.pickFolder')}
            </button>
          }
        />
        <AcpComposer screen={screen} />
        <div>
          <Probe screen={screen} />
        </div>
      </div>
    </div>
  )
}
