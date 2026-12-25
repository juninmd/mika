import type { FeatureSettingsDeclaration } from '@mika/sdk/contracts'
import { Activity, CheckCircle2, CircleSlash, ExternalLink, XCircle } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { testOutcome } from './feature-test-outcome'

export type FeatureTestResult = { ok: boolean; off?: boolean; message?: string; latencyMs?: number }

const OUTCOME = {
  passed: { icon: CheckCircle2, tone: 'text-ok', labelKey: 'settings.homologation.featureRow.synced' },
  off: { icon: CircleSlash, tone: 'text-text-muted', labelKey: 'settings.tabHero.test.off' },
  failed: { icon: XCircle, tone: 'text-danger', labelKey: 'settings.homologation.featureRow.failed' },
} as const

const ICON_BTN =
  'p-1.5 rounded-lg bg-surface-raise border border-border-subtle text-text-muted hover:text-text-main hover:border-border-strong hover:bg-surface-raise-strong disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

function StatusCell({ result }: { result?: FeatureTestResult }) {
  const { t } = useI18n()
  if (!result) return <span className="text-text-subtle">{t('settings.homologation.featureRow.untested')}</span>
  const { icon: Icon, tone, labelKey } = OUTCOME[testOutcome(result)]
  return (
    <div className={`flex min-w-0 flex-col gap-0.5 ${tone}`}>
      <span className="flex items-center gap-1.5 font-bold">
        <Icon size={12} aria-hidden="true" />
        {t(labelKey)}
        {typeof result.latencyMs === 'number' && (
          <span className="font-mono font-normal text-text-muted">{result.latencyMs} ms</span>
        )}
      </span>
      {result.message && (
        <span className="max-w-[28rem] text-caption text-text-muted [overflow-wrap:anywhere]">{result.message}</span>
      )}
    </div>
  )
}

export function FeatureRow({
  tab,
  testResult,
  isTesting,
  onTest,
  onSelect,
}: {
  tab: FeatureSettingsDeclaration
  testResult?: FeatureTestResult
  isTesting: boolean
  onTest: () => void
  onSelect: () => void
}) {
  const { t } = useI18n()
  return (
    <tr className="group hover:bg-surface-raise transition-colors">
      <td className="px-4 py-3">
        <div className="flex flex-col">
          <span className="font-bold text-text-main">{tab.tabLabel}</span>
          {tab.tabGroup && <span className="text-caption text-text-subtle">{tab.tabGroup}</span>}
        </div>
      </td>
      <td className="px-4 py-3">
        {isTesting ? (
          <span className="animate-pulse text-text-muted">{t('settings.tabHero.test.running')}</span>
        ) : (
          <StatusCell result={testResult} />
        )}
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onTest}
            disabled={isTesting}
            aria-label={t('settings.homologation.featureRow.testConnectionAriaLabel').replace(
              '{{label}}',
              tab.tabLabel,
            )}
            className={ICON_BTN}
            title={t('button.test')}
          >
            <Activity size={14} className={isTesting ? 'animate-pulse' : ''} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onSelect}
            aria-label={t('settings.homologation.featureRow.goToSettingsAriaLabel').replace('{{label}}', tab.tabLabel)}
            className={ICON_BTN}
            title={t('settings.homologation.featureRow.goToSettings')}
          >
            <ExternalLink size={14} aria-hidden="true" />
          </button>
        </div>
      </td>
    </tr>
  )
}
