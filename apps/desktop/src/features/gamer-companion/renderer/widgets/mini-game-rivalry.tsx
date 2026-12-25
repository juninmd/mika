import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import { unwrapRpcData } from '../../../../renderer/src/lib/plugin-rpc'
import { rendererLog } from '../../../../renderer/src/lib/renderer-logger'
import type { MiniGameId } from './mini-game-lines'
import type { GameRpc } from './use-mini-game-lines'

export type Rivalry = { userWins: number; mikaWins: number; draws: number; streak: number; streakIsMika: boolean }

const STREAK_WORTH_SHOWING = 2

/** All-time score against Mika in one game. The returned `rpc` refreshes it when a match is reported. */
export function useMiniGameRivalry(api: GameRpc, game: MiniGameId | null) {
  const [rivalry, setRivalry] = useState<{ game: MiniGameId; data: Rivalry }>()

  const refresh = useCallback(async () => {
    if (!game) return
    try {
      const data = unwrapRpcData<Rivalry>(await api.call('mini-game:rivalry', { game }))
      if (data) setRivalry({ game, data })
    } catch (err) {
      rendererLog.warn('[MiniGame] all-time score not loaded:', err)
    }
  }, [api, game])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const rpc = useMemo<GameRpc>(
    () => ({
      call: async (method, args) => {
        const reply = await api.call(method, args)
        if (method === 'mini-game:result') void refresh()
        return reply
      },
    }),
    [api, refresh],
  )
  return { rpc, rivalry: rivalry?.game === game ? rivalry?.data : undefined }
}

export function MiniGameRivalry({ rivalry }: { rivalry: Rivalry | undefined }) {
  const { t } = useI18n()
  if (!rivalry || rivalry.userWins + rivalry.mikaWins + rivalry.draws === 0) return null
  const { userWins, mikaWins, draws, streak, streakIsMika } = rivalry
  const parts = [t('settings.gamerCompanion.widget.miniGames.rivalry', { user: userWins, mika: mikaWins })]
  if (draws > 0) parts.push(t('settings.gamerCompanion.widget.miniGames.rivalryDraws', { count: draws }))
  if (streak >= STREAK_WORTH_SHOWING) {
    const key = streakIsMika ? 'rivalryStreakMika' : 'rivalryStreakUser'
    parts.push(t(`settings.gamerCompanion.widget.miniGames.${key}`, { count: streak }))
  }
  return (
    <p role="status" className="text-caption font-semibold text-text-muted">
      {parts.join(' · ')}
    </p>
  )
}
