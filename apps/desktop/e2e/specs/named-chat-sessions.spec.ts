import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'
const TURN_ONE = 'Me fale de Elden Ring'
const REPLY_ONE = 'Elden Ring é um soulslike da FromSoftware cheio de chefes lendários.'
const TURN_TWO = 'Qual é a fraqueza da Malenia?'
const REPLY_TWO = 'A Malenia é fraca contra fogo e sangramento, mas cuidado com a Dança da Waterfowl.'

async function save(page: Page, path: string, value: unknown) {
  await page.evaluate(
    ([key, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(key as string, v),
    [path, value],
  )
}

async function send(page: Page, text: string): Promise<string> {
  const reply = await page.evaluate(
    (message) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(message),
    text,
  )
  return reply.content
}

async function storedContents(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const history = await (window as unknown as Bridge).electronAPI.runtime.getChatHistory()
    return history.messages.map((message) => message.content)
  })
}

async function openHistory(page: Page) {
  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  const dialog = page.locator('[role="dialog"][aria-labelledby="chat-history-title"]')
  await expect(dialog).toBeVisible()
  return dialog
}

async function boot(page: Page) {
  await page.waitForLoadState('domcontentloaded')
  await expect
    .poll(() =>
      page.evaluate(async () => (await (window as unknown as Bridge).electronAPI.runtime.getHealth()).bootstrap.pluginsReady),
    )
    .toBe(true)
  await enableShellChrome(page)
  await save(page, 'voice.sttEnabled', false)
}

test('conversas nomeadas separam o histórico e permitem criar, renomear e alternar sem apagar nada', async ({
  app,
  llm,
}) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await boot(page)

  llm.setReply(REPLY_ONE)
  expect(await send(page, TURN_ONE)).toContain('soulslike')
  await expect.poll(() => storedContents(page), { timeout: 60_000 }).toContain(TURN_ONE)

  if (PHASE === 'before') {
    const dialog = await openHistory(page)
    await expect(dialog.getByText(TURN_ONE)).toBeVisible()
    await expect(page.getByTestId('chat-session-new')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Nova conversa/ })).toHaveCount(0)
    await waitForUiIdle(page)
    await page.screenshot({ path: artifactPath('before-single-conversation.png') })
    writeArtifact('before-chat-sessions-state', {
      phase: PHASE,
      singleConversation: true,
      sessionControls: false,
      activeSessionStored: (await storedContents(page)).includes(TURN_ONE),
    })
    return
  }

  const dialog = await openHistory(page)
  await expect(dialog.getByText(TURN_ONE)).toBeVisible()
  const initialSessions = await page.evaluate(async () =>
    (window as unknown as Bridge).electronAPI.runtime.listChatSessions(),
  )
  const mainSessionId = initialSessions.activeSessionId
  expect(initialSessions.sessions).toHaveLength(1)
  expect(initialSessions.sessions[0]?.title).toBe('Conversa principal')

  // Nova conversa: nasce vazia, sem herdar o turno da anterior.
  await page.getByTestId('chat-session-new').click()
  const newActive = dialog.locator('[data-testid="chat-session-item"][data-active="true"]')
  await expect(newActive.getByRole('button', { name: 'Nova conversa', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await expect(dialog.getByText(TURN_ONE)).toHaveCount(0)
  expect(await storedContents(page)).not.toContain(TURN_ONE)

  // Renomeia inline para "Malenia".
  await dialog.getByRole('button', { name: 'Renomear conversa — Nova conversa' }).click()
  const renameInput = dialog.getByRole('textbox', { name: 'Nome da conversa' })
  await renameInput.fill('Malenia')
  await dialog.getByRole('button', { name: 'Salvar nome' }).click()
  await expect(dialog.getByRole('button', { name: 'Malenia', exact: true })).toHaveAttribute('aria-current', 'true')

  // Fecha o painel e manda um turno na conversa nova.
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click({ timeout: 10_000 })
  await expect(dialog).toHaveCount(0)
  llm.setReply(REPLY_TWO)
  expect(await send(page, TURN_TWO)).toContain('Malenia')
  await expect
    .poll(async () => (await storedContents(page)).join('\n'), { timeout: 60_000 })
    .toContain(TURN_TWO)
  const isolatedContents = await storedContents(page)
  expect(isolatedContents).toContain(TURN_TWO)
  expect(isolatedContents).not.toContain(TURN_ONE)

  // Volta ao painel: a conversa nova mostra só o turno dela; renomeia para o título final.
  const reopened = await openHistory(page)
  await expect(reopened.getByText(TURN_TWO)).toBeVisible()
  await expect(reopened.getByText(TURN_ONE)).toHaveCount(0)
  await reopened.getByRole('button', { name: 'Renomear conversa — Malenia' }).click()
  await reopened.getByRole('textbox', { name: 'Nome da conversa' }).fill('Guia Elden Ring')
  await reopened.getByRole('button', { name: 'Salvar nome' }).click()
  await expect(reopened.getByRole('button', { name: 'Guia Elden Ring', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-renamed-session.png') })

  // Alterna para a conversa principal: o turno original volta e o outro desaparece.
  await reopened.getByRole('button', { name: 'Conversa principal', exact: true }).click()
  await expect(reopened.getByText(TURN_ONE)).toBeVisible()
  await expect(reopened.getByText(TURN_TWO)).toHaveCount(0)
  await expect(reopened.getByRole('button', { name: 'Conversa principal', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  )
  const restored = await storedContents(page)
  expect(restored).toContain(TURN_ONE)
  expect(restored).not.toContain(TURN_TWO)
  expect(restored).toContain(REPLY_ONE)

  // O seletor lista as duas conversas persistidas e a ativa é a principal.
  const finalSessions = await page.evaluate(async () =>
    (window as unknown as Bridge).electronAPI.runtime.listChatSessions(),
  )
  expect(finalSessions.activeSessionId).toBe(mainSessionId)
  expect(finalSessions.sessions.map((session) => session.title).sort()).toEqual([
    'Conversa principal',
    'Guia Elden Ring',
  ])
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-session-switcher.png') })

  writeArtifact('chat-sessions-state', {
    phase: PHASE,
    sessions: finalSessions.sessions.map((session) => ({ title: session.title, messageCount: session.messageCount })),
    activeSession: 'Conversa principal',
    isolated: true,
    turnOneRestored: true,
    turnTwoAbsentFromMain: true,
    renamedTo: 'Guia Elden Ring',
  })
})
