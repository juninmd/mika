import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openSettings, openTab, save } from '../fixtures/settings-tab'
import { expect, test } from '../fixtures/tauri-app'

// A feature the user switched off is not a failure: Diagnóstico shows it apart, in neutral colour.
test('Diagnóstico separa o que está desligado do que falhou', async ({ app }) => {
  const { settings } = await openSettings(app, (page) => save(page, 'browser.enabled', false))
  await openTab(settings, 'Diagnóstico')
  await settings.getByRole('button', { name: 'Rodar todos' }).click()
  const rows = settings.getByRole('table', { name: 'Status dos módulos' }).locator('tbody tr')
  await expect(rows.getByText('Não testado')).toHaveCount(0, { timeout: 90_000 })
  await expect(settings.getByRole('button', { name: 'Rodar todos' })).toBeEnabled({ timeout: 90_000 })

  const off = rows.filter({ hasText: 'Desligado' })
  await expect(off.filter({ hasText: 'Navegador' })).toHaveCount(1)
  const count = await off.count()
  await expect(settings.getByText(new RegExp(`${count} desligados?`))).toBeVisible()
  await off.filter({ hasText: 'Navegador' }).scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('test-off-state.png') })
  writeArtifact('settings-test-off', { off: await off.allInnerTexts() })
})
