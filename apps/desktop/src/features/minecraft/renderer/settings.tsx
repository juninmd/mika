import { AuroraField, BentoGrid, GlassCard, GlassSection, GlassToggle, SectionHeader } from '@mika/sdk-ui/settings'
import { Gamepad2, type LucideIcon, MessageCircle, Pickaxe, Server } from 'lucide-react'
import type { FeatureComponentProps } from '../../../renderer/src/components/settings/feature-components'
import { configBool } from '../../../renderer/src/components/settings/settings-utils'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { WorldCard } from './world-card'

function GuideTile({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-border-subtle bg-surface-raise p-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent-rim bg-accent-soft text-accent">
        <Icon size={15} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-micro font-semibold text-text-main">{title}</p>
        <p className="mt-1 text-caption leading-snug text-text-muted">{text}</p>
      </div>
    </div>
  )
}

/** She as one more player in the user's Java world (`modules/features/minecraft`). */
export function MinecraftPanel({ config, onSave }: FeatureComponentProps) {
  const { t } = useI18n()
  const enabled = configBool(config, 'minecraft.enabled', false)
  const field = (configPath: string, label: string, description: string, type: 'text' | 'number' = 'text') => (
    <AuroraField {...{ label, description, configPath, config, onSave, type }} />
  )
  const toggle = (configPath: string, label: string, description: string, fallback: boolean) => (
    <GlassToggle {...{ label, description, configPath, onSave }} value={configBool(config, configPath, fallback)} />
  )

  return (
    <GlassSection title={t('settings.minecraft.tab.label')} icon={Pickaxe}>
      <BentoGrid cols="auto">
        <WorldCard enabled={enabled}>
          {toggle(
            'minecraft.enabled',
            t('settings.minecraft.field.enabled.label'),
            t('settings.minecraft.field.enabled.description'),
            false,
          )}
        </WorldCard>

        <GlassCard hover={false}>
          <SectionHeader title={t('settings.minecraft.group.connection')} className="mb-4" />
          <div className="space-y-4">
            {field(
              'minecraft.host',
              t('settings.minecraft.field.host.label'),
              t('settings.minecraft.field.host.description'),
            )}
            {field(
              'minecraft.port',
              t('settings.minecraft.field.port.label'),
              t('settings.minecraft.field.port.description'),
              'number',
            )}
          </div>
        </GlassCard>

        <GlassCard hover={false}>
          <SectionHeader title={t('settings.minecraft.group.players')} className="mb-4" />
          <div className="space-y-4">
            {field(
              'minecraft.nickname',
              t('settings.minecraft.field.nickname.label'),
              t('settings.minecraft.field.nickname.description'),
            )}
            {field(
              'minecraft.ownerNickname',
              t('settings.minecraft.field.ownerNickname.label'),
              t('settings.minecraft.field.ownerNickname.description'),
            )}
          </div>
        </GlassCard>

        <GlassCard span="full" hover={false}>
          <SectionHeader title={t('settings.minecraft.group.behavior')} className="mb-4" />
          <div className="space-y-4">
            {toggle(
              'minecraft.defends',
              t('settings.minecraft.field.defends.label'),
              t('settings.minecraft.field.defends.description'),
              true,
            )}
            {toggle(
              'minecraft.listensToChat',
              t('settings.minecraft.field.listensToChat.label'),
              t('settings.minecraft.field.listensToChat.description'),
              false,
            )}
          </div>
        </GlassCard>

        <GlassCard span="full" hover={false}>
          <SectionHeader title={t('settings.minecraft.guide.title')} className="mb-4" />
          <div className="grid gap-2 md:grid-cols-3">
            <GuideTile
              icon={Server}
              title={t('settings.minecraft.guide.serverTitle')}
              text={t('settings.minecraft.guide.serverText')}
            />
            <GuideTile
              icon={Gamepad2}
              title={t('settings.minecraft.guide.versionTitle')}
              text={t('settings.minecraft.guide.versionText')}
            />
            <GuideTile
              icon={MessageCircle}
              title={t('settings.minecraft.guide.askTitle')}
              text={t('settings.minecraft.guide.askText')}
            />
          </div>
        </GlassCard>
      </BentoGrid>
    </GlassSection>
  )
}
