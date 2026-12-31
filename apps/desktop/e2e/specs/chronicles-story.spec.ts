import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import type { FakeOllama } from '../fixtures/fake-ollama-server'
import { openTab } from '../fixtures/settings-tab'
import { snapTop, waitForUiIdle } from '../fixtures/settled'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { expect, test, type TauriShellApp } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }
type Llm = Pick<FakeOllama, 'setReply' | 'requests'>

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'

const SESSION_TITLE = 'Malenia'
const OTHER_TITLE = 'Viagem'
const TURN_ONE = 'A Malenia me derrubou de novo, ela não para de girar.'
const REPLY_ONE = 'A Dança da Waterfowl é o golpe mais temido dela, mas tem uma janela depois do segundo giro.'
const TURN_TWO = 'Como eu esquivo dessa dança?'
const REPLY_TWO = 'Espera o segundo golpe e rola para o lado, não para trás.'
const OTHER_TURN = 'Quero planejar uma viagem para Kyoto.'

const CHAPTER_ONE = 'A Dança das Asas'
const CHOICE_TWO = 'Estudar o padrão da lâmina'
const CHAPTER_TWO = 'O Salto na Névoa'

type ChapterView = {
  id: string
  title: string
  parentId: string | null
  chosenChoiceId: string | null
  chosenText: string | null
  sourceSessionId: string
}

async function listChapters(page: Page): Promise<ChapterView[]> {
  return page.evaluate(async () => {
    const response = await (window as unknown as Bridge).electronAPI.shell.pluginRpc({
      pluginId: 'mika.chronicles',
      method: 'chronicles_list',
    })
    const inner = response.success
      ? (response.data as { success?: boolean; data?: { chapters: ChapterView[] } })
      : null
    if (!inner?.success || !inner.data) throw new Error('chronicles_list failed')
    return inner.data.chapters
  })
}

async function boot(page: Page) {
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() =>
      page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady),
    )
    .toBe(true)
  await enableShellChrome(page)
  await page.evaluate(() =>
    (window as unknown as Bridge).electronAPI.runtime.saveSetting('voice.sttEnabled', false),
  )
}

async function send(page: Page, llm: Llm, user: string, reply: string) {
  llm.setReply(reply)
  const result = await page.evaluate(
    (text) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(text),
    user,
  )
  expect(result.content).toContain(reply.slice(0, 12))
}

async function seed(page: Page, llm: Llm) {
  const maleniaSessionId = await page.evaluate(
    async (title) => (await (window as unknown as Bridge).electronAPI.runtime.createChatSession(title)).session.id,
    SESSION_TITLE,
  )
  await send(page, llm, TURN_ONE, REPLY_ONE)
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const history = await (window as unknown as Bridge).electronAPI.runtime.getChatHistory()
          return history.messages.some((message) => message.content.includes('Waterfowl'))
        }),
      { timeout: 60_000 },
    )
    .toBe(true)
  await send(page, llm, TURN_TWO, REPLY_TWO)
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const history = await (window as unknown as Bridge).electronAPI.runtime.getChatHistory()
          return history.messages.length >= 4 && history.messages.some((message) => message.content.includes('rola para o lado'))
        }),
      { timeout: 60_000 },
    )
    .toBe(true)

  // Another active conversation, so "Voltar ao chat" has a real session to jump back from.
  await page.evaluate(
    async (title) => (await (window as unknown as Bridge).electronAPI.runtime.createChatSession(title)).session.id,
    OTHER_TITLE,
  )
  await send(page, llm, OTHER_TURN, 'Kyoto fica linda no outono.')
  return { maleniaSessionId }
}

async function openSettingsWindow(app: TauriShellApp, page: Page) {
  const opened = app.waitForEvent('window')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  return settings
}

function promptText(llm: Llm, from: number): string {
  return llm.requests
    .slice(from)
    .map((request) => JSON.stringify(request.body))
    .join('\n')
}

