import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'

// Monitor ao Vivo (Cognição > Visão) lives in the settings window. The HUD bridge sent
// `vision:screen-observation` only to `main`, so with the overlay open the monitor stayed on
// "Nenhum sinal de tela recebido ainda." forever. The observation goes through the real watcher
// pipeline (`vision-ingest`) and must show up in the settings window.
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown> }

const ANALYSIS = 'Monitor E2E: o usuário está editando código no VS Code.'
const SIGNAL = { isLikelyGame: false, game: '', gameMoment: null, tense: false, isFunny: false, people: [], platformContext: '', memeContext: '', newFacts: [] }

const save = (page: Page, path: string, value: unknown) =>
  page.evaluate(
    ([p, v]) => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.saveSetting(p, v),
    [path, value] as const,
  )

test('the settings live monitor shows what the watcher observed while the overlay is open', async ({ app }) => {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await save(page, 'privacy.screenCapture', true)
  await save(page, 'vision.enabled', true)
  await callE2eHook(page, 'set-active-window', { title: 'mika — Visual Studio Code', owner: 'code' })

  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Vision')
  await settings.keyboard.press('Enter')

  const monitor = settings.locator('section').filter({ hasText: 'Monitor ao Vivo' }).last()
  await expect(monitor.getByText('Nenhum sinal de tela recebido ainda.')).toBeVisible()

  await callE2eHook(page, 'vision-ingest', { raw: `${ANALYSIS}\nGAME_SIGNAL: ${JSON.stringify(SIGNAL)}` })

  await expect(monitor.getByText(ANALYSIS)).toBeVisible({ timeout: 10_000 })
  await expect(monitor.getByText('Nenhum sinal de tela recebido ainda.')).toHaveCount(0)
  await monitor.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('vision-live-monitor.png') })
  writeArtifact('vision-live-monitor', {
    analysis: ANALYSIS,
    monitorText: (await monitor.innerText()).split('\n').filter(Boolean),
  })
})
