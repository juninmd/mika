import { t } from '@mika/sdk/i18n'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useChatStore } from '../store/useChatStore'
import { useUIStore } from '../store/useUIStore'

/** Só uma captura com análise conta como sucesso; qualquer outra resposta é falha para o usuário. */
export function isWatchCaptureOk(result: unknown): boolean {
  const res = result as { success?: boolean; data?: { analysis?: string } } | null | undefined
  return res?.success === true && Boolean(res.data?.analysis)
}

export function runWatchAction(onCommand: (prompt: string) => void, onClose: () => void) {
  useUIStore
    .getState()
    .addNotification('info', t('shell.neuralWheel.watch.analyzing'), t('shell.neuralWheel.notice.vision'))
  const api = getElectronApi()
  if (api) {
    void api.runtime
      .executeTool('vision_capture', { action: 'screenshot' })
      .then((result) => {
        if (isWatchCaptureOk(result)) {
          useUIStore
            .getState()
            .addNotification('success', t('shell.neuralWheel.watch.done'), t('shell.neuralWheel.notice.vision'))
        } else {
          useUIStore
            .getState()
            .addNotification('warning', t('shell.neuralWheel.watch.failed'), t('shell.neuralWheel.notice.vision'))
        }
      })
      .catch(() => {
        useUIStore
          .getState()
          .addNotification('warning', t('shell.neuralWheel.watch.failed'), t('shell.neuralWheel.notice.vision'))
      })
  }
  onCommand(t('shell.neuralWheel.watch.prompt'))
  onClose()
}

export function runMicAction(micEnabled: boolean, onToggleMic?: () => void, onClose?: () => void) {
  onToggleMic?.()
  const willBeActive = !micEnabled
  useUIStore
    .getState()
    .addNotification(
      willBeActive ? 'success' : 'info',
      t(willBeActive ? 'shell.neuralWheel.mic.on' : 'shell.neuralWheel.mic.off'),
      t('shell.neuralWheel.notice.microphone'),
    )
  onClose?.()
}

export function runMuteAction(onStopTTS?: () => void, onClose?: () => void) {
  onStopTTS?.()
  useChatStore.getState().setBubbleVisible(false)
  useChatStore.getState().setAppStatus('idle')
  useUIStore.getState().addNotification('info', t('shell.neuralWheel.mute.done'), t('shell.neuralWheel.notice.audio'))
  onClose?.()
}

export function runSpeechMuteAction(
  currentlyMuted: boolean,
  onToggleSpeechMute: () => void,
  onStopTTS?: () => void,
  onClose?: () => void,
) {
  onToggleSpeechMute()
  if (currentlyMuted) {
    useUIStore
      .getState()
      .addNotification('success', t('shell.neuralWheel.mute.resumed'), t('shell.neuralWheel.notice.audio'))
  } else {
    onStopTTS?.()
    useChatStore.getState().setBubbleVisible(false)
    useChatStore.getState().setAppStatus('idle')
    useUIStore
      .getState()
      .addNotification('info', t('shell.neuralWheel.mute.silenced'), t('shell.neuralWheel.notice.audio'))
  }
  onClose?.()
}

export function runChatAction(onOpenChat?: () => void, onClose?: () => void) {
  if (onOpenChat) onOpenChat()
  else useUIStore.getState().setShowInput(true)
  onClose?.()
}

export function runPinAction(pinned: boolean, onTogglePin?: () => void, onClose?: () => void) {
  if (onTogglePin) {
    onTogglePin()
  } else {
    useUIStore.getState().setPinned(!useUIStore.getState().pinned)
    const api = getElectronApi()
    if (api?.shell.window) void api.shell.window.toggleAlwaysOnTop()
  }
  const willBePinned = !pinned
  useUIStore
    .getState()
    .addNotification(
      willBePinned ? 'success' : 'info',
      t(willBePinned ? 'shell.neuralWheel.pin.on' : 'shell.neuralWheel.pin.off'),
      t('shell.neuralWheel.notice.window'),
    )
  onClose?.()
}

export function runSystemAction(onCommand: (prompt: string) => void, onClose: () => void) {
  const api = getElectronApi()
  void Promise.all([
    api?.runtime.getPowerState().catch(() => null),
    api?.runtime.executeTool('desktop', { action: 'process' }).catch(() => null),
  ]).then(([power, procResult]) => {
    const isBattery = power?.onBatteryPower === true
    const processes =
      (procResult as { data?: { processes?: Array<{ name: string; memoryMB: number }> } })?.data?.processes ?? []
    const top3 = processes
      .slice(0, 3)
      .map((p) => `${p.name} (${p.memoryMB}MB)`)
      .join(', ')
    const source = t(isBattery ? 'shell.neuralWheel.system.battery' : 'shell.neuralWheel.system.ac')
    const powerLine = t('shell.neuralWheel.system.power', { source })
    const msg = top3 ? `${powerLine} | ${t('shell.neuralWheel.system.topProcesses', { list: top3 })}` : powerLine
    useUIStore.getState().addNotification('info', msg, t('shell.neuralWheel.notice.system'))
  })
  onCommand(t('shell.neuralWheel.system.prompt'))
  onClose()
}

async function clearBackendHistory(): Promise<boolean> {
  try {
    const res = await getElectronApi().runtime.clearChatHistory()
    return res.success === true
  } catch (error) {
    rendererLog.warn('[neural-wheel] clearChatHistory failed', error)
    return false
  }
}

export async function runClearAction(onClearChat?: () => Promise<boolean>, onClose?: () => void) {
  const cleared = onClearChat ? await onClearChat() : await clearAndResetChat()
  useUIStore
    .getState()
    .addNotification(
      cleared ? 'success' : 'warning',
      t(cleared ? 'shell.neuralWheel.clear.done' : 'shell.neuralWheel.clear.failed'),
      t('shell.neuralWheel.notice.chat'),
    )
  onClose?.()
}

async function clearAndResetChat(): Promise<boolean> {
  if (!(await clearBackendHistory())) return false
  useChatStore.getState().setMessages([])
  return true
}
