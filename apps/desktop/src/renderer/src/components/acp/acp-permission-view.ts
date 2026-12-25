import type { AcpPermissionOption, AcpPermissionRequestPayload } from '@mika/sdk/contracts'
import type { Translate } from '../../hooks/useI18n'

export type PermissionOptionTone = 'primary' | 'secondary' | 'danger' | 'ghost'

export type DiffEntry = {
  path?: string
  type?: string
  oldText?: string
  newText?: string
  text?: string
}

function lower(value: unknown): string {
  return typeof value === 'string' ? value.toLowerCase() : ''
}

export function permissionOptionTone(option: AcpPermissionOption): PermissionOptionTone {
  const key = `${lower(option.kind)} ${lower(option.optionId)}`
  if (key.includes('reject') || key.includes('deny') || key.includes('deny')) return 'danger'
  if (key.includes('allow_always') || key.includes('always') || key.includes('session')) return 'secondary'
  if (key.includes('allow') || key.includes('approve') || key.includes('accept')) return 'primary'
  return 'ghost'
}

export function permissionOptionLabel(option: AcpPermissionOption, t: Translate): string {
  const name = option.name?.trim()
  if (name) return name
  const key = lower(option.kind) || lower(option.optionId)
  if (key === 'allow_once') return t('acp.permission.option.allow_once')
  if (key === 'allow_always') return t('acp.permission.option.allow_always')
  if (key === 'reject_once') return t('acp.permission.option.reject_once')
  if (key === 'reject_always') return t('acp.permission.option.reject_always')
  return option.optionId
}

function textField(source: Record<string, unknown>, key: string): string | undefined {
  const value = source[key]
  return typeof value === 'string' ? value : undefined
}

export function normalizeDiffEntries(diff: unknown): DiffEntry[] {
  const source = Array.isArray(diff) ? diff : diff == null ? [] : [diff]
  return source.flatMap((item): DiffEntry[] => {
    if (typeof item === 'string') return [{ text: item }]
    if (typeof item !== 'object' || item === null) return []
    const record = item as Record<string, unknown>
    const entry: DiffEntry = {
      path: textField(record, 'path'),
      type: textField(record, 'type'),
      oldText: textField(record, 'oldText'),
      newText: textField(record, 'newText'),
      text: textField(record, 'text'),
    }
    return entry.text || entry.oldText || entry.newText || entry.path ? [entry] : []
  })
}

export function formatArguments(args: unknown): string {
  if (args === null || args === undefined) return ''
  if (typeof args === 'string') return args
  if (typeof args === 'object') {
    // Only when the command is all there is: whoever approves has to see every other argument.
    const [first, ...others] = Object.entries(args)
    if (!first) return ''
    if (others.length === 0 && first[0] === 'command' && typeof first[1] === 'string') return `$ ${first[1]}`
  }
  try {
    return JSON.stringify(args, null, 2)
  } catch {
    return String(args)
  }
}

export function permissionContextLines(request: AcpPermissionRequestPayload): { agent: string; session: string } {
  return {
    agent: request.agentName?.trim() || request.agentId || request.requestId,
    session: request.acpSessionId || request.sessionId,
  }
}
