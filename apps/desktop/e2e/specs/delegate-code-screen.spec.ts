import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { agentStatuses, sendChat, setUpCodeAgent } from '../fixtures/code-agent'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

async function openCodeAgents(page: Page): Promise<Page> {
  const opened = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Agentes de código')
  await settings.keyboard.press('Enter')
  await expect(settings.getByTestId('acp-panel')).toBeVisible({ timeout: 30_000 })
  return settings
}

// A task handed over in the chat used to be a dead row on this screen: no request, no way back to it.
test('a delegated task shows its conversation and can be picked up again', async ({ app }) => {
  test.setTimeout(170_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const cwd = await setUpCodeAgent(page, 4_000)

  await sendChat(page, `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  await page.getByRole('button', { name: 'Permitir', exact: true }).click({ timeout: 30_000 })
  await expect.poll(() => agentStatuses(page), { timeout: 60_000 }).toContain('disconnected')

  const settings = await openCodeAgents(page)
  await settings.getByTestId(/^acp-session-delegate-/).getByRole('button').first().click()
  await expect(settings.getByTestId('acp-user-entry')).toHaveCount(1)
  await expect(settings.getByTestId('acp-message-entry')).toContainText('Corrigi o teste.')
  await settings.screenshot({ path: artifactPath('delegate-code-screen.png') })

  await settings.getByRole('button', { name: 'Retomar', exact: true }).click()
  await settings.getByRole('combobox', { name: 'Prompt' }).fill('Agora rode de novo.')
  await settings.keyboard.press('Enter')
  await expect(settings.getByTestId('acp-message-entry')).toHaveCount(2, { timeout: 30_000 })
  await expect(settings.getByTestId('acp-user-entry')).toHaveCount(2)
  await settings.screenshot({ path: artifactPath('delegate-code-screen-resumed.png') })
  writeArtifact('delegate-code-screen', { statuses: await agentStatuses(page) })
})
