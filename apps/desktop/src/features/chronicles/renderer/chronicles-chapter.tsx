import { SectionDivider, StatusPill } from '@mika/sdk-ui/settings'
import { ArrowLeft, Headphones, Sparkles } from 'lucide-react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import type { ChronicleChapter as Chapter } from './chronicles-api'

type Props = {
  chapter: Chapter
  parentTitle: string | null
  busy: string | null
  onChoose: (index: number) => void
  onListen: () => void
  onBack: () => void
}

const ACTION =
  'inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-2.5 py-1.5 text-caption font-semibold text-text-main transition hover:border-border-strong disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'
const CHOICE =
  'flex w-full items-start gap-3 rounded-lg border border-border-subtle bg-surface-raise px-3 py-2.5 text-left text-sm text-text-main transition hover:border-accent-rim hover:bg-accent-soft disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

export function ChroniclesChapter({ chapter, parentTitle, busy, onChoose, onListen, onBack }: Props) {
  const { t } = useI18n()
  const chosen = chapter.chosenText !== null
  return (
    <div className="flex flex-col gap-4" data-testid="chronicles-active-chapter">
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill variant="info" label={chapter.sourceTitle || t('settings.chronicles.tab.label')} />
          {parentTitle ? (
            <span className="text-caption text-text-muted">
              {t('settings.chronicles.chapter.parentLabel', { title: parentTitle })}
            </span>
          ) : (
            <span className="text-caption text-text-muted">{t('settings.chronicles.chapters.root')}</span>
          )}
        </div>
        <h3 className="font-display text-2xl font-semibold leading-tight tracking-[-0.02em] text-text-main">
          {chapter.title}
        </h3>
      </header>

      <div className="space-y-3 text-sm leading-relaxed text-text-main" data-testid="chronicles-scene">
        {chapter.scene.split(/\n{2,}/).map((paragraph) => (
          <p key={`${chapter.id}-${paragraph}`}>{paragraph}</p>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={ACTION} onClick={onListen} disabled={busy !== null}>
          <Headphones size={13} aria-hidden="true" />
          {t(busy === 'speak' ? 'settings.chronicles.action.listening' : 'settings.chronicles.action.listen')}
        </button>
        <button type="button" className={ACTION} onClick={onBack} disabled={busy !== null}>
          <ArrowLeft size={13} aria-hidden="true" />
          {t('settings.chronicles.action.backToChat')}
        </button>
      </div>

      <SectionDivider />

      {chosen ? (
        <p
          role="status"
          className="rounded-xl border border-accent-rim bg-accent-soft px-3 py-2 text-xs leading-relaxed text-accent-text"
        >
          {t('settings.chronicles.chapter.chosen', { choice: chapter.chosenText ?? '' })}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <h4 className="flex items-center gap-1.5 text-caption font-semibold uppercase tracking-[0.12em] text-text-muted">
            <Sparkles size={12} aria-hidden="true" />
            {t('settings.chronicles.chapter.choicesTitle')}
          </h4>
          {chapter.choices.map((choice, index) => (
            <button
              key={choice.id}
              type="button"
              className={CHOICE}
              onClick={() => onChoose(index)}
              disabled={busy !== null}
              data-testid="chronicles-choice"
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-caption font-bold text-accent-text">
                {index + 1}
              </span>
              <span>{choice.text}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
