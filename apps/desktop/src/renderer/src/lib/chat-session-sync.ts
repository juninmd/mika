import { useEffect } from 'react'
import { writeLocalStorage } from './safe-local-storage'

/** Set by another window (Settings → Crônicas "Voltar ao chat"); the main window reloads through `storage`. */
const REQUEST_KEY = 'mika.chat.requestedSessionId'

export function requestChatSessionSync(sessionId: string): void {
  writeLocalStorage(REQUEST_KEY, `${sessionId}:${Date.now()}`)
}

export function useChatSessionSync(onSync: (sessionId: string) => void): void {
  useEffect(() => {
    const onRequest = (event: StorageEvent) => {
      if (event.key !== REQUEST_KEY) return
      const [sessionId] = (event.newValue ?? '').split(':')
      if (sessionId) onSync(sessionId)
    }
    window.addEventListener('storage', onRequest)
    return () => window.removeEventListener('storage', onRequest)
  }, [onSync])
}
