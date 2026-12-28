import { toDisplayError } from '@mika/sdk-ui'
import { AuroraField } from '@mika/sdk-ui/settings'
import { Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { FeatureComponentProps } from '../../../renderer/src/components/settings/feature-components'
import { getByPath } from '../../../renderer/src/components/settings/settings-utils'
import type { Translate } from '../../../renderer/src/hooks/useI18n'
import { useUIStore } from '../../../renderer/src/store/useUIStore'
import { createGameListWriter, type GameListWriter } from './gamer-custom-games.writer'

const ICON_BTN =
  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface-raise text-text-muted transition hover:border-danger-rim hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

export type GameChoice = { value: string; label: string }

function readMap(config: FeatureComponentProps['config'], path: string): Record<string, string> {
  const raw = getByPath(config, path)
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

/**
 * A `{ "Game": choice }` config map: the saved games with a remove button, and a name field with
 * one button per choice. Rust matches the name ignoring case (`companion_style::per_game_value`).
 */
export function PerGameChoices({
  t,
  config,
  onSave,
  path,
  choices,
  removeLabel,
}: {
  t: Translate
  config: FeatureComponentProps['config']
  onSave: FeatureComponentProps['onSave']
  path: string
  choices: GameChoice[]
  removeLabel: (game: string) => string
}) {
  const entries = readMap(config, path)
  const [game, setGame] = useState('')
  const label = (value: string) => choices.find((o) => o.value === value)?.label ?? value

  const latest = useRef({ entries, t, onSave })
  latest.current = { entries, t, onSave }
  const writer = useRef<GameListWriter | null>(null)
  writer.current ??= createGameListWriter({
    readPersisted: () => latest.current.entries,
    persist: (next) => latest.current.onSave(path, next),
    onError: (err) =>
      useUIStore.getState().addNotification('error', toDisplayError(err, latest.current.t('sdkUi.saveError'))),
  })

  const add = async (value: string) => {
    const name = game.trim()
    if (!name) return
    if (await writer.current?.write((base) => ({ ...base, [name]: value }))) setGame('')
  }

  return (
    <>
      {Object.keys(entries).length > 0 && (
        <ul className="mm-stagger mb-3 grid gap-2 md:grid-cols-2">
          {Object.entries(entries).map(([name, value]) => (
            <li
              key={name}
              className="flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-raise/40 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-text-main">{name}</p>
                <p className="truncate text-caption text-text-muted">{label(value)}</p>
              </div>
              <button
                type="button"
                onClick={() => void writer.current?.write(({ [name]: _removed, ...rest }) => rest)}
                aria-label={removeLabel(name)}
                className={ICON_BTN}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
        <AuroraField
          label={t('settings.gamerCompanion.helpCeiling.gamePlaceholder')}
          value={game}
          onChange={setGame}
          placeholder={t('settings.gamerCompanion.helpCeiling.gamePlaceholder')}
        />
        <div className="flex flex-wrap gap-2">
          {choices.map((option) => (
            <button
              key={option.value}
              type="button"
              disabled={!game.trim()}
              onClick={() => void add(option.value)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-accent-rim bg-accent-soft px-3 text-xs font-bold text-accent transition hover:bg-accent/20 active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Plus size={14} aria-hidden="true" />
              {option.label}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
