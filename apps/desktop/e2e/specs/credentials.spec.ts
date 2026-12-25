import type { Page } from '@playwright/test'
import { artifactPath } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { snapTop } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

async function openCredentials(page: Page): Promise<Page> {
  const opened = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Credenciais')
  await settings.keyboard.press('Enter')
  await expect(settings.getByRole('heading', { name: 'Credenciais' }).first()).toBeVisible()
  return settings
}

// Three addresses come filled in: Ollama's, Unsloth's and the local voice server's.
const NO_KEYS = '3 de 17 configuradas'
const ONE_KEY = '4 de 17 configuradas'

/** The backend only ever sends keys masked, and it used to mask the ones nobody had filled in too. */
test('Credenciais: só conta como configurada a chave que a pessoa salvou, e Limpar esvazia de verdade', async ({ app }) => {
  const page = await app.firstWindow()
  let settings = await openCredentials(page)
  const clear = () => settings.getByRole('button', { name: 'Limpar: Groq API Key' })
  await expect(settings.getByText(NO_KEYS)).toBeVisible()
  await expect(clear()).toHaveCount(0)
  await snapTop(settings, artifactPath('credenciais-sem-chave.png'))

  await settings.getByLabel('Groq API Key', { exact: true }).fill('gsk_e2e')
  await settings.keyboard.press('Enter')
  await expect(settings.getByText(ONE_KEY)).toBeVisible()

  // Reopened, the panel only knows the mask.
  const closed = settings.waitForEvent('close')
  await settings.getByRole('button', { name: 'Fechar', exact: true }).click()
  await closed
  settings = await openCredentials(page)
  await expect(settings.getByText(ONE_KEY)).toBeVisible()
  await expect(settings.getByRole('alert')).toHaveCount(0)

  await clear().click()
  await settings.getByRole('button', { name: /Apagar chave/ }).click()
  await expect(settings.getByText(NO_KEYS)).toBeVisible()
  await expect(clear()).toHaveCount(0)
})
