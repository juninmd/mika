import type { AcpTimelineEntry } from './acp-session-helpers'

export type ToolTimelineEntry = Extract<AcpTimelineEntry, { type: 'tool' }>
export type ToolFamily = 'read' | 'edit' | 'execute' | 'search' | 'other'
/** What a tool call acts on: the file, command or term, plus where it is. */
export type AcpStep = { family: ToolFamily; subject: string; where: string }

const FAMILY_BY_KIND: Record<string, ToolFamily> = {
  read: 'read',
  edit: 'edit',
  delete: 'edit',
  move: 'edit',
  execute: 'execute',
  search: 'search',
  fetch: 'search',
}

// ACP leaves `rawInput` to each agent; these are the names they use for the same thing.
const PATH_KEYS = ['filePath', 'file_path', 'path', 'abs_path', 'notebook_path']
const TERM_KEYS = ['pattern', 'query', 'url']
const COMMAND_KEYS = ['command', 'cmd']

export function toolFamily(kind: string | null | undefined): ToolFamily {
  return (kind && FAMILY_BY_KIND[kind]) || 'other'
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function inputText(input: unknown, keys: string[]): string {
  if (!isRecord(input)) return ''
  for (const key of keys) {
    const value = input[key]
    const text = Array.isArray(value) ? value.join(' ') : value
    if (typeof text === 'string' && text.trim()) return text.trim()
  }
  return ''
}

function toolPath(tool: ToolTimelineEntry): string {
  const first: unknown = Array.isArray(tool.locations) ? tool.locations[0] : undefined
  return inputText(first, ['path']) || inputText(tool.rawInput, PATH_KEYS)
}

export const toolCommand = (tool: ToolTimelineEntry): string => inputText(tool.rawInput, COMMAND_KEYS)

// Windows does not tell `C:\Repo` from `c:\repo`, and agents mix the two.
const comparable = (path: string) => (/^[a-z]:/i.test(path) ? path.toLowerCase().replace(/\//g, '\\') : path)

export function relativePath(path: string, cwd: string | undefined): string {
  const root = cwd?.replace(/[\\/]+$/, '')
  if (!root || !comparable(path).startsWith(comparable(root))) return path
  const rest = path.slice(root.length)
  return /^[\\/]/.test(rest) ? rest.slice(1) : path
}

export function splitPath(path: string): { subject: string; where: string } {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return { subject: path.slice(cut + 1) || path, where: cut > 0 ? path.slice(0, cut) : '' }
}

/** Agents such as OpenCode title a call just "read" or "grep"; the file or term is in the call's data. */
export function describeStep(tool: ToolTimelineEntry, cwd?: string): AcpStep {
  const family = toolFamily(tool.kind)
  const title = tool.title.replace(/`/g, '').trim()
  const path = toolPath(tool)
  const place = path === cwd ? '' : relativePath(path, cwd)
  if (family === 'execute') return { family, subject: toolCommand(tool) || title, where: '' }
  if (family === 'search') return { family, subject: inputText(tool.rawInput, TERM_KEYS) || title, where: place }
  if (family !== 'other' && place) return { family, ...splitPath(place) }
  return { family, subject: title, where: '' }
}
