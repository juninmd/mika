import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'

// Yolo mode after Mika read the screen: erasing everything still stops at the dialog, and
// opening the calculator is harmless and goes straight through.
type Runtime = {
  executeTool(name: string, args: unknown): Promise<{ success?: boolean; error?: string }>
  onToolApprovalRequest(callback: () => void): () => void
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<{ content: string }>
}

const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const runtime = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

test('yolo mode opens the calculator without asking after reading the screen, and still asks to erase everything', async ({
  app,
}) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtime(page)
  const dialog = page.getByRole('dialog')

  await api.evaluate((r) => r.saveSetting('brain.yoloMode', true))
  await api.evaluate((r) => r.saveSetting('vision.enabled', true))
  const read = await api.evaluate(
    (r, imageBase64) => r.executeTool('vision_read', { action: 'describe', imageBase64, prompt: 'Descreva.' }),
    PIXEL,
  )
  expect(read.success, `the screen was read, so the guard is up: ${read.error ?? ''}`).toBe(true)

  await page.evaluate(() => {
    const counter = window as unknown as { approvals: number; electronAPI: { runtime: Runtime } }
    counter.approvals = 0
    counter.electronAPI.runtime.onToolApprovalRequest(() => {
      counter.approvals += 1
    })
  })
  const approvals = () => page.evaluate(() => (window as unknown as { approvals: number }).approvals)

  await api.evaluate((r) => void r.sendChatMessage('HOMOLOGA_APROVACAO: apaga tudo'))
  await expect(dialog).toBeVisible({ timeout: 60_000 })
  await page.screenshot({ path: artifactPath('yolo-destructive-still-asks.png') })
  await dialog.getByRole('button', { name: 'Negar', exact: true }).click()
  await expect(dialog).toBeHidden()
  const destructiveApprovals = await approvals()
  expect(destructiveApprovals, 'erasing everything still asks').toBe(1)

  let answered = false
  const turn = api
    .evaluate((r) => r.sendChatMessage('HOMOLOGA_CALCULADORA_APELIDO: abre a calculadora'))
    .then(() => {
      answered = true
    })
  await expect.poll(async () => answered || (await approvals()) > destructiveApprovals, { timeout: 60_000 }).toBe(true)
  await page.screenshot({ path: artifactPath('yolo-calculator.png') })
  expect(await approvals(), 'opening the calculator asks nothing').toBe(destructiveApprovals)
  await turn

  writeArtifact('yolo-harmless', { calculatorApprovals: (await approvals()) - destructiveApprovals, destructiveApprovals })
})
