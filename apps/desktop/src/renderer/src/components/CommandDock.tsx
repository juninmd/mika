import { Fragment, memo, useCallback, useRef, useState } from 'react'
import { canStopTurn } from '../hooks/shell-status-transitions'
import { type Translate, useI18n } from '../hooks/useI18n'
import { GLOBAL_SHORTCUTS } from '../lib/app-shortcuts'
import { useShortcutKey, withKey } from '../lib/shortcut-state'
import type { AppStatus } from './app/app-shell.types'
import { DockButton } from './dock/DockButton'
import { DockDragHandle } from './dock/DockDragHandle'
import { DOCK_GROUPS, DOCK_ICONS, DOCK_SHORT_LABEL, type DockKey, WHEEL_KEY } from './dock/dock-buttons'
import type { HudPolicy } from './hud/hud-policy'
import { useTooltipTrigger } from './ui/Tooltip'

type T = {
  status: AppStatus
  policy: HudPolicy
  micEnabled: boolean
  vadActive?: boolean
  onToggleMic: () => void
  onSetMic?: (enabled: boolean) => void
  onOpenInput: () => void
  onOpenHistory: () => void
  onOpenSettings: () => void
  onOpenWheel?: () => void
  /** Cuts the turn in flight and any speech — the same button covers a stuck "thinking". */
  onStop: () => void
  ttsIsPlaying: boolean
  showInput: boolean
  showHistory: boolean
  bubblesOn: boolean
  onToggleBubbles: () => void
  /** A reply arrived with the bubbles hidden and nobody has seen its text yet. */
  unseenReply: boolean
  /** Pointer or keyboard is on the dock: the legend (label + shortcut) is showing. */
  showLegend: boolean
  sttEnabled?: boolean
  inputMode?: 'ptt' | 'continuous'
  updateAvailable?: boolean
  providerDown?: boolean
}

type ItemState = {
  title: string
  kbd?: string
  onClick: () => void
  active?: boolean
  pulse?: boolean
  hold?: boolean
  /** The button switches something that is currently off: draws the crossed-out icon. */
  off?: boolean
  badge?: 'info' | 'warn' | 'danger'
  disabled?: boolean
}

// Always beside the mic so it never jumps around; disabled while there is nothing to stop.
function stopItem(p: T, t: Translate): ItemState {
  const title = t(p.ttsIsPlaying ? 'shell.dock.stopSpeech' : 'shell.dock.stopThinking')
  return { title, onClick: p.onStop, disabled: !canStopTurn(p.ttsIsPlaying, p.status) }
}

function bubblesTitle(p: T, t: Translate): string {
  const action = t(p.bubblesOn ? 'shell.dock.hideBubbles' : 'shell.dock.showBubbles')
  return p.unseenReply ? `${action} (${t('shell.dock.unseenReply')})` : action
}

function useDockItems(p: T): Partial<Record<DockKey, ItemState>> {
  const { t } = useI18n()
  const keyOf = useShortcutKey()
  const wheelKey = GLOBAL_SHORTCUTS.some(({ id }) => keyOf(id) === WHEEL_KEY) ? undefined : WHEEL_KEY
  const pttMode = p.inputMode === 'ptt' && Boolean(p.onSetMic)
  const micTitle = !(p.sttEnabled ?? true)
    ? withKey(t('shell.dock.micOff'), keyOf('toggleMic'))
    : pttMode
      ? t('shell.dock.micPtt')
      : withKey(t('shell.dock.mic'), keyOf('toggleMic'))
  const settingsNote = p.providerDown
    ? t('shell.dock.providerDown')
    : p.updateAvailable
      ? t('shell.dock.updateAvailable')
      : null
  return {
    stop: stopItem(p, t),
    mic: {
      title: micTitle,
      kbd: pttMode ? keyOf('pushToTalk') : keyOf('toggleMic'),
      onClick: p.onToggleMic,
      active: p.micEnabled,
      pulse: p.vadActive,
      hold: pttMode,
    },
    chat: {
      title: withKey(t('shell.dock.chat'), keyOf('toggleInput')),
      kbd: keyOf('toggleInput'),
      onClick: p.onOpenInput,
      active: p.showInput,
    },
    bubbles: {
      title: bubblesTitle(p, t),
      onClick: p.onToggleBubbles,
      kbd: keyOf('chatBubbles'),
      off: !p.bubblesOn,
      badge: p.unseenReply ? 'info' : undefined,
    },
    history: {
      title: withKey(t('shell.dock.history'), keyOf('history')),
      kbd: keyOf('history'),
      onClick: p.onOpenHistory,
      active: p.showHistory,
    },
    wheel: { title: withKey(t('shell.dock.wheel'), wheelKey), kbd: wheelKey, onClick: () => p.onOpenWheel?.() },
    settings: {
      title: settingsNote ? `${t('shell.dock.settings')} — ${settingsNote}` : t('shell.dock.settings'),
      onClick: p.onOpenSettings,
      badge: p.providerDown ? 'danger' : p.updateAvailable ? 'warn' : undefined,
    },
  }
}

