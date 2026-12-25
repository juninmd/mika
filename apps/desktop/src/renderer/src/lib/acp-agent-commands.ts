import type { AcpSessionUpdatePayload } from '@mika/sdk/contracts'

export type AcpAgentCommand = { name: string; description: string; hint: string }

const asText = (value: unknown) => (typeof value === 'string' ? value : '')

function toCommand(value: unknown): AcpAgentCommand {
  const raw = (value ?? {}) as { name?: unknown; description?: unknown; input?: { hint?: unknown } | null }
  return {
    name: asText(raw.name).replace(/^\//, ''),
    description: asText(raw.description),
    hint: asText(raw.input?.hint),
  }
}

/** Agents announce their whole command list at once, and again when it changes. */
export function commandsAfterEvent(
  current: Record<string, AcpAgentCommand[]>,
  payload: AcpSessionUpdatePayload,
): Record<string, AcpAgentCommand[]> {
  if (payload.kind !== 'available_commands_update') return current
  const raw = payload.update?.availableCommands
  const commands = Array.isArray(raw) ? raw.map(toCommand).filter((command) => command.name) : []
  return { ...current, [payload.sessionId]: commands }
}

/** Text typed after a leading `/`, or null once it is a normal request or already has arguments. */
export function commandQuery(draft: string): string | null {
  return /^\/(\S*)$/.exec(draft)?.[1] ?? null
}

/** Commands containing the typed text, the ones starting with it first. */
export function matchCommands(commands: AcpAgentCommand[], query: string): AcpAgentCommand[] {
  const needle = query.toLowerCase()
  const found = commands.filter((command) => command.name.toLowerCase().includes(needle))
  const starts = (command: AcpAgentCommand) => command.name.toLowerCase().startsWith(needle)
  return [...found.filter(starts), ...found.filter((command) => !starts(command))]
}
