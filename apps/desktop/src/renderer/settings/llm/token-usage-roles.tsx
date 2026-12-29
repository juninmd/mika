import type { TokenUsageRoleRow } from '@mika/sdk/contracts'
import type { TranslationDict } from '@mika/sdk/i18n'
import { formatLocalNumber } from '@mika/sdk-ui/settings'
import { useI18n } from '../../src/hooks/useI18n'

const ROLE_LABELS: Record<string, keyof TranslationDict> = {
  chat: 'settings.llm.panel.tokenUsage.role.chat',
  background: 'settings.llm.panel.tokenUsage.role.background',
  'gamer-summary': 'settings.llm.panel.tokenUsage.role.background',
  subagent: 'settings.llm.panel.tokenUsage.role.subagent',
  vision: 'settings.llm.panel.tokenUsage.role.vision',
  embeddings: 'settings.llm.panel.tokenUsage.role.embeddings',
}

function formatLatency(ms: number | null): string {
  if (ms === null) return '—'
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`
}

/** "—" when no provider in the sum reports its cache: 0% would be a measurement nobody made. */
export function formatCacheShare(cached = 0, known = 0): string {
  return known > 0 ? `${((cached / known) * 100).toFixed(1)}%` : '—'
}

/** Custo desconhecido em todos os turnos não vira "$0.0000": zero seria um preço inventado. */
function formatRoleCost(row: TokenUsageRoleRow, unknown: string): string {
  if (row.interactions > 0 && row.unknownCostTurns >= row.interactions) return unknown
  return `${row.unknownCostTurns > 0 ? '≥ ' : ''}$${row.totalCostUsd.toFixed(4)}`
}

export function TokenUsageRoles({ rows }: { rows: TokenUsageRoleRow[] }) {
  const { t, locale } = useI18n()
  if (rows.length === 0) return null
  const head = 'px-3 py-2 text-left font-medium text-text-muted'
  const cell = 'px-3 py-2 text-right'
  return (
    <div className="space-y-2" data-testid="token-usage-roles">
      <p className="text-caption text-text-muted">{t('settings.llm.panel.tokenUsage.byRole.title')}</p>
      <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface-raise">
        <table className="w-full text-caption tabular-nums">
          <thead>
            <tr className="border-b border-border-subtle">
              <th className={head}>{t('settings.llm.panel.tokenUsage.byRole.role')}</th>
              <th className={head}>{t('settings.llm.panel.tokenUsage.byRole.model')}</th>
              <th className={`${head} text-right`}>{t('settings.llm.panel.tokenUsage.byRole.turns')}</th>
              <th className={`${head} text-right`}>{t('settings.llm.panel.tokenUsage.byRole.tokens')}</th>
              <th className={`${head} text-right`}>{t('settings.llm.panel.tokenUsage.promptCache')}</th>
              <th className={`${head} text-right`}>{t('settings.llm.panel.tokenUsage.byRole.cost')}</th>
              <th className={`${head} text-right`}>{t('settings.llm.panel.tokenUsage.byRole.latency')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={`${row.surface}/${row.provider}/${row.model}`}
                data-role={row.surface}
                className="border-b border-border-subtle last:border-b-0"
              >
                <td className="px-3 py-2">{ROLE_LABELS[row.surface] ? t(ROLE_LABELS[row.surface]) : row.surface}</td>
                <td className="px-3 py-2 text-text-muted">
                  {row.provider} · {row.model}
                </td>
                <td className={cell}>{formatLocalNumber(row.interactions, locale)}</td>
                <td className={cell}>{formatLocalNumber(row.totalTokens, locale)}</td>
                <td className={cell}>{formatCacheShare(row.cachedPromptTokens, row.cacheKnownPromptTokens)}</td>
                <td className={cell}>{formatRoleCost(row, t('settings.llm.panel.tokenUsage.byRole.unknownCost'))}</td>
                <td className={cell}>{formatLatency(row.avgLatencyMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
