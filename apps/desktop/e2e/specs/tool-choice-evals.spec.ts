import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { callsOf, ModelCassette, RECORDING_MODEL, type Take } from '../fixtures/model-cassette'
import type { ChatBody } from '../fixtures/scripted-turn'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

// Does a real model pick the right tool for what people ask? Recorded with a local model:
//   MIKA_EVAL_MODEL=qwen3.5:4b pnpm exec playwright test -c e2e/playwright.config.ts e2e/specs/tool-choice-evals.spec.ts
// and played back without it. The playback proves that the app still takes what that model writes: a tool
// renamed or an argument changed breaks calls that used to work.
type Args = Record<string, unknown>
/** `needsApp`: whether it works depends on what the computer has installed, so only the choice is judged. */
type Case = { asked: string; tool: string; means: (args: Args) => boolean; needsApp?: true }

const CASES: Case[] = [
  { asked: 'Quanto é 17 vezes 23? Usa a calculadora, não faz de cabeça.', tool: 'calculator', means: (args) => /17\D+23/.test(String(args.expression)) },
  { asked: 'Quantas milhas são 42 quilômetros? Usa o conversor.', tool: 'unit_converter', means: (args) => JSON.stringify(args).includes('42') },
  { asked: 'Joga um dado de 20 lados pra mim.', tool: 'dice', means: (args) => JSON.stringify(args).includes('20') },
  { asked: 'Me lembra de beber água daqui a 20 minutos.', tool: 'reminder', means: (args) => /água/i.test(JSON.stringify(args)) },
  { asked: 'Abre a calculadora do computador.', tool: 'desktop', means: (args) => args.action === 'launch' && /calc/i.test(JSON.stringify(args)), needsApp: true },
]
const MAX_ROUNDS = 3

/** The model asked for the right thing, and the app did it: a call the app refuses helps nobody. */
const wasDone = (take: Take, rounds: number, body: ChatBody, { tool, means, needsApp }: Case) => {
  const last = callsOf(take.rounds.slice(rounds - 1, rounds)).at(-1)
  const result = JSON.stringify(body.messages.findLast((message) => message.role === 'tool')?.content ?? '')
  return last?.name === tool && means(last.args) && (needsApp || /\\*"success\\*":\s*true/.test(result))
}

type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  clearChatHistory(): Promise<unknown>
  sendChatMessage(text: string, attachments: undefined, source: 'text'): Promise<unknown>
}
type Bridge = { electronAPI: { runtime: Runtime } }

/** One turn, from an empty conversation: what came before would change what the model writes. */
const ask = (page: Page, text: string) =>
  page.evaluate(async (asked) => {
    const { runtime } = (window as unknown as Bridge).electronAPI
    await runtime.clearChatHistory()
    await runtime.sendChatMessage(asked, undefined, 'text')
  }, text)

// Without a GPU the first read of the prompt takes longer than the app waits; the next one finds it cached.
const TRIES = RECORDING_MODEL ? 3 : 1

async function runCase(page: Page, cassette: ModelCassette, wanted: Case, index: number, attempt = 1): Promise<{ take: Take; right: boolean }> {
  const take = cassette.start(wanted.asked)
  let right = false
  cassette.closeWith((body: ChatBody, rounds: number) => {
    right = wasDone(take, rounds, body, wanted)
    return right || rounds >= MAX_ROUNDS ? `Feito, caso ${index + 1}.` : null
  })
  await ask(page, wanted.asked)
  const { appGaveUp } = await cassette.stop()
  if (appGaveUp && attempt < TRIES) return runCase(page, cassette, wanted, index, attempt + 1)
  expect(appGaveUp, `"${wanted.asked}": the model took longer than the app waits`).toBe(false)
  return { take, right }
}

test('the app runs the tools a real model picks for everyday requests', async ({ app, llm }) => {
  test.setTimeout(RECORDING_MODEL ? 7_200_000 : 240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  for (const [path, value] of [['voice.sttEnabled', false], ['brain.permissionMode', 'yolo']] as const) {
    await page.evaluate(
      ([p, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(p as string, v),
      [path, value] as const,
    )
  }
  const cassette = new ModelCassette()
  llm.playCassette(cassette)
  const scores: { asked: string; tool: string; right: boolean; calls: string[] }[] = []

  for (const [index, wanted] of CASES.entries()) {
    const { take, right } = await runCase(page, cassette, wanted, index)
    if (RECORDING_MODEL) take.right = right
    expect(right, `"${wanted.asked}": the app no longer does what ${cassette.model} wrote for it`).toBe(take.right)
    scores.push({ asked: wanted.asked, tool: wanted.tool, right, calls: callsOf(take.rounds).map((call) => call.name) })
    cassette.save()
  }
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('tool-choice-evals.png') })
  writeArtifact('tool-choice-evals', { model: cassette.model, live: !!RECORDING_MODEL, right: scores.filter((score) => score.right).length, of: CASES.length, scores })
})
