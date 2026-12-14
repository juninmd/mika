import { toDisplayError } from '@mika/sdk-ui'
import { AuroraField, GlassCard, GlassSelect, SectionHeader } from '@mika/sdk-ui/settings'
import { Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { FeatureComponentProps } from '../../../renderer/src/components/settings/feature-components'
import { configStr, getByPath } from '../../../renderer/src/components/settings/settings-utils'
import type { Translate } from '../../../renderer/src/hooks/useI18n'
import { useUIStore } from '../../../renderer/src/store/useUIStore'
import { createGameListWriter, type GameListWriter } from './gamer-custom-games.writer'

const PATH = 'gamer-companion.helpCeilingByGame'
const LEVELS = ['hint', 'tip', 'solution'] as const

const ICON_BTN =
  'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface-raise text-text-muted transition hover:border-danger-rim hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

function readCeilings(config: FeatureComponentProps['config']): Record<string, string> {
  const raw = getByPath(config, PATH)
  if (!raw || typeof raw !== 'object') return {}
  return Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
}

/**
 * How much Mika may reveal when asked for help: a global ceiling plus one per game. The Rust side
 * (`game_knowledge_tool::help_ceiling`) caps every help level, including an explicit request.
 */
export function GamerHelpCeiling({
  t,
  config,
  onSave,
}: {
  t: Translate
  config: FeatureComponentProps['config']
  onSave: FeatureComponentProps['onSave']
}) {
  const ceilings = readCeilings(config)
  const [game, setGame] = useState('')
  const [level, setLevel] = useState<string>('hint')
  const options = LEVELS.map((value) => ({
    value,
    label: t(`settings.gamerCompanion.field.helpCeiling.option.${value}`),
  }))
  const label = (value: string) => options.find((o) => o.value === value)?.label ?? value

  const latest = useRef({ ceilings, t, onSave })
  latest.current = { ceilings, t, onSave }
  const writer = useRef<GameListWriter | null>(null)
  writer.current ??= createGameListWriter({
    readPersisted: () => latest.current.ceilings,
    persist: (next) => latest.current.onSave(PATH, next),
    onError: (err) =>
      useUIStore.getState().addNotification('error', toDisplayError(err, latest.current.t('sdkUi.saveError'))),
  })

  const add = async () => {
    const name = game.trim()
    if (!name) return
    if (await writer.current?.write((base) => ({ ...base, [name]: level }))) setGame('')
  }

  return (
    <GlassCard span="full" data-testid="help-ceiling">
      <SectionHeader
        title={t('settings.gamerCompanion.field.helpCeiling.label')}
        description={t('settings.gamerCompanion.field.helpCeiling.description')}
        className="mb-3"
      />
      <GlassSelect
        label={t('settings.gamerCompanion.field.helpCeiling.label')}
        configPath="gamer-companion.helpCeiling"
        options={options}
        config={{ 'gamer-companion.helpCeiling': configStr(config, 'gamer-companion.helpCeiling', 'solution') }}
        onSave={onSave as (path: string, value: string) => Promise<void>}
      />
      <p className="mb-2 mt-4 text-caption uppercase tracking-[0.12em] text-text-muted">
        {t('settings.gamerCompanion.field.helpCeilingByGame.label')}
      </p>
      <p className="mb-3 text-caption text-text-muted">
        {t('settings.gamerCompanion.field.helpCeilingByGame.description')}
      </p>
      {Object.keys(ceilings).length > 0 && (
        <ul className="mb-3 grid gap-2 md:grid-cols-2">
          {Object.entries(ceilings).map(([name, value]) => (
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
                aria-label={t('settings.gamerCompanion.helpCeiling.remove', { game: name })}
                className={ICON_BTN}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <AuroraField
          label={t('settings.gamerCompanion.helpCeiling.gamePlaceholder')}
          value={game}
          onChange={setGame}
          placeholder={t('settings.gamerCompanion.helpCeiling.gamePlaceholder')}
        />
        <GlassSelect
          label={t('settings.gamerCompanion.field.helpCeiling.label')}
          configPath="gamer-companion.helpCeilingDraft"
          options={options}
          config={{ 'gamer-companion.helpCeilingDraft': level }}
          onSave={async (_path, value) => setLevel(String(value))}
        />
        <button
          type="submit"
          disabled={!game.trim()}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-accent-rim bg-accent-soft px-4 text-xs font-bold text-accent transition hover:bg-accent/20 active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <Plus size={14} aria-hidden="true" />
          {t('settings.gamerCompanion.helpCeiling.add')}
        </button>
      </form>
    </GlassCard>
  )
}
