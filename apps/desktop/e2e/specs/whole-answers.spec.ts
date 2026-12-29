import { globSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import type { ChatBody } from '../fixtures/scripted-turn'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// An answer that stopped in the middle, a tool asked for in the wrong shape, and a conversation of another day.
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown>; sendChatMessage(text: string): Promise<{ content: string }> }

const GO_ON = 'Your reply was cut off in the middle'
const HISTORY = '[role="dialog"][aria-labelledby="chat-history-title"]'
const DAY_MS = 86_400_000

const lastResult = (body: ChatBody) => JSON.stringify(body.messages.findLast((message) => message.role === 'tool')?.content ?? '')
/** The user's day: the app uses the clock of the machine. */
const day = (at: number) => new Date(at).toLocaleDateString('sv-SE')

test('she finishes a cut answer, is understood when a call comes in the wrong shape, and finds what was said yesterday', async ({ app, llm, profile }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)
  await api.evaluate((r) => r.saveSetting('voice.sttEnabled', false))
  const say = (text: string) => api.evaluate((r, said) => r.sendChatMessage(said), text)

  llm.scriptTurn('Onde a gente vai dormir em Gramado?', [{ reply: 'Você reservou a Pousada das Hortênsias, perto do', cut: 'limit' }])
  llm.scriptTurn(GO_ON, [{ reply: 'Hortênsias, perto do lago, com café da manhã.' }])
  await say('Onde a gente vai dormir em Gramado?')
  llm.scriptTurn('E como a gente chega lá?', [{ reply: 'De carro são duas horas de Porto Alegre, su', cut: 'dropped' }])
  llm.scriptTurn(GO_ON, [{ reply: 'duas horas de Porto Alegre, subindo pela serra.' }])
  await say('E como a gente chega lá?')

  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const history = page.locator(HISTORY)
  await expect(history.getByText('Você reservou a Pousada das Hortênsias, perto do lago, com café da manhã.').first(), 'the words around the cut come once').toBeVisible({ timeout: 30_000 })
  await expect(history.getByText('De carro são duas horas de Porto Alegre, subindo pela serra.').first(), 'cut inside a word').toBeVisible()
  await expect(history, 'what she was told is not for people').not.toContainText('INTERNAL SYSTEM NOTICE')
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('whole-answers-1-cut.png') })
  await page.keyboard.press('Escape')

  // Yesterday, as far as the app can tell.
  const file = globSync(join(profile.userDataDir, '**', 'chat.db'))[0]
  const db = new DatabaseSync(file as string)
  expect(db.prepare('UPDATE messages SET created_at = created_at - ?').run(DAY_MS).changes).toBeGreaterThan(3)
  db.close()

  const shapes: string[] = []
  const steps = [{ title: 'Separar as malhas', state: 'doing' }, { title: 'Conferir o carro', state: 'pending' }, { title: 'Avisar a pousada', state: 'pending' }]
  llm.scriptTurn('Me ajuda a me preparar', [
    { call: { name: 'task_steps', args: { steps: JSON.stringify(steps), until: null } } },
    (body) => {
      shapes.push(lastResult(body))
      return { reply: 'Montei os passos aí na tela.' }
    },
  ])
  await say('Me ajuda a me preparar pra viagem')
  expect(shapes[0], 'the list came as text').toMatch(/success\W+true/)
  const widgets = await widgetsWindow(page)
  await expect(widgets.locator('[data-widget="steps"]')).toContainText('Separar as malhas')
  await waitForUiIdle(widgets)
  await shootWidgets(widgets, 'whole-answers-2-steps')

  const found: string[] = []
  const yesterday = day(Date.now() - DAY_MS)
  llm.scriptTurn('O que a gente conversou ontem?', [
    { call: { name: 'past_chats', args: { since: yesterday, until: yesterday } } },
    (body) => {
      found.push(lastResult(body))
      return { reply: found[0]?.includes('perto do lago') ? 'Ontem a gente falou de Gramado: a pousada é perto do lago e o caminho é pela serra.' : 'Não achei nada.' }
    },
  ])
  const composer = await openComposer(page)
  await composer.fill('O que a gente conversou ontem?')
  await composer.press('Enter')
  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  await expect(history.getByText('Ontem a gente falou de Gramado').first()).toBeVisible({ timeout: 60_000 })
  expect(found[0]).toContain('Onde a gente vai dormir em Gramado?')
  expect(found[0], 'only yesterday').not.toContain('Me ajuda a me preparar')
  await history.getByText('Ontem a gente falou de Gramado').last().evaluate((element) => element.scrollIntoView({ block: 'center' }))
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('whole-answers-3-yesterday.png') })

  writeArtifact('whole-answers', { finishedAfterLimit: true, finishedAfterDrop: true, wrongShapeRan: shapes.length === 1, foundYesterday: JSON.parse(found[0] as string) })
})
