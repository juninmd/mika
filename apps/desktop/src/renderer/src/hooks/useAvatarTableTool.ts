import type { AvatarTableTool, AvatarTableToolEvent } from '@mika/sdk/contracts'
import { useEffect } from 'react'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'

/** Three missed repeats of `useTableTool`: the game was closed without saying so. */
const FORGOTTEN_MS = 95_000

interface TableHand {
  keepTool: (tool: AvatarTableTool | null) => void
  moveTool: (tool: AvatarTableTool) => void
}

/** Puts what Mika plays with in the avatar's hand while a mini-game is open in another window. */
export function useAvatarTableTool(avatar: { readonly current: TableHand | null }): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const keep = (tool: AvatarTableTool | null) => {
      clearTimeout(timer)
      avatar.current?.keepTool(tool)
      if (tool) timer = setTimeout(() => avatar.current?.keepTool(null), FORGOTTEN_MS)
    }
    const onTool = ({ tool, move }: AvatarTableToolEvent) => {
      if (move && tool) avatar.current?.moveTool(tool)
      else keep(tool)
    }
    let unsubscribe: (() => void) | undefined
    try {
      unsubscribe = getElectronApi().runtime.onTableTool(onTool)
    } catch (error) {
      rendererLog.debug('[useAvatarTableTool] runtime indisponível, sem objeto na mão', { error })
    }
    return () => {
      clearTimeout(timer)
      unsubscribe?.()
    }
  }, [avatar])
}
