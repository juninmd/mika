import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { openComposer } from './composer'
import { clickDockButton } from './dock'

type ShellWindow = {
  electronAPI: import('../../src/shared/electron-api-types').ElectronShellApi
  acpStatuses: string[]
}

const FAKE_AGENT = join(__dirname, 'fake-acp-agent.mjs')

/** Registers the fake ACP agent and starts recording its statuses; returns the project folder. */
export async function setUpCodeAgent(page: Page, stepMs: number, ...flags: string[]): Promise<string> {
  const cwd = join(test.info().outputDir, 'projeto')
  mkdirSync(cwd, { recursive: true })
  await page.evaluate(
    async ({ script, args }) => {
      const shell = window as unknown as ShellWindow
      shell.acpStatuses = []
      shell.electronAPI.runtime.onAcpSessionUpdate((update) => {
        if (update.kind === 'status' && update.status) shell.acpStatuses.push(update.status)
      })
      await shell.electronAPI.runtime.saveSetting('voice.sttEnabled', false)
      await shell.electronAPI.runtime.integrations({
        action: 'save-agents',
        agents: [{ id: 'fake', name: 'Fake ACP', command: 'node', args: [script, ...args] }],
      })
    },
    { script: FAKE_AGENT, args: [String(stepMs), ...flags] },
  )
  return cwd
}

export const agentStatuses = (page: Page) => page.evaluate(() => (window as unknown as ShellWindow).acpStatuses)

/** What Mika said, in order, from the saved history. */
export const mikaReplies = (page: Page) =>
  page.evaluate(async () => {
    const { messages } = await (window as unknown as ShellWindow).electronAPI.runtime.getChatHistory()
    return messages.filter((message) => message.role === 'assistant').map((message) => message.content)
  })

export async function sendChat(page: Page, text: string): Promise<void> {
  const composer = await openComposer(page)
  await composer.fill(text)
  await composer.press('Enter')
}

export async function openHistory(page: Page): Promise<Locator> {
  await page.locator('#root > div').first().dispatchEvent('contextmenu', { clientX: 200, clientY: 200 })
  await page.getByRole('menu').getByRole('menuitem', { name: /^Histórico/i }).click()
  return page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
}

export async function openCodeAgents(page: Page): Promise<Page> {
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
