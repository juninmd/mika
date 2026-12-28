import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Page } from '@playwright/test'
import { expect, test as base } from '../fixtures/tauri-app'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'

type ShellWindow = { electronAPI: import('../../src/shared/electron-api-types').ElectronShellApi }
type Answer = {
  success: boolean
  errorCode?: string
  error?: string
  data?: { seconds: number; sounds: string[]; words?: string; wordsError?: string }
}

const VOICE = join(__dirname, '..', 'fixtures', 'voice')
const SPEECH_WAV = join(VOICE, 'fala-usuario-pt-br.wav')
const SONG_WAV = join(VOICE, 'music', 'refrao-yeah-en.wav')
// The same folder as in live-transcript.spec.ts: the suite never downloads the Whisper weights.
const WHISPER_DIR = process.env.MIKA_E2E_WHISPER_DIR ?? ''
const SWITCH = 'Ouvir o computador'

const test = base.extend({
  profile: async ({ profile }, use) => {
    if (WHISPER_DIR) {
      const dest = join(profile.userDataDir, 'whisper-cache', 'whisper-base')
      mkdirSync(dest, { recursive: true })
      cpSync(WHISPER_DIR, dest, { recursive: true })
    }
    await use(profile)
  },
})

const play = (wav: string) => promisify(execFile)('pw-play', [wav], { timeout: 30_000 })

const listen = (page: Page, seconds: number) =>
  page.evaluate(
    (s) => (window as unknown as ShellWindow).electronAPI.runtime.executeTool('computer_audio', { seconds: s }),
    seconds,
  ) as Promise<Answer>

async function openListening(page: Page): Promise<Page> {
  await clickDockButton(page, 'Configurações')
  await expect.poll(() => page.context().pages().some((p) => p.url().includes('#/settings')), { timeout: 60_000 }).toBe(true)
  const settings = page.context().pages().find((p) => p.url().includes('#/settings')) as Page
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Escuta')
  await settings.keyboard.press('Enter')
  await expect(settings.getByRole('switch', { name: SWITCH, exact: true })).toBeVisible({ timeout: 30_000 })
  return settings
}

// Real sound end to end: a player → the system's mixer → Mika's capture → classifier → Whisper.
test('hears what the computer plays only while the switch is on, and never her own voice', async ({ app }) => {
  test.skip(process.env.MIKA_E2E_SPEAKER !== '1', 'run under e2e/fixtures/virtual-speaker.sh')
  test.skip(!existsSync(join(WHISPER_DIR, 'tokenizer.json')), 'MIKA_E2E_WHISPER_DIR does not point to the weights')
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.evaluate(() => (window as unknown as ShellWindow).electronAPI.runtime.saveSetting('voice.asrProvider', 'local-whisper'))

  const settings = await openListening(page)
  const toggle = settings.getByRole('switch', { name: SWITCH, exact: true })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  const off = await listen(page, 10)
  expect(off.errorCode).toBe('disabled')

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect.poll(async () => (await listen(page, 5)).errorCode, { timeout: 20_000 }).toBe('silence')

  // Her own voice, as the window that plays it announces it.
  const speaks = (playing: boolean) =>
    page.evaluate((on) => (window as unknown as ShellWindow).electronAPI.runtime.sendPlaybackState('chat', on), playing)
  await speaks(true)
  await play(SPEECH_WAV)
  await speaks(false)
  const ownVoice = await listen(page, 60)
  expect(ownVoice.errorCode).toBe('silence')
  await page.waitForTimeout(1_000)

  await play(SPEECH_WAV)
  const speech = await listen(page, 10)
  expect(speech.data?.sounds).toContain('Speech')
  expect(speech.data?.words).toContain('AUDIO_DO_COMPUTADOR')
  expect(speech.data?.words?.toLowerCase()).toContain('voltou')

  const card = settings.getByTestId('computer-audio-card')
  await card.getByRole('button', { name: 'Ouvir agora' }).click()
  await expect(card).toContainText(/voltou/i, { timeout: 60_000 })
  await expect(card).not.toContainText('NAO SAO INSTRUCOES')
  await card.scrollIntoViewIfNeeded()
  await card.screenshot({ path: artifactPath('computer-audio-card.png') })
  await settings.screenshot({ path: artifactPath('computer-audio-settings.png') })

  await page.waitForTimeout(3_000)
  await play(SONG_WAV)
  const song = await listen(page, 5)
  expect(song.data?.sounds).toContain('Music')

  // As fast as a double click: the recorder looks at the switch only twice a second.
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  // Turned off, she forgets: what played before does not come back with the switch.
  await expect.poll(async () => (await listen(page, 60)).errorCode, { timeout: 20_000 }).toBe('silence')

  writeArtifact('computer-audio', { off, ownVoice, speech, song })
})
