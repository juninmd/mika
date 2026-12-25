import type { TranslationDict } from '@mika/sdk/i18n'
import { formatArguments } from '../../src/components/acp/acp-permission-view'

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

const WORKING = new Set(['starting', 'resuming', 'running', 'awaiting_permission', 'cancelling'])

/** The agent is busy with this session: nothing can be sent or reconfigured until it stops. */
export function isWorkingStatus(status: string | undefined): boolean {
  return WORKING.has(status ?? '')
}

export function statusDotClass(status: string | undefined): string {
  if (status === 'awaiting_permission') return 'bg-warn'
  if (status === 'error') return 'bg-danger'
  if (status === 'ready') return 'bg-ok'
  return isWorkingStatus(status) ? 'animate-pulse bg-accent' : 'bg-border-strong'
}

const AGE_UNITS = [
  ['day', 86_400],
  ['hour', 3600],
  ['minute', 60],
] as const

/** Age in one unit ("5min", "2d"); empty under a minute or without a date. */
export function shortAge(timestamp: number, locale: string, now = Date.now()): string {
  const seconds = Math.floor((now - timestamp) / 1000)
  if (!(timestamp > 0)) return ''
  const unit = AGE_UNITS.find(([, size]) => seconds >= size)
  if (!unit) return ''
  return Math.floor(seconds / unit[1]).toLocaleString(locale, { style: 'unit', unit: unit[0], unitDisplay: 'narrow' })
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

/** ACP wraps output as `{ type: 'content', content: { type: 'text', text } }`; diffs and terminals are not text. */
function blockText(block: unknown): string {
  if (typeof block === 'string') return block
  if (typeof block !== 'object' || block === null) return formatArguments(block)
  const record = block as Record<string, unknown>
  if (record.type === 'diff' || record.type === 'terminal') return ''
  if (typeof record.text === 'string') return record.text
  if (record.type === 'content') return blockText(record.content)
  if (typeof record.path === 'string') return record.path
  return formatArguments(block)
}

export function toolContentText(content: unknown): string {
  if (!content) return ''
  const blocks = Array.isArray(content) ? content : [content]
  return blocks.map(blockText).filter(Boolean).join('\n')
}

export function basename(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '')
  const parts = trimmed.split(/[\\/]/)
  return parts[parts.length - 1] || path
}
