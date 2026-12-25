import { toDisplayError } from '@mika/sdk-ui'
import { AuroraField, choiceOption, GlassCard, GlassSelect, SectionHeader } from '@mika/sdk-ui/settings'
import { CalendarCheck, Clock, Pencil, Plus, Repeat, Timer, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import { useUIStore } from '../../../../renderer/src/store/useUIStore'
import { routineApi } from './routine-api'
import { draftError, EMPTY_DRAFT, triggerArgs, triggerChanged } from './routine-draft'
import type { Routine, RoutineDraft, TimeUnit, TriggerMode } from './routine-types'

type Props = {
  /** A preset chip or the routine being edited; changing it reloads the form. */
  preset: RoutineDraft | null
  editing: Routine | null
  disabled: boolean
  onSaved: () => Promise<void>
  onCancelEdit: () => void
}

const SUBMIT_CLS =
  'mt-2 inline-flex items-center justify-center gap-2 self-start rounded-xl border border-accent-rim bg-accent-soft px-4 py-2.5 text-xs font-bold text-accent transition hover:bg-accent/20 active:scale-[0.98] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

export function RoutineForm({ preset, editing, disabled, onSaved, onCancelEdit }: Props) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<RoutineDraft>(EMPTY_DRAFT)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (patch: Partial<RoutineDraft>) => setDraft((d) => ({ ...d, ...patch }))

  useEffect(() => {
    if (preset) setDraft(preset)
  }, [preset])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const invalid = draftError(draft)
    setError(invalid ? t(invalid) : null)
    if (invalid || disabled) return
    setSaving(true)
    try {
      await save(draft, editing, t('settings.routines.error.save'))
      setDraft(EMPTY_DRAFT)
      useUIStore
        .getState()
        .addNotification('success', t(editing ? 'settings.routines.saved' : 'settings.routines.created'))
      await onSaved()
    } catch (err) {
      const message = toDisplayError(err, t('settings.routines.error.save'))
      setError(message)
      useUIStore.getState().addNotification('error', message)
    } finally {
      setSaving(false)
    }
  }

  const busy = saving || disabled
  const needsTime = draft.mode === 'onceAt' || draft.mode === 'daily'
  return (
    <GlassCard accent={Boolean(editing)}>
      <SectionHeader
        title={editing ? t('settings.routines.form.editTitle') : t('settings.routines.form.createTitle')}
        className="mb-4"
        actions={
          editing && (
            <CancelEdit
              onClick={() => {
                setDraft(EMPTY_DRAFT)
                onCancelEdit()
              }}
              label={t('settings.routines.form.cancelEdit')}
            />
          )
        }
      />
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        {error && (
          <div role="alert" className="rounded-xl border border-warn-rim bg-warn-soft p-3 text-xs text-warn">
            {error}
          </div>
        )}
        <AuroraField
          label={t('settings.routines.form.nameLabel')}
          value={draft.name}
          onChange={(name) => set({ name })}
          placeholder={t('settings.routines.form.namePlaceholder')}
          disabled={busy}
        />
        <AuroraField
          label={t('settings.routines.form.promptLabel')}
          type="textarea"
          value={draft.prompt}
          onChange={(prompt) => set({ prompt })}
          placeholder={t('settings.routines.form.promptPlaceholder')}
          disabled={busy}
        />
        <GlassSelect
          label={t('settings.routines.form.modeLabel')}
          value={draft.mode}
          onChange={(v) => set({ mode: v as TriggerMode })}
          disabled={busy}
          options={modeOptions(t)}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {needsTime ? (
            <AuroraField
              label={t('settings.routines.form.timeLabel')}
              type="time"
              value={draft.time}
              onChange={(time) => set({ time })}
              disabled={busy}
            />
          ) : (
            <>
              <AuroraField
                label={t('settings.routines.form.amountLabel')}
                type="number"
                value={draft.amount}
                onChange={(amount) => set({ amount })}
                disabled={busy}
              />
              <GlassSelect
                label={t('settings.routines.form.unitLabel')}
                value={draft.unit}
                onChange={(v) => set({ unit: v as TimeUnit })}
                disabled={busy}
                options={unitOptions(t)}
              />
            </>
          )}
        </div>
        <p className="text-caption text-text-subtle">{t('settings.routines.form.actionHint')}</p>
        <button type="submit" disabled={busy} className={SUBMIT_CLS}>
          {editing ? <Pencil size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          {saving
            ? t('settings.routines.form.saving')
            : editing
              ? t('settings.routines.form.save')
              : t('settings.routines.form.create')}
        </button>
      </form>
    </GlassCard>
  )
}

async function save(draft: RoutineDraft, editing: Routine | null, fallback: string): Promise<void> {
  const text = { name: draft.name.trim(), prompt: draft.prompt.trim() }
  if (!editing) return void (await routineApi.create({ ...text, ...triggerArgs(draft) }, fallback))
  const trigger = triggerChanged(draft, editing) ? triggerArgs(draft, editing) : {}
  await routineApi.update(editing.id, { ...text, ...trigger }, fallback)
}

function CancelEdit({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-2 py-1 text-caption font-semibold text-text-muted transition hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <X size={12} aria-hidden="true" />
      {label}
    </button>
  )
}

type T = ReturnType<typeof useI18n>['t']

function modeOptions(t: T) {
  return [
    choiceOption(t('settings.routines.mode.interval'), 'interval', t('settings.routines.mode.intervalHint'), Repeat),
    choiceOption(t('settings.routines.mode.daily'), 'daily', t('settings.routines.mode.dailyHint'), CalendarCheck),
    choiceOption(t('settings.routines.mode.onceIn'), 'onceIn', t('settings.routines.mode.onceInHint'), Timer),
    choiceOption(t('settings.routines.mode.onceAt'), 'onceAt', t('settings.routines.mode.onceAtHint'), Clock),
  ]
}

function unitOptions(t: T) {
  return (['minutes', 'hours', 'days'] as const).map((unit) => choiceOption(t(`settings.routines.unit.${unit}`), unit))
}
