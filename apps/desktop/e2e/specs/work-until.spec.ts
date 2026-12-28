import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import type { ChatBody, Step } from '../fixtures/scripted-turn'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// "Não para até…": she says it is done without having done it, the review sends her back, and only the
// result of a tool ends the turn.
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown> }

const ASKED = 'Descobre quanto é 17 vezes 23 e não para até ter o número certo'
const GOAL = 'O resultado de 17 × 23 calculado'
const MISSING = 'Nenhuma conta foi feita ainda.'

const plan = (state: string, until?: string): Step => ({
  call: { name: 'task_steps', args: { until, steps: [{ title: 'Fazer a conta', state }, { title: 'Conferir', state: state === 'done' ? 'done' : 'pending' }] } },
})
const lastUser = (body: ChatBody) => JSON.stringify(body.messages.findLast((message) => message.role === 'user')?.content ?? '')

test('a turn with a goal ends when a tool proves it, not when she says so', async ({ app, llm }) => {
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
  llm.scriptTurn(ASKED, [seen(plan('doing', GOAL)), seen({ reply: 'Pronto, já calculei!' })])
  llm.scriptTurn(MISSING, [
    seen({ call: { name: 'tool_catalog', args: { action: 'load', names: ['calculator'] } } }),
    seen({ call: { name: 'calculator', args: { action: 'evaluate', expression: '17*23' } }, delayMs: 4_000 }),
    seen(plan('done')),
    seen({ reply: 'Agora sim: 17 vezes 23 é 391.' }),
  ])
  const reviews = llm.scriptReviews([
    { verdict: 'continue', reason: MISSING, next: 'Usar a calculadora.' },
    { verdict: 'done', reason: 'A calculadora devolveu 391.' },
  ])
  const composer = await openComposer(page)
  await composer.fill(ASKED)
  await composer.press('Enter')

  const widgets = await widgetsWindow(page)
  const card = widgets.locator('[data-widget="steps"]')
  await expect(card).toContainText(MISSING, { timeout: 60_000 })
  await waitForUiIdle(widgets)
  await shootWidgets(widgets, 'work-until-1-sent-back')
  await expect(card).toContainText('Conferido. A calculadora devolveu 391.', { timeout: 30_000 })
  await waitForUiIdle(widgets)
  await shootWidgets(widgets, 'work-until-2-proven')
  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history.getByText('17 vezes 23 é 391').first()).toBeVisible({ timeout: 30_000 })
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('work-until-3-chat.png') })

  expect(lastUser(bodies[2] as ChatBody), 'she is told what is missing').toContain('Usar a calculadora.')
  expect(reviews).toHaveLength(2)
  expect(reviews[0], 'her word is there, and so is the lack of a result').toContain('já calculei')
  expect(reviews[0]).not.toContain('391')
  const { work } = JSON.parse(reviews[1] ?? '{}') as { work: { tool: string; result: unknown }[] }
  const sum = work.find((step) => step.tool === 'calculator')
  expect(JSON.stringify(sum?.result), 'the proof is what the tool returned').toContain('391')
  await expect(card, 'it leaves by itself').toBeHidden({ timeout: 25_000 })
  writeArtifact('work-until', { rounds: bodies.length, reviews: reviews.length, sentBackOnce: true, endedByProof: true })
})