test('crônicas transformam uma conversa real em capítulos com escolhas que continuam a história', async ({
  app,
  llm,
  profile,
}) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await boot(page)
  const seeded = await seed(page, llm)
  const settings = await openSettingsWindow(app, page)

  if (PHASE === 'before') {
    await settings.getByLabel('Abrir paleta de comandos').click()
    await settings.getByLabel('Buscar configurações').fill('Crônicas')
    await expect(settings.getByText('Nenhum resultado')).toBeVisible()
    const rpc = await page.evaluate(async () => {
      try {
        const response = await (window as unknown as Bridge).electronAPI.shell.pluginRpc({
          pluginId: 'mika.chronicles',
          method: 'chronicles_list',
        })
        return response.success
      } catch {
        return false
      }
    })
    expect(rpc).toBe(false)
    await waitForUiIdle(settings)
    await snapTop(settings, artifactPath('before-chronicles.png'))
    writeArtifact('before-chronicles-state', { phase: PHASE, tabPresent: false, chapterCount: 0, rpcAvailable: false })
    return
  }

  await openTab(settings, 'Crônicas')
  const panel = settings.getByTestId('chronicles-panel')
  await expect(panel).toBeVisible({ timeout: 30_000 })

  await settings.getByRole('radio', { name: new RegExp(SESSION_TITLE) }).click()
  const chapterReply = JSON.stringify({
    title: CHAPTER_ONE,
    scene: `Você encarou a Malenia outra vez e ela girou a lâmina. Mika lembrou da Dança da Waterfowl e do conselho que ela mesma deu: ${REPLY_TWO}\n\nO salão ficou em silêncio.`,
    choices: ['Enfrentar a dança de frente', CHOICE_TWO, 'Pedir ajuda à Mika'],
  })
  llm.setReply(chapterReply)
  const beforeCreate = llm.requests.length
  await settings.getByTestId('chronicles-write').click()
  const scene = settings.getByTestId('chronicles-scene')
  await expect(scene).toContainText('Dança da Waterfowl', { timeout: 60_000 })
  await expect(settings.getByTestId('chronicles-active-chapter')).toContainText(CHAPTER_ONE)
  await expect(settings.getByTestId('chronicles-choice')).toHaveCount(3)
  const createPrompt = promptText(llm, beforeCreate)
  const promptHadRealTurns = [TURN_ONE, TURN_TWO, REPLY_ONE, REPLY_TWO].every((turn) =>
    createPrompt.includes(turn),
  )
  expect(promptHadRealTurns).toBe(true)
  await waitForUiIdle(settings)
  await snapTop(settings, artifactPath('after-chronicles-chapter.png'))

  const childReply = JSON.stringify({
    title: CHAPTER_TWO,
    scene: 'Mika estudou o padrão da lâmina e contou os giros no ar. No segundo golpe, você saltou para o lado e a Dança da Waterfowl passou raspando.',
    choices: ['Contra-atacar agora', 'Recuar e observar'],
  })
  llm.setReply(childReply)
  const beforeChoose = llm.requests.length
  await settings.getByTestId('chronicles-choice').filter({ hasText: CHOICE_TWO }).click()
  await expect(settings.getByTestId('chronicles-active-chapter')).toContainText(CHAPTER_TWO, { timeout: 60_000 })
  await expect(settings.getByTestId('chronicles-chain-item')).toHaveCount(2)
  const choosePrompt = promptText(llm, beforeChoose)
  const branchCarriedChoiceAndPrevious =
    choosePrompt.includes(CHOICE_TWO) && choosePrompt.includes(CHAPTER_ONE)
  expect(branchCarriedChoiceAndPrevious).toBe(true)
  await expect(settings.getByTestId('chronicles-choice')).toHaveCount(2)
  const chapters = await listChapters(settings)
  expect(chapters).toHaveLength(2)
  const parent = chapters.find((chapter) => chapter.title === CHAPTER_ONE)
  const child = chapters.find((chapter) => chapter.title === CHAPTER_TWO)
  expect(parent?.chosenText).toBe(CHOICE_TWO)
  expect(parent?.chosenChoiceId).toBe('c2')
  expect(child?.parentId).toBe(parent?.id)
  expect(child?.sourceSessionId).toBe(seeded.maleniaSessionId)
  await waitForUiIdle(settings)
  await snapTop(settings, artifactPath('after-chronicles-choice.png'))

  // "Voltar ao chat" really switches the main conversation back to the source session and reloads it.
  await settings.getByRole('button', { name: 'Voltar ao chat' }).click()
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const sessions = await (window as unknown as Bridge).electronAPI.runtime.listChatSessions()
          return sessions.activeSessionId
        }),
      { timeout: 30_000 },
    )
    .toBe(seeded.maleniaSessionId)
  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const history = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(history).toBeVisible({ timeout: 30_000 })
  await expect(history.getByText(TURN_ONE)).toBeVisible()
  await expect(history.getByText(OTHER_TURN)).toHaveCount(0)
  await page.keyboard.press('Escape')
  const sourceTurnsRead = await page.evaluate(async () => {
    const historyData = await (window as unknown as Bridge).electronAPI.runtime.getChatHistory()
    return historyData.messages.length
  })
  expect(sourceTurnsRead).toBe(4)

  // Reloading the settings window and reading the file prove the chapters came from chronicles.json.
  await settings.reload()
  await settings.waitForLoadState('domcontentloaded')
  await openTab(settings, 'Crônicas')
  await expect(settings.getByTestId('chronicles-panel')).toBeVisible({ timeout: 30_000 })
  await expect(settings.getByTestId('chronicles-chain-item')).toHaveCount(2, { timeout: 30_000 })
  await expect(settings.getByTestId('chronicles-chain')).toContainText(CHAPTER_ONE)
  await expect(settings.getByTestId('chronicles-chain')).toContainText(CHAPTER_TWO)
  const disk = JSON.parse(readFileSync(join(profile.userDataDir, 'chronicles.json'), 'utf8')) as {
    chapters: Array<{ title: string; parentId: string | null; chosenText: string | null }>
  }
  expect(disk.chapters).toHaveLength(2)
  expect(disk.chapters.find((chapter) => chapter.title === CHAPTER_ONE)?.chosenText).toBe(CHOICE_TWO)
  expect(disk.chapters.find((chapter) => chapter.title === CHAPTER_TWO)?.parentId).toBe(parent?.id)
  await expect(settings.getByTestId('chronicles-chain').getByText(CHAPTER_ONE)).toBeVisible()
  await expect(settings.getByTestId('chronicles-chain').getByText(CHAPTER_TWO)).toBeVisible()
  await waitForUiIdle(settings)
  await snapTop(settings, artifactPath('after-chronicles-persisted.png'))
  await settings.getByTestId('chronicles-chain').scrollIntoViewIfNeeded()
  await waitForUiIdle(settings)
  await settings.screenshot({ path: artifactPath('after-chronicles-chain.png') })

  // "Ouvir capítulo" really delegates to the speak tool; with TTS off in the test profile it refuses.
  await settings.getByRole('button', { name: 'Ouvir capítulo' }).click()
  await expect(settings.getByTestId('chronicles-error')).toContainText('Não consegui ler em voz alta')

  writeArtifact('chronicles-story-state', {
    phase: PHASE,
    chapterCount: chapters.length,
    choicesOffered: 3,
    choiceTaken: parent?.chosenText ?? null,
    sourceSessionId: seeded.maleniaSessionId,
    sourceTurnsRead,
    llmPromptHadRealTurns: promptHadRealTurns,
    branchCarriedChoiceAndPrevious,
    backToChatSwitched: true,
    persistedAfterReload: disk.chapters.length === 2,
    listenRefusedWhenTtsOff: true,
  })
})
