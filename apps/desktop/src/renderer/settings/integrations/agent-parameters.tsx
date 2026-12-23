import { AuroraField, GlassSelect } from '@mika/sdk-ui/settings'
import { useI18n } from '../../src/hooks/useI18n'
import { AgentEnvEditor } from './agent-env-editor'
import { AgentPresetsEditor } from './agent-presets-editor'
import type { AgentChoice, AgentDraft } from './agents-config'

type ChoiceProps = {
  label: string
  value: string
  /** Opções que o próprio agente anunciou no teste; vazio = campo livre. */
  choices: AgentChoice[]
  disabled: boolean
  onChange: (value: string) => void
}

function ChoiceField({ label, value, choices, disabled, onChange }: ChoiceProps) {
  const { t } = useI18n()
  if (choices.length === 0) {
    return (
      <AuroraField
        label={label}
        value={value}
        disabled={disabled}
        onChange={onChange}
        placeholder={t('settings.integrations.agents.agentDefault')}
        description={t('settings.integrations.agents.choicesHint')}
      />
    )
  }
  const unlisted = value && !choices.some((choice) => choice.value === value) ? [{ value, label: value }] : []
  return (
    <GlassSelect
      label={label}
      value={value}
      disabled={disabled}
      onChange={onChange}
      variant="dropdown"
      options={[{ value: '', label: t('settings.integrations.agents.agentDefault') }, ...choices, ...unlisted]}
    />
  )
}

type Props = {
  draft: AgentDraft
  models: AgentChoice[]
  modes: AgentChoice[]
  busy: boolean
  patch: (next: Partial<AgentDraft>) => void
}

export function AgentParameters({ draft, models, modes, busy, patch }: Props) {
  const { t } = useI18n()
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <ChoiceField
          label={t('settings.integrations.agents.defaultModel')}
          value={draft.defaultModel}
          choices={models}
          disabled={busy}
          onChange={(defaultModel) => patch({ defaultModel })}
        />
        <ChoiceField
          label={t('settings.integrations.agents.defaultMode')}
          value={draft.defaultMode}
          choices={modes}
          disabled={busy}
          onChange={(defaultMode) => patch({ defaultMode })}
        />
        <AuroraField
          label={t('settings.integrations.agents.name')}
          value={draft.name}
          disabled={busy}
          onChange={(name) => patch({ name })}
        />
        <AuroraField
          label={t('settings.integrations.agents.timeout')}
          type="number"
          value={draft.timeoutSeconds}
          disabled={busy}
          onChange={(timeoutSeconds) => patch({ timeoutSeconds })}
          placeholder="180"
          description={t('settings.integrations.agents.timeoutHint')}
        />
        <AuroraField
          label={t('settings.integrations.agents.command')}
          value={draft.command}
          disabled={busy}
          onChange={(command) => patch({ command })}
        />
        <AuroraField
          label={t('settings.integrations.agents.args')}
          value={draft.args}
          disabled={busy}
          onChange={(args) => patch({ args })}
          placeholder="--flag"
        />
        <AuroraField
          label={t('settings.integrations.agents.defaultPreset')}
          value={draft.defaultPreset}
          disabled={busy}
          onChange={(defaultPreset) => patch({ defaultPreset })}
          placeholder={t('settings.integrations.agents.defaultPresetHint')}
        />
        <AuroraField
          label={t('settings.integrations.agents.envAllowlist')}
          value={draft.envAllowlist}
          disabled={busy}
          onChange={(envAllowlist) => patch({ envAllowlist })}
          description={t('settings.integrations.agents.envAllowlistHint')}
        />
      </div>
      <div className="mt-4">
        <AgentEnvEditor rows={draft.envRows} disabled={busy} onChange={(envRows) => patch({ envRows })} />
      </div>
      <div className="mt-4">
        <AgentPresetsEditor presets={draft.presets} disabled={busy} onChange={(presets) => patch({ presets })} />
      </div>
    </>
  )
}