function DockLegend({ label, kbd, visible }: { label: string; kbd?: string; visible: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`hud-glass pointer-events-none absolute bottom-full left-1/2 mb-2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full px-3 py-1 transition-[opacity,translate] duration-150 ${
        visible ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'
      }`}
    >
      <span key={label} className="mm-tick text-micro font-semibold text-text-main">
        {label}
      </span>
      {kbd && (
        <kbd className="rounded border border-border-strong bg-surface-raise px-1.5 tabular-nums text-micro leading-4 text-text-muted">
          {kbd}
        </kbd>
      )}
    </div>
  )
}

const BADGE_TONE = { info: 'bg-accent', warn: 'bg-warn', danger: 'bg-danger' } as const

const MAG_MAX = 0.22
const MAG_REACH_PX = 90

/**
 * macOS-style magnification: buttons near the pointer grow, neighbours a little less. Writes the CSS
 * `scale` property straight to the DOM (no React state per pointer move) so the hover lift in
 * `DockButton`, which uses `transform`, still composes. Off under reduced motion.
 */
const dockButtons = (dock: HTMLElement | null) => dock?.querySelectorAll<HTMLElement>('[data-dock-button]') ?? []

function useDockMagnify(dockRef: React.RefObject<HTMLDivElement | null>) {
  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      for (const button of dockButtons(dockRef.current)) {
        const rect = button.getBoundingClientRect()
        const distance = Math.abs(e.clientX - (rect.left + rect.width / 2))
        button.style.scale = String(1 + MAG_MAX * Math.max(0, 1 - distance / MAG_REACH_PX))
      }
    },
    [dockRef],
  )
  const onPointerLeave = useCallback(() => {
    for (const button of dockButtons(dockRef.current)) button.style.scale = ''
  }, [dockRef])
  return { onPointerMove, onPointerLeave }
}

export const CommandDock = memo(function CommandDock(p: T) {
  const { t } = useI18n()
  const dockRef = useRef<HTMLDivElement>(null)
  const [peek, setPeek] = useState<DockKey>('mic')
  const { visible: dragTooltipVisible, triggerProps: dragTriggerProps } = useTooltipTrigger()
  const items = useDockItems(p)

  const handleKeyNav = useCallback((e: React.KeyboardEvent) => {
    const buttons = dockRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
    if (!buttons?.length) return
    const current = Array.from(buttons).indexOf(document.activeElement as HTMLButtonElement)
    const idx = Math.max(current, 0)
    const map: Record<string, number> = {
      ArrowRight: (idx + 1) % buttons.length,
      ArrowDown: (idx + 1) % buttons.length,
      ArrowLeft: (idx - 1 + buttons.length) % buttons.length,
      ArrowUp: (idx - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    }
    if (!(e.key in map)) return
    e.preventDefault()
    buttons[map[e.key] as number]?.focus()
  }, [])

  const magnify = useDockMagnify(dockRef)
  const peeked = items[peek] ?? items.mic
  const surface = p.policy.dockSurface === 'solid' ? 'hud-glass-strong shadow-lg shadow-bg-deep/40' : 'hud-glass-strong'
  const groups = DOCK_GROUPS.map((group) => group.filter((key) => items[key])).filter((group) => group.length)

  return (
    <div
      ref={dockRef}
      role="toolbar"
      aria-label={t('shell.dock.label')}
      aria-orientation="horizontal"
      onKeyDown={handleKeyNav}
      onPointerMove={magnify.onPointerMove}
      onPointerLeave={magnify.onPointerLeave}
      className={`pointer-events-auto relative flex items-center gap-1 rounded-2xl p-1 ${surface}`}
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      <DockLegend label={t(DOCK_SHORT_LABEL[peek])} kbd={peeked?.kbd} visible={p.showLegend} />
      <DockDragHandle dragTooltipVisible={dragTooltipVisible} dragTriggerProps={dragTriggerProps} />
      {groups.map((group, gi) => (
        <Fragment key={group.join('-')}>
          {gi > 0 && <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-border-subtle" />}
          {group.map((key) => {
            const item = items[key] as ItemState
            return (
              <DockButton
                key={key}
                onClick={item.onClick}
                active={item.active}
                disabled={item.disabled}
                pulse={item.pulse}
                title={item.title}
                onPeek={() => setPeek(key)}
                onHoldStart={item.hold ? () => p.onSetMic?.(true) : undefined}
                onHoldEnd={item.hold ? () => p.onSetMic?.(false) : undefined}
              >
                {DOCK_ICONS[key](item.off)}
                {item.badge && (
                  <span
                    className={`mm-pop pointer-events-none absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ${BADGE_TONE[item.badge]}`}
                    aria-hidden="true"
                  />
                )}
              </DockButton>
            )
          })}
        </Fragment>
      ))}
    </div>
  )
})
