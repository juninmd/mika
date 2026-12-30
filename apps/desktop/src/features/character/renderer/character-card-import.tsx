import { toDisplayError } from '@mika/sdk-ui'
import { GlassCard, SectionHeader } from '@mika/sdk-ui/settings'
import { Upload } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'
import { useUIStore } from '../../../renderer/src/store/useUIStore'
import type { CharacterCardPreview } from '../../../shared/electron-api-types'
import { importCardNotes } from '../../topic-notes'
import { cardFieldWrites } from './character-card-map'
import { CharacterCardPreviewPanel } from './character-card-preview'

type Props = { onSave: (path: string, value: unknown) => Promise<void> }

const BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-3 text-xs font-semibold text-text-main transition-colors hover:border-accent-rim hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60'
const APPLY =
  'inline-flex h-9 items-center rounded-lg border border-accent-rim bg-accent-soft px-3 text-xs font-bold text-accent transition-colors hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60'

/** Rust abre o seletor e devolve só uma prévia; os campos só são gravados depois do aceite. */
export function CharacterCardImport({ onSave }: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [card, setCard] = useState<CharacterCardPreview | null>(null)
  const [greeting, setGreeting] = useState('')
  const notify = useUIStore.getState().addNotification

  const pick = async () => {
    setBusy(true)
    try {
      const pickCard = getElectronApi().shell.system?.importCharacterCard
      if (!pickCard) throw new Error(t('settings.character.cardImport.error'))
      const picked = await pickCard()
      setCard(picked)
      setGreeting(picked?.greetings[0] ?? '')
    } catch (err) {
      notify('error', toDisplayError(err, t('settings.character.cardImport.error')))
    } finally {
      setBusy(false)
    }
  }

  const apply = async () => {
    if (!card) return
    setBusy(true)
    try {
      // The notes first: if they fail, the character has not changed yet and trying again is safe.
      const saved = card.notes.length > 0 ? await importCardNotes(card.name, card.notes) : null
      for (const [path, value] of cardFieldWrites(card, greeting)) await onSave(path, value)
      const count = saved ? saved.created + saved.updated : 0
      notify(
        'success',
        count > 0
          ? t('settings.character.cardImport.successWithNotes', { name: card.name, count: count })
          : t('settings.character.cardImport.success', { name: card.name }),
      )
      setCard(null)
    } catch (err) {
      notify('error', toDisplayError(err, t('settings.character.cardImport.error')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard span="full" data-testid="character-card-import">
      <SectionHeader title={t('settings.character.cardImport.title')} className="mb-1" />
      <p className="mb-3 text-caption leading-snug text-text-muted">{t('settings.character.cardImport.description')}</p>
      <button type="button" className={BUTTON} disabled={busy} aria-busy={busy} onClick={() => void pick()}>
        <Upload className="size-3.5" aria-hidden="true" />
        {t('settings.character.cardImport.button')}
      </button>
      {card && (
        <CharacterCardPreviewPanel card={card} greeting={greeting} onGreeting={setGreeting}>
          <div className="flex gap-2 pt-1">
            <button type="button" className={APPLY} disabled={busy} onClick={() => void apply()}>
              {t('settings.character.cardImport.apply')}
            </button>
            <button type="button" className={BUTTON} disabled={busy} onClick={() => setCard(null)}>
              {t('settings.character.cardImport.discard')}
            </button>
          </div>
        </CharacterCardPreviewPanel>
      )}
    </GlassCard>
  )
}
