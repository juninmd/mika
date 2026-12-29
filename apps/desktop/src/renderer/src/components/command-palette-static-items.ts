import { ConfigKey } from '@mika/sdk/contracts'
import { toDisplayError } from '@mika/sdk-ui'
import {
  Compass,
  History,
  Maximize,
  MessageSquare,
  MessageSquareText,
  Mic,
  Minimize2,
  Pin,
  ScanEye,
  Settings,
} from 'lucide-react'
import { type PaletteDeps, type PaletteItem, toolFailureMessage } from './command-palette-items'

export interface StaticPaletteDeps extends PaletteDeps {
  toggleOverlay: (overlay: 'input' | 'history') => void
  pinned: boolean
  setPinned: (pinned: boolean) => void
  micEnabled: boolean
  bubblesOn: boolean
  toggleBubbles: () => void
  onScreenAsk: () => void
  /** The key in use, or `undefined` for a shortcut that is off (`useShortcutKey`). */
  keyOf: (id: string) => string | undefined
}

export function buildStaticItems({
  t,
  eAPI,
  close,
  addNotification,
  toggleOverlay,
  pinned,
  setPinned,
  micEnabled,
  bubblesOn,
  toggleBubbles,
  onScreenAsk,
  keyOf,
}: StaticPaletteDeps): PaletteItem[] {
  return [
    {
      id: 'chat',
      label: t('shell.palette.openChat'),
      icon: MessageSquare,
      description: keyOf('toggleInput'),
      group: t('shell.palette.group.navigation'),
      onSelect: () => {
        close()
        toggleOverlay('input')
      },
    },
    {
      id: 'history',
      label: t('shell.palette.history'),
      icon: History,
      description: keyOf('history'),
      group: t('shell.palette.group.navigation'),
      onSelect: () => {
        close()
        toggleOverlay('history')
      },
    },
    {
      id: 'screen-ask',
      label: t('shell.palette.screenAsk'),
      icon: ScanEye,
      description: keyOf('screenAsk'),
      group: t('shell.palette.group.navigation'),
      onSelect: () => {
        close()
        onScreenAsk()
      },
    },
    {
      id: 'settings',
      label: t('shell.palette.settings'),
      icon: Settings,
      group: t('shell.palette.group.system'),
      onSelect: () => {
        close()
        eAPI?.shell?.openSettings?.()
      },
    },
    {
      id: 'reopen-wizard',
      label: t('shell.palette.reopenWizard'),
      description: t('shell.palette.reopenWizardHint'),
      icon: Compass,
      group: t('shell.palette.group.system'),
      onSelect: () => {
        close()
        // O shell observa setup.wizardCompleted e troca para o assistente; o main redimensiona a janela.
        eAPI?.runtime
          ?.saveSetting?.(ConfigKey.SetupWizardCompleted, false)
          .then((res) => {
            if (res && res.success === false) {
              addNotification(
                'error',
                toolFailureMessage(t, t('shell.palette.reopenWizard'), res.error),
                'reopen-wizard',
              )
            }
          })
          .catch((err: unknown) => {
            addNotification(
              'error',
              toolFailureMessage(t, t('shell.palette.reopenWizard'), toDisplayError(err)),
              'reopen-wizard',
            )
          })
      },
    },
    {
      id: 'toggle-pin',
      label: pinned ? t('shell.menu.pinOff') : t('shell.menu.pinOn'),
      icon: Pin,
      group: t('shell.palette.group.system'),
      onSelect: () => {
        close()
        void eAPI?.shell?.window?.toggleAlwaysOnTop?.().then((next) => {
          if (next !== undefined) setPinned(next)
        })
      },
    },
    {
      id: 'toggle-fullscreen',
      label: t('shell.palette.fullscreen'),
      description: keyOf('fullscreen'),
      icon: Maximize,
      group: t('shell.palette.group.system'),
      onSelect: () => {
        close()
        void eAPI?.shell?.window?.toggleFullscreen?.()
      },
    },
    {
      id: 'mini-mode',
      label: t('shell.palette.miniMode'),
      icon: Minimize2,
      group: t('shell.palette.group.system'),
      onSelect: () => {
        close()
        void eAPI?.shell?.window?.setMiniMode?.(true)
      },
    },
    {
      id: 'toggle-bubbles',
      label: bubblesOn ? t('shell.dock.hideBubbles') : t('shell.dock.showBubbles'),
      description: keyOf('chatBubbles'),
      icon: MessageSquareText,
      group: t('shell.palette.group.system'),
      onSelect: () => {
        close()
        toggleBubbles()
      },
    },
    {
      id: 'toggle-mic',
      label: micEnabled ? t('shell.menu.micOff') : t('shell.menu.micOn'),
      description: [keyOf('windowMic'), keyOf('toggleMic')].filter(Boolean).join(' / '),
      icon: Mic,
      group: t('shell.palette.group.system'),
      onSelect: () => {
        close()
        window.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, code: 'KeyM', bubbles: true }))
      },
    },
  ]
}
