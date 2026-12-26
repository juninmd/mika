import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expectFullyShown } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

// "Permitir sempre" for one launch target: Mika asks once, never again for that target, and the
// grant shows up on the Permissões screen, where revoking it makes her ask again.
type Runtime = {
  sendChatMessage(text: string): Promise<{ content: string }>
  onToolApprovalRequest(callback: () => void): () => void
  getSettingsConfig(): Promise<{ config: { brain?: { autoApproveTools?: string[] } } }>
}

const runtime = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

const ask = async (page: Page) => {
  const api = await runtime(page)
  // Not awaited: the reply only comes after the approval dialog is answered.
  await api.evaluate((r) => void r.sendChatMessage('HOMOLOGA_CALCULADORA: abre a calculadora'))
}

const grants = async (page: Page) => {
  const api = await runtime(page)
  return api.evaluate(async (r) => (await r.getSettingsConfig()).config.brain?.autoApproveTools ?? [])
}

async function openPermissions(page: Page): Promise<Page> {
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Permissões')
  await settings.keyboard.press('Enter')
  return settings
}

test('an always-allowed launch target is not asked again and can be revoked on the Permissões screen', async ({
  app,
}) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  await ask(page)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible({ timeout: 60_000 })
  await expect(dialog.getByRole('button', { name: 'Negar sempre' })).toBeVisible()
  // The model explains the action; the exact call stays readable under it, without scrolling.
  await expect(dialog.getByTestId('action-summary')).toContainText('Abre o aplicativo "calculadora"', { timeout: 30_000 })
  await expectFullyShown(dialog.getByText('target: calculadora'))
  await page.screenshot({ path: artifactPath('tool-permissions-dialog.png') })
  await dialog.getByRole('button', { name: 'Permitir sempre' }).click()
  await expect(dialog).toBeHidden()

  await expect.poll(() => grants(page), { timeout: 30_000 }).toHaveLength(1)
  const [grantKey] = await grants(page)
  expect(grantKey, 'the grant names the target, not every launch').toMatch(/^desktop:launch:.+/)

  // Same request again: answered without a dialog.
  const api = await runtime(page)
  const asked = await api.evaluate(async (r) => {
    let requests = 0
    const stop = r.onToolApprovalRequest(() => {
      requests += 1
    })
    await r.sendChatMessage('HOMOLOGA_CALCULADORA: abre a calculadora')
    stop()
    return requests
  })
  expect(asked, 'an always-allowed target is not asked again').toBe(0)

  const settings = await openPermissions(page)
  const allowed = settings.getByRole('list', { name: 'Liberadas para sempre' })
  await expect(allowed.getByRole('listitem')).toHaveCount(1)
  await expect(allowed).toContainText('desktop')
  await expect(allowed).toContainText(grantKey.replace('desktop:launch:', ''))
  await settings.screenshot({ path: artifactPath('tool-permissions-panel.png') })

  await allowed.getByRole('button', { name: /Revogar/ }).click()
  await settings.getByRole('button', { name: /^Confirmar/ }).click()
  await expect(settings.getByText('Nenhuma liberação permanente')).toBeVisible()
  await expect.poll(() => grants(page)).toHaveLength(0)

  // Revoked: the same request stops at the dialog again.
  await ask(page)
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 60_000 })
  await page.getByRole('dialog').getByRole('button', { name: 'Negar', exact: true }).click()

  writeArtifact('tool-permissions', { grantKey, grantsAfterRevoke: await grants(page), askedAgainAfterRevoke: true })
})

// Approving the same action "just this once" over and over turns into an offer to allow it always.
test('the third one-time approval of the same action offers to allow it always', async ({ app }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const dialog = page.getByRole('dialog')
  const suggestion = page.getByTestId('approval-suggest-always')

  const api = await runtime(page)
  const send = () => api.evaluate((r) => r.sendChatMessage('HOMOLOGA_CALCULADORA: abre a calculadora'))

  for (let round = 0; round < 2; round++) {
    const turn = send()
    await expect(dialog).toBeVisible({ timeout: 60_000 })
    await expect(suggestion, 'no suggestion before the action was approved twice').toHaveCount(0)
    await dialog.getByRole('button', { name: 'Permitir', exact: true }).click()
    await turn
    await expect(dialog).toBeHidden()
  }

  // The same count feeds the Permissões screen: the action shows up as one she is asked about often.
  const settings = await openPermissions(page)
  const frequent = settings.getByRole('list', { name: 'Você aprova com frequência' })
  await expect(frequent.getByRole('listitem')).toHaveCount(1)
  await expect(frequent).toContainText('permitida 2 vezes')
  await settings.screenshot({ path: artifactPath('tool-permissions-frequent.png') })

  const turn = send()
  await expect(suggestion).toBeVisible({ timeout: 60_000 })
  await page.screenshot({ path: artifactPath('tool-permissions-suggest-always.png') })
  await suggestion.getByRole('button', { name: 'Permitir sempre' }).click()
  await turn
  await expect(dialog).toBeHidden()
  await expect.poll(() => grants(page), { timeout: 30_000 }).toHaveLength(1)

  writeArtifact('tool-permissions-suggest-always', { suggestedOnRequest: 3, grants: await grants(page) })
})
