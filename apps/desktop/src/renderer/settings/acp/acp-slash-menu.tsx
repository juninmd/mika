import { useEffect, useRef } from 'react'
import { useI18n } from '../../src/hooks/useI18n'
import type { AcpAgentCommand } from '../../src/lib/acp-agent-commands'
import type { AcpSlashMenuState } from './use-acp-slash-menu'

type OptionProps = { id: string; command: AcpAgentCommand; selected: boolean; onHover: () => void; onPick: () => void }

function CommandOption({ id, command, selected, onHover, onPick }: OptionProps) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: 'nearest' })
  }, [selected])
  return (
    <div
      ref={ref}
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      onMouseMove={selected ? undefined : onHover}
      onMouseDown={(event) => {
        // Keeps the focus in the prompt box, where the arguments go next.
        event.preventDefault()
        onPick()
      }}
      className={`flex cursor-pointer items-baseline gap-3 rounded-lg px-3 py-2 text-caption ${
        selected ? 'bg-surface-raise-strong' : ''
      }`}
    >
      <span className="shrink-0 font-mono text-text-main">
        /{command.name}
        {command.hint && <span className="text-text-subtle"> {command.hint}</span>}
      </span>
      <span className="min-w-0 truncate text-text-muted">{command.description}</span>
    </div>
  )
}

export function AcpSlashMenu({ menu, listId }: { menu: AcpSlashMenuState; listId: string }) {
  const { t } = useI18n()
  if (!menu.isOpen) return null
  return (
    <div
      role="listbox"
      id={listId}
      aria-label={t('settings.acp.composer.commands')}
      className="absolute inset-x-0 bottom-full z-10 mb-2 max-h-64 overflow-y-auto rounded-2xl border border-border-strong bg-bg-surface p-1.5 shadow-soft"
    >
      {menu.matches.map((command, index) => (
        <CommandOption
          key={command.name}
          id={`${listId}-${index}`}
          command={command}
          selected={index === menu.index}
          onHover={() => menu.highlight(index)}
          onPick={() => menu.complete(command)}
        />
      ))}
    </div>
  )
}
