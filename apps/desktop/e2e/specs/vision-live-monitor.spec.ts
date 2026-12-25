import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'

// Monitor ao Vivo (Cognição > Visão) lives in the settings window. The HUD bridge sent
// `vision:screen-observation` only to `main`, so with the overlay open the monitor stayed on
// "Nenhum sinal de tela recebido ainda." forever. The observation goes through the real watcher
// pipeline (`vision-ingest`) and must show up in the settings window.
// Collapsing the section used to hide the whole monitor; now the latest reading stays. The refresh
// button really captures the screen and sends the image to the model.
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown> }

// Longer than the 220 characters the monitor used to cut at: the end must reach the user too.
const ANALYSIS =
  'Monitor E2E: o usuário está editando código no VS Code, com o arquivo vision-live-monitor.tsx aberto à esquerda e o terminal embaixo. ' +
  'A suíte de testes acabou de rodar e quatro testes passaram. No canto direito há um erro de tipo destacado na linha 42.'
const SIGNAL = { isLikelyGame: false, game: '', gameMoment: null, tense: false, isFunny: false, people: [], platformContext: '', memeContext: '', newFacts: [] }

const save = (page: Page, path: string, value: unknown) =>
  page.evaluate(
    ([p, v]) => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.saveSetting(p, v),
    [path, value] as const,
  )

test('the settings live monitor shows what the watcher observed, stays visible collapsed, and refreshes on demand', async ({ app, llm }) => {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await save(page, 'privacy.screenCapture', true)
  await save(page, 'vision.enabled', true)
  // Only the readings this spec asks for: the periodic look would add its own.
  await save(page, 'vision.visionAssistActive', false)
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

  await monitor.getByRole('button', { name: 'Recolher Monitor ao Vivo' }).click()
  await expect(monitor.getByText('App ativa')).toHaveCount(0)
  await expect(monitor.getByText(ANALYSIS)).toBeVisible()
  await settings.screenshot({ path: artifactPath('vision-live-monitor-collapsed.png') })

  // Another window in front, so the refresh is a new reading and not a refinement of the last one.
  await callE2eHook(page, 'set-active-window', { title: 'Hollow Knight', owner: 'hollow_knight' })
  const visionRequests = () => llm.requests.filter((r) => JSON.stringify(r.body).includes('"images"'))
  const before = visionRequests().length
  await monitor.getByRole('button', { name: 'Atualizar agora' }).click()
  await expect(monitor.getByText('2 observações')).toBeVisible({ timeout: 20_000 })
  await expect(monitor.getByText('Hollow Knight').first()).toBeVisible()
  await expect(monitor.getByText(/^Lida por .+ em .+ s$/)).toBeVisible()
  expect(visionRequests().length, 'the refresh sends a real capture to the vision model').toBeGreaterThan(before)

  await monitor.getByRole('button', { name: 'Expandir Monitor ao Vivo' }).click()
  await monitor.getByRole('button', { name: 'Ver tudo' }).click()
  await expect(monitor.getByText(ANALYSIS)).toBeVisible()
  await expect(monitor.getByText('mika — Visual Studio Code')).toBeVisible()

  // The app keeps the readings in memory, so a fresh settings renderer gets them back.
  await settings.reload()
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Vision')
  await settings.keyboard.press('Enter')
  await expect(monitor.getByText('2 observações')).toBeVisible({ timeout: 10_000 })
  await expect(monitor.getByText('mika — Visual Studio Code')).toBeVisible()
  await monitor.getByRole('button', { name: 'Limpar monitor' }).scrollIntoViewIfNeeded()
  await settings.waitForTimeout(500)
  await settings.screenshot({ path: artifactPath('vision-live-monitor-refreshed.png') })
  writeArtifact('vision-live-monitor', {
    analysis: ANALYSIS,
    refreshSentImage: visionRequests().length > before,
    monitorText: (await monitor.innerText()).split('\n').filter(Boolean),
  })
  await monitor.getByRole('button', { name: 'Limpar monitor' }).click()
  await expect(monitor.getByText('Nenhum sinal de tela recebido ainda.')).toBeVisible()
  await settings.reload()
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Vision')
  await settings.keyboard.press('Enter')
  await expect(monitor.getByText('Nenhum sinal de tela recebido ainda.')).toBeVisible({ timeout: 10_000 })
})

// The watcher skipped in silence at every gate, so an idle monitor looked broken.
test('the settings live monitor says why the periodic look brought nothing new', async ({ app }) => {
  test.setTimeout(150_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await save(page, 'privacy.screenCapture', true)
  await save(page, 'vision.enabled', true)
  await save(page, 'vision.visionAssistActive', false)
  await callE2eHook(page, 'set-active-window', { title: 'mika — Visual Studio Code', owner: 'code' })

  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Vision')
  await settings.keyboard.press('Enter')

  const monitor = settings.locator('section').filter({ hasText: 'Monitor ao Vivo' }).last()
  // The shortest capture interval is 60 s: the first periodic look lands after that.
  const reason = monitor.getByText('O Co-Piloto de Visão está desligado')
  await expect(reason).toBeVisible({ timeout: 100_000 })
  await reason.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('vision-live-monitor-status.png') })
  writeArtifact('vision-live-monitor-status', { reason: await reason.innerText() })
})
