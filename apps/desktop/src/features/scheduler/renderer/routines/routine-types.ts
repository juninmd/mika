export type RoutineKind = 'once' | 'interval' | 'daily' | 'app' | 'folder'
export type RoutineRunStatus = 'ok' | 'quiet' | 'silent' | 'skipped'

export type Routine = {
  id: string
  name: string
  prompt: string
  kind: RoutineKind
  intervalMinutes: number | null
  atMinutes: number | null
  /** One bit per day from Monday; null is every day. */
  weekdays: number | null
  /** The program or the folder that sets it off. */
  target: string | null
  enabled: boolean
  nextRunAt: number | null
  lastRunAt: number | null
  lastStatus: RoutineRunStatus | null
  runCount: number
  createdAt: number
}

export type RoutineRun = {
  id: number
  routineId: string
  ranAt: number
  origin: 'schedule' | 'event' | 'manual'
  status: RoutineRunStatus
  detail: string | null
}

/** How the form asks for the trigger: a one-off can be "in N units" or "at HH:mm". */
export type TriggerMode = 'onceIn' | 'onceAt' | 'interval' | 'daily' | 'app' | 'folder'
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Weekday = (typeof WEEKDAYS)[number]
export type TimeUnit = 'minutes' | 'hours' | 'days'

export type RoutineDraft = {
  editId?: string
  name: string
  prompt: string
  mode: TriggerMode
  amount: string
  unit: TimeUnit
  time: string
  weekdays: Weekday[]
  target: string
}

export type RoutineToolResult<T = Record<string, unknown>> = { success?: boolean; data?: T; error?: string }
