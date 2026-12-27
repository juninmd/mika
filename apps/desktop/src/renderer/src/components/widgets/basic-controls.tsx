import {
  ButtonApi,
  CheckBoxApi,
  ChoicePickerApi,
  DateTimeInputApi,
  ModalApi,
  SliderApi,
  TabsApi,
  TextFieldApi,
} from '@a2ui/web_core/catalogs/basic/v1'
import { AuroraField, GlassSelect, GlassSlider, GlassToggle } from '@mika/sdk-ui/settings'
import { useId, useState } from 'react'
import { weightStyle } from './basic-layout'
import { widgetComponent } from './widget-component'

const BUTTON: Record<string, string> = {
  primary: 'border-accent-rim bg-accent-soft text-accent-text hover:bg-accent-soft/80',
  borderless: 'border-transparent bg-transparent hover:bg-surface-raise',
  default: 'border-border-subtle bg-surface-raise hover:border-border-strong',
}

const Button = widgetComponent(ButtonApi, ({ props, buildChild }) => (
  <button
    type="button"
    disabled={props.isValid === false}
    onClick={() => void props.action?.()}
    style={weightStyle(props.weight)}
    className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-text-main transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-50 ${BUTTON[props.variant ?? 'default']}`}
  >
    {props.child ? buildChild(props.child) : null}
  </button>
))

const FIELD_TYPE = { longText: 'textarea', number: 'number', obscured: 'password', shortText: 'text' } as const

const TextField = widgetComponent(TextFieldApi, ({ props }) => (
  <AuroraField
    label={props.label ?? ''}
    value={props.value ?? ''}
    onChange={(value) => props.setValue(value)}
    type={FIELD_TYPE[props.variant ?? 'shortText']}
    placeholder={props.placeholder}
    invalid={props.isValid === false}
    warning={props.validationErrors?.[0]}
  />
))

const CheckBox = widgetComponent(CheckBoxApi, ({ props }) => (
  <GlassToggle label={props.label ?? ''} value={props.value === true} onChange={(value) => props.setValue(value)} />
))

/** One choice is a select; several are a switch each, so every state is readable without opening anything. */
const ChoicePicker = widgetComponent(ChoicePickerApi, ({ props }) => {
  const chosen = Array.isArray(props.value) ? props.value : []
  const options = (props.options ?? []).map(({ label, value }) => ({ label: label ?? value, value }))
  if (props.variant !== 'multipleSelection') {
    return (
      <GlassSelect
        label={props.label ?? ''}
        options={options}
        value={chosen[0]}
        onChange={(value) => props.setValue([value])}
        variant="cards"
      />
    )
  }
  const toggle = (value: string, on: boolean) =>
    props.setValue(on ? [...chosen, value] : chosen.filter((other) => other !== value))
  return (
    <fieldset className="min-w-0 space-y-1">
      <legend className="text-[13px] font-medium text-text-main">{props.label}</legend>
      {options.map(({ label, value }) => (
        <GlassToggle key={value} label={label} value={chosen.includes(value)} onChange={(on) => toggle(value, on)} />
      ))}
    </fieldset>
  )
})

const Slider = widgetComponent(SliderApi, ({ props }) => {
  const min = props.min ?? 0
  const step = props.steps ? (props.max - min) / props.steps : 1
  return (
    <GlassSlider
      label={props.label ?? ''}
      value={props.value ?? min}
      min={min}
      max={props.max}
      step={step}
      onChange={(value) => props.setValue(value)}
    />
  )
})

/** `AuroraField` has no date: this is the system's own picker in the same frame. */
const DateTimeInput = widgetComponent(DateTimeInputApi, ({ props }) => {
  const id = useId()
  const type = props.enableTime ? (props.enableDate === false ? 'time' : 'datetime-local') : 'date'
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-text-main">
        {props.label}
      </label>
      <input
        id={id}
        type={type}
        value={props.value ?? ''}
        onChange={(event) => props.setValue(event.target.value)}
        className="w-full rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-[13px] text-text-main outline-none hover:border-border-strong focus-visible:ring-2 focus-visible:ring-focus"
      />
    </div>
  )
})

const Tabs = widgetComponent(TabsApi, ({ props, buildChild }) => {
  const [active, setActive] = useState(0)
  const tabs = props.tabs ?? []
  const child = tabs[active]?.child
  return (
    <div className="min-w-0 space-y-2">
      <div role="tablist" className="flex gap-1 border-b border-border-subtle">
        {tabs.map((tab, index) => (
          <button
            key={tab.child}
            type="button"
            role="tab"
            aria-selected={index === active}
            onClick={() => setActive(index)}
            className="px-2 py-1.5 text-caption text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-selected:text-text-main aria-selected:shadow-[inset_0_-2px_0_var(--accent)]"
          >
            {tab.title}
          </button>
        ))}
      </div>
      <div role="tabpanel">{child ? buildChild(child) : null}</div>
    </div>
  )
})

/** The window is one card wide: what the catalog calls a modal opens in place, under its trigger. */
const Modal = widgetComponent(ModalApi, ({ props, buildChild }) => (
  <details className="min-w-0">
    <summary className="cursor-pointer list-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
      {props.trigger ? buildChild(props.trigger) : null}
    </summary>
    <div className="mt-2">{props.content ? buildChild(props.content) : null}</div>
  </details>
))

export const CONTROL_COMPONENTS = [Button, TextField, CheckBox, ChoicePicker, Slider, DateTimeInput, Tabs, Modal]
