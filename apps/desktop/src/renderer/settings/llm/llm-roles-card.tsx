import { AuroraField, GlassCard, GlassSelect, SectionHeader } from '@mika/sdk-ui/settings'
import { configStr } from '../../src/components/settings/settings-utils'
import type { Translate } from '../../src/hooks/useI18n'
import { PROVIDERS, providerDisplayLabel } from './llm-providers'

type LlmRolesCardProps = {
  t: Translate
  config: Record<string, unknown>
  onSave: (path: string, value: unknown) => Promise<void>
}

type Role = {
  providerPath: string
  modelPath: string
  providerLabel: string
  modelLabel: string
  description: string
}

/** Which model serves background work and subagents, and who takes over when the chat provider is down. */
export function LlmRolesCard({ t, config, onSave }: LlmRolesCardProps) {
  const providerOptions = (emptyLabel: string) => [
    { value: '', label: emptyLabel },
    ...PROVIDERS.map((p) => ({ value: p.id, label: providerDisplayLabel(p.id, p.label, t) })),
  ]
  // The role's model belongs to its provider: an Ollama tag kept after a switch to Google breaks every call.
  const switchRoleProvider = async (role: Role, next: string) => {
    if (next === configStr(config, role.providerPath)) return
    await onSave(role.providerPath, next)
    await onSave(role.modelPath, '')
  }
  const roles: Role[] = [
    {
      providerPath: 'llm.backgroundProvider',
      modelPath: 'llm.backgroundModel',
      providerLabel: t('settings.llm.field.backgroundProvider.label'),
      modelLabel: t('settings.llm.field.backgroundModel.label'),
      description: t('settings.llm.roles.backgroundDescription'),
    },
    {
      providerPath: 'llm.subagentProvider',
      modelPath: 'llm.subagentModel',
      providerLabel: t('settings.llm.field.subagentProvider.label'),
      modelLabel: t('settings.llm.field.subagentModel.label'),
      description: t('settings.llm.roles.subagentDescription'),
    },
  ]

  return (
    <GlassCard span="full">
      <SectionHeader title={t('settings.llm.roles.header')} className="mb-1" />
      <p className="mb-4 text-caption text-text-muted">{t('settings.llm.roles.description')}</p>
      <div className="grid gap-6 lg:grid-cols-3" data-testid="llm-roles-card">
        {roles.map((role) => (
          <div key={role.providerPath} className="space-y-3">
            <GlassSelect
              label={role.providerLabel}
              description={role.description}
              options={providerOptions(t('settings.llm.roles.sameAsChat'))}
              value={configStr(config, role.providerPath)}
              onChange={(value) => void switchRoleProvider(role, value)}
            />
            <AuroraField
              label={role.modelLabel}
              configPath={role.modelPath}
              config={{ [role.modelPath]: configStr(config, role.modelPath) }}
              onSave={onSave}
              placeholder={t('settings.llm.roles.modelPlaceholder')}
            />
          </div>
        ))}
        <GlassSelect
          label={t('settings.llm.field.fallbackProvider.label')}
          description={t('settings.llm.roles.fallbackDescription')}
          options={providerOptions(t('settings.llm.roles.fallbackNone'))}
          value={configStr(config, 'llm.fallbackProvider')}
          onChange={(value) => void onSave('llm.fallbackProvider', value)}
        />
      </div>
    </GlassCard>
  )
}
