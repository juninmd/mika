import type { TranslationDict } from '@mika/sdk/i18n'

/**
 * Every keyboard shortcut the app really answers to — the one list the "Atalhos" tab, the wizard
 * and `useGlobalShortcuts` read. `GLOBAL_SHORTCUTS` are OS-level and carry only the DEFAULT keys: the
 * ones in use come from `shortcut-state.ts` (`src-tauri/src/modules/shortcuts/` registers them; a Rust test
 * reads this block and fails if the two sides diverge).
 * Accelerators use the Tauri syntax on both scopes.
 */
export type AppShortcut = {
  id: string
  accelerator: string
  /** Held, not pressed: the action lasts while the key is down. */
  hold?: boolean
  label: keyof TranslationDict
  description: keyof TranslationDict
}

export const GLOBAL_SHORTCUTS: readonly AppShortcut[] = [
  {
    id: 'toggleMic',
    accelerator: 'F9',
    label: 'settings.shortcuts.toggleMic.label',
    description: 'settings.shortcuts.toggleMic.description',
  },
  {
    id: 'pushToTalk',
    accelerator: 'F8',
    hold: true,
    label: 'settings.shortcuts.pushToTalk.label',
    description: 'settings.shortcuts.pushToTalk.description',
  },
  {
    id: 'toggleInput',
    accelerator: 'CommandOrControl+Space',
    label: 'settings.shortcuts.toggleInput.label',
    description: 'settings.shortcuts.toggleInput.description',
  },
  {
    id: 'dockTalk',
    accelerator: 'CommandOrControl+Shift+Space',
    label: 'settings.shortcuts.dockTalk.label',
    description: 'settings.shortcuts.dockTalk.description',
  },
  {
    id: 'toggleVisibility',
    accelerator: 'CommandOrControl+Shift+M',
    label: 'settings.shortcuts.toggleVisibility.label',
    description: 'settings.shortcuts.toggleVisibility.description',
  },
  {
    id: 'muteSpeech',
    accelerator: 'CommandOrControl+Shift+S',
    label: 'settings.shortcuts.muteSpeech.label',
    description: 'settings.shortcuts.muteSpeech.description',
  },
  {
    id: 'visionScreenshot',
    accelerator: 'CommandOrControl+Shift+T',
    label: 'settings.shortcuts.visionScreenshot.label',
    description: 'settings.shortcuts.visionScreenshot.description',
  },
  {
    id: 'screenAsk',
    accelerator: 'CommandOrControl+Shift+A',
    label: 'settings.shortcuts.screenAsk.label',
    description: 'settings.shortcuts.screenAsk.description',
  },
  {
    id: 'pauseSenses',
    accelerator: 'CommandOrControl+Shift+F9',
    label: 'settings.shortcuts.pauseSenses.label',
    description: 'settings.shortcuts.pauseSenses.description',
  },
]

export const WINDOW_SHORTCUTS: readonly AppShortcut[] = [
  {
    id: 'windowMic',
    accelerator: 'CommandOrControl+M',
    label: 'settings.shortcuts.windowMic.label',
    description: 'settings.shortcuts.windowMic.description',
  },
  {
    id: 'palette',
    accelerator: 'CommandOrControl+K',
    label: 'settings.shortcuts.palette.label',
    description: 'settings.shortcuts.palette.description',
  },
  {
    id: 'history',
    accelerator: 'CommandOrControl+Shift+H',
    label: 'settings.shortcuts.history.label',
    description: 'settings.shortcuts.history.description',
  },
  {
    id: 'chatBubbles',
    accelerator: 'CommandOrControl+Shift+B',
    label: 'settings.shortcuts.chatBubbles.label',
    description: 'settings.shortcuts.chatBubbles.description',
  },
  {
    id: 'fullscreen',
    accelerator: 'F11',
    label: 'settings.shortcuts.fullscreen.label',
    description: 'settings.shortcuts.fullscreen.description',
  },
  {
    id: 'close',
    accelerator: 'Escape',
    label: 'settings.shortcuts.close.label',
    description: 'settings.shortcuts.close.description',
  },
]

export function shortcutById(id: string): AppShortcut {
  const found = [...GLOBAL_SHORTCUTS, ...WINDOW_SHORTCUTS].find((s) => s.id === id)
  if (!found) throw new Error(`unknown shortcut ${id}`)
  return found
}

type KeyLike = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>

function codeOf(token: string): string {
  return /^[A-Z]$/.test(token) ? `Key${token}` : token
}

export function matchesAccelerator(e: KeyLike, accelerator: string): boolean {
  const tokens = accelerator.split('+')
  const main = tokens[tokens.length - 1] ?? ''
  const wantsCmd = tokens.includes('CommandOrControl')
  return (
    e.code === codeOf(main) &&
    (e.ctrlKey || e.metaKey) === wantsCmd &&
    e.shiftKey === tokens.includes('Shift') &&
    e.altKey === tokens.includes('Alt')
  )
}

const TOKEN_LABELS: Record<string, string> = {
  CommandOrControl: 'Ctrl',
  Super: 'Win',
  Escape: 'Esc',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
}
const MAC_TOKEN_LABELS: Record<string, string> = { ...TOKEN_LABELS, CommandOrControl: '⌘', Control: 'Ctrl' }

export function formatAccelerator(accelerator: string, mac: boolean): string {
  const labels = mac ? MAC_TOKEN_LABELS : TOKEN_LABELS
  return accelerator
    .split('+')
    .map((token) => labels[token] ?? token)
    .join('+')
}

type TypedKey = KeyLike & Pick<KeyboardEvent, 'key'> & Partial<Pick<KeyboardEvent, 'getModifierState'>>

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'OS'])

/**
 * The combination the user is holding, in Tauri syntax; `null` while only modifiers are down. Letters
 * come from what the key types, not from its place: Windows registers the letter, and on an AZERTY
 * keyboard the two differ. On macOS it is the place that counts.
 */
export function acceleratorFromEvent(e: TypedKey, mac: boolean): string | null {
  if (!e.code || MODIFIER_KEYS.has(e.key)) return null
  // On Windows, Ctrl+Alt+Q that types a character arrives as AltGr+Q, without Ctrl and Alt.
  const altGr = !mac && Boolean(e.getModifierState?.('AltGraph'))
  const command = mac ? e.metaKey : e.ctrlKey || altGr
  const main = !mac && /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : e.code.replace(/^(Key|Digit)/, '')
  return [
    command && 'CommandOrControl',
    mac && e.ctrlKey && 'Control',
    !mac && e.metaKey && 'Super',
    (e.altKey || altGr) && 'Alt',
    e.shiftKey && 'Shift',
    main,
  ]
    .filter(Boolean)
    .join('+')
}

const COMMAND_MODIFIERS = { mac: ['CommandOrControl', 'Control'], other: ['CommandOrControl', 'Alt'] }

/** The modifiers that make a letter a valid global key, as the user reads them ("Ctrl / Alt"). */
export function commandModifiersLabel(mac: boolean): string {
  const modifiers = mac ? COMMAND_MODIFIERS.mac : COMMAND_MODIFIERS.other
  return modifiers.map((modifier) => formatAccelerator(modifier, mac)).join(' / ')
}
