import type { SkillEntry } from '@mika/sdk/contracts'
import { EmptyState, GlassCard, GlassSection, StatusPill } from '@mika/sdk-ui/settings'
import { BookOpen, FolderOpen, Sparkles } from 'lucide-react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { BTN } from './mcp-ui'
import { useSkills } from './use-skills'

function SkillRow({ skill }: { skill: SkillEntry }) {
  const { t } = useI18n()
  const invalid = skill.error !== null
  return (
    <li>
      <GlassCard hover={false}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-body text-text-main">{skill.name}</span>
          {skill.source.kind === 'mcp' ? (
            <StatusPill variant="accent" label={t('settings.skills.sourceMcp', { server: skill.source.server })} />
          ) : (
            <StatusPill variant="inactive" label={t('settings.skills.sourceLocal')} />
          )}
          {invalid && <StatusPill variant="error" dot label={t('settings.skills.invalid')} />}
        </div>
        <p className="mt-1.5 break-words text-caption text-text-muted">{skill.error ?? skill.description}</p>
      </GlassCard>
    </li>
  )
}

/** Skills que a Mika carrega sob demanda: pastas `SKILL.md` do usuário e prompts de servidores MCP. */
export function McpSkillsSection() {
  const { t } = useI18n()
  const { state, openError, openDir } = useSkills()
  const skills = state.status === 'ready' ? state.data.skills : []
  return (
    <GlassSection
      title={t('settings.skills.title')}
      icon={Sparkles}
      badge={state.status === 'ready' ? String(skills.length) : undefined}
      description={t('settings.skills.description')}
      actions={
        <button type="button" className={BTN.ghost} onClick={() => void openDir()}>
          <FolderOpen size={13} aria-hidden="true" />
          {t('settings.skills.openDir')}
        </button>
      }
    >
      {openError && (
        <p
          role="alert"
          className="mb-3 rounded-xl border border-danger-rim bg-danger-soft px-4 py-2.5 text-caption text-danger"
        >
          {openError}
        </p>
      )}
      {state.status === 'failed' && (
        <p role="alert" className="text-caption text-danger">
          {t('settings.skills.loadFailed')}
        </p>
      )}
      {state.status === 'ready' && skills.length === 0 && (
        <EmptyState icon={BookOpen} title={t('settings.skills.emptyTitle')} hint={t('settings.skills.emptyHint')} />
      )}
      {skills.length > 0 && (
        <ul className="space-y-3" aria-label={t('settings.skills.title')}>
          {skills.map((skill) => (
            <SkillRow key={skill.id} skill={skill} />
          ))}
        </ul>
      )}
    </GlassSection>
  )
}
