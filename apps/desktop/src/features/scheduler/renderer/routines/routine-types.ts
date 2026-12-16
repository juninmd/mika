export type RoutineKind = 'once' | 'interval' | 'daily'
export type RoutineRunStatus = 'ok' | 'quiet' | 'silent' | 'skipped'

export type Routine = {
  id: string
  name: string
  prompt: string
  kind: RoutineKind
  intervalMinutes: number | null
  atMinutes: number | null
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
  origin: 'schedule' | 'manual'
  status: RoutineRunStatus
  detail: string | null
}

/** How the form asks for the trigger: a one-off can be "in N units" or "at HH:mm". */
export type TriggerMode = 'onceIn' | 'onceAt' | 'interval' | 'daily'
export type TimeUnit = 'minutes' | 'hours' | 'days'

export type RoutineDraft = {
  editId?: string
  name: string
  prompt: string
  mode: TriggerMode
  amount: string
  unit: TimeUnit
  time: string
}

export type RoutineToolResult<T = Record<string, unknown>> = { success?: boolean; data?: T; error?: string }
