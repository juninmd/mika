import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { expectFullyShown } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

// Stopping a reply does not interrupt a destructive action. It used to be reported as "cancelled" and
// to leave no trace in the history, so the user believed nothing had happened.
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown>; cancelChatMessage(): Promise<unknown> }

test('stopping during a destructive tool says it goes on and keeps the line in the history', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(
    () => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime,
  )
  await api.evaluate((r) => r.saveSetting('voice.sttEnabled', false))

  const composer = await openComposer(page)
  await composer.fill('HOMOLOGA_APROVACAO: apaga meu histórico')
  await composer.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible({ timeout: 60_000 })

  // The same command as the dock's stop button and as talking over her.
  await api.evaluate((r) => r.cancelChatMessage())
  const warning = page.getByText(/parar a resposta não cancela esta ação/)
  await expect(warning).toBeVisible({ timeout: 10_000 })
  await dialog.getByRole('button', { name: 'Negar', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('turno abortado')).toHaveCount(0)
  await expectFullyShown(warning)
  await page.screenshot({ path: artifactPath('stop-destructive-warning.png') })

  await page.locator('#root > div').first().dispatchEvent('contextmenu', { clientX: 200, clientY: 200 })
  await page.getByRole('menu').getByRole('menuitem', { name: /^Histórico/i }).click()
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history.getByText('Resposta interrompida.')).toBeVisible({ timeout: 30_000 })
  const chip = history.getByRole('list', { name: 'O que ela fez para responder' }).getByRole('button')
  await expect(chip).toHaveCount(1)
  await expect(chip).toContainText('desfecho não acompanhado')
  await history.screenshot({ path: artifactPath('stop-destructive-history.png') })

  writeArtifact('stop-destructive-tool', { warned: true, chip: (await chip.textContent())?.trim() })
})
