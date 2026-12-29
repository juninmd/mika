import {
  History,
  MessageCircle,
  MessageCirclePlus,
  MessageSquareText,
  Mic,
  Minimize2,
  PanelRight,
  Pin,
  ScanEye,
  Settings2,
  Trash2,
} from 'lucide-react'
import { useMemo } from 'react'
import type { ContextMenuItem } from '../components/MikaContextMenu'
import { isDockStyle, type MiniModeStyle } from '../lib/mini-mode'
import { useShortcutKey } from '../lib/shortcut-state'
import { useChatBubbles } from './useChatBubbles'
import { useDockActions } from './useDockActions'
import { useI18n } from './useI18n'
import { toggleWindowMode } from './useMiniMode'

/** The mini window is 240 px tall: only what fits, and the way back out. */
const MINI_MENU = new Set(['mini', 'dock', 'mic', 'settings'])
/** The edge dock is taller and has bubbles of its own; the head-only mini draws none. */
const EDGE_DOCK_MENU = new Set([...MINI_MENU, 'bubbles'])

interface MikaMenuActions {
  mini: boolean
  miniStyle: MiniModeStyle
  pinned: boolean
  micEnabled: boolean
  onTogglePin: () => void
  onOpenChat: () => void
  onOpenHistory: () => void
  onToggleMic: () => void
  onClearHistory: () => void
  onSendMessage: (text: string) => void
  onScreenAsk: () => void
}

export function useMikaMenuItems(actions: MikaMenuActions): ContextMenuItem[] {
  const { t } = useI18n()
  const { openSettings } = useDockActions()
  const keyOf = useShortcutKey()
  const { bubblesOn, toggleBubbles } = useChatBubbles()
  const {
    mini,
    miniStyle,
    pinned,
    micEnabled,
    onTogglePin,
    onOpenChat,
    onOpenHistory,
    onToggleMic,
    onClearHistory,
    onSendMessage,
    onScreenAsk,
  } = actions

  const items = useMemo(
    (): ContextMenuItem[] => [
      {
        id: 'chat',
        label: t('shell.menu.chat'),
        hint: keyOf('toggleInput'),
        icon: <MessageCircle size={14} />,
        onSelect: onOpenChat,
      },
      {
        id: 'topic',
        label: t('shell.menu.topic'),
        icon: <MessageCirclePlus size={14} />,
        onSelect: () => onSendMessage(t('shell.menu.topicPrompt')),
      },
      {
        id: 'screen-ask',
        label: t('shell.menu.screenAsk'),
        icon: <ScanEye size={14} />,
        onSelect: onScreenAsk,
      },
      {
        id: 'history',
        label: t('shell.menu.history'),
        icon: <History size={14} />,
        onSelect: onOpenHistory,
        separatorBefore: true,
      },
      {
        id: 'bubbles',
        label: t('shell.menu.bubbles'),
        checked: bubblesOn,
        icon: <MessageSquareText size={14} />,
        onSelect: toggleBubbles,
      },
      {
        id: 'mic',
        label: t('shell.menu.mic'),
        hint: keyOf('toggleMic'),
        checked: micEnabled,
        icon: <Mic size={14} />,
        onSelect: onToggleMic,
      },
      {
        id: 'pin',
        label: t('shell.menu.pin'),
        checked: pinned,
        icon: <Pin size={14} />,
        onSelect: onTogglePin,
      },
      {
        id: 'mini',
        label: t('shell.menu.miniMode'),
        checked: mini && !isDockStyle(miniStyle),
        icon: <Minimize2 size={14} />,
        onSelect: () => void toggleWindowMode('head', mini, miniStyle),
      },
      {
        id: 'dock',
        label: t('shell.menu.edgeDock'),
        checked: mini && isDockStyle(miniStyle),
        icon: <PanelRight size={14} />,
        onSelect: () => void toggleWindowMode('dock', mini, miniStyle),
      },
      {
        id: 'settings',
        label: t('shell.menu.settings'),
        icon: <Settings2 size={14} />,
        onSelect: () => void openSettings(),
        separatorBefore: true,
      },
      {
        id: 'clear',
        label: t('shell.menu.clearHistory'),
        icon: <Trash2 size={14} />,
        onSelect: onClearHistory,
        confirmLabel: t('shell.menu.clearHistoryArmed'),
        destructive: true,
      },
    ],
    [
      mini,
      miniStyle,
      micEnabled,
      pinned,
      bubblesOn,
      toggleBubbles,
      onOpenChat,
      onOpenHistory,
      onToggleMic,
      onTogglePin,
      onClearHistory,
      onSendMessage,
      onScreenAsk,
      openSettings,
      keyOf,
      t,
    ],
  )
  return useMemo(() => {
    if (!mini) return items
    const allowed = isDockStyle(miniStyle) ? EDGE_DOCK_MENU : MINI_MENU
    return items.filter((item) => allowed.has(item.id))
  }, [mini, miniStyle, items])
}
