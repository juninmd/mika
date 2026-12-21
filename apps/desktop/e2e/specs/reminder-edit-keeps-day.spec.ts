import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// Editing only the title of a reminder set days ahead used to resend just `atTime`, which the tool
// reads as "the next HH:mm": the reminder silently moved to today or tomorrow.
type Reminder = { id: string; subject: string; dueAt: number }
type ToolResult = { success: boolean; data?: { reminders?: Reminder[] } }
type Runtime = { executeTool(name: string, args: Record<string, unknown>): Promise<ToolResult> }

const reminderTool = (page: Page, args: Record<string, unknown>) =>
  page.evaluate(
    (a) => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.executeTool('reminder', a),
    args,
  )

const listReminders = async (page: Page) => (await reminderTool(page, { action: 'list' })).data?.reminders ?? []

test('editing a reminder title keeps its day', async ({ app }) => {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const scheduled = await reminderTool(page, {
    action: 'schedule',
    subject: 'pagar boleto',
    amount: 4 * 24 * 60,
    unit: 'minutes',
  })
  expect(scheduled.success).toBe(true)
  const [original] = await listReminders(page)
  expect(original?.subject).toBe('pagar boleto')

  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Lembretes')
  await settings.keyboard.press('Enter')

  await settings.getByRole('button', { name: 'Editar: pagar boleto' }).click()
  const subject = settings.getByPlaceholder('ex.: tirar a pizza do forno')
  await subject.fill('pagar boleto do condomínio')
  await settings.getByRole('button', { name: 'Salvar alterações' }).click()

  await expect.poll(async () => (await listReminders(page)).map((r) => r.subject)).toEqual(['pagar boleto do condomínio'])
  const [edited] = await listReminders(page)
  const driftMinutes = Math.abs((edited?.dueAt ?? 0) - (original?.dueAt ?? 0)) / 60_000
  expect(driftMinutes, 'the edited reminder stays on its original day and minute').toBeLessThanOrEqual(1)
  await expect(settings.getByText('pagar boleto do condomínio')).toBeVisible()
  await settings.screenshot({ path: artifactPath('reminder-edit-keeps-day.png') })

  writeArtifact('reminder-edit-keeps-day', { originalDueAt: original?.dueAt, editedDueAt: edited?.dueAt, driftMinutes })
})
