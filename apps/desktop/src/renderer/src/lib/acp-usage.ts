import type { AcpSessionUpdatePayload } from '@mika/sdk/contracts'

/** Context window of a session, as its agent last reported it; `cost` is what the whole session spent. */
export type AcpUsage = { used: number; size: number; cost?: { amount: number; currency: string } }

const asCount = (value: unknown) => (typeof value === 'number' && value > 0 ? value : 0)

function parseCost(value: unknown): AcpUsage['cost'] {
  const raw = value as { amount?: unknown; currency?: unknown } | null | undefined
  // `Intl` throws on anything but a three-letter code.
  if (typeof raw?.amount !== 'number' || typeof raw.currency !== 'string' || !/^[a-z]{3}$/i.test(raw.currency)) return
  return { amount: raw.amount, currency: raw.currency }
}

export function usageAfterEvent(
  current: Record<string, AcpUsage>,
  payload: AcpSessionUpdatePayload,
): Record<string, AcpUsage> {
  if (payload.kind !== 'usage_update') return current
  const size = asCount(payload.update?.size)
  if (!size) return current
  const used = Math.min(asCount(payload.update?.used), size)
  // Agents may leave the cost out of the updates sent in the middle of a turn.
  const cost = parseCost(payload.update?.cost) ?? current[payload.sessionId]?.cost
  return { ...current, [payload.sessionId]: { used, size, cost } }
}
