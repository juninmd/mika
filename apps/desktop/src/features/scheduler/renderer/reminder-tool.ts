import type { ScheduleToolResult } from './reminder-types'

/** The `reminder` tool reports failure as `{ success: false }`, never as a rejection. */
export function assertToolSuccess(result: ScheduleToolResult | undefined, fallback: string): void {
  if (result?.success === false) throw new Error(result.error ?? fallback)
}
