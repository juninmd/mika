import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & {
  electronAPI: ElectronShellApi
  __turnState?: { status: 'idle' | 'pending' | 'settled' }
}

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'
const THINKING = /PENSANDO/i
const QUESTION = 'Qual é a fraqueza da Malenia?'
const STALE_REPLY = 'A Malenia tem duas fases e usa a Dança da Waterfowl.'
const TRIP_QUESTION = 'O que levar para Paris?'
const TRIP_REPLY = 'Leve um casaco: Paris em dezembro é fria.'
const NEXT_QUESTION = 'E qual museu visitar?'
const NEXT_REPLY = 'Comece pelo Louvre, e reserve a manhã inteira.'

async function save(page: Page, path: string, value: unknown) {
  await page.evaluate(
    ([key, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(key as string, v),
    [path, value],
  )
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

/** Tracks when the renderer's chat-send promise settles, so the test never guesses with a sleep. */
async function installTurnProbe(page: Page) {
  await page.evaluate(() => {
    const bridge = window as unknown as Bridge
    const runtime = bridge.electronAPI.runtime as unknown as {
      sendChatMessage: (...args: unknown[]) => Promise<unknown>
    }
    const original = runtime.sendChatMessage.bind(runtime)
    bridge.__turnState = { status: 'idle' }
    runtime.sendChatMessage = (...args: unknown[]) => {
      bridge.__turnState = { status: 'pending' }
      const request = original(...args)
      request.then(
        () => {
          bridge.__turnState = { status: 'settled' }
        },
        () => {
          bridge.__turnState = { status: 'settled' }
        },
      )
      return request
    }
  })
}

async function waitForTurnToSettle(page: Page) {
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Bridge).__turnState?.status ?? 'idle'), { timeout: 30_000 })
    .toBe('settled')
}

test('trocar de conversa durante o "pensando" não deixa a resposta antiga vazar para a nova', async ({
  app,
  llm,
}) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await boot(page)

  const initial = await page.evaluate(() =>
    (window as unknown as Bridge).electronAPI.runtime.listChatSessions(),
  )
  const maleniaId = initial.activeSessionId
  await page.evaluate(
    (id) => (window as unknown as Bridge).electronAPI.runtime.renameChatSession(id, 'Malenia'),
    maleniaId,
  )
  await page.evaluate(() => (window as unknown as Bridge).electronAPI.runtime.createChatSession('Viagem'))
  llm.setReply(TRIP_REPLY)
  const seed = await page.evaluate(
    (message) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(message),
    TRIP_QUESTION,
  )
  expect(seed.content).toBe(TRIP_REPLY)
  await expect.poll(() => storedContents(page), { timeout: 15_000 }).toContain(TRIP_QUESTION)
  await page.evaluate(
    (id) => (window as unknown as Bridge).electronAPI.runtime.switchChatSession(id),
    maleniaId,
  )

  await installTurnProbe(page)
  llm.setChatDelay(6_000)
  llm.setReply(STALE_REPLY)
  await clickDockButton(page, 'Chat (Ctrl+Space)')
  await page.locator('textarea[name="prompt"]').fill(QUESTION)
  await page.keyboard.press('Enter')
  await expect(page.getByText(THINKING).first()).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as Bridge).__turnState?.status))
    .toBe('pending')

  const dialog = await openHistory(page)
  await expect(dialog.getByRole('button', { name: 'Malenia', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await dialog.getByRole('button', { name: 'Viagem', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Viagem', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await expect(dialog.getByText(TRIP_QUESTION)).toBeVisible()
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click({ timeout: 10_000 })
  await expect(dialog).toHaveCount(0)

  await waitForTurnToSettle(page)
  const sessions = await page.evaluate(() =>
    (window as unknown as Bridge).electronAPI.runtime.listChatSessions(),
  )
  const activeTitle = sessions.sessions.find((session) => session.id === sessions.activeSessionId)?.title
  expect(activeTitle).toBe('Viagem')
  const storedAfterTurn = await storedContents(page)
  expect(storedAfterTurn.join('\n')).not.toContain(STALE_REPLY)

  if (PHASE === 'before') {
    await expect(page.getByText(STALE_REPLY).first()).toBeVisible()
    writeArtifact('before-switch-inflight-state', {
      phase: PHASE,
      activeSession: activeTitle,
      staleReplyVisible: true,
      storedHasStaleReply: storedAfterTurn.some((content) => content.includes(STALE_REPLY)),
      storedRowsMatchVisible: false,
    })
    await page.screenshot({ path: artifactPath('before-switch-inflight-leak.png') })
    return
  }

  await expect(page.getByText(STALE_REPLY)).toHaveCount(0)
  llm.setChatDelay(0)
  llm.setReply(NEXT_REPLY)
  await clickDockButton(page, 'Chat (Ctrl+Space)')
  await page.locator('textarea[name="prompt"]').fill(NEXT_QUESTION)
  await page.keyboard.press('Enter')
  await waitForTurnToSettle(page)
  await expect(page.getByText(NEXT_REPLY).first()).toBeVisible({ timeout: 15_000 })
  const storedFinal = await storedContents(page)
  expect(storedFinal).toContain(NEXT_QUESTION)
  expect(storedFinal).toContain(NEXT_REPLY)
  expect(storedFinal.join('\n')).not.toContain(STALE_REPLY)
  expect(storedFinal.join('\n')).not.toContain(QUESTION)

  writeArtifact('session-switch-ghost-reply-state', {
    phase: PHASE,
    activeSession: activeTitle,
    staleReplyVisible: false,
    storedHasStaleReply: storedFinal.some((content) => content.includes(STALE_REPLY)),
    storedRowsMatchVisible: true,
    nextTurnPersisted: storedFinal.includes(NEXT_REPLY),
    maleniaQuestionLeakedIntoTrip: storedFinal.some((content) => content.includes(QUESTION)),
  })
  const finalDialog = await openHistory(page)
  await expect(finalDialog.getByText(NEXT_REPLY)).toBeVisible()
  await expect(finalDialog.getByText(STALE_REPLY)).toHaveCount(0)
  await expect(finalDialog.getByText(QUESTION)).toHaveCount(0)
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-switch-inflight-clean.png') })
})
