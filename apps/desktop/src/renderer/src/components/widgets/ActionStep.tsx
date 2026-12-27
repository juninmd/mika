import { Check, CircleAlert, LoaderCircle, type LucideIcon, Minus, ShieldQuestionMark } from 'lucide-react'
import { desktopApi, PROP } from './desktop-schema'
import { widgetComponent } from './widget-component'
import { widgetIcon } from './widget-icons'

const STATE: Record<string, { icon: LucideIcon; tone: string }> = {
  running: { icon: LoaderCircle, tone: 'text-accent-text' },
  waiting: { icon: ShieldQuestionMark, tone: 'text-warn' },
  done: { icon: Check, tone: 'text-ok' },
  denied: { icon: Minus, tone: 'text-text-muted' },
  cancelled: { icon: Minus, tone: 'text-text-muted' },
  noPermission: { icon: CircleAlert, tone: 'text-warn' },
  failed: { icon: CircleAlert, tone: 'text-danger' },
}

/**
 * One thing Mika is doing. Only `activity.rs` writes it: the model is refused if it tries, or a card could
 * claim an action that never ran. `level` is what the action left behind (volume), negative when nothing.
 */
const ActionStepApi = desktopApi('ActionStep', {
  icon: PROP.text,
  title: PROP.text,
  state: PROP.text,
  stateLabel: PROP.text,
  level: PROP.number,
})

type StepProps = { icon?: string; title?: string; state?: string; stateLabel?: string; level?: number }

export const ActionStep = widgetComponent(ActionStepApi, ({ props }: { props: StepProps }) => {
  const Glyph = widgetIcon(props.icon ?? '')
  const { icon: StateGlyph, tone } = STATE[props.state ?? ''] ?? STATE.running
  const level = props.level ?? -1
  return (
    <div data-widget-step={props.state} className="flex min-w-0 items-center gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
        <Glyph size={16} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-text-main" title={props.title}>
          {props.title}
        </p>
        <p className="text-caption text-text-muted">{props.stateLabel}</p>
        {level >= 0 && <Level value={level} />}
      </div>
      <StateGlyph
        size={16}
        aria-hidden="true"
        className={`shrink-0 ${tone} ${props.state === 'running' ? 'animate-spin motion-reduce:animate-none' : ''}`}
      />
    </div>
  )
})

function Level({ value }: { value: number }) {
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <div aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-raise-strong">
        <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${value}%` }} />
      </div>
      <span className="text-caption tabular-nums text-text-main">{Math.round(value)}%</span>
    </div>
  )
}
