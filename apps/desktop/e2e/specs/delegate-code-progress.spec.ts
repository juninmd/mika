import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { agentStatuses, mikaReplies, openHistory, sendChat, setUpCodeAgent } from '../fixtures/code-agent'
import { expect, test } from '../fixtures/tauri-app'

// "How is it going?" while the coding agent works: she answers from what the agent really reported.
test('she tells the step the coding agent is on', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const cwd = await setUpCodeAgent(page, 25_000)

  await sendChat(page, `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  await page.getByRole('button', { name: 'Permitir', exact: true }).click({ timeout: 30_000 })
  await expect.poll(() => agentStatuses(page), { timeout: 20_000 }).toContain('running')
  // The fake agent starts its tool ("pnpm test") one step in.
  await page.waitForTimeout(25_000)

  await sendChat(page, 'HOMOLOGA_ANDAMENTO: como tá indo?')
  await expect.poll(async () => (await mikaReplies(page)).at(-1), { timeout: 30_000 }).toContain('pnpm test')
  expect(await agentStatuses(page)).not.toContain('completed')

  const history = await openHistory(page)
  const answer = history.getByText('pnpm test').last()
  await answer.scrollIntoViewIfNeeded()
  await expect(answer).toBeVisible()
  await history.screenshot({ path: artifactPath('delegate-code-progress.png') })
  writeArtifact('delegate-code-progress', { reply: (await mikaReplies(page)).at(-1) })
})
