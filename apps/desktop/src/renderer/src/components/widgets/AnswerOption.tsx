import { desktopApi, PROP } from './desktop-schema'
import { widgetComponent } from './widget-component'

type OptionProps = { label?: string; detail?: string; action?: () => unknown }

/**
 * One answer to a question that holds the task. Only `ask.rs` writes it: a card the model composes has
 * nobody waiting for the click.
 */
export const AnswerOption = widgetComponent(
  desktopApi('AnswerOption', { label: PROP.text, action: PROP.action }, { detail: PROP.text }),
  ({ props }: { props: OptionProps }) => (
    <button
      type="button"
      onClick={() => void props.action?.()}
      className="flex w-full min-w-0 flex-col items-start gap-0.5 rounded-xl border border-border-strong bg-surface-raise px-3 py-2 text-left transition-colors hover:border-accent-rim hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <span className="break-words text-[13px] font-medium text-text-main">{props.label}</span>
      {props.detail && <span className="break-words text-caption text-text-muted">{props.detail}</span>}
    </button>
  ),
)
