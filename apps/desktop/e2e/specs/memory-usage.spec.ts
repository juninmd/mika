import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { clickDockButton } from '../fixtures/dock'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, type TauriShellApp, test } from '../fixtures/tauri-app'

const SCREENSHOTS_DIR = join(process.cwd(), 'e2e/screenshots')

type MemoryUsage = {
  machine: { usedMB: number }
  totalMB: number
  processes: Array<{ pid: number; name: string; kind: string; memoryMB: number }>
  models: Array<{ id: string; loaded: boolean }>
}
type BridgeWindow = Window & { electronAPI?: { runtime: { getMemoryUsage: () => Promise<MemoryUsage> } } }

async function openDiagnostics(page: Page, app: TauriShellApp) {
  const opened = app.waitForEvent('window')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByRole('navigation').getByRole('button', { name: 'Sistema', exact: true }).click()
  await settings.locator('button').filter({ hasText: 'Diagnóstico' }).first().click()
  await waitForUiIdle(settings)
  return settings
}

test('memória por processo: o backend aparece com RAM real e os modelos listados', async ({ app }) => {
  const page = await app.firstWindow()
  await expect.poll(() => page.evaluate(() => Boolean((window as BridgeWindow).electronAPI))).toBe(true)
  const settings = await openDiagnostics(page, app)

  const table = settings.getByRole('table', { name: 'Memória por processo' })
  await expect(table.getByRole('cell', { name: 'Backend (app)' })).toBeVisible({ timeout: 15_000 })

  const usage = await settings.evaluate(() => (window as BridgeWindow).electronAPI!.runtime.getMemoryUsage())
  const backend = usage.processes.filter((p) => p.kind === 'backend')
  expect(backend).toHaveLength(1)
  expect(backend[0].memoryMB).toBeGreaterThan(0)
  expect(usage.totalMB).toBeGreaterThanOrEqual(backend[0].memoryMB)
  // Linux lists each thread as a task sharing the process RSS: counting them inflated the total past the PC's own usage.
  expect(usage.totalMB).toBeLessThanOrEqual(usage.machine.usedMB)
  expect(usage.models.map((m) => m.id)).toEqual(['whisper', 'nemotron', 'parakeet', 'embedder', 'supertonic', 'pocket', 'kokoro', 'vad', 'smart-turn'])

  mkdirSync(SCREENSHOTS_DIR, { recursive: true })
  await table.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: join(SCREENSHOTS_DIR, 'memory-usage.png'), fullPage: true })
  await settings.getByRole('region', { name: 'Modelos em memória' }).scrollIntoViewIfNeeded()
  await settings.screenshot({ path: join(SCREENSHOTS_DIR, 'memory-usage-models.png') })
  writeFileSync(
    join(SCREENSHOTS_DIR, 'memory-usage.json'),
    JSON.stringify({ kinds: usage.processes.map((p) => p.kind), models: usage.models.length }, null, 2),
  )
})
