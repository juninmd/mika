import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { agentStatuses, mikaReplies, sendChat, setUpCodeAgent } from '../fixtures/code-agent'
import { expect, test } from '../fixtures/tauri-app'

// `delegate_code` used to hold the chat turn until the coding agent finished: every message sent
// meanwhile waited for it. She has to keep talking while it works and tell the result when it ends.

// Long enough for a slow machine to open the composer and type twice.
const STEP_MS = 20_000

test('she keeps chatting while the coding agent works and announces the result at the end', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const cwd = await setUpCodeAgent(page, STEP_MS)

  await sendChat(page, `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  await page.getByRole('button', { name: 'Permitir', exact: true }).click({ timeout: 30_000 })
  await expect.poll(() => agentStatuses(page), { timeout: 20_000 }).toContain('running')
  await expect.poll(async () => (await mikaReplies(page)).length, { timeout: 15_000 }).toBe(1)

  await sendChat(page, 'enquanto isso, me conta uma curiosidade')
  await expect.poll(async () => (await mikaReplies(page)).length, { timeout: 15_000 }).toBe(2)
  const whileChatting = await agentStatuses(page)
  expect(whileChatting, 'both replies came while the agent was still working').not.toContain('completed')
  await page.screenshot({ path: artifactPath('delegate-code-chatting.png') })

  await expect.poll(async () => (await mikaReplies(page)).at(-1), { timeout: 120_000 }).toContain('O teste foi corrigido')
  expect(await agentStatuses(page)).toContain('completed')
  await page.screenshot({ path: artifactPath('delegate-code-announced.png') })
  writeArtifact('delegate-code-parallel', { whileChatting, replies: (await mikaReplies(page)).length })
})
