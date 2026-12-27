import { expect, type Page } from '@playwright/test'
import { artifactPath } from './artifact'

export async function widgetsWindow(main: Page): Promise<Page> {
  const find = () => main.context().pages().find((page) => page.url().endsWith('#/widgets'))
  await expect.poll(() => Boolean(find()), { timeout: 60_000, message: 'the window of the cards opened' }).toBe(true)
  const widgets = find() as Page
  // The host only knows the size the window was born with; the app grows it with its cards.
  await widgets.setViewportSize({ width: 360, height: 640 })
  return widgets
}

export const shootWidgets = (widgets: Page, name: string) => widgets.getByRole('main').screenshot({ path: artifactPath(`${name}.png`) })
