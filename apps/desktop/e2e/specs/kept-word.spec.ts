import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import { KEPT_WORD_NOTICE } from '../fixtures/fake-ollama-server'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// "Não apareceu a imagem" got "vou puxar de novo", and nothing else ever happened.
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown> }

const ASKED = 'Não apareceu a imagem do Cavaleiro de Vidro'
const PROMISE = 'Estranho, o cartão devia ter aparecido. Vou puxar de novo a imagem dele.'
const DONE = 'Agora sim, tá aí o Cavaleiro de Vidro.'

test('what she says she will do is done in the same turn', async ({ app, llm }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)
  await api.evaluate((r) => r.saveSetting('voice.sttEnabled', false))
  await api.evaluate((r) => r.saveSetting('browser.enabled', true))
  const pictures = { name: 'web', args: { action: 'pictures', query: 'Cavaleiro de Vidro' } }
  llm.scriptTurn(ASKED, [{ reply: PROMISE }])
  llm.scriptTurn(KEPT_WORD_NOTICE, [{ call: pictures }, { reply: DONE }])

  const composer = await openComposer(page)
  await composer.fill(ASKED)
  await composer.press('Enter')

  const widgets = await widgetsWindow(page)
  const picture = widgets.locator('[data-widget="own:pictures"]').getByRole('img', { name: /Cavaleiro de Vidro/ })
  await expect(picture).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => picture.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await shootWidgets(widgets, 'kept-word-1-card')

  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history.getByText(DONE).first()).toBeVisible({ timeout: 30_000 })
  await expect(history, 'the question she was asked is not for people').not.toContainText('INTERNAL SYSTEM NOTICE')
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('kept-word-2-history.png') })
  writeArtifact('kept-word', { asked: ASKED, promised: PROMISE, done: DONE })
})
