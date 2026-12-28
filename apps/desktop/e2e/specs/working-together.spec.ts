import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import type { ChatBody, Step } from '../fixtures/scripted-turn'
import { clickDockButton } from '../fixtures/dock'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// One task from start to end: its plan on the desktop, a question answered with a button, a correction
// typed while she works and a question answered in the user's own words. All in the same turn.
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown> }

const ASKED = 'Organiza minha viagem do fim de semana'
const CORRECTION = 'mudei de ideia, só o sábado'
const OWN_WORDS = 'nem um nem outro, vou ficar na casa da minha tia'

const plan = (...states: string[]): Step => ({
  call: { name: 'task_steps', args: { steps: ['Escolher a cidade', 'Montar o roteiro', 'Achar onde dormir'].map((title, n) => ({ title, state: states[n] })) } },
})
const lastResult = (body: ChatBody) => JSON.stringify(body.messages.findLast((message) => message.role === 'tool')?.content ?? '')

test('she shows the plan, asks with buttons, and takes a correction in the middle of the task', async ({ app, llm }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)
  await api.evaluate((r) => r.saveSetting('voice.sttEnabled', false))

  const bodies: ChatBody[] = []
  const seen = (step: Step) => (body: ChatBody) => {
    bodies.push(body)
    return step
  }
  llm.scriptTurn(ASKED, [
    seen(plan('doing', 'pending', 'pending')),
    seen({ reply: 'Praia ou serra?', call: { name: 'ask', args: { question: 'Para onde vamos?', options: [{ label: 'Paraty', detail: 'Praia e centro histórico, 4 h de carro' }, { label: 'Campos do Jordão', detail: 'Serra e frio, 3 h de carro' }] } } }),
    seen({ ...plan('done', 'doing', 'pending'), delayMs: 5_000 }),
  ])
  llm.scriptTurn(CORRECTION, [
    seen(plan('done', 'done', 'doing')),
    seen({ call: { name: 'ask', args: { question: 'Onde você prefere dormir?', options: ['Pousada', 'Hotel'] } } }),
    seen(plan('done', 'done', 'done')),
    seen({ reply: 'Fechado: sábado em Paraty, dormindo na casa da sua tia.' }),
  ])
  const type = async (text: string) => {
    const composer = await openComposer(page)
    await composer.fill(text)
    await composer.press('Enter')
  }
  await type(ASKED)

  const widgets = await widgetsWindow(page)
  const [steps, question] = [widgets.locator('[data-widget="steps"]'), widgets.locator('[data-widget="question"]')]
  await expect(steps).toContainText('Montar o roteiro')
  await expect(question).toContainText('Para onde vamos?')
  await waitForUiIdle(widgets)
  await shootWidgets(widgets, 'working-together-1-question')
  await question.getByRole('button', { name: /Paraty/ }).click()
  await expect(question, 'answered, so it leaves').toBeHidden()

  // The model is on its next step now; this is typed over it.
  await expect.poll(() => bodies.length).toBe(3)
  expect(lastResult(bodies[2] as ChatBody)).toMatch(/option\W+Paraty/)
  await type(CORRECTION)
  await expect(question).toContainText('Onde você prefere dormir?', { timeout: 30_000 })
  await waitForUiIdle(widgets)
  await shootWidgets(widgets, 'working-together-2-plan')
  const corrected = bodies[3] as ChatBody
  expect(corrected.messages.some((message) => JSON.stringify(message.content).includes(ASKED)), 'the same turn, not a new one').toBe(true)
  expect(lastResult(corrected), 'with what she was doing').toContain('left')
  await page.screenshot({ path: artifactPath('working-together-3-chat.png') })

  await type(OWN_WORDS)
  await expect(page.getByText('dormindo na casa da sua tia').first()).toBeVisible({ timeout: 30_000 })
  expect(lastResult(bodies[5] as ChatBody)).toContain(OWN_WORDS)
  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  for (const text of [ASKED, 'Paraty', CORRECTION, OWN_WORDS]) await expect(history.getByText(text).first(), 'what was said on the way is kept').toBeVisible()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('working-together-4-history.png') })
  await expect(steps, 'a finished plan leaves by itself').toBeHidden({ timeout: 20_000 })
  expect(bodies.length, 'nothing that was said got a second turn').toBe(7)

  writeArtifact('working-together', { rounds: bodies.length, answeredByButton: true, answeredInOwnWords: true, correctedInTheSameTurn: true, planLeft: true })
})
