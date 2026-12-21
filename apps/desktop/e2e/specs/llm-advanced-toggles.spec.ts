import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'
import { waitForUiIdle } from '../fixtures/settled'

type ShellWindow = { electronAPI: import('../../src/shared/electron-api-types').ElectronShellApi }

// Regression: these two switches read a config map that never carried their keys, so the UI froze
// (next-message stuck off, skill learning stuck on) and every click saved the same value again.
const TOGGLES = [
  { label: 'Sugerir a próxima mensagem', path: 'llm.suggestNextPrompt', initial: false },
  { label: 'Aprender skills com correções', path: 'llm.skillLearning', initial: true },
] as const

const readConfig = (page: Page, path: string) =>
  page.evaluate(async (p) => {
    const { config } = await (window as unknown as ShellWindow).electronAPI.runtime.getSettingsConfig()
    return p.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], config)
  }, path)

test('Núcleo LLM: "Sugerir a próxima mensagem" e "Aprender skills" ligam, desligam e persistem', async ({ app }) => {
  const main = await app.firstWindow()
  await main.waitForLoadState('domcontentloaded')
  const settingsPromise = app.waitForEvent('window')
  await clickDockButton(main, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Núcleo LLM')
  await settings.keyboard.press('Enter')
  await waitForUiIdle(settings)

  const states: Record<string, unknown[]> = {}
  for (const { label, path, initial } of TOGGLES) {
    const toggle = settings.getByRole('switch', { name: label, exact: true })
    await toggle.scrollIntoViewIfNeeded()
    await expect(toggle).toHaveAttribute('aria-checked', String(initial))
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', String(!initial))
    await expect.poll(() => readConfig(settings, path)).toBe(!initial)
    states[path] = [initial, await readConfig(settings, path)]
  }
  await settings.screenshot({ path: artifactPath('llm-advanced-toggles-flipped.png') })

  for (const { label, path, initial } of TOGGLES) {
    const toggle = settings.getByRole('switch', { name: label, exact: true })
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', String(initial))
    await expect.poll(() => readConfig(settings, path)).toBe(initial)
    states[path]?.push(await readConfig(settings, path))
  }
  writeArtifact('llm-advanced-toggles', { order: ['initial', 'flipped', 'restored'], states })
})
