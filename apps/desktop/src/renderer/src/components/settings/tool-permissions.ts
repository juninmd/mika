import { configStrArray } from './settings-utils'

export const ALLOW_PATH = 'brain.autoApproveTools'
export const DENY_PATH = 'brain.autoDenyTools'
export const GRANT_TIMES_PATH = 'brain.toolGrantTimes'
export const ONCE_PATH = 'brain.toolOnceApprovals'
/** Same threshold the approval dialog uses to offer "allow always" (Rust `grants::SUGGEST_ALWAYS_AFTER`). */
const FREQUENT_AFTER = 2

export interface ToolPermission {
  /** Exact key the backend stores: `tool`, `tool:action` or `tool:action:target`. */
  key: string
  tool: string
  action?: string
  target?: string
  decidedAt?: number
}

function brainMap(config: Record<string, unknown>, field: string): Record<string, unknown> {
  const map = (config.brain as Record<string, unknown> | undefined)?.[field]
  return map && typeof map === 'object' ? (map as Record<string, unknown>) : {}
}

const grantTimes = (config: Record<string, unknown>) => brainMap(config, 'toolGrantTimes')
const onceCounts = (config: Record<string, unknown>) => brainMap(config, 'toolOnceApprovals')

function parseKey(key: string, times: Record<string, unknown>): ToolPermission {
  const [tool = key, action, ...target] = key.split(':')
  const decidedAt = times[key]
  return {
    key,
    tool,
    action: action || undefined,
    target: target.length > 0 ? target.join(':') : undefined,
    decidedAt: typeof decidedAt === 'number' ? decidedAt : undefined,
  }
}

export function readPermissions(config: Record<string, unknown>, path: string): ToolPermission[] {
  const times = grantTimes(config)
  return configStrArray(config, path).map((key) => parseKey(key, times))
}

/** The stored times without `keys`: a revoked entry must not keep its date around. */
export function timesWithout(config: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const drop = new Set(keys)
  return Object.fromEntries(Object.entries(grantTimes(config)).filter(([key]) => !drop.has(key)))
}

export interface FrequentApproval extends ToolPermission {
  count: number
}

/** Actions approved "just this once" often enough to be worth allowing for good, most frequent first. */
export function frequentApprovals(config: Record<string, unknown>): FrequentApproval[] {
  const decided = new Set([...configStrArray(config, ALLOW_PATH), ...configStrArray(config, DENY_PATH)])
  return Object.entries(onceCounts(config))
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] >= FREQUENT_AFTER)
    .filter(([key]) => !decided.has(key))
    .map(([key, count]) => ({ ...parseKey(key, {}), count }))
    .sort((a, b) => b.count - a.count)
}

/** The once-approval counts without `key`: once decided for good there is nothing left to suggest. */
export function onceCountsWithout(config: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(onceCounts(config)).filter(([entry]) => entry !== key))
}

export function timesWith(config: Record<string, unknown>, key: string, now: number): Record<string, unknown> {
  return { ...grantTimes(config), [key]: now }
}
