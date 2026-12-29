import { useCallback, useState } from 'react'
import type { ContextMenuAnchor } from '../components/MikaContextMenu'
import { toStage } from '../lib/stage'

export function useMikaContextMenu() {
  const [anchor, setAnchor] = useState<ContextMenuAnchor | null>(null)

  const open = useCallback((event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    setAnchor(toStage(event.clientX, event.clientY))
  }, [])

  const close = useCallback(() => setAnchor(null), [])

  return { anchor, open, close }
}
