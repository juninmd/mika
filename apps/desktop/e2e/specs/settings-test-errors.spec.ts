import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { startFakeVision } from '../fixtures/fake-vision-server'
import { openSettings, openTab, save } from '../fixtures/settings-tab'
import { expect, test } from '../fixtures/tauri-app'

// The provider's refusal used to reach the screen raw; the button must say what to do about it.
test('o teste que falha diz o que fazer', async ({ app }) => {
  test.setTimeout(240_000)
  const vision = await startFakeVision()
  const { settings } = await openSettings(app, async (page) => {
    await save(page, 'apiKeys.openaiCompatibleBaseUrl', vision.baseUrl)
    await save(page, 'vision.enabled', true)
    await save(page, 'vision.provider', 'openaiCompatible')
    await save(page, 'vision.model', 'gemma4-vision')
    await save(page, 'privacy.screenCapture', true)
  })
  await openTab(settings, 'Visão')
  const run = settings.getByRole('button', { name: /^Testar .*Visão/ })
  const seen: Record<number, string> = {}
  for (const [status, advice] of [
    [402, /Adicione créditos.*Configurações > Visão/],
    [404, /não encontrou este modelo.*Configurações > Visão/],
  ] as const) {
    vision.status = status
    await run.click()
    const message = settings.getByText(advice)
    await expect(message).toBeVisible({ timeout: 60_000 })
    seen[status] = await message.innerText()
    await settings.screenshot({ path: artifactPath(`test-error-${status}.png`) })
  }
  writeArtifact('settings-test-errors', seen)
  await vision.close()
})
