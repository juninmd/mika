import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { type FakeOllama, TWO_LOOKUPS } from '../fixtures/fake-ollama-server'
import { expectFullyShown, waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

// One conversation in the real app: a provider that stumbles, two lookups at once, a follow-up about
// what a lookup returned, and a conversation that outgrows the model.
type Reply = { content: string; role: string }
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<Reply>
  getProviderHealth(): Promise<{ health: { state: string; failureCount: number }[] }>
  onToolCall(cb: (p: { name: string }) => void): () => void
  onToolResult(cb: (p: { name: string }) => void): () => void
}
type ChatBody = { tools?: unknown[]; messages: { role: string; content: string }[] }

const TOO_LONG = "This model's maximum context length is 8192 tokens"

/** The requests of one chat turn: the background tasks that resend the text offer no tools. */
const turnRequests = (llm: FakeOllama, asked: string): ChatBody[] =>
  llm.requests
    .filter((request) => request.path === '/api/chat')
    .map((request) => request.body as ChatBody)
    .filter((body) => body.tools?.length && body.messages.findLast((m) => m.role === 'user')?.content.startsWith(asked))

test('she recovers from a failure, looks things up together, remembers the result and survives a long conversation', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)
  await api.evaluate((r) => r.saveSetting('voice.sttEnabled', false))
  const say = (text: string) => api.evaluate((r, t) => r.sendChatMessage(t), text)

  llm.failChat('oi mika', 2, 503, 'overloaded')
  llm.setReply('Oi! Tropecei aqui, mas já voltei. O que vamos jogar?')
  const composer = await openComposer(page)
  await composer.fill('oi mika, tudo bem?')
  await composer.press('Enter')
  const answer = page.getByText('Tropecei aqui, mas já voltei').first()
  await expect(answer).toBeVisible({ timeout: 60_000 })
  await expectFullyShown(answer)
  await page.screenshot({ path: artifactPath('turn-recovery-retry.png') })
  expect(turnRequests(llm, 'oi mika'), 'two failures and the answer').toHaveLength(3)

  llm.setReply('Dá 4736, e 100 milhas são uns 161 km.')
  const order = await api.evaluate(async (r, text) => {
    const seen: string[] = []
    const stop = [r.onToolCall((p) => seen.push(`start ${p.name}`)), r.onToolResult((p) => seen.push(`end ${p.name}`))]
    await r.sendChatMessage(text)
    for (const off of stop) off()
    return seen.filter((line) => !line.endsWith('tool_catalog'))
  }, TWO_LOOKUPS)
  expect(order).toEqual(['start calculator', 'start unit_converter', 'end calculator', 'end unit_converter'])

  llm.setReply('O dobro de 4736 é 9472.')
  await say('E o dobro do primeiro?')
  const followUp = turnRequests(llm, 'E o dobro')[0]?.messages.at(-1)?.content ?? ''
  expect(followUp, 'the model reads what the tool returned one reply ago').toMatch(/calculator evaluate: .*4736/)

  llm.failChat('Me conta', 1, 400, TOO_LONG)
  llm.setReply('Hoje saiu o trailer novo que você queria!')
  expect((await say('Me conta uma novidade')).role).toBe('assistant')
  const [refused, shorter] = turnRequests(llm, 'Me conta')
  expect(shorter?.messages.length, 'the older messages were left out').toBeLessThan(refused?.messages.length ?? 0)

  llm.failChat('E agora', 99, 400, TOO_LONG)
  const tooLong = await say('E agora, cabe?')
  expect(tooLong.content).toContain('A conversa ficou maior do que este modelo consegue ler')
  const { health } = await api.evaluate((r) => r.getProviderHealth())
  expect(health.filter((entry) => entry.failureCount > 0), 'a long conversation is not a broken provider').toEqual([])

  await page.locator('#root > div').first().dispatchEvent('contextmenu', { clientX: 200, clientY: 200 })
  await page.getByRole('menu').getByRole('menuitem', { name: /^Histórico/i }).click()
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history.getByText('O dobro de 4736 é 9472.')).toBeVisible()
  await history.getByText(TWO_LOOKUPS).evaluate((element) => element.scrollIntoView({ block: 'start' }))
  await waitForUiIdle(page)
  await history.screenshot({ path: artifactPath('turn-recovery-history.png') })

  writeArtifact('turn-recovery', {
    requestsWithTwoFailures: 3,
    order,
    followUpSawResult: true,
    messagesSent: { refused: refused?.messages.length, shorter: shorter?.messages.length },
    tooLong: tooLong.content,
  })
})
