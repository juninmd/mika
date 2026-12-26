import { useEffect } from 'react'
import { writeLocalStorage } from './safe-local-storage'
import { getElectronApi } from './shell-api'

/** A feature panel asking Settings to switch tab (e.g. Privacy → "O que a Mika lembra" → Memória). */
const EVENT = 'mika:settings-navigate'

export function navigateSettingsTab(tabId: string): void {
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: tabId }))
}

/** The tab the settings window opens on; it also writes here whenever the user switches. */
export const ACTIVE_TAB_STORAGE_KEY = 'mika.settings.activeTabId'
/** Set by another window only: an open settings window hears it through `storage`. */
const REQUEST_KEY = 'mika.settings.requestedTab'

/** Opens the settings window, already open or not, on this tab. */
export function openSettingsTab(tabId: string): void {
  writeLocalStorage(ACTIVE_TAB_STORAGE_KEY, tabId)
  writeLocalStorage(REQUEST_KEY, `${tabId}:${Date.now()}`)
  void getElectronApi().shell.openSettings?.()
}

export function useSettingsNavigation(onNavigate: (tabId: string) => void): void {
  useEffect(() => {
    const listener = (event: Event) => {
      const tabId = (event as CustomEvent<unknown>).detail
      if (typeof tabId === 'string' && tabId) onNavigate(tabId)
    }
    const onRequest = (event: StorageEvent) => {
      const [tabId] = event.key === REQUEST_KEY ? (event.newValue ?? '').split(':') : []
      if (tabId) onNavigate(tabId)
    }
    window.addEventListener(EVENT, listener)
    window.addEventListener('storage', onRequest)
    return () => {
      window.removeEventListener(EVENT, listener)
      window.removeEventListener('storage', onRequest)
    }
  }, [onNavigate])
}
