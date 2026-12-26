import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { mikaReplies, openHistory, sendChat, setUpCodeAgent } from '../fixtures/code-agent'
import { expect, test } from '../fixtures/tauri-app'

const PR = 'https://github.com/exemplo/loja/pull/390'

// "Open the PR you made with the agent": the link exists only in the agent's session, and she has to find it there.
test('she finds in the finished agent session the pull request link the user asks for', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const cwd = await setUpCodeAgent(page, 1_000)

  await sendChat(page, `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  await page.getByRole('button', { name: 'Permitir', exact: true }).click({ timeout: 30_000 })
  await expect.poll(async () => (await mikaReplies(page)).at(-1), { timeout: 60_000 }).toContain('O teste foi corrigido')
  expect((await mikaReplies(page)).join()).not.toContain(PR)

  await sendChat(page, 'HOMOLOGA_LINK_DO_PR: qual o link do PR que você gerou com o agente?')
  await expect.poll(async () => (await mikaReplies(page)).at(-1), { timeout: 30_000 }).toContain(PR)

  const history = await openHistory(page)
  const answer = history.getByText(PR).last()
  await answer.scrollIntoViewIfNeeded()
  await expect(answer).toBeVisible()
  await history.screenshot({ path: artifactPath('delegate-code-search.png') })
  writeArtifact('delegate-code-search', { reply: (await mikaReplies(page)).at(-1) })
})
