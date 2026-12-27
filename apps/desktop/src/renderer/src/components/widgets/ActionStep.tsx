import type { ComponentApi } from '@a2ui/web_core'
import { DynamicNumberSchema, DynamicStringSchema } from '@a2ui/web_core/v1_0'
import { Check, CircleAlert, LoaderCircle, type LucideIcon, Minus, ShieldQuestionMark } from 'lucide-react'
import { z } from 'zod/v3'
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

// The `zod/v3` of the app and the zod 3 of web_core are one library in two copies; comparing their types
// member by member is what the compiler gives up on.
const dynamicString = DynamicStringSchema as unknown as z.ZodTypeAny
const dynamicNumber = DynamicNumberSchema as unknown as z.ZodTypeAny

/** One thing Mika is doing: `activity.rs` writes it, this is the only component outside the basic catalog. */
const ActionStepApi: ComponentApi = {
  name: 'ActionStep',
  schema: z.object({
    icon: dynamicString,
    title: dynamicString,
    state: dynamicString,
    stateLabel: dynamicString,
    /** Level the action left behind (volume), 0 to 100; negative when there is none. */
    level: dynamicNumber,
  }) as unknown as ComponentApi['schema'],
}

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
