import { mkdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { sendChat, setUpCodeAgent } from '../fixtures/code-agent'
import { expect, test } from '../fixtures/tauri-app'
import { stageBox } from '../fixtures/stage'

// While coding agents work, the owner sees in which projects, opens them by clicking her laptop, asks for
// more (in line or cutting in) and stops them, without leaving the main window.

const STEP_MS = 40_000
type ShellWindow = { electronAPI: import('../../src/shared/electron-api-types').ElectronShellApi }

async function delegate(page: Page, cwd: string): Promise<void> {
  await sendChat(page, `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  await page.getByRole('button', { name: 'Permitir', exact: true }).click({ timeout: 30_000 })
}

/** The laptop has no DOM node: it is where, straight down the middle, the cursor turns into a hand. */
async function findLaptop(page: Page): Promise<{ x: number; y: number } | null> {
  const canvas = page.locator('canvas.live2d-container')
  const box = await stageBox(page)
  const x = box.x + box.width / 2
  for (let y = box.y + box.height * 0.45; y < box.y + box.height * 0.8; y += 16) {
    await page.mouse.move(x, y)
    if ((await canvas.evaluate((node: HTMLElement) => node.style.cursor)) === 'pointer') return { x, y }
  }
  return null
}

/** What the owner asked in each delegated conversation, oldest first, from the backend's own log. */
const requests = (page: Page) =>
  page.evaluate(async () => {
    const { runtime } = (window as unknown as ShellWindow).electronAPI
    const { sessions } = await runtime.listAcpSessions()
    const logs = await Promise.all(sessions.map(({ id }) => runtime.getAcpSessionHistory(id)))
    return logs.map(({ events }) => events.filter(({ kind }) => kind === 'user_prompt').map(({ text }) => text))
  })

test('the tasks of the coding agents show next to her, and take requests and a stop', async ({ app }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect.poll(() => page.evaluate(() => Boolean(window.__mikaVrm)), { timeout: 60_000 }).toBe(true)
  const first = await setUpCodeAgent(page, STEP_MS)
  const second = join(first, '..', 'loja')
  mkdirSync(second, { recursive: true })

  await delegate(page, first)
  const chip = page.getByTestId('agent-tasks-chip')
  await expect(chip).toContainText(basename(first), { timeout: 20_000 })
  await delegate(page, second)
  await expect(chip).toContainText('loja', { timeout: 20_000 })
  await expect(chip).toContainText(basename(first))
  await page.keyboard.press('Escape')

  let laptop: { x: number; y: number } | null = null
  await expect
    .poll(
      async () => {
        laptop = await findLaptop(page)
        return laptop
      },
      { timeout: 90_000, message: 'the laptop slides in and answers to the pointer' },
    )
    .not.toBeNull()
  await page.screenshot({ path: artifactPath('agent-tasks-chip.png') })
  await page.mouse.click(laptop!.x, laptop!.y)
  const panel = page.getByTestId('agent-tasks-panel')
  await expect(panel.getByRole('listitem')).toHaveCount(2)

  const field = panel.getByRole('textbox')
  await panel.locator('button[aria-pressed]', { hasText: 'loja' }).click()
  await field.fill('depois arrume o lint')
  await field.press('Enter')
  await expect(panel.getByRole('list', { name: 'Pedidos na fila' })).toContainText('depois arrume o lint')
  await page.screenshot({ path: artifactPath('agent-tasks-panel.png') })

  await panel.getByRole('button', { name: 'Minimizar' }).click()
  await expect(panel).toHaveCount(0)
  await expect(chip).toContainText('loja')
  await page.screenshot({ path: artifactPath('agent-tasks-minimized.png') })
  await chip.click()
  await expect(panel.getByRole('list', { name: 'Pedidos na fila' })).toContainText('depois arrume o lint')

  await panel.getByRole('button', { name: 'Interromper e enviar agora' }).click()
  await expect.poll(async () => (await requests(page)).map((asked) => asked.length).sort(), { timeout: 60_000 }).toEqual([1, 2])
  expect(await requests(page)).toContainEqual(['rode os testes', 'depois arrume o lint'])
  await expect(panel.getByRole('listitem').filter({ hasText: 'Pensando' })).toContainText('depois arrume o lint', { timeout: 20_000 })

  await panel.getByRole('button', { name: `Parar a tarefa em ${basename(first)}` }).click()
  await panel.getByRole('button', { name: 'Parar a tarefa em loja' }).click()
  await expect(panel.getByText('Parado', { exact: true })).toHaveCount(2, { timeout: 60_000 })
  await page.screenshot({ path: artifactPath('agent-tasks-stopped.png') })

  await panel.getByRole('button', { name: /^Tirar .* da lista$/ }).first().click()
  await panel.getByRole('button', { name: /^Tirar .* da lista$/ }).first().click()
  await expect(panel).toHaveCount(0)
  await expect(chip).toHaveCount(0)
  writeArtifact('agent-tasks-hud', { requests: await requests(page), laptop })
})
