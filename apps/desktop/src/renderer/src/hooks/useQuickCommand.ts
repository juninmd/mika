import { getLocale, t } from '@mika/sdk/i18n'
import { useCallback } from 'react'
import { parseQuickCommand, type QuickCommand } from '../lib/quick-command'
import { rendererLog } from '../lib/renderer-logger'
import type { getElectronApi } from '../lib/shell-api'

type ElectronApi = ReturnType<typeof getElectronApi>
type NotifyFn = (type: 'success', message: string, title?: string) => void
type Scheduled = { dueAt?: number; subject?: string }

function confirmation(command: QuickCommand, { dueAt, subject }: Scheduled = {}): [message: string, title: string] {
  if (dueAt === undefined) return [t(`shell.quickCommand.${command.id}`), t('shell.quickCommand.title')]
  const time = new Date(dueAt).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' })
  return [`${time} · ${subject}`, t('shell.quickCommand.reminder')]
}

/**
 * Runs `text` as an order when it is one. `false` means "not mine": an ordinary message, or a tool that
 * refused (PC control off, reminders off), and then Mika answers it like any other.
 */
export function useQuickCommand(eAPI: ElectronApi, addNotification: NotifyFn) {
  return useCallback(
    async (command: QuickCommand): Promise<boolean> => {
      const run = eAPI.runtime.executeTool<Scheduled>(command.tool, command.args)
      const result = await run.catch(() => null)
      rendererLog.info('[quick-command] comando rápido', { id: command.id, success: result?.success === true })
      if (result?.success !== true) return false
      addNotification('success', ...confirmation(command, result.data))
      return true
    },
    [eAPI.runtime, addNotification],
  )
}

/** The order in `text`, if it is one. Sync, so an ordinary message pays nothing for the check. */
export function quickCommandIn(text: string): QuickCommand | null {
  return parseQuickCommand(text, t('shell.quickCommand.timer'))
}
