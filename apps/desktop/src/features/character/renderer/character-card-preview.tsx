import { GlassSelect, StatusPill } from '@mika/sdk-ui/settings'
import type { ReactNode } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import type { CharacterCardPreview } from '../../../shared/electron-api-types'

type Props = { card: CharacterCardPreview; greeting: string; onGreeting: (text: string) => void; children: ReactNode }

/** Every part of the card that will be used, and what will not, before anything is saved. */
export function CharacterCardPreviewPanel({ card, greeting, onGreeting, children }: Props) {
  const { t } = useI18n()
  return (
    <div
      className="mt-4 space-y-3 rounded-xl border border-border-subtle bg-surface-raise p-3"
      data-testid="card-preview"
    >
      <p className="text-sm font-semibold text-text-main">
        {t('settings.character.cardImport.previewTitle', { name: card.name })}
      </p>
      {card.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {card.tags.map((tag) => (
            <StatusPill key={tag} variant="accent" label={tag} />
          ))}
        </div>
      )}
      <Warnings card={card} />
      <Field label={t('settings.character.cardImport.persona')} text={card.persona} />
      {card.greetings.length > 1 && (
        <GlassSelect
          label={t('settings.character.cardImport.greetingChoice', { count: card.greetings.length })}
          value={greeting}
          onChange={onGreeting}
          options={card.greetings.map((text, index) => ({ label: `${index + 1}. ${shorten(text)}`, value: text }))}
        />
      )}
      <Field label={t('settings.character.cardImport.greeting')} text={greeting} />
      <Field label={t('settings.character.cardImport.instructions')} text={card.systemPrompt} />
      <Field label={t('settings.character.cardImport.examples')} text={card.examples} />
      <Field label={t('settings.character.field.finalReminder.label')} text={card.finalReminder} />
      <CardNotes card={card} />
      <Field label={t('settings.character.cardImport.creatorNotes')} text={card.creatorNotes} />
      {children}
    </div>
  )
}

const TITLES_SHOWN = 8

function CardNotes({ card }: { card: CharacterCardPreview }) {
  const { t } = useI18n()
  if (card.notes.length === 0) return null
  const more = card.notes.length - TITLES_SHOWN
  return (
    <div data-testid="card-preview-notes">
      <p className="text-caption uppercase tracking-[0.12em] text-text-muted">
        {t('settings.character.cardImport.notes', { count: card.notes.length })}
      </p>
      <p className="mt-0.5 text-sm text-text-main">
        {card.notes
          .slice(0, TITLES_SHOWN)
          .map((note) => note.title)
          .join(', ')}
        {more > 0 && ` +${more}`}
      </p>
    </div>
  )
}

function Warnings({ card }: { card: CharacterCardPreview }) {
  const { t } = useI18n()
  const lines = [
    card.needsUserName && t('settings.character.cardImport.needsUserName'),
    card.cut.length > 0 && t('settings.character.cardImport.cut', { fields: card.cut.join(', ') }),
    card.skippedNotes > 0 && t('settings.character.cardImport.skippedNotes', { count: card.skippedNotes }),
  ].filter((line): line is string => Boolean(line))
  if (lines.length === 0) return null
  return (
    <ul role="status" className="space-y-1 rounded-xl border border-warn-rim bg-warn-soft p-3 text-xs text-warn">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  )
}

function Field({ label, text }: { label: string; text: string }) {
  if (!text) return null
  return (
    <div>
      <p className="text-caption uppercase tracking-[0.12em] text-text-muted">{label}</p>
      <p className="line-clamp-4 whitespace-pre-line text-sm text-text-main">{text}</p>
    </div>
  )
}

function shorten(text: string): string {
  const line = text.replace(/\s+/g, ' ')
  return line.length > 70 ? `${line.slice(0, 70)}…` : line
}
