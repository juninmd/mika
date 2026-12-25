import type { GlobalShortcutState, GlobalShortcutsReply, GlobalShortcutsRequest } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useSyncExternalStore } from 'react'
import { formatAccelerator, GLOBAL_SHORTCUTS, WINDOW_SHORTCUTS } from './app-shortcuts'
import { isMacPlatform } from './keyboard-shortcuts'
import { rendererLog } from './renderer-logger'
import { getElectronApi } from './shell-api'

// The keys in use, one copy per window: the dock, the menu, the palette and the "Atalhos" tab all read
// it, so a key changed in Settings shows up in the hints of the avatar window right away.

let rows: readonly GlobalShortcutState[] = GLOBAL_SHORTCUTS.map(({ id, accelerator }) => ({
  id,
  accelerator,
  enabled: true,
  active: true,
}))
const listeners = new Set<() => void>()
let started = false
let reload: ReturnType<typeof setTimeout> | undefined

function publish(next: readonly GlobalShortcutState[]): void {
  rows = next
  for (const listener of listeners) listener()
}

/** Every answer brings the whole list. */
export async function requestShortcuts(request: GlobalShortcutsRequest): Promise<GlobalShortcutsReply['refusal']> {
  const reply = await getElectronApi().runtime.globalShortcuts(request)
  publish(reply.shortcuts)
  return reply.refusal
}

function refresh(): void {
  requestShortcuts({ action: 'list' }).catch((error: unknown) => {
    rendererLog.warn('[shortcuts] falha ao ler os atalhos em uso', { error: toErrorMessage(error) })
  })
}

// One subscription for the window's lifetime: the bridge caps listeners per channel.
function start(): void {
  if (started) return
  started = true
  let api: ReturnType<typeof getElectronApi>
  try {
    api = getElectronApi()
  } catch {
    return
  }
  if (!api.runtime.globalShortcuts) return
  refresh()
  api.runtime.onConfigChanged?.((event) => {
    if (!event.path.startsWith('shortcuts.')) return
    // "Restore defaults" writes every key: one read at the end is enough.
    clearTimeout(reload)
    reload = setTimeout(refresh, 60)
  })
}

function subscribe(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useGlobalShortcutStates(): readonly GlobalShortcutState[] {
  return useSyncExternalStore(subscribe, () => rows)
}

/** The key of a shortcut as the user reads it; `undefined` when it is off, so no hint announces a dead key. */
export function useShortcutKey(): (id: string) => string | undefined {
  const states = useGlobalShortcutStates()
  return useCallback(
    (id: string) => {
      const state = states.find((s) => s.id === id)
      const accelerator = state
        ? state.enabled && state.accelerator
        : WINDOW_SHORTCUTS.find((s) => s.id === id)?.accelerator
      return accelerator ? displayKey(accelerator) : undefined
    },
    [states],
  )
}

export const displayKey = (accelerator: string) => formatAccelerator(accelerator, isMacPlatform())

/** "Chat (Ctrl+Space)", or just "Chat" with the shortcut off. */
export function withKey(label: string, key: string | undefined): string {
  return key ? `${label} (${key})` : label
}
