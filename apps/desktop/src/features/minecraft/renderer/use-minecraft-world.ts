import type { TranslationDict } from '@mika/sdk/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'

/** What `packages/minecraft-player/src/game/status.ts` tells. */
export interface WorldStatus {
  version: string
  task: string | null
  health: number
  food: number
  carrying: Record<string, number>
  playersOnline: string[]
  userDistance: number | null
}

interface ToolAnswer {
  success?: boolean
  data?: unknown
  errorCode?: string
}

const REFRESH_MS = 3000
const ERROR_KEYS: Record<string, keyof TranslationDict> = {
  no_server: 'settings.minecraft.error.noServer',
  online_mode: 'settings.minecraft.error.paidAccounts',
  version_unsupported: 'settings.minecraft.error.version',
  whitelist: 'settings.minecraft.error.whitelist',
  name_taken: 'settings.minecraft.error.nameTaken',
  kicked: 'settings.minecraft.error.kicked',
  node_missing: 'settings.minecraft.error.node',
  node_old: 'settings.minecraft.error.node',
  not_configured: 'settings.minecraft.error.notConfigured',
}

async function ask(action: 'join' | 'leave' | 'stop' | 'status'): Promise<ToolAnswer> {
  return (await getElectronApi().runtime.executeTool('minecraft', { action })) as ToolAnswer
}

/** Her stay in the world as the settings screen shows it, asked again every few seconds. */
export function useMinecraftWorld(enabled: boolean) {
  const [status, setStatus] = useState<WorldStatus | null>(null)
  const [busy, setBusy] = useState<'join' | 'leave' | 'stop' | null>(null)
  const [errorKey, setErrorKey] = useState<keyof TranslationDict | null>(null)
  // An answer that was on its way when she left must not put her back on the screen.
  const round = useRef(0)

  const refresh = useCallback(async () => {
    const mine = round.current
    const answer = await ask('status').catch((): ToolAnswer => ({}))
    if (mine === round.current) setStatus(answer.success ? (answer.data as WorldStatus) : null)
  }, [])

  useEffect(() => {
    if (!enabled) {
      round.current += 1
      setStatus(null)
      return
    }
    void refresh()
    const timer = setInterval(() => void refresh(), REFRESH_MS)
    return () => clearInterval(timer)
  }, [enabled, refresh])

  const act = useCallback(
    async (action: 'join' | 'leave' | 'stop') => {
      setBusy(action)
      setErrorKey(null)
      round.current += 1
      try {
        const answer = await ask(action)
        if (!answer.success && answer.errorCode !== 'not_joined') {
          setErrorKey(ERROR_KEYS[answer.errorCode ?? ''] ?? 'settings.minecraft.error.other')
        }
      } catch {
        setErrorKey('settings.minecraft.error.other')
      }
      await refresh()
      setBusy(null)
    },
    [refresh],
  )

  return { status, busy, errorKey, act }
}
