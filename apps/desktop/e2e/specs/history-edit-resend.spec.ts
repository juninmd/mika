import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

const PHASE: 'before' | 'after' = process.env.EVIDENCE_PHASE === 'before' ? 'before' : 'after'

const TURNS = [
  {
    user: 'Qual a melhor época para Viajar ao Japão?',
    reply: 'A primavera é ótima por causa das cerejeiras.',
  },
  {
    user: 'E quanto custa o JR Pass?',
    reply: 'O passe de 7 dias custa cerca de 50 mil ienes.',
  },
  {
    user: 'Quero planejar viagem para Kyoto',
    reply: 'Em Kyoto visite o Fushimi Inari ao amanhecer.',
  },
  {
    user: 'Qual a melhor comida de rua?',
    reply: 'Experimente takoyaki em Osaka.',
  },
]
const EDITED = 'Quero planejar viagem de trem para Kyoto'
const EDITED_REPLY = 'Um roteiro de trem por Kyoto combina com o JR Pass!'
const OTHER_TITLE = 'Receitas'
const OTHER_USER = 'Como faço pão de fermentação natural?'
const OTHER_REPLY = 'Misture farinha e água e deixe descansar por 12 horas.'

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

async function send(page: Page, llm: { setReply: (text: string | null) => void }, user: string, reply: string) {
  llm.setReply(reply)
  const result = await page.evaluate(
    (text) => (window as unknown as Bridge).electronAPI.runtime.sendChatMessage(text),
    user,
  )
  expect(result.content).toContain(reply.slice(0, 12))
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

test('edita e reenvia uma mensagem antiga do histórico e regenera qualquer resposta', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await boot(page)

  for (const turn of TURNS) await send(page, llm, turn.user, turn.reply)
  await expect.poll(() => storedContents(page), { timeout: 60_000 }).toContain(TURNS[3]?.user)

  // Second conversation that must stay untouched by the truncation.
  const mainSessionId = await page.evaluate(
    async () => (await (window as unknown as Bridge).electronAPI.runtime.listChatSessions()).activeSessionId,
  )
  const otherSessionId = await page.evaluate(
    async (title) =>
      (await (window as unknown as Bridge).electronAPI.runtime.createChatSession(title)).session.id,
    OTHER_TITLE,
  )
  await send(page, llm, OTHER_USER, OTHER_REPLY)
  await expect.poll(() => storedContents(page), { timeout: 60_000 }).toContain(OTHER_USER)
  await page.evaluate(
    async (id) => (window as unknown as Bridge).electronAPI.runtime.switchChatSession(id),
    mainSessionId,
  )
  const dialogue = await openHistory(page)

  const earlierUser = dialogue.locator('article[data-role="user"]').filter({ hasText: TURNS[2]!.user }).first()
  await expect(earlierUser).toBeVisible({ timeout: 30_000 })
  await earlierUser.scrollIntoViewIfNeeded()
  await earlierUser.hover()
  await waitForUiIdle(page)

  if (PHASE === 'before') {
    const editButtons = dialogue.getByRole('button', { name: /Editar e reenviar/ })
    const regenerateButtons = dialogue.getByRole('button', { name: /Regenerar/ })
    await expect(editButtons).toHaveCount(0)
    await expect(regenerateButtons).toHaveCount(1)
    const truncateAvailable = await page.evaluate(
      () => typeof (window as unknown as Bridge).electronAPI.runtime.truncateChatFromMessage,
    )
    expect(truncateAvailable).toBe('undefined')
    await page.screenshot({ path: artifactPath('before-edit-resend-actions.png') })
    writeArtifact('before-edit-resend-state', {
      phase: PHASE,
      editButtons: 0,
      regenerateButtons: 1,
      truncateChannelAvailable: false,
      storedTurns: TURNS.length,
    })
    return
  }

  const editButtons = dialogue.getByRole('button', { name: /Editar e reenviar/ })
  const regenerateButtons = dialogue.getByRole('button', { name: /Regenerar/ })
  await expect(editButtons).toHaveCount(TURNS.length)
  await expect(regenerateButtons).toHaveCount(TURNS.length)

  const editButton = earlierUser.getByRole('button', { name: /Editar e reenviar/ })
  await expect(editButton).toBeVisible()
  // Focus reveals Regenerar on an earlier assistant bubble (focus-within) while the pointer reveals
  // the edit action on the user bubble, so the evidence shows both new actions at once.
  const earlierAssistant = dialogue.locator('article[data-role="assistant"]').filter({ hasText: TURNS[1]!.reply }).first()
  await earlierAssistant.getByRole('button', { name: /Regenerar/ }).focus()
  await earlierUser.hover()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-edit-resend-actions.png') })

  await editButton.click()
  const editor = dialogue.getByRole('textbox', { name: 'Editar e reenviar' })
  await expect(editor).toBeVisible()
  await expect(editor).toHaveValue(TURNS[2]!.user)
  await editor.fill(EDITED)
  llm.setReply(EDITED_REPLY)
  await editor.press('Enter')

  await expect
    .poll(async () => (await storedContents(page)).join('\n'), { timeout: 60_000 })
    .toContain(EDITED)
  await expect
    .poll(async () => (await storedContents(page)).join('\n'), { timeout: 60_000 })
    .toContain(EDITED_REPLY)

  const rows = await storedContents(page)
  expect(rows).toContain(TURNS[0]!.user)
  expect(rows).toContain(TURNS[1]!.user)
  expect(rows).not.toContain(TURNS[2]!.user)
  expect(rows).toContain(EDITED)
  expect(rows).not.toContain(TURNS[3]!.user)
  expect(rows).not.toContain(TURNS[3]!.reply)
  expect(rows).toContain(EDITED_REPLY)

  // Reopen the panel so the evidence shows the stored state after the new answer landed.
  await dialogue.getByRole('button', { name: 'Fechar', exact: true }).click({ timeout: 10_000 })
  await expect(dialogue).toHaveCount(0)
  const reopened = await openHistory(page)
  await expect(reopened.getByText(EDITED)).toBeVisible()
  await expect(reopened.getByText(EDITED_REPLY).last()).toBeVisible()
  await expect(reopened.getByText(TURNS[3]!.user)).toHaveCount(0)
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-edit-resend-answer.png') })

  // The other conversation is untouched.
  await page.evaluate(
    async (id) => (window as unknown as Bridge).electronAPI.runtime.switchChatSession(id),
    otherSessionId,
  )
  const otherRows = await storedContents(page)
  expect(otherRows).toContain(OTHER_USER)
  expect(otherRows).toContain(OTHER_REPLY)
  expect(otherRows).not.toContain(EDITED)
  await page.evaluate(
    async (id) => (window as unknown as Bridge).electronAPI.runtime.switchChatSession(id),
    mainSessionId,
  )

  writeArtifact('edit-resend-history-state', {
    phase: PHASE,
    editedUserId: 'truncated-and-replaced',
    rowsAfterEdit: rows,
    keptEarlierTurns: rows.includes(TURNS[0]!.user) && rows.includes(TURNS[1]!.user),
    removedEditedOriginal: !rows.includes(TURNS[2]!.user),
    removedLaterTurn: !rows.includes(TURNS[3]!.user) && !rows.includes(TURNS[3]!.reply),
    newAnswerPersisted: rows.includes(EDITED_REPLY),
    otherConversationUntouched: otherRows.includes(OTHER_USER) && otherRows.includes(OTHER_REPLY),
    editButtons: await editButtons.count(),
    regenerateButtons: await regenerateButtons.count(),
  })
})
