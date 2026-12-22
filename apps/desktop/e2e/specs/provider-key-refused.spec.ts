import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { expectFullyShown } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

// A refused key used to answer only the FIRST message: the pair was then blocked before the failover,
// so every later message got "Provedor desativado" even with a working local Ollama.
type Reply = { content: string; role: string; notice?: string }
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<Reply>
  getProviderHealth(): Promise<{ health: { provider: string; failureCount: number }[] }>
}

const NOTICE = /A chave de API do Google Gemini foi recusada/

test('with the cloud key refused, local Ollama answers every message and the user is told why', async ({ app, llm }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(
    () => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime,
  )
  const useKey = (key: string) => api.evaluate((r, k) => r.saveSetting('apiKeys.googleAI', k), key)
  const cloudCalls = () => llm.requests.filter((r) => r.path.includes(':streamGenerateContent')).length

  llm.refuseCloudKey(true)
  await api.evaluate(async (r) => {
    await r.saveSetting('voice.sttEnabled', false)
    await r.saveSetting('llm.provider', 'google')
  })
  await useKey('chave-expirada-de-teste')

  const composer = await openComposer(page)
  await composer.fill('oi mika, tudo bem?')
  await composer.press('Enter')
  await expect(page.getByText(NOTICE)).toBeVisible({ timeout: 60_000 })
  await expectFullyShown(page.getByText(NOTICE))
  await page.screenshot({ path: artifactPath('provider-key-refused-notice.png') })
  const callsAfterFirst = cloudCalls()

  const second = await api.evaluate((r) => r.sendChatMessage('e agora, me responde?'))
  expect(second.role, 'a blocked provider no longer blocks the reply').toBe('assistant')
  expect(second.content).not.toContain('Provedor desativado')
  expect(second.notice).toMatch(NOTICE)
  expect(cloudCalls(), 'the refused provider is not called again').toBe(callsAfterFirst)
  const { health } = await api.evaluate((r) => r.getProviderHealth())
  expect(health.find((entry) => entry.provider === 'google')?.failureCount, 'one outage, one strike').toBe(1)

  // A new key releases the block: the chosen provider answers again and the warning is gone.
  llm.refuseCloudKey(false)
  await useKey('chave-nova-de-teste')
  const third = await api.evaluate((r) => r.sendChatMessage('voltou?'))
  expect(cloudCalls()).toBeGreaterThan(callsAfterFirst)
  expect(third.notice).toBeUndefined()

  writeArtifact('provider-key-refused', { cloudCallsWhileRefused: callsAfterFirst, second, third })
})
