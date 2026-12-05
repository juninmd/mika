import { formatDurationMs } from '@mika/sdk/utils/time-format'

/** Elapsed label for a running session; `nowMs` is injected so the clock can advance. */
export function gameElapsedLabel(startTime: string, nowMs: number): string {
  return formatDurationMs(Math.max(0, nowMs - Date.parse(startTime)))
}
