import { writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'
import { startPlayer } from '../fixtures/test-player'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

type Runtime = { sendChatMessage(text: string): Promise<{ content: string }> }

test('the card says what is playing and its buttons command the player', async ({ app }) => {
  test.setTimeout(180_000)
  const player = await startPlayer()
  try {
    const page = await app.firstWindow()
    await page.waitForLoadState('domcontentloaded')
    await page.evaluate(() => {
      const { runtime } = (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI
      void runtime.sendChatMessage('que música é essa?')
    })
    const widgets = await widgetsWindow(page)
    const card = widgets.locator('[data-widget="own:media"]')
    await expect(card).toContainText('Música de Teste', { timeout: 60_000 })
    if (process.platform !== 'darwin') await expect(card).toContainText('Banda de Teste · Disco de Teste')
    await shootWidgets(widgets, 'now-playing-1-playing')

    await card.getByRole('button', { name: 'Próxima' }).click()
    await expect(card).toContainText('Segunda Faixa', { timeout: 15_000 })
    expect(await player.title()).toBe('Segunda Faixa')
    await shootWidgets(widgets, 'now-playing-2-next')

    await card.getByRole('button', { name: 'Pausar' }).click()
    await expect(card.getByRole('button', { name: 'Tocar' })).toBeVisible({ timeout: 15_000 })
    expect(await player.playing()).toBe(false)
    await shootWidgets(widgets, 'now-playing-3-paused')

    await card.getByRole('button', { name: 'Tocar' }).click()
    await expect.poll(player.playing, { timeout: 15_000 }).toBe(true)
    writeArtifact('now-playing', { changedTrack: true, paused: true, playedAgain: true })
  } finally {
    await player.close()
  }
})
