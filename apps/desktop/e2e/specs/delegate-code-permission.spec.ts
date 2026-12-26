import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { agentStatuses, mikaReplies, openHistory, sendChat, setUpCodeAgent } from '../fixtures/code-agent'
import { expect, test } from '../fixtures/tauri-app'

// The agent stops until its request is answered; someone away from the screen never found out.
test('she says out loud that the agent is waiting for permission', async ({ app }) => {
  test.setTimeout(170_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const cwd = await setUpCodeAgent(page, 1_000, 'permission')

  await sendChat(page, `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  await page.getByRole('button', { name: 'Permitir', exact: true }).click({ timeout: 30_000 })
  const request = page.getByRole('dialog').filter({ hasText: 'pnpm test' })
  await expect(request).toBeVisible({ timeout: 30_000 })
  await expect(request.getByTestId('action-summary')).toContainText('Roda os testes automáticos', { timeout: 30_000 })
  await page.screenshot({ path: artifactPath('delegate-code-permission-request.png') })
  await expect.poll(() => mikaReplies(page), { timeout: 60_000 }).toContainEqual(expect.stringContaining('o agente parou'))

  await request.locator('[data-option-id="allow"]').click()
  await expect.poll(() => agentStatuses(page), { timeout: 40_000 }).toContain('completed')

  const history = await openHistory(page)
  const warning = history.getByText(/o agente parou/)
  await warning.scrollIntoViewIfNeeded()
  await expect(warning).toBeVisible()
  await history.screenshot({ path: artifactPath('delegate-code-permission.png') })
  writeArtifact('delegate-code-permission', { replies: await mikaReplies(page) })
})
