import { AuroraField } from '@mika/sdk-ui/settings'
import { Plus, Trash2 } from 'lucide-react'
import { BTN, MONO_CHIP } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import { type EnvRowDraft, emptyEnvRow } from './agents-config'

type Props = {
  rows: EnvRowDraft[]
  onChange: (rows: EnvRowDraft[]) => void
  disabled?: boolean
}

/** Existing env keys keep their saved secret unless a new value is typed; new rows are sent as-is. */
export function AgentEnvEditor({ rows, onChange, disabled }: Props) {
  const { t } = useI18n()
  const update = (index: number, patch: Partial<EnvRowDraft>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  const add = () => onChange([...rows, emptyEnvRow()])
  const remove = (index: number) => onChange(rows.filter((_, i) => i !== index))
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-caption font-medium text-text-muted">{t('settings.integrations.agents.envVars')}</p>
        <button type="button" className={BTN.ghost} disabled={disabled} onClick={add}>
          <Plus size={13} aria-hidden="true" />
          {t('settings.integrations.agents.envAdd')}
        </button>
      </div>
      {rows.map((row, index) =>
        row.existing ? (
          <div key={row.id} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-end">
            <div className="min-w-0">
              <p className="mb-1 text-caption text-text-muted">{t('settings.integrations.agents.envVarKey')}</p>
              <code className={`block truncate ${MONO_CHIP}`}>{row.key}</code>
            </div>
            <AuroraField
              label={`${t('settings.integrations.agents.envVarValue')} ${row.key}`}
              type="password"
              value={row.value}
              disabled={disabled}
              onChange={(value) => update(index, { value })}
              placeholder={t('settings.integrations.agents.envSecretKept')}
            />
          </div>
        ) : (
          <div key={row.id} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] sm:items-end">
            <AuroraField
              label={`${t('settings.integrations.agents.envVarKey')} ${index + 1}`}
              value={row.key}
              disabled={disabled}
              onChange={(value) => update(index, { key: value })}
            />
            <AuroraField
              label={`${t('settings.integrations.agents.envVarValue')} ${index + 1}`}
              type="password"
              value={row.value}
              disabled={disabled}
              onChange={(value) => update(index, { value })}
            />
            <button
              type="button"
              className={BTN.icon}
              disabled={disabled}
              aria-label={t('settings.integrations.agents.envRemove')}
              onClick={() => remove(index)}
            >
              <Trash2 size={14} aria-hidden="true" />
            </button>
          </div>
        ),
      )}
    </div>
  )
}
