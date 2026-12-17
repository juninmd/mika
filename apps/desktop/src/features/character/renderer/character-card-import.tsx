import { toDisplayError } from '@mika/sdk-ui'
import { GlassCard, SectionHeader, StatusPill } from '@mika/sdk-ui/settings'
import { Upload } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../renderer/src/hooks/useI18n'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'
import { useUIStore } from '../../../renderer/src/store/useUIStore'
import type { CharacterCardPreview } from '../../../shared/electron-api-types'
import { cardFieldWrites } from './character-card-map'

type Props = { onSave: (path: string, value: unknown) => Promise<void> }

const BUTTON =
  'inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raise px-3 text-xs font-semibold text-text-main transition-colors hover:border-accent-rim hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-60'

/** Rust abre o seletor e devolve só uma prévia; os campos só são gravados depois do aceite. */
export function CharacterCardImport({ onSave }: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [card, setCard] = useState<CharacterCardPreview | null>(null)
  const notify = useUIStore.getState().addNotification

  const pick = async () => {
    setBusy(true)
    try {
      const pickCard = getElectronApi().shell.system?.importCharacterCard
      if (!pickCard) throw new Error(t('settings.character.cardImport.error'))
      setCard(await pickCard())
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
      for (const [path, value] of cardFieldWrites(card)) await onSave(path, value)
      notify('success', t('settings.character.cardImport.success', { name: card.name }))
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
        <div
          className="mt-4 space-y-2 rounded-xl border border-border-subtle bg-surface-raise p-3"
          data-testid="card-preview"
        >
          <p className="text-sm font-semibold text-text-main">
            {t('settings.character.cardImport.previewTitle', { name: card.name })}
          </p>
          {card.persona && <Field label={t('settings.character.cardImport.persona')} text={card.persona} />}
          {card.greeting && <Field label={t('settings.character.cardImport.greeting')} text={card.greeting} />}
          <div className="flex flex-wrap gap-1.5">
            {card.tags.map((tag) => (
              <StatusPill key={tag} variant="accent" label={tag} />
            ))}
          </div>
          <div className="flex gap-2 pt-1">
            <button type="button" className={BUTTON} disabled={busy} onClick={() => void apply()}>
              {t('settings.character.cardImport.apply')}
            </button>
            <button type="button" className={BUTTON} disabled={busy} onClick={() => setCard(null)}>
              {t('settings.character.cardImport.discard')}
            </button>
          </div>
        </div>
      )}
    </GlassCard>
  )
}

function Field({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <p className="text-caption uppercase tracking-[0.12em] text-text-muted">{label}</p>
      <p className="line-clamp-4 whitespace-pre-line text-sm text-text-main">{text}</p>
    </div>
  )
}
