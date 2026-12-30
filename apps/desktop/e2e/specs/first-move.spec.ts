import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// In persona a small model talks instead of acting. The tool is chosen before she speaks, by a short request
// without her personality; here she never calls anything herself, and the picture is on the screen anyway.
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown> }
type Sent = { messages: { role: string; content?: string }[]; tools?: unknown[]; options?: Record<string, unknown> }

const ASKED = 'Me mostra o Cavaleiro de Vidro'
const SAID = 'Tá aí o Cavaleiro de Vidro, olha que lindo!'

test('what was asked is done before she says a word', async ({ app, llm }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)
  await api.evaluate((r) => r.saveSetting('voice.sttEnabled', false))
  await api.evaluate((r) => r.saveSetting('browser.enabled', true))
  llm.scriptFirstMove(ASKED, { name: 'web', args: { action: 'pictures', query: 'Cavaleiro de Vidro' } })
  llm.scriptTurn(ASKED, [{ reply: SAID }])

  const composer = await openComposer(page)
  await composer.fill(ASKED)
  await composer.press('Enter')

  const widgets = await widgetsWindow(page)
  const picture = widgets.locator('[data-widget="own:pictures"]').getByRole('img', { name: /Cavaleiro de Vidro/ })
  await expect(picture).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => picture.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await shootWidgets(widgets, 'first-move-1-card')

  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history.getByText(SAID).first()).toBeVisible({ timeout: 30_000 })
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('first-move-2-history.png') })

  // What was read ahead helps only if the turn starts with exactly the same text.
  const hers = llm.requests.map(({ body }) => body as Sent).filter((body) => body.tools && body.messages?.some(({ content }) => content?.startsWith(ASKED)))
  expect(hers, 'she is asked once').toHaveLength(1)
  const [turn] = hers
  expect(turn?.messages.at(-1)?.role, 'and what she reads last is the result').toBe('tool')
  const start = ({ messages, tools, options }: Sent) => ({ system: messages[0]?.content, tools, num_ctx: options?.num_ctx })
  expect(llm.readAhead.map((body) => start(body as Sent))).toContainEqual(start(turn as Sent))
  writeArtifact('first-move', { asked: ASKED, said: SAID, readAhead: llm.readAhead.length })
})
