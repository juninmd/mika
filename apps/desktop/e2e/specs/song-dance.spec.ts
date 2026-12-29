import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'
import { startPlayer } from '../fixtures/test-player'

type ShellWindow = { electronAPI: import('../../src/shared/electron-api-types').ElectronShellApi }

const SONG = process.env.MIKA_E2E_SONG_WAV ?? join(__dirname, '..', 'fixtures', 'voice', 'music', 'refrao-fr.wav')
const HEADER = 44

/** The clip over and over: a browser does not tell the system about sounds of a few seconds. */
function longSong(): Buffer {
  const wav = readFileSync(SONG)
  const samples = wav.subarray(HEADER)
  const data = Buffer.concat(Array.from({ length: Math.ceil((40 * 32_000) / samples.length) }, () => samples))
  const header = Buffer.from(wav.subarray(0, HEADER))
  header.writeUInt32LE(36 + data.length, 4)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

const save = (page: Page, path: string, value: boolean) =>
  page.evaluate(
    ([key, on]) => (window as unknown as ShellWindow).electronAPI.runtime.saveSetting(key, on),
    [path, value] as const,
  )

/** For `ms`: the strongest beat, and how far her upper arms went from one side of their swing to the other. */
const watchHer = (page: Page, ms: number) =>
  page.evaluate(async (time) => {
    const arms: number[] = []
    let beat = 0
    const end = performance.now() + time
    while (performance.now() < end) {
      const pose = window.__mikaVrm?.readArmRotations()
      if (pose) arms.push(pose.rightUpperArm)
      beat = Math.max(beat, window.__mikaVrm?.readLife().beat ?? 0)
      await new Promise((next) => setTimeout(next, 50))
    }
    return { beat, swing: Math.max(...arms) - Math.min(...arms) }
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

    await save(page, 'voice.computerAudio', true)
    await expect.poll(async () => (await watchHer(page, 1_000)).beat, { timeout: 40_000 }).toBeGreaterThan(0.3)
    const dancing = await watchHer(page, 15_000)
    expect(dancing.swing).toBeGreaterThan(0.6)
    await page.screenshot({ path: artifactPath('song-dance.png') })

    await player.close()
    await expect.poll(async () => (await watchHer(page, 1_000)).beat, { timeout: 15_000 }).toBe(0)
    writeArtifact('song-dance', { deaf, dancing, stoppedWithTheSong: true })
  } finally {
    await player.close()
  }
})
