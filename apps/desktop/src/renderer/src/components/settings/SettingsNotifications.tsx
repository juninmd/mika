import { useEffect, useState } from 'react'
import { useUIStore } from '../../store/useUIStore'
import type { HudRect } from '../hud/hud-layout'
import { NotificationContainer } from '../NotificationToast'

const WIDTH = 360
const MARGIN = 16
/** Below the top bar and the tab strip, so a notice never covers "Fechar" or the tabs. */
const TOP = 104

function toastArea(): HudRect {
  const width = Math.min(WIDTH, window.innerWidth - 2 * MARGIN)
  return { x: window.innerWidth - width - MARGIN, y: TOP, width, height: window.innerHeight - TOP - MARGIN }
}

/** Settings is a window of its own, with its own store: the main window never sees these notices. */
export function SettingsNotifications({ covered }: { covered: boolean }) {
  const notifications = useUIStore((state) => state.notifications)
  const dismiss = useUIStore((state) => state.dismissNotification)
  const [anchor, setAnchor] = useState(toastArea)
  useEffect(() => {
    const update = () => setAnchor(toastArea())
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return <NotificationContainer notifications={notifications} onDismiss={dismiss} anchor={anchor} covered={covered} />
}
