import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const TRACKS = ['Música de Teste', 'Segunda Faixa']

export type TestPlayer = {
  title: () => Promise<string>
  playing: () => Promise<boolean>
  close: () => Promise<void>
}

/** Twenty seconds of a tone: a browser does not tell the system about short sounds. */
function tone(): Buffer {
  const rate = 8000
  const data = Buffer.alloc(rate * 20 * 2)
  for (let index = 0; index < data.length / 2; index++) data.writeInt16LE(Math.round(2000 * Math.sin(index / 5)), index * 2)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

/** A real player with two tracks of this WAV: a browser, or Music on macOS, where a browser is not one to other programs. */
export const startPlayer = (sound: Buffer = tone()) => (process.platform === 'darwin' ? startMusic(sound) : startBrowser(sound))

async function startMusic(sound: Buffer): Promise<TestPlayer> {
  const folder = mkdtempSync(join(tmpdir(), 'mika-music-'))
  const files = TRACKS.map((name) => join(folder, `${name}.wav`))
  for (const file of files) writeFileSync(file, sound)
  const music = (...lines: string[]) =>
    execFileSync('osascript', ['-e', ['tell application "Music"', ...lines, 'end tell'].join('\n')], { encoding: 'utf8', timeout: 60_000 }).trim()
  music(
    'set tests to make new user playlist with properties {name:"Mika E2E"}',
    ...files.map((file) => `add (POSIX file "${file}") to tests`),
    'play tests',
  )
  return {
    title: async () => music('return name of current track'),
    playing: async () => music('return player state as text') === 'playing',
    close: async () => void music('stop', 'delete user playlist "Mika E2E"'),
  }
}

async function startBrowser(wav: Buffer): Promise<TestPlayer> {
  const browser = await chromium.launch({
    headless: false,
    args: ['--autoplay-policy=no-user-gesture-required'],
    // Edge tells Windows a single line about the track; Chrome tells the artist and the album.
    ...(process.platform === 'win32' ? { channel: 'chrome' } : { executablePath: process.env.MIKA_E2E_CHROMIUM || undefined }),
  })
  const page = await browser.newPage()
  await page.evaluate(async ({ sound, tracks }) => {
    const audio = new Audio(sound)
    audio.loop = true
    document.body.append(audio)
    let track = 0
    const change = (by: number) => {
      track = (track + by + tracks.length) % tracks.length
      navigator.mediaSession.metadata = new MediaMetadata({ title: tracks[track], artist: 'Banda de Teste', album: 'Disco de Teste' })
    }
    change(0)
    navigator.mediaSession.setActionHandler('nexttrack', () => change(1))
    navigator.mediaSession.setActionHandler('previoustrack', () => change(-1))
    await audio.play()
  }, { sound: `data:audio/wav;base64,${wav.toString('base64')}`, tracks: TRACKS })
  return {
    title: () => page.evaluate(() => navigator.mediaSession.metadata?.title ?? ''),
    playing: () => page.evaluate(() => !document.querySelector('audio')?.paused),
    close: () => browser.close(),
  }
}
