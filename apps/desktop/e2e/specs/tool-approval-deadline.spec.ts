import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { expect, test } from '../fixtures/tauri-app'

// The dialog counted down from 60 s while the backend denied at 30: an "Allow" after half a minute
// closed the dialog and ran nothing.
type ToolResult = { name: string; success?: boolean }
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  onToolResult(listener: (result: ToolResult) => void): () => void
}

test('allowing a tool after half a minute still runs it', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.evaluate(async () => {
    const scope = window as unknown as { electronAPI: { runtime: Runtime }; toolResults: ToolResult[] }
    await scope.electronAPI.runtime.saveSetting('voice.sttEnabled', false)
    scope.toolResults = []
    scope.electronAPI.runtime.onToolResult((result) => scope.toolResults.push(result))
  })
  const outcome = () =>
    page.evaluate(() =>
      (window as unknown as { toolResults: ToolResult[] }).toolResults.find((r) => r.name === 'clear_history'),
    )

  const composer = await openComposer(page)
  await composer.fill('HOMOLOGA_APROVACAO: apaga meu histórico')
  await composer.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible({ timeout: 60_000 })
  const askedAt = Date.now()

  await expect(dialog.getByRole('timer')).toContainText(/ 2[0-7]s/, { timeout: 45_000 })
  await page.screenshot({ path: artifactPath('tool-approval-deadline.png') })
  expect(await outcome(), 'the backend is still waiting while the dialog counts').toBeUndefined()

  await dialog.getByRole('button', { name: 'Permitir', exact: true }).click()
  const allowedAfterSeconds = Math.round((Date.now() - askedAt) / 1000)
  await expect.poll(async () => (await outcome())?.success, { timeout: 15_000 }).toBe(true)
  writeArtifact('tool-approval-deadline', { allowedAfterSeconds, result: await outcome() })
})
