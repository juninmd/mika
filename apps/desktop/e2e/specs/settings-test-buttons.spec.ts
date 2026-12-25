import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { startFakeVision } from '../fixtures/fake-vision-server'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

const save = (page: Page, path: string, value: unknown) =>
  page.evaluate(([p, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(p as string, v), [path, value])

async function openTab(settings: Page, query: string) {
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill(query)
  await settings.keyboard.press('Enter')
}

// "Testar" on Vision answered "não tem teste de conexão portado para Rust ainda", and Homologation
// tested voice in place of listening. Every tab must now run its own real check.
test('o botão Testar roda um teste real em cada aba', async ({ app }) => {
  const vision = await startFakeVision()
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await save(page, 'apiKeys.openaiCompatibleBaseUrl', vision.baseUrl)
  await save(page, 'vision.enabled', true)
  await save(page, 'vision.provider', 'openaiCompatible')
  await save(page, 'vision.model', 'gemma4-vision')
  await save(page, 'privacy.screenCapture', true)
  await save(page, 'voice.ttsProvider', 'system')
  await save(page, 'browser.enabled', false)

  const settingsPromise = app.waitForEvent('window')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')

  await openTab(settings, 'Visão')
  const testVision = settings.getByRole('button', { name: /^Testar .*Visão/ })
  await testVision.click()
  await expect(settings.getByText(/gemma4-vision \(openaiCompatible\) enxergou a imagem de teste/)).toBeVisible()
  await settings.screenshot({ path: artifactPath('test-buttons-vision-ok.png') })

  vision.sees = false
  await testVision.click()
  await expect(settings.getByText(/não enxergou a imagem de teste/)).toBeVisible()
  await settings.screenshot({ path: artifactPath('test-buttons-vision-blind.png') })

  await openTab(settings, 'Diagnóstico')
  await settings.getByRole('button', { name: 'Rodar todos' }).click()
  const rows = settings.getByRole('table', { name: 'Status dos módulos' }).locator('tbody tr')
  await expect(rows.getByText('Não testado')).toHaveCount(0, { timeout: 90_000 })
  await expect(settings.getByRole('button', { name: 'Rodar todos' })).toBeEnabled({ timeout: 90_000 })
  const results = await rows.allInnerTexts()
  expect(results.length).toBeGreaterThan(12)
  for (const row of results) expect(row).not.toMatch(/não tem teste de conexão/)
  expect(results.find((row) => row.includes('Escuta')), 'a linha de escuta testa o STT, não a voz').toMatch(/não baixado/)
  await rows.first().scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('test-buttons-homologation.png') })
  writeArtifact('settings-test-buttons', { rows: results })
  await vision.close()
})
