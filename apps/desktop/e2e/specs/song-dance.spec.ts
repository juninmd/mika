import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'
import { startPlayer } from '../fixtures/test-player'

const SWITCH = 'Ouvir o computador'
const SONG = process.env.MIKA_E2E_SONG_WAV ?? join(__dirname, '..', 'fixtures', 'voice', 'music', 'refrao-fr.wav')

/** The clip over and over: a browser does not tell the system about sounds of a few seconds. */
function longSong(): Buffer {
  const wav = readFileSync(SONG)
  const start = wav.indexOf('data') + 8
  const samples = wav.subarray(start)
  const data = Buffer.concat(Array.from({ length: Math.ceil((20 * 32_000) / samples.length) }, () => samples))
  const header = Buffer.from(wav.subarray(0, start))
  header.writeUInt32LE(start - 8 + data.length, 4)
  header.writeUInt32LE(data.length, start - 4)
  return Buffer.concat([header, data])
}

/** Settings, on the card that says what she needs to dance. */
async function openSkinMusic(page: Page): Promise<Page> {
  await clickDockButton(page, 'Configurações')
  const find = () => page.context().pages().find((p) => p.url().includes('#/settings'))
  await expect.poll(() => Boolean(find()), { timeout: 60_000 }).toBe(true)
  const settings = find() as Page
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Skin')
  await settings.keyboard.press('Enter')
  const dance = settings.getByRole('switch', { name: 'Dançar com a música', exact: true })
  await dance.scrollIntoViewIfNeeded({ timeout: 30_000 })
  await settings.screenshot({ path: artifactPath('song-dance-settings.png') })
  return settings
}

/** For `ms`: the strongest beat, and how far the joint of her arms that moved the most went. */
const watchHer = (page: Page, ms: number) =>
  page.evaluate(async (time) => {
    const reach: Record<string, [number, number]> = {}
    let beat = 0
    const end = performance.now() + time
    while (performance.now() < end) {
      for (const [joint, angle] of Object.entries(window.__mikaVrm?.readArmRotations() ?? {})) {
        const [least, most] = reach[joint] ?? [angle, angle]
        reach[joint] = [Math.min(least, angle), Math.max(most, angle)]
      }
      beat = Math.max(beat, window.__mikaVrm?.readLife().beat ?? 0)
      await new Promise((next) => setTimeout(next, 50))
    }
    return { beat, swing: Math.max(0, ...Object.values(reach).map(([least, most]) => most - least)) }
  }, ms)

// Real sound end to end: a browser → the system's mixer → Mika's capture → classifier → her body.
test('she dances to the song that a browser plays, and stops with it', async ({ app }) => {
  test.skip(process.platform === 'linux' && process.env.MIKA_E2E_SPEAKER !== '1', 'run under e2e/fixtures/virtual-speaker.sh')
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect.poll(() => page.evaluate(() => Boolean(window.__mikaVrm)), { timeout: 60_000 }).toBe(true)

  const player = await startPlayer(longSong())
  try {
    // The song is on, but the owner has not let her hear the computer.
    const deaf = await watchHer(page, 8_000)
    expect(deaf.beat).toBe(0)

    const settings = await openSkinMusic(page)
    await settings.getByRole('button', { name: SWITCH }).click()
    const toggle = settings.getByRole('switch', { name: SWITCH, exact: true })
    await expect(toggle).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 })
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await settings.close()
    await expect.poll(async () => (await watchHer(page, 1_000)).beat, { timeout: 40_000 }).toBeGreaterThan(0.3)
    const dancing = await watchHer(page, 15_000)
    // Standing still she already reaches about 0.8, with a gesture of her own.
    expect(dancing.swing).toBeGreaterThan(1.5)
    await page.screenshot({ path: artifactPath('song-dance.png') })

    await player.close()
    await expect.poll(async () => (await watchHer(page, 1_000)).beat, { timeout: 15_000 }).toBe(0)
    writeArtifact('song-dance', { deaf, dancing, stoppedWithTheSong: true })
  } finally {
    await player.close()
  }
})
