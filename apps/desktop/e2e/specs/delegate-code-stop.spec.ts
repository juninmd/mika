import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { agentStatuses, mikaReplies, sendChat, setUpCodeAgent } from '../fixtures/code-agent'
import { expect, test } from '../fixtures/tauri-app'

// "Stop the agent" said in the chat has to stop the real process, without asking for approval and
// without a later "it finished" announcement.
test('asking her to stop the coding agent stops it', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const cwd = await setUpCodeAgent(page, 40_000)

  await sendChat(page, `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  await page.getByRole('button', { name: 'Permitir', exact: true }).click({ timeout: 30_000 })
  await expect.poll(() => agentStatuses(page), { timeout: 20_000 }).toContain('running')

  await sendChat(page, 'HOMOLOGA_PARAR_AGENTE')
  await expect.poll(() => agentStatuses(page), { timeout: 20_000 }).toContain('cancelled')
  await expect.poll(async () => (await mikaReplies(page)).length, { timeout: 15_000 }).toBe(2)
  expect(await agentStatuses(page)).not.toContain('completed')

  await page.locator('#root > div').first().dispatchEvent('contextmenu', { clientX: 200, clientY: 200 })
  await page.getByRole('menu').getByRole('menuitem', { name: /^Histórico/i }).click()
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history.getByText('Passando a tarefa ao agente de código')).toBeVisible({ timeout: 30_000 })
  const stopped = history.getByText('Parando o agente de código')
  await stopped.scrollIntoViewIfNeeded()
  await expect(stopped).toBeVisible()
  await history.screenshot({ path: artifactPath('delegate-code-stop.png') })
  writeArtifact('delegate-code-stop', { statuses: await agentStatuses(page) })
})
