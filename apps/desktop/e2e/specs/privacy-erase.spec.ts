import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openSettings, openTab, save } from '../fixtures/settings-tab'
import { expect, test } from '../fixtures/tauri-app'

// The policy refused this button (Settings could not run `clear_history`), so it erased nothing.
test('apagar todos os dados também zera a afinidade', async ({ app }) => {
  const { page, settings } = await openSettings(app, (main) => save(main, 'character.affinityScore', 80))
  const affinity = () =>
    page.evaluate(async () => {
      const res = await (window as unknown as { electronAPI: ElectronShellApi }).electronAPI.runtime.getSettingsConfig()
      return (res?.config as { character?: { affinityScore?: number } } | undefined)?.character?.affinityScore
    })
  expect(await affinity()).toBe(80)

  await openTab(settings, 'privacidade')
  await settings.getByRole('button', { name: /^Testar .*Privacidade/ }).click()
  await expect(settings.getByText(/Apagar tudo, exportar e listar memórias prontos/)).toBeVisible()
  await settings.screenshot({ path: artifactPath('privacy-test-ok.png') })

  await settings.getByRole('button', { name: 'Apagar todos os dados locais' }).click()
  await settings.getByRole('button', { name: /^Confirmar apagamento/ }).click()
  await expect(settings.getByText('Confirme o pedido na janela da Mika.')).toBeVisible()
  await settings.screenshot({ path: artifactPath('privacy-erase-waiting.png') })
  await page.screenshot({ path: artifactPath('privacy-erase-approval.png') })
  expect(await affinity(), 'nada some antes da aprovação').toBe(80)
  await page.getByRole('button', { name: 'Permitir', exact: true }).click()
  await expect.poll(affinity, { timeout: 30_000 }).toBe(0)
  writeArtifact('privacy-erase', { affinityAfter: await affinity() })
})
