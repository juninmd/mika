import { getElectronApi } from '../../../../renderer/src/lib/shell-api'
import type { Routine, RoutineRun, RoutineToolResult } from './routine-types'

/** The `routine` tool reports failure as `{ success: false }`, never as a rejection. */
async function call<T>(args: Record<string, unknown>, fallback: string): Promise<T> {
  const result = (await getElectronApi().runtime.executeTool('routine', args)) as RoutineToolResult<T>
  if (result.success === false || !result.data) throw new Error(result.error ?? fallback)
  return result.data
}

export const routineApi = {
  list: (fallback: string) => call<{ routines: Routine[] }>({ action: 'list' }, fallback).then((d) => d.routines),
  history: (id: string, fallback: string) =>
    call<{ runs: RoutineRun[] }>({ action: 'history', id }, fallback).then((d) => d.runs),
  create: (args: Record<string, unknown>, fallback: string) => call({ action: 'create', ...args }, fallback),
  update: (id: string, args: Record<string, unknown>, fallback: string) =>
    call({ action: 'update', id, ...args }, fallback),
  pause: (id: string, fallback: string) => call({ action: 'pause', id }, fallback),
  resume: (id: string, fallback: string) => call({ action: 'resume', id }, fallback),
  runNow: (id: string, fallback: string) => call({ action: 'run_now', id }, fallback),
  remove: (id: string, fallback: string) => call({ action: 'delete', id }, fallback),
}
