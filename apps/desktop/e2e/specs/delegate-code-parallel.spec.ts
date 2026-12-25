import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { expect, test } from '../fixtures/tauri-app'

// `delegate_code` used to hold the chat turn until the coding agent finished: every message sent
// meanwhile waited for it. She has to keep talking while it works and tell the result when it ends.
type ShellWindow = {
  electronAPI: import('../../src/shared/electron-api-types').ElectronShellApi
  acpStatuses: string[]
}

const FAKE_AGENT = join(__dirname, '..', 'fixtures', 'fake-acp-agent.mjs')
// Long enough for a slow machine to open the composer and type twice.
const STEP_MS = 20_000

const statuses = (page: Page) => page.evaluate(() => (window as unknown as ShellWindow).acpStatuses)
const replies = (page: Page) =>
  page.evaluate(async () => {
    const { messages } = await (window as unknown as ShellWindow).electronAPI.runtime.getChatHistory()
    return messages.filter((message) => message.role === 'assistant').map((message) => message.content)
  })

async function send(page: Page, text: string): Promise<void> {
  const composer = await openComposer(page)
  await composer.fill(text)
  await composer.press('Enter')
}

async function setUp(page: Page): Promise<string> {
  const cwd = join(test.info().outputDir, 'projeto')
  mkdirSync(cwd, { recursive: true })
  await page.evaluate(
    async ({ script, step }) => {
      const shell = window as unknown as ShellWindow
      shell.acpStatuses = []
      shell.electronAPI.runtime.onAcpSessionUpdate((update) => {
        if (update.kind === 'status' && update.status) shell.acpStatuses.push(update.status)
      })
      await shell.electronAPI.runtime.saveSetting('voice.sttEnabled', false)
      await shell.electronAPI.runtime.integrations({
        action: 'save-agents',
        agents: [{ id: 'fake', name: 'Fake ACP', command: 'node', args: [script, String(step)] }],
      })
    },
    { script: FAKE_AGENT, step: STEP_MS },
  )
  return cwd
}

test('she keeps chatting while the coding agent works and announces the result at the end', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const cwd = await setUp(page)

  await send(page, `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  await page.getByRole('button', { name: 'Permitir', exact: true }).click({ timeout: 30_000 })
  await expect.poll(() => statuses(page), { timeout: 20_000 }).toContain('running')
  await expect.poll(async () => (await replies(page)).length, { timeout: 15_000 }).toBe(1)

  await send(page, 'enquanto isso, me conta uma curiosidade')
  await expect.poll(async () => (await replies(page)).length, { timeout: 15_000 }).toBe(2)
  const whileChatting = await statuses(page)
  expect(whileChatting, 'both replies came while the agent was still working').not.toContain('completed')
  await page.screenshot({ path: artifactPath('delegate-code-chatting.png') })

  await expect.poll(async () => (await replies(page)).at(-1), { timeout: 120_000 }).toContain('O teste foi corrigido')
  expect(await statuses(page)).toContain('completed')
  await page.screenshot({ path: artifactPath('delegate-code-announced.png') })
  writeArtifact('delegate-code-parallel', { whileChatting, replies: (await replies(page)).length })
})
