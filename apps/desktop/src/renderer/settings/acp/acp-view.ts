import type { TranslationDict } from '@mika/sdk/i18n'
import type { PillVariant } from '@mika/sdk-ui/settings'

export function statusLabelKey(status: string | undefined): keyof TranslationDict {
  switch (status) {
    case 'ready':
      return 'settings.acp.status.ready'
    case 'starting':
      return 'settings.acp.status.starting'
    case 'resuming':
      return 'settings.acp.status.resuming'
    case 'running':
      return 'settings.acp.status.running'
    case 'awaiting_permission':
      return 'settings.acp.status.awaitingPermission'
    case 'cancelling':
      return 'settings.acp.status.cancelling'
    case 'cancelled':
      return 'settings.acp.status.cancelled'
    case 'completed':
      return 'settings.acp.status.completed'
    case 'error':
      return 'settings.acp.status.error'
    case 'disconnected':
      return 'settings.acp.status.disconnected'
    case 'closed':
      return 'settings.acp.status.closed'
    default:
      return 'settings.acp.status.idle'
  }
}

const STATUS_VARIANT: Record<string, PillVariant> = {
  ready: 'ok',
  starting: 'loading',
  resuming: 'loading',
  running: 'loading',
  awaiting_permission: 'warn',
  cancelling: 'loading',
  cancelled: 'inactive',
  error: 'error',
  disconnected: 'inactive',
  closed: 'inactive',
}

export function statusVariant(status: string | undefined): PillVariant {
  return (status && STATUS_VARIANT[status]) || 'neutral'
}

const TOOL_STATUS_KEYS: Record<string, keyof TranslationDict> = {
  pending: 'settings.acp.toolStatus.pending',
  in_progress: 'settings.acp.toolStatus.inProgress',
  completed: 'settings.acp.toolStatus.completed',
  failed: 'settings.acp.toolStatus.failed',
}

export function toolStatusLabel(status: string, t: (key: keyof TranslationDict) => string): string {
  const key = TOOL_STATUS_KEYS[status]
  return key ? t(key) : status
}

export function toolStatusVariant(status: string): PillVariant {
  if (status === 'completed') return 'ok'
  if (status === 'failed' || status === 'error') return 'error'
  if (status === 'in_progress' || status === 'pending') return 'loading'
  return 'neutral'
}

export function structuredText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

export function toolContentText(content: unknown): string {
  if (!content) return ''
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        if (typeof block === 'string') return block
        if (typeof block === 'object' && block !== null) {
          const record = block as Record<string, unknown>
          if (typeof record.text === 'string') return record.text
          if (typeof record.path === 'string') return record.path
        }
        return structuredText(block)
      })
      .filter(Boolean)
      .join('\n')
  }
  if (typeof content === 'object') {
    const record = content as Record<string, unknown>
    if (typeof record.text === 'string') return record.text
  }
  return structuredText(content)
}

export function basename(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '')
  const parts = trimmed.split(/[\\/]/)
  return parts[parts.length - 1] || path
}

export function planStatusVariant(status: string): PillVariant {
  if (status === 'completed') return 'ok'
  if (status === 'failed' || status === 'blocked') return 'error'
  if (status === 'in_progress') return 'loading'
  return 'neutral'
}
