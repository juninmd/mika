import { execFileSync } from 'node:child_process'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openSettings, openTab } from '../fixtures/settings-tab'
import { expect, test } from '../fixtures/tauri-app'

// The "Atalhos" tab changes what the SYSTEM has registered, so the keys are pressed with xdotool: they
// reach the app from outside, like a key pressed in a game. "Pausar mic e tela" is the probe because
// the health route says whether it ran.
type Runtime = { getHealth(): Promise<{ sensesPaused?: boolean }> }
const sensesPaused = (page: Page) =>
  page.evaluate(
    async () =>
      (await (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.getHealth()).sensesPaused,
  )
const pressAnywhere = (keys: string) => execFileSync('xdotool', ['key', '--clearmodifiers', keys])

test('a global shortcut can be changed, turned off and restored', async ({ app }) => {
  test.setTimeout(240_000)
  const { page, settings } = await openSettings(app)
  await openTab(settings, 'Atalhos')
  const row = (label: string) => settings.getByRole('listitem').filter({ hasText: label })
  const record = async (label: string, keys: string) => {
    await settings.getByRole('button', { name: `Trocar: ${label}` }).click()
    await expect(row(label).getByText('Aperte a nova combinação')).toBeVisible()
    await settings.keyboard.press(keys)
  }
  const ignores = async (keys: string, now: boolean) => {
    pressAnywhere(keys)
    await page.waitForTimeout(1_500)
    expect(await sensesPaused(page), keys).toBe(now)
  }
  const obeys = async (keys: string, next: boolean) => {
    pressAnywhere(keys)
    await expect.poll(() => sensesPaused(page), { timeout: 15_000, message: keys }).toBe(next)
  }
  await expect(row('Pausar mic e tela')).toBeVisible({ timeout: 15_000 })
  await settings.screenshot({ path: artifactPath('global-shortcuts-defaults.png') })
  await obeys('ctrl+shift+F9', true)
  await obeys('ctrl+shift+F9', false)

  await record('Pausar mic e tela', 'Control+Alt+P')
  await expect(row('Pausar mic e tela')).toContainText('CtrlAltP')
  await ignores('ctrl+shift+F9', false)
  await obeys('ctrl+alt+p', true)
  await obeys('ctrl+alt+p', false)

  // Recording by hand once more, for the picture; Esc leaves everything as it was.
  await settings.getByRole('button', { name: 'Trocar: Pausar mic e tela' }).click()
  await expect(row('Pausar mic e tela').getByText('Aperte a nova combinação')).toBeVisible()
  await settings.screenshot({ path: artifactPath('global-shortcuts-recording.png') })
  await settings.keyboard.press('Escape')
  await expect(row('Pausar mic e tela')).toContainText('CtrlAltP')

  // A key of another shortcut is refused, and the one that worked keeps working.
  await record('Pausar mic e tela', 'F8')
  await expect(settings.getByRole('alert')).toContainText('F8 já é de "Segurar para falar"')
  await settings.screenshot({ path: artifactPath('global-shortcuts-conflict.png') })
  await obeys('ctrl+alt+p', true)
  await obeys('ctrl+alt+p', false)

  await settings.getByRole('switch', { name: 'Pausar mic e tela' }).click()
  await expect(settings.getByRole('switch', { name: 'Pausar mic e tela' })).not.toBeChecked()
  await ignores('ctrl+alt+p', false)

  // The dock of the avatar window names the key in use.
  await record('Conversar pelo dock', 'Control+Alt+J')
  await record('Abrir o chat', 'F7')
  await expect(page.getByRole('button', { name: 'Chat (F7)', exact: true })).toBeAttached()
  await settings.screenshot({ path: artifactPath('global-shortcuts-changed.png') })

  await settings.getByRole('button', { name: 'Restaurar padrão' }).click()
  await settings.getByRole('button', { name: 'Confirmar' }).click()
  await expect(page.getByRole('button', { name: 'Chat (Ctrl+Space)', exact: true })).toBeAttached()
  await obeys('ctrl+shift+F9', true)
  await obeys('ctrl+shift+F9', false)

  writeArtifact('global-shortcuts', {
    changedKeyWorksOutsideTheApp: true,
    oldKeyReleased: true,
    conflictRefused: 'pushToTalk',
    offIsSilent: true,
    dockFollows: ['Chat (F7)', 'Chat (Ctrl+Space)'],
  })
})
