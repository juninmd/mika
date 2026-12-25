import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { clickDockButton } from './dock'

type Bridge = Window & { electronAPI: ElectronShellApi }

interface App {
  firstWindow(): Promise<Page>
  waitForEvent(event: 'window'): Promise<Page>
}

export const save = (page: Page, path: string, value: unknown) =>
  page.evaluate(([p, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(p as string, v), [path, value])

/** Opens Configurações from the dock, after `prepare` has written the settings the test needs. */
export async function openSettings(app: App, prepare?: (page: Page) => Promise<unknown>) {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await prepare?.(page)
  const opened = app.waitForEvent('window')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  return { page, settings }
}

export async function openTab(settings: Page, query: string) {
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill(query)
  await settings.keyboard.press('Enter')
}
