import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openSettings, openTab } from '../fixtures/settings-tab'
import { expect, test } from '../fixtures/tauri-app'

// Settings is a window of its own and nothing there drew the notices: success and failure alike
// ("Dados exportados para:", "Falha ao salvar...") were queued and thrown away unseen.
test('um aviso criado em Configurações aparece em Configurações', async ({ app }) => {
  const { settings } = await openSettings(app)
  await openTab(settings, 'privacidade')
  await settings.getByRole('button', { name: 'Exportar meus dados' }).click()

  const notice = settings.getByTestId('notification-toasts').getByText(/Dados exportados para:/)
  await expect(notice).toBeVisible({ timeout: 30_000 })
  const close = await settings.getByRole('button', { name: 'Fechar', exact: true }).first().boundingBox()
  const box = await settings.getByTestId('notification-toasts').boundingBox()
  expect(box && close && box.y >= close.y + close.height, 'o aviso não cobre o botão de fechar').toBe(true)
  await settings.waitForTimeout(500)
  await settings.screenshot({ path: artifactPath('settings-notification.png') })
  writeArtifact('settings-notifications', { text: await notice.innerText() })
})
