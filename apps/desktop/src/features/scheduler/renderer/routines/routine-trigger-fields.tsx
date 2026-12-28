import { AuroraField, choiceOption, GlassSelect } from '@mika/sdk-ui/settings'
import { FolderOpen } from 'lucide-react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import { getElectronApi } from '../../../../renderer/src/lib/shell-api'
import { weekdayLabel } from './routine-format'
import { type RoutineDraft, type TimeUnit, WEEKDAYS, type Weekday } from './routine-types'

type Props = { draft: RoutineDraft; set: (patch: Partial<RoutineDraft>) => void; disabled: boolean }

const PICK_CLS =
  'inline-flex items-center gap-1.5 self-start rounded-lg border border-border-subtle bg-surface-raise px-2.5 py-1.5 text-caption text-text-muted transition-colors hover:border-accent-rim hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50'
const DAY_CLS =
  'min-h-8 rounded-lg border px-2.5 py-1.5 text-caption font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50'

/** What the chosen way of setting it off asks for. */
export function RoutineTriggerFields(props: Props) {
  switch (props.draft.mode) {
    case 'app':
      return <AppField {...props} />
    case 'folder':
      return <FolderField {...props} />
    case 'daily':
      return (
        <>
          <TimeField {...props} />
          <DaysField {...props} />
        </>
      )
    case 'onceAt':
      return <TimeField {...props} />
    default:
      return <SpanFields {...props} />
  }
}

function TimeField({ draft, set, disabled }: Props) {
  const { t } = useI18n()
  return (
    <AuroraField
      label={t('settings.routines.form.timeLabel')}
      type="time"
      value={draft.time}
      onChange={(time) => set({ time })}
      disabled={disabled}
    />
  )
}

/** The last day left stays on: a routine with no day would never run. */
function DaysField({ draft, set, disabled }: Props) {
  const { t, locale } = useI18n()
  const toggle = (day: Weekday) => {
    const weekdays = WEEKDAYS.filter((known) => (known === day) !== draft.weekdays.includes(known))
    if (weekdays.length > 0) set({ weekdays })
  }
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1.5 text-caption text-text-muted">{t('settings.routines.form.daysLabel')}</legend>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAYS.map((day) => {
          const on = draft.weekdays.includes(day)
          const tone = on ? 'border-accent-rim bg-accent-soft text-accent' : 'border-border-subtle text-text-muted'
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              aria-label={weekdayLabel(day, locale, 'long')}
              className={`${DAY_CLS} ${tone}`}
              onClick={() => toggle(day)}
            >
              {weekdayLabel(day, locale)}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function AppField({ draft, set, disabled }: Props) {
  const { t } = useI18n()
  return (
    <AuroraField
      label={t('settings.routines.form.appLabel')}
      value={draft.target}
      onChange={(target) => set({ target })}
      placeholder={t('settings.routines.form.appPlaceholder')}
      disabled={disabled}
    />
  )
}

function FolderField({ draft, set, disabled }: Props) {
  const { t } = useI18n()
  const pick = async () => {
    const folder = await getElectronApi().runtime.pickAcpFolder({})
    if (folder) set({ target: folder })
  }
  return (
    <div className="flex flex-col gap-2">
      <AuroraField
        label={t('settings.routines.form.folderLabel')}
        value={draft.target}
        onChange={(target) => set({ target })}
        placeholder={t('settings.routines.form.folderPlaceholder')}
        disabled={disabled}
      />
      <button type="button" className={PICK_CLS} disabled={disabled} onClick={() => void pick()}>
        <FolderOpen size={12} aria-hidden="true" />
        {t('settings.routines.form.pickFolder')}
      </button>
    </div>
  )
}

function SpanFields({ draft, set, disabled }: Props) {
  const { t } = useI18n()
  const units = (['minutes', 'hours', 'days'] as const).map((unit) =>
    choiceOption(t(`settings.routines.unit.${unit}`), unit),
  )
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <AuroraField
        label={t('settings.routines.form.amountLabel')}
        type="number"
        value={draft.amount}
        onChange={(amount) => set({ amount })}
        disabled={disabled}
      />
      <GlassSelect
        label={t('settings.routines.form.unitLabel')}
        value={draft.unit}
        onChange={(v) => set({ unit: v as TimeUnit })}
        disabled={disabled}
        options={units}
      />
    </div>
  )
}
