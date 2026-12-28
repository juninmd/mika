import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// Routines set off by the computer: a file that arrives in a folder, a program that opens, and a daily one
// that keeps to its days. Created on the screen; the file and the program are real.
type Run = { origin: string; status: string; detail?: string }
type Routine = { id: string; name: string; kind: string; weekdays: number | null; nextRunAt: number | null; enabled: boolean }
type Answer = { success: boolean; error?: string; data?: { routines?: Routine[]; runs?: Run[] } }
type Runtime = { executeTool(name: string, args: Record<string, unknown>): Promise<Answer> }

const PROGRAM = process.platform === 'win32' ? 'charmap' : 'xterm'
const started: ChildProcess[] = []
const run = (command: string) => started.push(spawn(command, { stdio: 'ignore' }))

test.afterEach(() => {
  for (const program of started.splice(0)) program.kill()
})

async function choose(settings: Page, mode: string) {
  await settings.getByRole('radio', { name: mode }).click()
}

async function create(settings: Page, name: string, fill: () => Promise<void>) {
  await settings.getByLabel('Nome').fill(name)
  await settings.getByLabel('O que a Mika faz').fill('Comente em uma frase.')
  await fill()
  await settings.getByRole('button', { name: 'Criar rotina' }).click()
  await expect(settings.getByRole('listitem').filter({ hasText: name })).toBeVisible()
}

async function openRoutines(page: Page): Promise<Page> {
  const opened = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Rotinas')
  await settings.keyboard.press('Enter')
  return settings
}

test('a new file and an opened program set off their routines, and a daily one keeps to its days', async ({ app }) => {
  test.setTimeout(300_000)
  test.skip(process.platform === 'darwin', 'opens a program by its command')
  // Linux tells which windows are open through the window manager, which a virtual screen does not have.
  if (process.platform === 'linux') {
    test.skip(['openbox', 'xterm'].some((name) => spawnSync('which', [name]).status !== 0), 'needs openbox and xterm')
    run('openbox')
  }
  const folder = mkdtempSync(join(tmpdir(), 'mika-routine-'))
  writeFileSync(join(folder, 'antigo.pdf'), 'was here before')
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const tool = (args: Record<string, unknown>) =>
    page.evaluate((a) => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.executeTool('routine', a), args)
  const routine = async (name: string) => (await tool({ action: 'list' })).data?.routines?.find((known) => known.name === name)
  const runs = async (name: string) => (await tool({ action: 'history', id: (await routine(name))?.id })).data?.runs ?? []

  const settings = await openRoutines(page)
  await settings.setViewportSize({ width: 1280, height: 1200 })
  await create(settings, 'Só no fim de semana', async () => {
    await choose(settings, 'Todo dia')
    await settings.getByLabel('Horário').fill('09:00')
    for (const day of ['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira']) await settings.getByRole('button', { name: day }).click()
    await settings.screenshot({ path: artifactPath('routine-events-days.png') })
  })
  await create(settings, 'Chegou arquivo', async () => {
    await choose(settings, 'Quando chegar um arquivo')
    await settings.getByLabel('Pasta', { exact: true }).fill(folder)
  })
  await create(settings, 'Abriu o programa', async () => {
    await choose(settings, 'Quando um programa abrir')
    await settings.getByLabel('Programa', { exact: true }).fill(PROGRAM)
  })

  const weekend = await routine('Só no fim de semana')
  expect(weekend?.weekdays, 'Saturday and Sunday').toBe(0b1100000)
  expect([0, 6]).toContain(new Date(weekend?.nextRunAt ?? 0).getDay())

  // One look learns how things are; what comes after it is news.
  await page.waitForTimeout(25_000)
  writeFileSync(join(folder, 'boleto.pdf'), 'just arrived')
  run(PROGRAM)
  const origins = async (name: string) => (await runs(name)).map((once) => once.origin)
  await expect.poll(() => origins('Chegou arquivo'), { timeout: 100_000, intervals: [3_000] }).toEqual(['event'])
  await expect.poll(() => origins('Abriu o programa'), { timeout: 60_000, intervals: [3_000] }).toEqual(['event'])

  const row = settings.getByRole('listitem').filter({ hasText: 'Chegou arquivo' })
  await row.getByRole('button', { name: /^Histórico/ }).click()
  await expect(row).toContainText('por evento')
  await settings.screenshot({ path: artifactPath('routine-events.png') })

  writeArtifact('routine-events', {
    weekdays: weekend?.weekdays,
    file: (await runs('Chegou arquivo')).map(({ origin, status }) => ({ origin, status })),
    program: (await runs('Abriu o programa')).map(({ origin, status }) => ({ origin, status })),
  })
  rmSync(folder, { recursive: true, force: true })
})
