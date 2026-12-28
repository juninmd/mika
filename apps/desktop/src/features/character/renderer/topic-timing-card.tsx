import { GlassCard, StatusPill } from '@mika/sdk-ui/settings'
import { RotateCcw } from 'lucide-react'
import type { FeatureComponentProps } from '../../../renderer/src/components/settings/feature-components'
import { getByPath } from '../../../renderer/src/components/settings/settings-utils'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { readLevels, TOPIC_TIMING_PATH, TOPICS } from '../../../renderer/src/lib/topic-timing'

/** What "agora não"/"boa hora" taught her, per kind of topic, with a way back to normal. */
export function TopicTimingCard({ config, onSave }: Pick<FeatureComponentProps, 'config' | 'onSave'>) {
  const { t } = useI18n()
  const levels = readLevels(getByPath(config, TOPIC_TIMING_PATH))
  const taught = TOPICS.flatMap((topic) => (levels[topic] ? [{ topic, level: levels[topic] }] : []))
  return (
    <GlassCard>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="text-xs font-semibold text-text-main">{t('settings.character.field.topicTiming.label')}</h4>
          <p className="mt-1 text-caption text-text-muted">{t('settings.character.field.topicTiming.description')}</p>
        </div>
        {taught.length > 0 && (
          <button
            type="button"
            onClick={() => void onSave(TOPIC_TIMING_PATH, {})}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-3 py-1.5 text-caption font-semibold text-text-main transition-colors hover:border-accent-rim hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <RotateCcw size={12} aria-hidden="true" />
            {t('settings.character.topicTiming.reset')}
          </button>
        )}
      </div>
      {taught.length === 0 && (
        <p className="mt-3 text-caption text-text-muted">{t('settings.character.topicTiming.empty')}</p>
      )}
      <ul className="mm-stagger mt-3 flex flex-wrap gap-2" data-testid="topic-timing">
        {taught.map(({ topic, level }) => (
          <li
            key={topic}
            className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-raise px-3 py-2 text-caption text-text-main"
          >
            {t(`settings.character.topicTiming.topic.${topic}`)}
            <StatusPill
              variant={level > 0 ? 'warn' : 'ok'}
              label={
                level > 0
                  ? t('settings.character.topicTiming.pace.less', { times: String(2 ** level) })
                  : t('settings.character.topicTiming.pace.more')
              }
            />
          </li>
        ))}
      </ul>
    </GlassCard>
  )
}
