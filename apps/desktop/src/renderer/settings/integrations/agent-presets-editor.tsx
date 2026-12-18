import { AuroraField, GlassCard } from '@mika/sdk-ui/settings'
import { Plus, Trash2 } from 'lucide-react'
import { BTN } from '../../../features/mcp/renderer/mcp-ui'
import { useI18n } from '../../src/hooks/useI18n'
import { AgentEnvEditor } from './agent-env-editor'
import type { PresetDraft } from './agents-config'

type Props = {
  presets: PresetDraft[]
  onChange: (presets: PresetDraft[]) => void
  disabled?: boolean
}

const EMPTY_PRESET = (index: number): PresetDraft => ({
  localId: `preset-new-${Date.now()}-${index}`,
  originalId: null,
  id: `preset-${index + 1}`,
  name: '',
  label: '',
  model: '',
  mode: '',
  args: '',
  envRows: [],
})

export function AgentPresetsEditor({ presets, onChange, disabled }: Props) {
  const { t } = useI18n()
  const update = (index: number, patch: Partial<PresetDraft>) =>
    onChange(presets.map((preset, i) => (i === index ? { ...preset, ...patch } : preset)))
  const remove = (index: number) => onChange(presets.filter((_, i) => i !== index))
  const add = () => onChange([...presets, EMPTY_PRESET(presets.length)])

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-caption font-medium text-text-muted">{t('settings.integrations.agents.presets.title')}</p>
          <p className="text-caption text-text-subtle">{t('settings.integrations.agents.presets.description')}</p>
        </div>
        <button type="button" className={BTN.ghost} disabled={disabled} onClick={add}>
          <Plus size={13} aria-hidden="true" />
          {t('settings.integrations.agents.presets.add')}
        </button>
      </div>
      {presets.map((preset, index) => (
        <GlassCard key={preset.localId} hover={false} className="p-3" data-testid={`agent-preset-${index}`}>
          <div className="grid gap-3 sm:grid-cols-2">
            <AuroraField
              label={t('settings.integrations.agents.presets.id')}
              value={preset.id}
              disabled={disabled}
              onChange={(value) => update(index, { id: value })}
            />
            <AuroraField
              label={t('settings.integrations.agents.presets.name')}
              value={preset.name}
              disabled={disabled}
              onChange={(value) => update(index, { name: value })}
            />
            <AuroraField
              label={t('settings.integrations.agents.presets.label')}
              value={preset.label}
              disabled={disabled}
              onChange={(value) => update(index, { label: value })}
            />
            <AuroraField
              label={t('settings.integrations.agents.presets.args')}
              value={preset.args}
              disabled={disabled}
              onChange={(value) => update(index, { args: value })}
              placeholder="--model opus"
            />
            <AuroraField
              label={t('settings.integrations.agents.presets.model')}
              value={preset.model}
              disabled={disabled}
              onChange={(value) => update(index, { model: value })}
            />
            <AuroraField
              label={t('settings.integrations.agents.presets.mode')}
              value={preset.mode}
              disabled={disabled}
              onChange={(value) => update(index, { mode: value })}
            />
          </div>
          <div className="mt-3">
            <AgentEnvEditor
              rows={preset.envRows}
              disabled={disabled}
              onChange={(envRows) => update(index, { envRows })}
            />
          </div>
          <div className="mt-3 flex justify-end">
            <button type="button" className={BTN.ghost} disabled={disabled} onClick={() => remove(index)}>
              <Trash2 size={13} aria-hidden="true" />
              {t('settings.integrations.agents.presets.remove')}
            </button>
          </div>
        </GlassCard>
      ))}
    </div>
  )
}
