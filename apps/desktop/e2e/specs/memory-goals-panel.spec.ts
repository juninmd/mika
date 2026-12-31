import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { outgoingSystem } from '../fixtures/outgoing-prompt'
import { save } from '../fixtures/settings-tab'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }
type Goal = { id: string; description: string; priority: number }

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'
const GOAL_A = 'ser mais direta'
const GOAL_B = 'usar menos jargão'
const GOAL_C = 'META_UNICA_101'

const tool = (page: Page, args: Record<string, unknown>) =>
  page.evaluate((a) => (window as unknown as Bridge).electronAPI.runtime.executeTool('memory_console', a), args)

async function snapshotGoals(page: Page): Promise<Goal[]> {
  const result = (await tool(page, { action: 'snapshot' })) as { data?: { goals?: Goal[] } }
  return result.data?.goals ?? []
}

async function boot(page: Page) {
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() =>
      page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady),
    )
    .toBe(true)
  await enableShellChrome(page)
  await save(page, 'voice.sttEnabled', false)
}

async function openMemoryTab(app: { waitForEvent(event: 'window'): Promise<Page> }, page: Page) {
  const settingsPromise = app.waitForEvent('window')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Memória')
  await settings.keyboard.press('Enter')
  await expect(settings.getByText('Assuntos em aberto')).toBeVisible({ timeout: 20_000 })
  return settings
}

async function seedGoals(page: Page) {
  for (const [description, priority] of [
    [GOAL_A, 8],
    [GOAL_B, 6],
  ] as const) {
    const result = (await tool(page, { action: 'add_goal', description, priority })) as { success: boolean }
    expect(result.success, `seed ${description}`).toBe(true)
  }
}

test('painel de memória mostra, cria e apaga as metas que entram no prompt', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await boot(page)

  if (PHASE === 'after') await seedGoals(page)
  if (PHASE === 'before') {
    const result = (await tool(page, { action: 'goals' })) as { success: boolean; error?: string }
    expect(result.success).toBe(false)
    expect(result.error).toBeTruthy()
  }

  const settings = await openMemoryTab(app, page)

  if (PHASE === 'before') {
    await expect(settings.getByTestId('memory-goals')).toHaveCount(0)
    await waitForUiIdle(settings)
    await settings.screenshot({ path: artifactPath('before-goals-panel.png') })
    writeArtifact('before-goals-panel-state', { goalsCard: false, actionAvailable: false })
    return
  }

  const goals = settings.getByTestId('memory-goal')
  await expect(goals).toHaveCount(2)
  await expect(settings.getByTestId('memory-goals')).toContainText(GOAL_A)
  await expect(settings.getByTestId('memory-goals')).toContainText(GOAL_B)
  await expect(settings.getByTestId('memory-goals')).toContainText('P8')
  await expect(settings.getByTestId('memory-goals')).toContainText('P6')

  await settings.getByPlaceholder('Ex.: usar menos jargão').fill(GOAL_C)
  await settings.getByRole('button', { name: 'Adicionar meta' }).click()
  await expect(goals).toHaveCount(3)
  await expect(settings.getByTestId('memory-goals')).toContainText(GOAL_C)
  await expect(settings.getByTestId('memory-goals')).toContainText('P5')

  await settings.getByRole('button', { name: `Apagar meta: ${GOAL_B}` }).click()
  await expect(goals).toHaveCount(2)
  await expect(settings.getByTestId('memory-goals')).not.toContainText(GOAL_B)

  const stored = await snapshotGoals(page)
  expect(stored.map((goal) => goal.description)).toEqual([GOAL_A, GOAL_C])
  expect(stored.map((goal) => goal.priority)).toEqual([8, 5])

  const goalInput = settings.getByPlaceholder('Ex.: usar menos jargão')
  await goalInput.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await expect
    .poll(() =>
      goalInput.evaluate((el) => {
        const box = el.getBoundingClientRect()
        return box.top >= 0 && box.bottom <= window.innerHeight
      }),
    )
    .toBe(true)
  await waitForUiIdle(settings)
  await settings.screenshot({ path: artifactPath('after-goals-panel.png') })

  const from = llm.requests.length
  llm.setReply('Anotado.')
  await page.evaluate(() => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage('oi'))
  const prompt = outgoingSystem(llm, 'oi', from)
  expect(prompt).toContain('## Active Goals')
  expect(prompt).toContain(GOAL_C)
  expect(prompt).toContain(GOAL_A)
  expect(prompt).not.toContain(GOAL_B)

  const promptHeader = settings.getByRole('button', { name: 'Último Prompt', exact: true })
  await promptHeader.scrollIntoViewIfNeeded()
  await promptHeader.click()
  await settings.getByRole('button', { name: 'Ver', exact: true }).click()
  const pre = settings.locator('pre:visible')
  await expect(pre).toContainText(GOAL_C)
  await pre.scrollIntoViewIfNeeded()
  await pre.evaluate((el) => {
    const heading = '## Active Goals'
    const index = (el.textContent ?? '').indexOf(heading)
    if (index < 0 || !el.firstChild) throw new Error('bloco de metas ausente no prompt')
    const range = document.createRange()
    range.setStart(el.firstChild, index)
    range.setEnd(el.firstChild, index + heading.length)
    const line = range.getBoundingClientRect()
    const host = el.getBoundingClientRect()
    el.scrollTop += line.top - host.top - 24
  })
  await expect
    .poll(() =>
      pre.evaluate((el) => {
        const heading = '## Active Goals'
        const index = (el.textContent ?? '').indexOf(heading)
        if (index < 0 || !el.firstChild) return false
        const range = document.createRange()
        range.setStart(el.firstChild, index)
        range.setEnd(el.firstChild, index + heading.length)
        const line = range.getBoundingClientRect()
        const host = el.getBoundingClientRect()
        return line.top >= host.top && line.bottom <= host.bottom
      }),
    )
    .toBe(true)
  await waitForUiIdle(settings)
  await expect.poll(() => pre.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await settings.screenshot({ path: artifactPath('after-goals-in-prompt.png') })

  writeArtifact('memory-goals-panel-state', {
    goalsCard: true,
    actionAvailable: true,
    stored: stored.map((goal) => goal.description),
    inOutgoingPrompt: prompt.includes(GOAL_C),
    deletedGoneFromPrompt: !prompt.includes(GOAL_B),
  })
})
