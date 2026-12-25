import { type KeyboardEvent, useMemo, useState } from 'react'
import { type AcpAgentCommand, commandQuery, matchCommands } from '../../src/lib/acp-agent-commands'
import { useAcpStore } from '../../src/store/useAcpStore'

const NO_COMMANDS: AcpAgentCommand[] = []

export function useAcpSlashMenu(sessionId: string | undefined, draft: string, setDraft: (value: string) => void) {
  const commands = useAcpStore((state) => (sessionId && state.commands[sessionId]) || NO_COMMANDS)
  const query = commandQuery(draft)
  const matches = useMemo(() => (query === null ? NO_COMMANDS : matchCommands(commands, query)), [commands, query])
  const [picked, setPicked] = useState({ query, index: 0 })
  const [dismissedQuery, setDismissedQuery] = useState<string | null>(null)
  // A selection made for other text means nothing for the current one.
  const index = picked.query === query && picked.index < matches.length ? picked.index : 0
  const isOpen = matches.length > 0 && dismissedQuery !== query

  const highlight = (next: number) => setPicked({ query, index: (next + matches.length) % matches.length })
  const complete = (command = matches[index]) => {
    if (command) setDraft(`/${command.name} `)
  }

  /** Returns true when the key drove the menu and must not reach the prompt box. */
  const handleKey = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!isOpen || event.nativeEvent.isComposing) return false
    // Enter on a fully typed command sends it, as in the agents' own terminals.
    if (event.key === 'Enter' && (event.shiftKey || matches[index]?.name === query)) return false
    const actions: Record<string, () => void> = {
      ArrowDown: () => highlight(index + 1),
      ArrowUp: () => highlight(index - 1),
      Enter: () => complete(),
      Tab: () => complete(),
      Escape: () => setDismissedQuery(query),
    }
    const action = event.key === 'Tab' && event.shiftKey ? undefined : actions[event.key]
    if (!action) return false
    event.preventDefault()
    event.stopPropagation()
    action()
    return true
  }

  return { isOpen, matches, index, highlight, complete, handleKey, available: commands.length > 0 }
}

export type AcpSlashMenuState = ReturnType<typeof useAcpSlashMenu>
