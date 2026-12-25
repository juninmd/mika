import type { ScheduleToolResult } from './reminder-types'

/** The `reminder` tool reports failure as `{ success: false }`, never as a rejection. */
export function assertToolSuccess(result: ScheduleToolResult | undefined, fallback: string): void {
  if (result?.success === false) throw new Error(result.error ?? fallback)
}

/**
 * Last step of an edit: the old reminder may have fired while the form was open. It is gone either way, so
 * "not found" is a finished edit, not an error that invites saving again (and stacking a copy per try).
 */
export function assertOldReminderGone(result: ScheduleToolResult | undefined, fallback: string): void {
  if (result?.errorCode !== 'not_found') assertToolSuccess(result, fallback)
}
