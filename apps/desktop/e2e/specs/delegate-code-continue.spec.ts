import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { agentStatuses, openCodeAgents, sendChat, setUpCodeAgent } from '../fixtures/code-agent'
import { expect, test } from '../fixtures/tauri-app'

// "Now fix the lint too": the agent has to reopen the same conversation, not start over knowing nothing.
test('a follow-up in the chat continues the finished task', async ({ app }) => {
  test.setTimeout(170_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const cwd = await setUpCodeAgent(page, 2_000)
  const allow = page.getByRole('button', { name: 'Permitir', exact: true })
  const finished = async () => (await agentStatuses(page)).filter((status) => status === 'disconnected').length
  const sessions = () =>
    page.evaluate(async () => {
      const { electronAPI } = window as unknown as { electronAPI: ElectronShellApi }
      return (await electronAPI.runtime.listAcpSessions()).sessions
    })

  await sendChat(page, `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  await allow.click({ timeout: 30_000 })
  await expect.poll(finished, { timeout: 40_000 }).toBe(1)
  const [task] = await sessions()

  await sendChat(page, `HOMOLOGA_CONTINUAR ${task?.id} ${cwd}`)
  await allow.click({ timeout: 30_000 })
  await expect.poll(finished, { timeout: 40_000 }).toBe(2)
  expect((await sessions()).map((session) => session.id)).toEqual([task?.id])

  const settings = await openCodeAgents(page)
  await settings.getByTestId(`acp-session-${task?.id}`).getByRole('button').first().click()
  await expect(settings.getByTestId('acp-user-entry')).toHaveText(['rode os testes', 'agora arrume o lint'])
  await expect(settings.getByTestId('acp-message-entry')).toHaveCount(2)
  await settings.screenshot({ path: artifactPath('delegate-code-continue.png') })
  writeArtifact('delegate-code-continue', { statuses: await agentStatuses(page) })
})
