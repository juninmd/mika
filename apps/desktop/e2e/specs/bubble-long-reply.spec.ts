import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { expect, test } from '../fixtures/tauri-app'

// The bubble used to jump to its last line on every chunk: a long reply opened on the end of the text.
test('a long reply opens on its first line and leads to the full text', async ({ app }) => {
  test.setTimeout(120_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)

  await clickDockButton(page, 'Chat (Ctrl+Space)')
  await page.locator('textarea[name="prompt"]').fill('HOMOLOGA_RESPOSTA_LONGA')
  await page.keyboard.press('Enter')
  const text = page.locator('.hud-halo').filter({ hasText: 'Linha 24 da resposta longa' })
  await expect(text).toBeVisible({ timeout: 20_000 })
  const view = await text.evaluate((el) => ({ top: el.scrollTop, clipped: el.scrollHeight > el.clientHeight }))
  expect(view).toEqual({ top: 0, clipped: true })
  const readAll = page.getByRole('button', { name: 'Ler tudo no histórico' })
  await expect(readAll).toBeVisible()
  await page.screenshot({ path: artifactPath('bubble-long-reply.png') })

  await readAll.click()
  await expect(page.getByPlaceholder(/Buscar/i).first(), 'the history panel opens').toBeVisible()
  await page.screenshot({ path: artifactPath('bubble-long-reply-history.png') })
  writeArtifact('bubble-long-reply', view)
})
