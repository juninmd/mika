import { choiceOption } from '@mika/sdk-ui/settings'
import { Hand, ShieldCheck, Zap } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'
import { GlassCard, GlassSelect } from './ds'
import { configStr } from './settings-utils'

const MODE_PATH = 'brain.permissionMode'
const MODES = [
  { value: 'ask', icon: Hand },
  { value: 'auto', icon: ShieldCheck },
  { value: 'yolo', icon: Zap },
] as const

export type PermissionMode = (typeof MODES)[number]['value']

export function permissionMode(config: Record<string, unknown>): PermissionMode {
  const saved = configStr(config, MODE_PATH, 'auto')
  return MODES.find((mode) => mode.value === saved)?.value ?? 'auto'
}

type PermissionModeCardProps = {
  config: Record<string, unknown>
  onSave: (path: string, value: unknown) => Promise<void>
}

/** When Mika stops to ask: before everything, before what may be dangerous, or before what has no undo. */
export function PermissionModeCard({ config, onSave }: PermissionModeCardProps) {
  const { t } = useI18n()
  return (
    <GlassCard>
      <GlassSelect
        label={t('settings.brain.field.permissionMode')}
        configPath={MODE_PATH}
        config={config}
        options={MODES.map(({ value, icon }) =>
          choiceOption(
            t(`settings.permissions.mode.${value}.label`),
            value,
            t(`settings.permissions.mode.${value}.description`),
            icon,
          ),
        )}
        onSave={onSave}
      />
      <p className="mt-3 text-caption text-text-muted">{t('settings.permissions.mode.note')}</p>
    </GlassCard>
  )
}
