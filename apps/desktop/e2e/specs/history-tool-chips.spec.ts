import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'

// Lazy tools + the history log: the first request carries the core tools plus `tool_catalog`
// (never the whole catalog); the model loads `get_system_info` from it, runs it, and the history
// shows what she did as a chip under her reply. Opening the catalog is not shown as an action.
type ChatBody = { tools?: { function?: { name?: string } }[]; messages?: { content?: unknown }[] }

const sendChat = (page: Page, text: string) =>
  page.evaluate(
    (t) =>
      (
        window as unknown as { electronAPI: { runtime: { sendChatMessage(x: string): Promise<unknown> } } }
      ).electronAPI.runtime.sendChatMessage(t),
    text,
  )

test('a tool loaded from the catalog runs and shows up under her reply in the history', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  // No STT model in the test profile: keep the mic off so its "model not downloaded" toast stays out of the print.
  await page.evaluate(() =>
    (
      window as unknown as { electronAPI: { runtime: { saveSetting(p: string, v: unknown): Promise<unknown> } } }
    ).electronAPI.runtime.saveSetting('voice.sttEnabled', false),
  )
  await sendChat(page, 'HOMOLOGA_TOOL_LOOP: como está meu PC?')

  const bodies = llm.requests
    .filter((r) => r.path === '/api/chat')
    .map((r) => r.body as ChatBody)
    .filter((b) => JSON.stringify(b.messages).includes('HOMOLOGA_TOOL_LOOP'))
  const names = (b: ChatBody) => (b.tools ?? []).map((t) => t.function?.name ?? '')
  const first = bodies[0]
  expect(names(first), 'the catalog is offered on the first step').toContain('tool_catalog')
  expect(names(first), 'a non-core tool is not sent up front').not.toContain('get_system_info')
  expect(bodies.some((b) => names(b).includes('get_system_info')), 'loaded tool is offered next step').toBe(true)

  await page.locator('#root > div').first().dispatchEvent('contextmenu', { clientX: 200, clientY: 200 })
  await page.getByRole('menu').getByRole('menuitem', { name: /^Histórico/i }).click()
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history).toBeVisible()

  const chips = history.getByRole('list', { name: 'O que ela fez para responder' }).last()
  await expect(chips.getByRole('button')).toHaveCount(1, { timeout: 30_000 })
  const chip = chips.getByRole('button').first()
  const label = (await chip.textContent())?.trim() ?? ''
  await chip.click()
  await expect(chip).toHaveAttribute('aria-expanded', 'true')
  await history.screenshot({ path: artifactPath('history-tool-chips.png') })

  writeArtifact('history-tool-chips', {
    firstStepTools: names(first).length,
    firstStepHasCatalog: true,
    chip: label,
    chipsUnderReply: 1,
  })
})
