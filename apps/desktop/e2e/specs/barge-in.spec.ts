import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import type { ChatBody } from '../fixtures/scripted-turn'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test as base } from '../fixtures/tauri-app'
import { writeSpeechLoop } from '../fixtures/voice/speech-loop'

// An order said over her voice ("fecha a calculadora") was answered by a turn with no tools and left the history.
// The microphone, the voice detector and the transcription are real; only her voice is pretended.
const WHISPER_DIR = process.env.MIKA_E2E_WHISPER_DIR

type VadPayload = { samples: unknown; amplitude: number; playing?: boolean }
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendVadAudio(payload: VadPayload): void
  onForceStopTts(callback: () => void): () => void
}
type Shell = { electronAPI: { runtime: Runtime }; cutOff?: boolean }

const test = base.extend({
  profile: async ({ profile }, use) => {
    if (WHISPER_DIR) {
      const weights = join(profile.userDataDir, 'whisper-cache', 'whisper-base')
      mkdirSync(weights, { recursive: true })
      cpSync(WHISPER_DIR, weights, { recursive: true })
    }
    const speech = join(profile.userDataDir, 'spoken-order.wav')
    writeSpeechLoop(join(__dirname, '..', 'fixtures', 'voice', 'commands', 'abrir-site.wav'), speech, 25)
    process.env.MIKA_E2E_FAKE_AUDIO = speech
    await use(profile)
  },
})
test.afterEach(() => {
  delete process.env.MIKA_E2E_FAKE_AUDIO
})

test('an order said over her voice is a message like any other', async ({ app, llm }) => {
  test.skip(!WHISPER_DIR || !existsSync(join(WHISPER_DIR, 'tokenizer.json')), 'MIKA_E2E_WHISPER_DIR has no weights')
  test.setTimeout(240_000)
  llm.scriptTurn('YouTube', [{ reply: 'Parei pra te ouvir. É o YouTube que você quer?' }])
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.evaluate(async () => {
    const shell = window as unknown as Shell
    const { runtime } = shell.electronAPI
    const send = runtime.sendVadAudio
    runtime.sendVadAudio = (payload) => send({ ...payload, playing: !shell.cutOff })
    runtime.onForceStopTts(() => {
      shell.cutOff = true
    })
    await runtime.saveSetting('voice.asrProvider', 'local-whisper')
    await runtime.saveSetting('voice.inputMode', 'continuous')
    await runtime.saveSetting('voice.sttEnabled', true)
  })
  await expect.poll(() => page.evaluate(() => (window as unknown as Shell).cutOff), { timeout: 60_000, message: 'she was interrupted' }).toBe(true)

  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  const spoken = history.locator('article').filter({ has: page.getByRole('img', { name: /voz alta/i }) })
  await expect(spoken.first()).toBeVisible({ timeout: 60_000 })
  await expect(spoken.first()).toContainText(/youtube/i)

  const turns = llm.requests.map((request) => request.body as ChatBody).filter((body) => /youtube/i.test(String(body.messages?.findLast((message) => message.role === 'user')?.content)))
  expect(turns.some((body) => (body.tools ?? []).length > 0), 'she can act on what she heard').toBe(true)
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('barge-in.png') })
  writeArtifact('barge-in', { heard: await spoken.first().innerText(), tools: turns[0]?.tools?.length })
})
