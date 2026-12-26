import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { agentStatuses, sendChat, setUpCodeAgent } from '../fixtures/code-agent'
import { expectFullyShown } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

// The card asked to run "delegate_code" and hid the task and the folder behind "technical details".
test('the approval shows the task and the folder the agent will get', async ({ app }) => {
  test.setTimeout(120_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const cwd = await setUpCodeAgent(page, 1_000)

  await sendChat(page, `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  const card = page.getByRole('dialog', { name: 'Confirme antes de continuar' })
  await expect(card.getByText('rode os testes', { exact: true })).toBeVisible({ timeout: 30_000 })
  await expect(card.getByTestId('action-summary')).toContainText('agente de código', { timeout: 30_000 })
  await expectFullyShown(card.getByText(cwd, { exact: true }))
  await expect(card).not.toContainText('delegate_code')
  for (const name of ['Negar', 'Permitir']) await expectFullyShown(card.getByRole('button', { name, exact: true }))
  await expectFullyShown(card.getByRole('timer'))
  await card.screenshot({ path: artifactPath('delegate-code-approval.png') })

  await card.getByRole('button', { name: 'Negar', exact: true }).click()
  await expect(card).toBeHidden()
  writeArtifact('delegate-code-approval', { statuses: await agentStatuses(page) })
  expect(await agentStatuses(page)).toEqual([])
})
