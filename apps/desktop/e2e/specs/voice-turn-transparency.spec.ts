import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'
const FALLBACK = {
  requestedProvider: 'elevenlabs',
  actualProvider: 'supertonic',
  reason: 'Missing credentials for selected provider',
  at: 1,
}
const INTERRUPTION = {
  transcript: 'Espera, eu quero perguntar...',
  is_interruption: true,
  timestamp: 2,
}

async function saveSetting(page: Page, path: string, value: unknown): Promise<void> {
  await page.evaluate(
    ([key, val]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(key as string, val),
    [path, value],
  )
}

async function publish(page: Page, eventKey: string, payload: unknown): Promise<void> {
  await callE2eHook(page, 'publish-event', { eventKey, payload })
}

async function boot(page: Page): Promise<void> {
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() =>
      page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady),
    )
    .toBe(true)
  await enableShellChrome(page)
  await saveSetting(page, 'voice.sttEnabled', false)
}

async function closeToast(page: Page, title: string): Promise<void> {
  const toasts = page.getByTestId('notification-toasts')
  await toasts.getByRole('button', { name: `Fechar notificação: ${title}` }).click()
  await expect(toasts).toHaveCount(0)
  await waitForUiIdle(page)
}

test('explica a troca de voz e o que a Mika ouviu ao ser interrompida', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await boot(page)

  await publish(page, 'voice:tts-fallback', FALLBACK)

  if (PHASE === 'before') {
    await publish(page, 'voice:interruption', INTERRUPTION)
    await publish(page, 'voice:force-stop-tts', {})
    // Probes the same event bus after the voice events: delivery proves nothing previous was dropped.
    await publish(page, 'notification', { message: 'Sonda de entrega', type: 'info', source: 'E2E' })
    await expect(page.getByTestId('notification-toasts').getByText('Sonda de entrega')).toBeVisible()
    await closeToast(page, 'E2E')

    await expect(page.getByTestId('voice-turn-notice')).toHaveCount(0)
    await expect(page.getByTestId('voice-turn-fallback')).toHaveCount(0)
    await expect(page.getByTestId('voice-turn-interruption')).toHaveCount(0)
    await expect(page.getByText(FALLBACK.reason)).toHaveCount(0)
    await expect(page.getByText(`Interrompida: ${INTERRUPTION.transcript}`)).toHaveCount(0)
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('before-voice-turn.png') })
    writeArtifact('before-voice-turn-state', {
      phase: PHASE,
      fallbackVisible: false,
      interruptionVisible: false,
      reasonShown: false,
      notificationProbeDelivered: true,
    })
    return
  }

  const fallbackChip = page.getByTestId('voice-turn-fallback')
  const fallbackToast = page.getByTestId('notification-toasts')
  await expect(fallbackChip).toBeVisible()
  await expect(fallbackChip).toContainText(FALLBACK.requestedProvider)
  await expect(fallbackChip).toContainText(FALLBACK.actualProvider)
  await expect(fallbackChip).toContainText(FALLBACK.reason)
  await expect(fallbackToast).toContainText('Voz alternativa')
  await expect(fallbackToast).toContainText(FALLBACK.reason)
  // The chip stays after the toast expires or is dismissed: the reason cannot disappear on timeout.
  await closeToast(page, 'Voz alternativa')
  await expect(fallbackChip).toBeVisible()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-voice-fallback.png') })

  await publish(page, 'voice:interruption', INTERRUPTION)
  await publish(page, 'voice:force-stop-tts', {})
  const interruptionChip = page.getByTestId('voice-turn-interruption')
  await expect(interruptionChip).toBeVisible()
  await expect(interruptionChip).toContainText(`Interrompida: ${INTERRUPTION.transcript}`)
  await expect(page.getByTestId('notification-toasts')).toContainText('Fala interrompida')
  await closeToast(page, 'Fala interrompida')
  await expect(interruptionChip).toBeVisible()
  await expect(fallbackChip).toBeVisible()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-interruption.png') })

  const state = {
    phase: PHASE,
    fallbackVisible: await fallbackChip.isVisible(),
    requestedProvider: FALLBACK.requestedProvider,
    actualProvider: FALLBACK.actualProvider,
    reasonShown: (await fallbackChip.innerText()).includes(FALLBACK.reason),
    toastDismissedFallbackStillVisible: true,
    interruptionVisible: await interruptionChip.isVisible(),
    interruptionText: await interruptionChip.innerText(),
    toastDismissedInterruptionStillVisible: true,
  }

  await page.getByTestId('voice-turn-fallback-dismiss').click()
  await page.getByTestId('voice-turn-interruption-dismiss').click()
  await expect(page.getByTestId('voice-turn-notice')).toHaveCount(0)
  writeArtifact('voice-turn-state', { ...state, dismissed: true })
})
