import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { THEMES } from '../../src/renderer/src/themes'
import { clickDockButton } from '../fixtures/dock'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

const OUT = join(process.cwd(), 'e2e/screenshots/themes')

/** Every nav section, on its first tab: every Settings control family shows up at least once. */
const STOPS = ['Mika', 'Cognição', 'Voz', 'Interação', 'Ferramentas', 'Conta', 'Sistema']

type BridgeWindow = Window & {
  electronAPI?: { runtime: { saveSetting: (path: string, value: unknown) => Promise<unknown> } }
}

async function applyTheme(settings: Page, id: string): Promise<void> {
  await settings.evaluate((themeId) => (window as BridgeWindow).electronAPI?.runtime.saveSetting('character.theme', themeId), id)
  await expect.poll(() => settings.evaluate(() => document.documentElement.dataset.mikaTheme)).toBe(id)
  await waitForUiIdle(settings)
}

async function visit(settings: Page, section: string): Promise<void> {
  await settings.getByRole('navigation', { name: 'Navegação de configurações' }).getByRole('button', { name: section }).click()
  await waitForUiIdle(settings)
}

/** Tailwind's preflight used to outrank Sonido's layer and strip every badge to bare highlighted text. */
async function expectSonidoBadgesKeepTheirBox(settings: Page): Promise<void> {
  const box = await settings.locator('.sn-badge').first().evaluate((el) => {
    const css = getComputedStyle(el)
    return { padding: css.paddingLeft, border: css.borderLeftWidth }
  })
  expect(box.padding).not.toBe('0px')
  expect(box.border).not.toBe('0px')
}

test('cada tema pinta as Configurações reais com os tokens do tema', async ({ app }) => {
  test.setTimeout(480_000)
  mkdirSync(OUT, { recursive: true })
  const mainPage = await app.firstWindow()
  await mainPage.waitForLoadState('domcontentloaded')
  const winPromise = app.waitForEvent('window')
  await clickDockButton(mainPage, 'Configurações')
  const settings = await winPromise
  await expect(settings.getByRole('navigation', { name: 'Navegação de configurações' })).toBeVisible()

  const painted: Record<string, { bg: string; text: string }> = {}
  for (const theme of THEMES) {
    await applyTheme(settings, theme.id)
    painted[theme.id] = await settings.evaluate(() => {
      const css = getComputedStyle(document.documentElement)
      return { bg: css.getPropertyValue('--bg').trim(), text: css.getPropertyValue('--text').trim() }
    })
    expect(painted[theme.id]).toEqual({ bg: theme.colors.background, text: theme.colors.text })
    for (const section of STOPS) {
      await visit(settings, section)
      if (section === 'Voz') await expectSonidoBadgesKeepTheirBox(settings)
      await settings.screenshot({ path: join(OUT, `${theme.id}--${section.toLowerCase()}.png`) })
    }
  }
  writeFileSync(join(OUT, 'themes.json'), `${JSON.stringify(painted, null, 2)}\n`)
})
